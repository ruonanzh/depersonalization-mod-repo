import { createHash, randomUUID } from "node:crypto";
import { lstat, mkdir, readFile, realpath, rmdir } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { applyWrites, defaultCover, dependencies, type Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { parseCompatibleEs3 } from "./es3";
import { legacyResourceLists } from "./editor-assets";
import { blankResourceRegistry } from "./editor-types";
import { pngInfo, preparePng, preparePngBytes } from "./mod-asset-image";
import { downloadImage, isImageLink } from "./mod-asset-url";
import { parseStartingPalette } from "./starting-palette.ts";
import { readIdleAnimationInput } from "./idle-animation-input.ts";
import { animationTypes, isCombatAction } from "./movement-defaults.ts";
import { animationJobName, boundedFile, readJobJson, resolveIdlePath } from "./idle-animation-job.ts";
import { planNpcModel, planNpcPortrait, type NpcPortrait } from "./apply-role-model-fields";
import { readState } from "./game-paths";
import { recordedGame } from "./native-runtime";
import { loadTexture } from "./editor-image";
import { fitAssetPng } from "./mod-asset-fit";
import type { StaticAssetType } from "./static-asset-generation";
import { boundProjectParent, configDir, isSafeSegment, PROJECT_NAME, projectParent, projectTree } from "./native-project";
import { object } from "./room-design";

// Older internal callers still pass the hash returned by preview.
type ImageSource = { sourcePath: string; candidate?: never } | { candidate: string; sourcePath?: never };
type Operation =
  | { action: "list"; type?: number; key?: string }
  | { action: "preview"; sourcePath: string; assetType?: StaticAssetType }
  | { action: "preview"; type: number; key: string }
  | ({ action: "replace"; type: number; key: string; expectedHash?: string } & ImageSource)
  | ({ action: "register"; type: number; key: string; npcPortrait?: NpcPortrait } & ImageSource)
  | { action: "default-cover"; moduleKey: string };
const registryFile = `${configDir}/InternalConfigure.txt`;
const textureTypes = Object.keys(legacyResourceLists).map(Number).filter(type => type >= 1001 && type <= 1023);
const digest = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const candidateName = (hash: string) => `asset-candidate-${hash}.png`;
const hashPattern = /^[a-f0-9]{64}$/;
const notFound = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
const modRelative = (cwd: string, file: string) => relative(cwd, file).replaceAll("\\", "/");

type RegistryValue = Record<string, unknown>;
type Asset = { type: number; key: string; file: string };
type Usage = { file: string; field: string };
const assetId = (type: number, key: string) => JSON.stringify([type, key]);

function readRegistry(previous?: Buffer) {
  const document = es3Document(previous?.toString() ?? blankResourceRegistry(), true);
  const wrapper = object(document.data.ResourceReferenceConfigure);
  const value = object(wrapper?.value);
  if (!wrapper || !value) throw new Error("ASSET_REGISTRY_INVALID: Expected ResourceReferenceConfigure.value.");
  const map = object(value.ResourceMap);
  const useMap = !previous || !!map && Object.keys(map).length > 0;
  return { document, wrapper, value, map: map ?? {}, useMap };
}

function pngPath(row: RegistryValue) {
  if (typeof row.Path !== "string" || !row.Path.startsWith("Resources/") ||
      typeof row.Ext !== "string" || row.Ext.toLowerCase() !== ".png") return;
  const parts = (row.Path + row.Ext).split("/");
  if (parts.every(isSafeSegment)) return "Assets/" + parts.join("/");
}

function registeredPngs(registry: ReturnType<typeof readRegistry>) {
  const entries = new Map<string, Asset>();
  const seen = new Set<string>();
  const repeated = new Set<string>();
  for (const type of textureTypes) {
    const rows = registry.useMap ? registry.map[type] : registry.value[legacyResourceLists[type]];
    for (const input of Array.isArray(rows) ? rows : []) {
      const row = object(input);
      if (!row || typeof row.Key !== "string" || !row.Key) continue;
      const key = row.Key;
      const id = assetId(type, key);
      if (seen.has(id)) repeated.add(id);
      seen.add(id);
      const file = pngPath(row);
      if (file) entries.set(id, { type, key, file });
      else entries.delete(id);
    }
  }
  return { entries: [...entries.values()], repeated };
}

async function readUsages(root: string, paths: Set<string>, assets: Asset[]) {
  const usages = new Map(assets.map(({ type, key }) => [assetId(type, key), [] as Usage[]]));
  if (!usages.size) return usages;
  for (const file of paths) {
    if (!file.startsWith(configDir + "/Game") || !file.endsWith(".txt")) continue;
    const data = parseCompatibleEs3(await readFile(join(root, file), "utf8"));
    function visit(value: unknown, field: string) {
      if (Array.isArray(value)) {
        value.forEach((child, index) => visit(child, `${field}[${index}]`));
        return;
      }
      const row = object(value);
      if (!row) return;
      if (typeof row.ReferenceType === "number" && typeof row.Key === "string")
        usages.get(assetId(row.ReferenceType, row.Key))?.push({ file, field });
      for (const [key, child] of Object.entries(row)) visit(child, field ? `${field}.${key}` : key);
    }
    visit(data, "");
  }
  return usages;
}

async function optionalBytes(file: string) {
  try { return await readFile(file); }
  catch (error) { if (!notFound(error)) throw error; }
}

async function previewFile(parent: string, hash: string, create: boolean) {
  if (!hashPattern.test(hash)) throw new Error("ASSET_PREVIEW_INVALID: Use the previewPath returned by preview in this mod.");
  const dir = join(parent, ".preview");
  try {
    if (!(await lstat(dir)).isDirectory()) throw new Error("ASSET_PREVIEW_INVALID: .preview must be a real directory.");
  } catch (error) {
    if (!notFound(error) || !create) throw error;
    try { await mkdir(dir); }
    catch (mkdirError) { if ((mkdirError as NodeJS.ErrnoException).code !== "EEXIST") throw mkdirError; }
    if (!(await lstat(dir)).isDirectory()) throw new Error("ASSET_PREVIEW_INVALID: .preview must be a real directory.");
  }
  const file = join(dir, candidateName(hash));
  try {
    if (!(await lstat(file)).isFile()) throw new Error("ASSET_PREVIEW_INVALID: The candidate must be a real file.");
  } catch (error) {
    if (!notFound(error) || !create) throw error;
  }
  return file;
}

async function imageForWrite(cwd: string, parent: string, source: ImageSource, signal?: AbortSignal) {
  let hash = source.candidate;
  if (source.sourcePath !== undefined) {
    if (hash !== undefined || !source.sourcePath?.trim() || isImageLink(source.sourcePath))
      throw new Error("ASSET_SOURCE_INVALID: Provide one image sourcePath.");
    const file = resolve(cwd, source.sourcePath);
    const match = /^asset-candidate-([a-f0-9]{64})\.png$/i.exec(basename(file));
    if (!match || basename(dirname(file)).toLowerCase() !== ".preview") return preparePng(file, signal);
    hash = match[1].toLowerCase();
    // The bound parent is canonical, but cwd may use a Windows short name.
    if (relative(join(parent, ".preview"), await realpath(dirname(file))) !== "")
      throw new Error("ASSET_PREVIEW_INVALID: Use the previewPath returned by preview in this mod.");
  }
  if (!hash) throw new Error("ASSET_SOURCE_INVALID: Provide one image sourcePath.");
  return preparePng(await previewFile(parent, hash, false), signal);
}

async function applyDefaultCover(root: string, moduleKey: string, signal?: AbortSignal) {
  if (!isSafeSegment(moduleKey)) throw new Error("MODULE_KEY_INVALID: Select a module directory in this project.");
  const file = join(root, configDir, "GameModules", moduleKey, "ModuleForm.txt");
  const previous = await readFile(file);
  const doc = es3Document(previous.toString(), true);
  const module = object(doc.data.Module), value = object(module?.value), introduction = object(value?.IntroduceConfig);
  if (!module || !value || !introduction) throw new Error("MODULE_FORM_INVALID: Expected Module.value.IntroduceConfig.");
  const cover = object(introduction.ModuleCoverReference);
  if (typeof cover?.Key === "string" && cover.Key) return { key: cover.Key, preserved: true };
  const config = join(root, configDir);
  const writes = await dependencies(config, config, {
    assemblyTag: value.__type ?? module.__type,
    root: fileURLToPath(new URL("../../reference/default-cover/Config/", import.meta.url)),
    resourceRefs: [{ type: defaultCover.ReferenceType, key: defaultCover.Key }],
  });
  const changed = doc.revise(introduction, { ModuleCoverReference: cover ? doc.revise(cover, defaultCover) : defaultCover });
  const data = doc.revise(doc.data, { Module: doc.revise(module, { value: doc.revise(value, { IntroduceConfig: changed }) }) });
  await applyWrites([...writes, { file, previous, bytes: Buffer.from(doc.encode(data)) }], signal);
  return { key: defaultCover.Key, preserved: false };
}

function addRegistration(registry: ReturnType<typeof readRegistry>, type: number, key: string, more: string[] = []) {
  const { useMap, value, map, document, wrapper } = registry;
  const property = useMap ? String(type) : legacyResourceLists[type];
  const raw = (useMap ? map : value)[property];
  if (raw != null && !Array.isArray(raw)) throw new Error("ASSET_REGISTRY_INVALID: The resource list is not an array.");
  const list = Array.isArray(raw) ? raw : [];
  const path = `Resources/Texture/ModAssets/${type}/${key}`;
  if (list.some(row => object(row)?.Key === key)) throw new Error("ASSET_EXISTS: The resource key is already registered.");
  const entries = [key, ...more].map(Key => ({ Key, Path: "Resources/Texture/ModAssets/" + type + "/" + Key, Ext: ".png" }));
  if (more.length && list.some(row => more.includes(String(object(row)?.Key)))) throw new Error("ASSET_EXISTS");
  const updated = document.reviseArray(list, [...list, ...entries]);
  const changes = useMap ? { ResourceMap: document.revise(map, { [property]: updated }) } : { [property]: updated };
  const next = document.revise(wrapper, { value: document.revise(value, changes) });
  return { file: `Assets/${path}.png`, bytes: Buffer.from(document.encode(document.revise(document.data, { ResourceReferenceConfigure: next }))) };
}

export async function manageAssets(cwd: string, entries: readonly unknown[], request: Operation & { modDir: string }, signal?: AbortSignal) {
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  const portrait = "npcPortrait" in request ? request.npcPortrait : undefined;
  if (portrait !== undefined && (request.action !== "register" || request.type !== 1001 || !portrait))
    throw new Error("INVALID_NPC_FIELDS");
  if (request.action === "preview") {
    const workspace = await realpath(cwd);
    let input;
    if ("sourcePath" in request) {
      input = isImageLink(request.sourcePath)
        ? await preparePngBytes(await downloadImage(request.sourcePath, signal), signal)
        : await preparePng(resolve(cwd, request.sourcePath), signal);
    } else {
      const game = recordedGame(cwd);
      const image = await loadTexture(request, game.ok ? game.streamingAssets : undefined, parent);
      if (!image?.bytes) throw new Error("CURRENT_IMAGE_UNAVAILABLE: Check the texture type, key and game directory.");
      input = await preparePngBytes(image.bytes, signal);
    }
    const { bytes, ...info } = await fitAssetPng(input, "assetType" in request ? request.assetType : undefined, signal);
    // Preserve edited previews. A repeat of the same request reuses the next free slot.
    for (let candidate = digest(bytes); ; candidate = digest(Buffer.from("preview:" + candidate))) {
      signal?.throwIfAborted();
      const file = await previewFile(parent, candidate, true);
      const existing = await optionalBytes(file);
      if (existing && !existing.equals(bytes)) continue;
      if (!existing) await applyWrites([{ file, bytes }], signal);
      return { candidate, previewPath: modRelative(workspace, file), ...info };
    }
  }

  const root = join(parent, PROJECT_NAME);
  const lock = join(parent, ".asset-edit.lock");
  if (request.action !== "list") await mkdir(lock);
  try {
    const paths = new Set((await projectTree(parent, signal)).filter(entry => !entry.directory).map(entry => entry.path));
    if (request.action === "default-cover") return await applyDefaultCover(root, request.moduleKey, signal);
    const registryPath = join(root, registryFile);
    const previous = await optionalBytes(registryPath);
    const registry = readRegistry(previous);
    const { entries: all, repeated } = registeredPngs(registry);
    if (request.action === "list") {
      const selected = all.filter(row => (request.type === undefined || row.type === request.type) && (request.key === undefined || row.key === request.key));
      const owners = new Set(selected.map(row => row.file.toLowerCase()));
      const usages = await readUsages(root, paths, all.filter(row => owners.has(row.file.toLowerCase())));
      const assets = await Promise.all(selected.map(async row => {
        const bytes = paths.has(row.file) ? await readFile(join(root, row.file)) : undefined;
        const aliases = all.filter(other => other !== row && other.file.toLowerCase() === row.file.toLowerCase());
        return { ...row, hash: bytes && digest(bytes), previewPath: bytes && modRelative(cwd, join(root, row.file)),
          uses: usages.get(assetId(row.type, row.key)) ?? [],
          sharedWith: aliases.map(({ type, key }) => ({ type, key, uses: usages.get(assetId(type, key)) ?? [] })),
          ambiguous: repeated.has(assetId(row.type, row.key)) };
      }));
      return { assets };
    }
    if (!textureTypes.includes(request.type)) throw new Error("ASSET_TYPE_INVALID: Use a supported texture resource type.");
    let target: string, original: Buffer | undefined, registration: Write | undefined;
    if (request.action === "replace") {
      const row = all.find(row => row.type === request.type && row.key === request.key);
      if (!row || !paths.has(row.file)) throw new Error("ASSET_NOT_FOUND: No local registered PNG was found for the requested type and key.");
      if (repeated.has(assetId(row.type, row.key))) throw new Error("ASSET_REGISTRY_INVALID: The resource key has duplicate registrations.");
      target = row.file;
      original = await readFile(join(root, target));
      if (request.expectedHash !== undefined && digest(original) !== request.expectedHash)
        throw new Error("ASSET_CHANGED: The target PNG changed since it was inspected.");
    } else {
      if (!isSafeSegment(request.key)) throw new Error("ASSET_KEY_INVALID: Select a key that can also be used as a file name.");
      const added = addRegistration(registry, request.type, request.key);
      target = added.file;
      if ([...paths].some(file => file.toLowerCase() === target.toLowerCase()))
        throw new Error("ASSET_EXISTS: The PNG path is already in use.");
      registration = { file: registryPath, previous, bytes: added.bytes };
    }
    const { bytes, ...dimensions } = await imageForWrite(cwd, parent, request, signal);
    const writes: Write[] = [{ file: join(root, target), bytes, previous: original }];
    if (registration) writes.push(registration);
    let assignment;
    if (portrait) {
      const game = readState(cwd).gameDir ? recordedGame(cwd) : undefined;
      const plan = await planNpcPortrait(parent, paths, portrait, request.key, game?.ok ? game.streamingAssets : undefined);
      writes.push(...plan.writes);
      assignment = { modelName: plan.modelName, copied: plan.copied };
    }
    await applyWrites(writes, signal);
    return { file: target, type: request.type, key: request.key, hash: digest(bytes), ...dimensions, ...assignment };
  } finally {
    if (request.action !== "list") await rmdir(lock);
  }
}

type IdleRequest = {
  modDir: string; roleId: number; modelName: string; type: (typeof animationTypes)[number]; firstFramePath?: string; manifestPath?: string;
};
function validIdle(value: unknown): asserts value {
  if (!value) throw new Error("INVALID_IDLE: Check the approved candidate, frame files and target NPC before retrying.");
}

async function idleCandidate(cwd: string, parent: string, request: IdleRequest, signal?: AbortSignal) {
  validIdle(animationTypes.includes(request.type) && !!request.firstFramePath !== !!request.manifestPath);
  validIdle(request.type === "idle" || !!request.manifestPath);
  const read = async (file: string) => {
    const bytes = await boundedFile(parent, file, 16 * 1024 * 1024, signal);
    validIdle(bytes);
    return bytes;
  };
  if (request.firstFramePath) {
    const input = await readIdleAnimationInput(cwd, parent, request.firstFramePath);
    const frame = await read(input.gameFramePath);
    pngInfo(frame);
    return { frames: [frame], durations: [100], loop: true };
  }
  const file = resolveIdlePath(await realpath(cwd), parent, request.manifestPath!, cwd);
  const job = dirname(dirname(file));
  const recipe = object(await readJobJson(parent, join(job, "recipe.json")));
  validIdle(recipe && recipe.version === 1 && file === join(parent, ".preview",
    animationJobName(request.type, recipe), "result", "manifest.json"));
  const manifest = object(await readJobJson(parent, file));
  const timing = object(recipe.timing);
  validIdle(manifest?.version === 1 && timing && JSON.stringify(timing) === JSON.stringify(manifest.timing));
  // Pre-movement jobs did not record a type and could only be idle.
  validIdle((recipe.type === undefined ? "idle" : recipe.type) === request.type &&
    (manifest.type === undefined ? "idle" : manifest.type) === request.type);
  validIdle(timing.model === undefined || timing.model === request.modelName);
  validIdle(typeof recipe.firstFramePath === "string");
  // Both approved and reused sources are snapshotted by the generator in the job folder.
  if (recipe.firstFramePath === "first-frame.png") validIdle(timing.model === request.modelName);
  const gameFrame = await read(join(job, "game-frame.png"));
  const firstFrame = await read(join(job, "first-frame.png"));
  const size = pngInfo(gameFrame);
  pngInfo(firstFrame);
  validIdle(manifest.width === size.width && manifest.height === size.height);
  const files = manifest.frameFiles, durations = timing.durationsMs;
  const combat = isCombatAction(request.type);
  if (combat) {
    validIdle(recipe.mode === "combat" && typeof timing.loop === "boolean");
    parseStartingPalette(await read(join(job, "palette.gpl")));
  }
  validIdle(Array.isArray(files) && (combat ? files.length === 1 : files.length >= 2 && files.length <= 256) &&
    Array.isArray(durations) && durations.length === files.length && durations.every(ms => Number.isFinite(ms) && ms >= 1 && ms <= 65535));
  const frames: Buffer[] = [];
  const digits = Math.max(2, String(files.length).length);
  let total = 0;
  for (const [index, name] of files.entries()) {
    validIdle(name === "frame-" + String(index + 1).padStart(digits, "0") + ".png");
    const bytes = await read(join(dirname(file), name));
    const info = pngInfo(bytes);
    total += bytes.length;
    validIdle(info.width === manifest.width && info.height === manifest.height && total <= 256 * 1024 * 1024);
    frames.push(bytes);
  }
  return { frames, durations, loop: timing.loop !== false };
}

async function checkImagePaths(modRoot: string, path: string, type: number) {
  const dir = "Assets/Resources/Texture/ModAssets/" + type;
  await projectTree(modRoot, undefined, p => [path, registryFile, dir].some(t => t === p || t.startsWith(p + "/")));
}

export async function importPicture({ modRoot, filePath, previous, content, params }: {
  modRoot: string; filePath: string; previous: string; content: string;
  params: { type: number; key: string; image: string } | { pictures: {key:string; image:string}[]; localized?: boolean; library?: boolean };
}) {
  const type = "pictures" in params ? 1021 : params.type;
  const pictures = "pictures" in params ? params.pictures : [params];
  const root = join(modRoot, PROJECT_NAME);
  const path = relative(await realpath(root), await realpath(filePath)).split(sep).join("/");
  if (!path.startsWith(configDir + "/") || !path.endsWith(".txt") || path === registryFile ||
      !textureTypes.includes(type) || !Array.isArray(pictures) || !pictures.length) throw Error("INVALID_PICTURE");
  const library = "pictures" in params && params.library === true;
  if (library && (previous !== content ||
      !/^(Game\/SceneTemplate|GameModules\/[^/]+\/Room)\/[^/]+\.txt$/.test(path.slice(configDir.length+1))))
    throw Error("INVALID_PICTURE");
  const keys = pictures.map(p => p.key);
  if (new Set(keys).size !== keys.length) throw Error("INVALID_PICTURE");
  const frames = pictures.map(({key,image}) => {
    if (typeof key !== "string" || typeof image !== "string" ||
        (library ? !/^[\p{L}\p{N}_-]{1,64}_[a-f0-9]{16}$/u.test(key) :
          !/^PNG_[a-f0-9]{16}$/.test(key) || !content.includes('"' + key + '"'))) throw Error("INVALID_PICTURE");
    const bytes = Buffer.from(image, "base64");
    pngInfo(bytes);
    return bytes;
  });
  await checkImagePaths(modRoot, path, type);
  const writes = await pictureWrites(root,type,keys,frames);
  if (library) {
    await applyWrites(writes);
    return previous;
  }
  if ("pictures" in params && params.localized) {
    const { saveDocument } = await import("./sheet-save.ts");
    return saveDocument({modRoot,filePath,previous,content},writes);
  }
  await applyWrites([...writes,{ file: filePath, previous: Buffer.from(previous), bytes: Buffer.from(content) }]);
  return content;
}

async function writePictures(root: string, type: number, keys: string[], frames: Buffer[], writes: Write[], signal?: AbortSignal) {
  await applyWrites([...(await pictureWrites(root,type,keys,frames)), ...writes],signal);
}

async function pictureWrites(root:string,type:number,keys:string[],frames:Buffer[]):Promise<Write[]> {
  const file = join(root, registryFile), previous = await optionalBytes(file);
  const registration = addRegistration(readRegistry(previous), type, keys[0], keys.slice(1));
  const images = frames.map((bytes, i) => ({
    file: join(root, dirname(registration.file), keys[i] + ".png"), bytes,
  }));
  return [...images, { file, previous, bytes: registration.bytes }];
}

export async function importFrames({ modRoot, filePath, previous, content, params }: {
  modRoot: string; filePath: string; previous: string; content: string;
  params: { action: number; mode: "append" | "replace"; hold: number; images: string[] };
}) {
  const { action, mode, hold, images } = params;
  const root = join(modRoot, PROJECT_NAME);
  const path = relative(await realpath(root), await realpath(filePath)).split(sep).join("/");
  const folder = path.startsWith(configDir + "/") && /^Game\/(RoleModel|ExtraAnim)\/[^/]+\.txt$/i.exec(path.slice(configDir.length + 1));
  if (!folder || content !== previous || !Number.isSafeInteger(action) ||
      !["append", "replace"].includes(mode) || !Number.isFinite(hold) || hold <= 0 ||
      !Array.isArray(images) || !images.length) throw Error("INVALID_ANIMATION");
  const role = folder[1].toLowerCase() === "rolemodel";
  const type = role ? 1018 : 1023, field = role ? "SpriteDatas" : "ExtraAnims";
  await checkImagePaths(modRoot, path, type);
  const doc = es3Document(previous, true), wrapper = doc.data.Data;
  const value = wrapper.value, clips = value.AnimationList, clip = clips?.[action];
  const old = clip?.[field] ?? [];
  if (!Array.isArray(clips) || !clip || clip.IsUseOldMode || !Array.isArray(old)) throw Error("INVALID_ANIMATION");
  const prefix = (role ? "Role_" : "Effect_") + randomUUID().slice(0, 8);
  const frames = images.map(image => {
    if (typeof image !== "string") throw Error("INVALID_PNG");
    const bytes = Buffer.from(image, "base64");
    pngInfo(bytes);
    return bytes;
  });
  const keys = frames.map((_, i) => prefix + "_" + String(i + 1).padStart(3, "0"));
  const added = keys.map(Key => ({
    AnimSprite: { ReferenceType: type, Key }, ShowCount: hold,
    ...(role ? { ActiveChild: false, ChildSprites: [] } :
      { IsInternal: false, ResLoadPath: null, UseAtals: false, SpriteName: null }),
  }));
  const next = [...clips];
  next[action] = doc.revise(clip, { [field]: mode === "append" ? old.concat(added) : added });
  const updated = doc.revise(value, { AnimationList: doc.reviseArray(clips, next) });
  const data = doc.encode(doc.revise(doc.data, { Data: doc.revise(wrapper, { value: updated }) }));
  await writePictures(root, type, keys, frames, [{ file: filePath, previous: Buffer.from(previous), bytes: Buffer.from(data) }]);
  return data;
}

export async function applyIdle(cwd: string, entries: readonly unknown[], request: IdleRequest, signal?: AbortSignal) {
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  const root = join(parent, PROJECT_NAME), lock = join(parent, ".asset-edit.lock");
  await mkdir(lock);
  try {
    const { frames, durations, loop } = await idleCandidate(cwd, parent, request, signal);
    const paths = new Set((await projectTree(parent, signal)).filter(entry => !entry.directory).map(entry => entry.path));
    const game = readState(cwd).gameDir ? recordedGame(cwd) : undefined;
    const { roleId, modelName, type } = request;
    const prefix = "NPC_" + roleId + "_" + type[0].toUpperCase() + type.slice(1) + "_" + randomUUID().slice(0,8);
    const keys = frames.map((_, i) => prefix + "_" + String(i + 1).padStart(3,"0"));
    const plan = await planNpcModel(parent, paths, roleId, modelName, game?.ok ? game.streamingAssets : undefined, (model, copied) => {
      const speed = model.row.AnimSpeed ?? 1;
      const list = model.row.AnimationList ?? [];
      validIdle(typeof speed === "number" && Number.isFinite(speed) && speed !== 0 && Array.isArray(list));
      const matches = list.filter(row => object(row)?.Key === type);
      validIdle(matches.length <= 1);
      const sprites = keys.map((Key, index) => ({
        Sprite: null, AnimSprite: { ReferenceType: 1018, Key }, ShowCount: durations[index] * Math.abs(speed) / 100,
        ActiveChild: false, ChildSprites: [],
      }));
      if (matches.length) {
        model.set(matches[0], "SpriteDatas", JSON.stringify(sprites));
        if (object(matches[0])?.IsUseOldMode === true) model.set(matches[0], "IsUseOldMode", "false");
        model.set(matches[0], "IsLoop", JSON.stringify(loop));
      } else {
        const range = model.properties.get(model.row)?.get("AnimationList");
        const before = range && list.length ? model.source.slice(range[0], range[1] - 1) + "," : "[";
        model.set(model.row, "AnimationList", before + JSON.stringify({ Key: type, IsLoop: loop, SpriteDatas: sprites }) + "]");
      }
      return model.write(copied);
    });
    await writePictures(root, 1018, keys, frames, plan.writes, signal);
    return { roleId, modelName: plan.modelName, copied: plan.copied, frameCount: frames.length };
  } finally {
    await rmdir(lock);
  }
}

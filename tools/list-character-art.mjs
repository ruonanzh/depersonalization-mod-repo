import { closeSync, openSync, readFileSync, readSync } from "node:fs";
import { registerHooks } from "node:module";
import { animationTypes } from "../.pi/lib/movement-defaults.ts";
import { basename, dirname, join, resolve } from "node:path";
import { object } from "../.pi/lib/room-design.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { characterModel, defaultPortrait, isRoleType, modelKey, roleModelData, rolePortraitField } from "../.pi/lib/role-model.ts";
import { cachePng, previewCatalog } from "./asset-previews.ts";
import { fillEditorTexturePreviews } from "./editor-texture-previews.ts";
import { fillGamePreviews } from "./game-sprites.ts";
import { sceneSprite } from "./scene-sprite-references.ts";
import { shippedConfigs, tableFiles } from "./shipped-configs.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { resolveEditorTexture, resourceRegistration } = await import("../.pi/lib/editor-assets.ts");
hooks.deregister();

const profiles = {
  Charator: { kind: "npc", type: "MOD.CharacterData", id: "CharacterId", portrait: "CharacterIconReference", model: "ModelPathReference", named: "RoleModeName" },
  CharacterCreation: { kind: "investigator", type: "CharacterCreationData", id: "Index", portrait: "HeadIconReferenece", model: "RoleModelReference", named: "RoleModelName" },
  PartnerData: { kind: "partner", type: "PartnerData", id: "PartnerId", portrait: "HeadCoverIcon", model: "ModelPathReference", named: "RoleModeName" },
};
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

function readConfig(file) {
  return parseCompatibleEs3(readFileSync(file, "utf8"));
}

function slot(field, key, type) {
  return { field, key: typeof key === "string" && key ? key : null, type: Number.isInteger(type) ? type : null,
    source: null, sourceFile: null, previewFile: null, status: "unconfigured" };
}

function refSlot(row, field) {
  return slot(field, row[field]?.Key, row[field]?.ReferenceType);
}

function pngFile(file) {
  if (!file) return null;
  const fd = openSync(file, "r");
  try {
    const bytes = Buffer.alloc(pngSignature.length);
    return readSync(fd, bytes) === bytes.length && bytes.equals(pngSignature) ? file : null;
  } finally {
    closeSync(fd);
  }
}

export async function characterArt(filename, streamingAssets, roomFilename, portraitKeys = [], modelKeys = [], includeIdle = false) {
  const file = resolve(filename);
  const dir = dirname(file), profile = profiles[basename(dir)];
  if (!profile || basename(dirname(dir)) !== "Game" || !/^\d+\.txt$/.test(basename(file)))
    throw new Error("CHARACTER_ART_PATH_INVALID: expected a Game/Charator, Game/CharacterCreation, or Game/PartnerData record.");
  const document = object(readConfig(file)?.Data);
  const row = object(document?.value);
  const id = row?.[profile.id];
  if (!isRoleType(row?.__type ?? document?.__type, profile.type) || !Number.isInteger(id))
    throw new Error("CHARACTER_ART_RECORD_INVALID: the file does not contain the expected character record.");

  const config = dirname(dirname(dir));
  const game = streamingAssets ? resolve(streamingAssets) : basename(config) === "StreamingAssets" ? config : undefined;
  const roomFile = roomFilename && resolve(roomFilename);
  const roomConfig = roomFile && /\/GameModules\/[^/]+\/Room\/[^/]+\.txt$/.test(roomFile.replaceAll("\\", "/"))
    ? resolve(dirname(roomFile), "../../..") : undefined;
  const projectRoots = new Set([roomConfig, config].filter(root => root && root !== game));
  const originals = game ? shippedConfigs(game) : [];
  const roots = [...new Set([...projectRoots, ...originals])];
  const catalogs = new Map();
  const textures = [];
  const serializedFrames = [];
  const modelConfigs = new Map();

  function externalPreview(registration, asset) {
    if (registration.root === game) return;
    if (!catalogs.has(registration.root))
      catalogs.set(registration.root, previewCatalog([game ?? config, registration.root], readConfig, [1001, 1018, 10002]));
    return catalogs.get(registration.root).find(registration.root, { Key: asset.key, ReferenceType: asset.type })?.image;
  }

  async function locateTexture(asset, queueForGame = true) {
    if (!asset.key || asset.type === null) return asset;
    const entry = await resourceRegistration(roots, asset.type, asset.key);
    if (!entry) return asset;
    asset.source = projectRoots.has(entry.root) ? "project" : "game";
    asset.sourceFile = join(entry.root, "InternalConfigure.txt");
    const direct = entry.root === game ? undefined :
      await resolveEditorTexture(resolve(entry.root, "../../.."), entry.root, asset.type, asset.key);
    asset.previewFile = pngFile(direct?.previewFile ?? externalPreview(entry, asset));
    if (queueForGame && entry.root === game && !asset.previewFile) textures.push(asset);
    return asset;
  }

  function findModelConfig(key) {
    if (!modelConfigs.has(key)) {
      let match;
      for (const root of roots) {
        const dir = join(root, "Game/RoleModel");
        const files = tableFiles(dir);
        const exact = join(dir, key + ".txt");
        const ordered = files.includes(exact) ? [exact, ...files.filter(file => file !== exact)] : files;
        for (const file of ordered) {
          const model = roleModelData(readConfig(file)?.Data);
          if (model?.ModelName !== key) continue;
          match = { root, file, model };
          break;
        }
        if (match) break;
      }
      modelConfigs.set(key, match);
    }
    return modelConfigs.get(key);
  }

  async function modelArt(asset, configurationByName = false) {
    if (!asset.key) return { ...asset, idleFrame: null, previewKind: null };
    asset = { ...asset, idleFrame: null, previewKind: null };
    const prefab = !configurationByName && asset.type === 10002 ? await resourceRegistration(roots, asset.type, asset.key) : undefined;
    if (prefab) {
      asset.source = projectRoots.has(prefab.root) ? "project" : "game";
      asset.sourceFile = join(prefab.root, "InternalConfigure.txt");
      asset.previewFile = pngFile(externalPreview(prefab, asset));
      if (asset.previewFile) asset.previewKind = "prefab-preview";
      // An external prefab can shadow an original resource of the same key.
      if (prefab.root !== game || asset.previewFile) return asset;
    }
    const found = findModelConfig(asset.key);
    if (!found) return asset;
    asset.source = projectRoots.has(found.root) ? "project" : "game";
    asset.sourceFile = found.file;
    const animation = found.model.AnimationList?.find(animation => animation.Key === "idle");
    const firstIdle = animation?.SpriteDatas?.[0];
    const idle = await locateTexture(refSlot(firstIdle ?? {}, "AnimSprite"), false);
    asset.idleFrame = idle.key;
    asset.previewFile = idle.previewFile;
    if (idle.key || firstIdle?.Sprite?._ES3Ref) asset.previewKind = "idle-frame";
    const sprite = sceneSprite(firstIdle?.AnimSprite, firstIdle?.Sprite?._ES3Ref);
    if (game && !idle.previewFile && idle.source !== "project" && (sprite.resourceKey || sprite.spriteRef)) {
      // Extract the frame declared by this model, including older serialized sprite references.
      serializedFrames.push({ key: sprite.resourceKey ?? "", scene: sprite, target: { preview: null }, asset });
    }
    if (includeIdle && Array.isArray(found.model.AnimationList) && asset.key === modelKey(row)) {
      asset.animations = {};
      for (const action of found.model.AnimationList) {
        if (!animationTypes.includes(action.Key) || !action.SpriteDatas?.length) continue;
        const frames = action.Key === "idle" ? [idle] : [];
        for (const frame of action.SpriteDatas.slice(frames.length)) {
          const part = await locateTexture(refSlot(frame, "AnimSprite"), false);
          frames.push(part);
          const scene = sceneSprite(frame.AnimSprite, frame.Sprite?._ES3Ref);
          if (game && !part.previewFile && part.source !== "project" && (scene.resourceKey || scene.spriteRef))
            serializedFrames.push({ key: scene.resourceKey ?? "", scene, target: { preview: null }, asset: part });
        }
        asset.animations[action.Key] = {
          frames, loop: action.IsLoop !== false,
          delays: action.SpriteDatas.map(frame => Math.round(100 * (frame.ShowCount ?? 1) / Math.abs(found.model.AnimSpeed ?? 1))),
        };
      }
    }
    return asset;
  }

  const modelRef = () => refSlot(row, profile.model);
  const modelName = () => slot(profile.named, profile.kind === "npc" ? characterModel(row).name : row[profile.named], null);
  const profileModel = modelName();
  const npc = profile.kind === "npc";
  const model = await modelArt(profileModel.key ? profileModel : modelRef(), npc || !!profileModel.key);
  const modelOptions = [];
  const legacyPortrait = npc ? refSlot(row, profile.portrait).key : null;
  const candidates = new Map();
  async function headIcon(key) {
    if (!candidates.has(key)) candidates.set(key, await locateTexture(slot("IconResference", key, 1001)));
    return candidates.get(key);
  }
  if (npc) {
    for (const key of new Set([modelKey(row), ...modelKeys])) {
      if (!key) continue;
      const found = findModelConfig(key);
      if (!found) continue;
      const art = key === model.key ? model : await modelArt(slot("RoleModeName", key, null), true);
      const portrait = await headIcon(defaultPortrait(found.model));
      const expressions = [];
      for (const head of found.model.HeadIcons ?? []) {
        if (head.Type !== 0 && head.IconResference?.Key)
          expressions.push({ type: head.Type, image: await headIcon(head.IconResference.Key) });
      }
      modelOptions.push({ model: art, portrait, field: rolePortraitField(key), expressions, speaker: found.model.Speaker });
    }
  }
  const portrait = npc ? await headIcon(defaultPortrait(findModelConfig(model.key || "")?.model))
    : await locateTexture(refSlot(row, profile.portrait));
  const portraitOptions = portrait.key ? [portrait] : [];
  for (const key of new Set([...portraitKeys, legacyPortrait, ...modelOptions.map(entry => entry.portrait.key)])) {
    if (!key || key === portrait.key) continue;
    const option = npc ? await headIcon(key) : await locateTexture(slot(portrait.field, key, portrait.type));
    if (option.source) portraitOptions.push(option);
  }
  const roomInstances = [];
  if (roomFile) {
    const room = readConfig(roomFile);
    if (!room) throw new Error("CHARACTER_ART_ROOM_INVALID: the room file is not readable ES3.");
    async function visit(node, path) {
      for (const [index, component] of (node.components ?? []).entries()) {
        if (!isRoleType(component.__type, "MOD_Data_Npc") || component.RoleConfigId !== id ||
            Boolean(component.IsPartner) !== (profile.kind === "partner") || profile.kind === "investigator") continue;
        const serialized = component.Model?._ES3Ref;
        const override = slot("OverrideModelName", component.OverrideModelName, null);
        const prefab = refSlot(component, "ModelRes");
        let art;
        if (serialized && String(serialized) !== "0") art = { ...slot("Model", String(serialized), null), source: "room", sourceFile: roomFile };
        else if (override.key) art = await modelArt(override, true);
        else if (prefab.key) art = await modelArt(prefab);
        else art = await modelArt(profileModel.key ? modelName() : modelRef(), true);
        roomInstances.push({ roleKey: component.Key || component.RoleKey || null, node: node.name ?? null,
          location: `${path}.components[${index}]`, hidden: component.IsHideCreate === true, model: art });
      }
      for (const [index, child] of (node.children ?? []).entries()) await visit(child, `${path}.children[${index}]`);
    }
    const design = object(room.Design)?.value;
    if (design) await visit(design, "Design.value");
  }

  await fillEditorTexturePreviews(game, textures);
  if (game && serializedFrames.length) {
    await fillGamePreviews(game, serializedFrames, [], true);
    for (const { asset, target } of serializedFrames) {
      asset.previewFile = target.preview?.image ?? null;
      if (includeIdle && asset.previewFile && target.geometry) {
        const { restoreIdleSprite } = await import("../.pi/lib/idle-reference.ts");
        asset.previewFile = cachePng(restoreIdleSprite(readFileSync(asset.previewFile), target.geometry));
      }
    }
  }
  if (model.animations?.idle) model.animations.idle.frames[0].previewFile = model.previewFile;
  function finish(asset) {
    asset.status = asset.previewFile ? "available" : asset.source ? "unavailable" : asset.key ? "unresolved" : "unconfigured";
    if (!asset.previewFile && "previewKind" in asset) asset.previewKind = null;
    return asset;
  }
  return { kind: profile.kind, id, name: row.Name ?? object(row.CharacterName)?.InputText ?? "", portrait: finish(portrait),
    ...(npc && { legacyPortrait, modelOptions: modelOptions.map(entry => ({ ...entry, model: finish(entry.model),
      portrait: finish(entry.portrait), expressions: entry.expressions.map(e => ({ ...e, image: finish(e.image) })) })) }),
    portraitOptions: portraitOptions.map(finish), model: finish(model),
    roomInstances: roomInstances.map(entry => ({ ...entry, model: finish(entry.model) })) };
}

if (import.meta.main) {
  const [file, ...args] = process.argv.slice(2);
  function usage() {
    console.error("Usage: node tools/list-character-art.mjs <Game/Charator|Game/CharacterCreation|Game/PartnerData/record.txt> [StreamingAssets] [--room <room.txt>] [--portrait <key>]... [--model <name>]...");
    process.exit(1);
  }
  if (!file) usage();
  const game = args[0] && !args[0].startsWith("--") ? args.shift() : undefined;
  let room;
  const portraitKeys = [], modelKeys = [];
  for (let index = 0; index < args.length; index += 2) {
    const flag = args[index], value = args[index + 1];
    if (!value || value.startsWith("--")) usage();
    if (flag === "--room" && !room) room = value;
    else if (flag === "--model") modelKeys.push(value);
    else if (flag === "--portrait") portraitKeys.push(value);
    else usage();
  }
  console.log(JSON.stringify(await characterArt(file, game, room, portraitKeys, modelKeys), null, 2));
}

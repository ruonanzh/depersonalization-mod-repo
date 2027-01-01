import { readFile } from "node:fs/promises";
import { boundedFile } from "./idle-animation-job.ts";
import { join, posix } from "node:path";
import { applyWrites, type Write } from "./copy-room.ts";
import { es3Document } from "./es3-document.ts";
import { legacyResourceLists } from "./editor-assets.ts";
import { blankResourceRegistry } from "./editor-types.ts";
import { configDir, PROJECT_NAME, projectTree } from "./native-project.ts";
import { object } from "./room-design.ts";

export const registryFile = `${configDir}/InternalConfigure.txt`;
export const modAssetDir = (type: number) => `Resources/Texture/ModAssets/${type}`;

export function readRegistry(previous?: Buffer) {
  const document = es3Document(previous?.toString() ?? blankResourceRegistry(), true);
  const wrapper = object(document.data.ResourceReferenceConfigure);
  const value = object(wrapper?.value);
  if (!wrapper || !value) throw new Error("ASSET_REGISTRY_INVALID: Expected ResourceReferenceConfigure.value.");
  const map = object(value.ResourceMap);
  const useMap = !previous || !!map && Object.keys(map).length > 0;
  return { document, wrapper, value, map: map ?? {}, useMap };
}

export async function optionalBytes(file: string) {
  try { return await readFile(file); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error; }
}

export function addRegistration(registry: ReturnType<typeof readRegistry>, type: number, key: string, more: string[] = []) {
  const { useMap, value, map, document, wrapper } = registry;
  const property = useMap ? String(type) : legacyResourceLists[type];
  const raw = (useMap ? map : value)[property];
  if (raw != null && !Array.isArray(raw)) throw new Error("ASSET_REGISTRY_INVALID: The resource list is not an array.");
  const list = Array.isArray(raw) ? raw : [];
  if (list.some(row => object(row)?.Key === key)) throw new Error("ASSET_EXISTS: The resource key is already registered.");
  const entries = [key, ...more].map(Key => ({ Key, Path: modAssetDir(type) + "/" + Key, Ext: ".png" }));
  if (more.length && list.some(row => more.includes(String(object(row)?.Key)))) throw new Error("ASSET_EXISTS");
  const updated = document.reviseArray(list, [...list, ...entries]);
  const changes = useMap ? { ResourceMap: document.revise(map, { [property]: updated }) } : { [property]: updated };
  const next = document.revise(wrapper, { value: document.revise(value, changes) });
  return { file: `Assets/${entries[0].Path}.png`, bytes: Buffer.from(document.encode(document.revise(document.data, { ResourceReferenceConfigure: next }))) };
}

export async function assetFiles(modRoot: string, targets: string[], signal?: AbortSignal, includeConfig?: (path: string) => boolean) {
  // Check each ancestor, including aliases on case-insensitive volumes.
  const needed = new Set<string>();
  for (const target of [registryFile, ...targets]) {
    for (let p = target.toLowerCase(); p !== "." && !needed.has(p); p = posix.dirname(p)) needed.add(p);
  }
  const prefix = configDir.toLowerCase() + "/";
  const entries = await projectTree(modRoot, signal, path => {
    const name = path.toLowerCase();
    return needed.has(name) || !!(includeConfig && name.startsWith(prefix) && includeConfig(name.slice(prefix.length)));
  });
  return new Set(entries.filter(entry => !entry.directory).map(entry => entry.path));
}

export async function checkImagePaths(modRoot: string, path: string, type: number) {
  await assetFiles(modRoot, [path, "Assets/" + modAssetDir(type)]);
}

export async function checkSceneLibrary(modRoot: string) {
  await checkImagePaths(modRoot, registryFile, 1021);
}

// Each set starts with the background, then cropped sprites in back-to-front order.
type SceneLayer = { key: string; name: string; width: number; height: number; x: number; y: number };

export async function sceneLayouts(modRoot: string) {
  const file = join(modRoot, ".scene-layouts.json");
  const previous = await boundedFile(modRoot, file, 8 * 1024 * 1024);
  const layouts: SceneLayer[][] = previous ? JSON.parse(previous.toString()) : [];
  return { file, previous, layouts };
}

export async function registerSceneLibrary(modRoot: string, keys: string[], frames: Buffer[], signal?: AbortSignal, layers?: SceneLayer[]) {
  await checkSceneLibrary(modRoot);
  const writes: Write[] = [];
  if (layers) {
    const { file, previous, layouts } = await sceneLayouts(modRoot);
    writes.push({file, previous, bytes: Buffer.from(JSON.stringify([...layouts, layers]))});
  }
  await writePictures(join(modRoot, PROJECT_NAME), 1021, keys, frames, writes, signal);
}

export async function writePictures(root: string, type: number, keys: string[], frames: Buffer[], writes: Write[], signal?: AbortSignal) {
  await applyWrites([...(await pictureWrites(root,type,keys,frames)), ...writes],signal);
}

export async function pictureWrites(root:string,type:number | number[],keys:string[],frames:Buffer[]):Promise<Write[]> {
  const file = join(root, registryFile), previous = await optionalBytes(file);
  const types = Array.isArray(type) ? type : keys.map(() => type);
  let bytes = previous;
  for (const t of new Set(types)) {
    const group = keys.filter((_, i) => types[i] === t);
    bytes = addRegistration(readRegistry(bytes), t, group[0], group.slice(1)).bytes;
  }
  const images = frames.map((bytes, i) => ({
    file: join(root, "Assets", modAssetDir(types[i]), keys[i] + ".png"), bytes,
  }));
  return [...images, { file, previous, bytes: bytes! }];
}

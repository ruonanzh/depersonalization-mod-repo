import { createHash, randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
export type Preview = { image: string, source: string, sprite?: string, pathId?: string };

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const folders = new Map([[1001, "Texture/HeadIcon"], [1004, "Texture/Item"], [1006, "Texture/Skill"],
  [1012, "Texture/MeshMapNode"], [1018, "Texture/Charator"], [10002, "Prefabs/RoleModel"], [1021, "Texture/SceneTexture"], [1020, "Texture/MapBg"]]);
const lists = new Map([[1001, "HeadIconResUnitDatas"], [1004, "ItemIconResUnitDaras"],
  [1006, "SkillIconResUnitDatas"], [1012, "MeshMapNodeIconResUnitDatas"], [1018, "RoleModelAnimDatas"], [10002, "RoleModelUnitDatas"], [1021, "SceneTextureDatas"], [1020, "MapBgDatas"]]);

export const previewDirectory = () => join(tmpdir(), "depersonalization-asset-previews");

export function cachePng(png: Uint8Array): string {
  const dir = previewDirectory();
  const image = join(dir, createHash("sha256").update(png).digest("hex") + ".png");
  mkdirSync(dir, { recursive: true });
  if (!existsSync(image)) {
    const tmp = join(dir, randomUUID() + ".tmp");
    try {
      writeFileSync(tmp, png, { flag: "wx" });
      renameSync(tmp, image);
    } catch (error) {
      if (!existsSync(image)) throw error;
    } finally {
      rmSync(tmp, { force: true });
    }
  }
  return image;
}

function previewPng(file: string) {
  if (!existsSync(file)) return;
  if (file.endsWith(".png")) return { image: file, source: file };
  // Battlehub .rtview stores a PNG inside a binary envelope. Copy just the PNG chunks.
  const bytes = readFileSync(file);
  const start = bytes.indexOf(signature);
  if (start < 0) return;
  for (let p = start + signature.length; p + 12 <= bytes.length;) {
    const end = p + 12 + bytes.readUInt32BE(p);
    if (end > bytes.length) return;
    if (bytes.toString("ascii", p + 4, p + 8) === "IEND") {
      const png = bytes.subarray(start, end);
      const image = cachePng(png);
      return { image, source: file };
    }
    p = end;
  }
}

export function previewCatalog(roots: string[], read: (file: string) => Record<string, any> | undefined, types: number[] | "scene" = [1001, 1004, 1006, 1018, 10002]) {
  // Project scenes use the effective registrations. roomSprites checks the selected PNGs.
  const sceneOnly = types === "scene";
  const shipped = new Map<string, string>();
  const registered = new Map<string, string>();
  const effective = new Map<string, string>();
  const resources: { root: string, type: number, key: string, file: string }[] = [];
  for (const root of roots.slice(1)) {
    const owner = dirname(root);
    const reg = join(root, "InternalConfigure.txt");
    const data = existsSync(reg) ? read(reg)?.ResourceReferenceConfigure?.value : undefined;
    const usesResourceMap = Object.keys(data?.ResourceMap ?? {}).length > 0;
    for (const [type, folder] of folders) {
      if (!sceneOnly && !types.includes(type)) continue;
      const directory = join(owner, folder);
      for (const f of !sceneOnly && existsSync(directory) ? readdirSync(directory) : []) {
        if (!f.endsWith(".txt.rtview") && !f.endsWith(".rtprefab.rtview")) continue;
        const key = f.replace(/\.(txt|rtprefab)\.rtview$/, "");
        const id = type + ":" + key;
        if (!shipped.has(id)) {
          const file = join(directory, f);
          shipped.set(id, file);
          resources.push({ root: roots[0], key, type, file });
        }
      }
      const entries = data?.ResourceMap?.[type] ?? data?.[lists.get(type)!] ?? [];
      for (const entry of entries) {
        if (!entry.Key || !entry.Path?.startsWith("Resources/")) continue;
        const file = resolve(owner, entry.Path.slice(10) + (entry.Ext ?? ""));
        if (!file.startsWith(owner + sep)) continue;
        if (!usesResourceMap || data.ResourceMap[type])
          effective.set(type + ":" + entry.Key, file);
        if (sceneOnly || !existsSync(file)) continue;
        const id = root + ":" + type + ":" + entry.Key;
        if (!registered.has(id)) resources.push({ root, type, key: entry.Key, file });
        registered.set(id, file);
      }
    }
  }
  return { resources, effective, find(root: string, ref?: { Key?: string, ReferenceType?: number }) {
    if (!ref?.Key) return;
    const id = ref.ReferenceType + ":" + ref.Key;
    const file = registered.get(root + ":" + id) ?? shipped.get(id);
    if (!file) return;
    const png = previewPng(/\.(png|rtview)$/i.test(file) ? file : file + ".rtview");
    return png && { ...png, source: relative(roots[0], png.source) };
  } };
}

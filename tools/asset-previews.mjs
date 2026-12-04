import { createHash, randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
const folders = new Map([[1001, "Texture/HeadIcon"], [1004, "Texture/Item"], [1006, "Texture/Skill"],
  [1018, "Texture/Charator"], [10002, "Prefabs/RoleModel"]]);
const lists = new Map([[1001, "HeadIconResUnitDatas"], [1004, "ItemIconResUnitDaras"],
  [1006, "SkillIconResUnitDatas"], [1018, "RoleModelAnimDatas"], [10002, "RoleModelUnitDatas"]]);

function previewPng(file) {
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
      const dir = join(tmpdir(), "depersonalization-asset-previews");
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
      return { image, source: file };
    }
    p = end;
  }
}

export function previewCatalog(roots, read) {
  const shipped = new Map();
  const registered = new Map();
  const resources = [];
  for (const root of roots.slice(1)) {
    const owner = dirname(root);
    const reg = join(root, "InternalConfigure.txt");
    const data = existsSync(reg) && read(reg)?.ResourceReferenceConfigure?.value;
    for (const [type, folder] of folders) {
      const directory = join(owner, folder);
      for (const f of existsSync(directory) ? readdirSync(directory) : []) {
        if (!f.endsWith(".txt.rtview") && !f.endsWith(".rtprefab.rtview")) continue;
        const key = f.replace(/\.(txt|rtprefab)\.rtview$/, "");
        const id = type + ":" + key;
        if (!shipped.has(id)) {
          const file = join(directory, f);
          shipped.set(id, file);
          resources.push({ root: roots[0], key, type, file });
        }
      }
      const entries = [...(data?.ResourceMap?.[type] ?? []), ...(data?.[lists.get(type)] ?? [])];
      for (const entry of entries) {
        if (!entry.Key || !entry.Path?.startsWith("Resources/")) continue;
        const file = resolve(owner, entry.Path.slice(10) + (entry.Ext ?? ""));
        if (!file.startsWith(owner + sep) || !existsSync(file)) continue;
        const id = root + ":" + type + ":" + entry.Key;
        if (!registered.has(id)) resources.push({ root, type, key: entry.Key, file });
        registered.set(id, file);
      }
    }
  }
  return { resources, find(root, ref) {
    if (!ref?.Key) return;
    const id = ref.ReferenceType + ":" + ref.Key;
    const file = registered.get(root + ":" + id) ?? shipped.get(id);
    if (!file) return;
    const png = previewPng(/\.(png|rtview)$/i.test(file) ? file : file + ".rtview");
    return png && { ...png, source: relative(roots[0], png.source) };
  } };
}

// Prefer packaged editor previews. Optionally use a Python with UnityPy for
// built-in sprites (set DEPERSONALIZATION_PREVIEW_PYTHON to select the interpreter).
export function fillGamePreviews(assets, missing) {
  if (!missing.length) return;
  const source = join(dirname(assets), "resources.assets");
  if (!existsSync(source)) return;
  const configured = process.env.DEPERSONALIZATION_PREVIEW_PYTHON;
  const python = configured || (process.platform === "win32" ? "py" : "python3");
  const args = !configured && process.platform === "win32" ? ["-3"] : [];
  const script = fileURLToPath(new URL("./read-game-sprites.py", import.meta.url));
  const result = spawnSync(python, [...args, script, source], {
    input: JSON.stringify([...new Set(missing.map(m => m.key))]), encoding: "utf8",
    env: { ...process.env, PYTHONIOENCODING: "utf-8" }, windowsHide: true, timeout: 45000,
  });
  if (result.status !== 0) return "Game sprite lookup unavailable. Select a Python with UnityPy using DEPERSONALIZATION_PREVIEW_PYTHON.";
  const images = JSON.parse(result.stdout);
  for (const { key, target } of missing) if (Object.hasOwn(images, key)) target.preview = images[key];
}

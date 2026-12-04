// Search installed originals by room name, interaction name, object name or sprite key.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, dirname, join, relative } from "node:path";
import { parseEs3 } from "../.pi/lib/es3.ts";

const [query, ...extra] = process.argv.slice(2);
if (!query?.trim() || extra.length) throw new Error("Usage: node tools/find-room-content.mjs <keyword>");
const settingsFile = ".gamer-agent.local.json";
if (!existsSync(settingsFile)) throw new Error("GAME_DIRECTORY_NOT_FOUND: Run setup-workspace.");
const settings = JSON.parse(readFileSync(settingsFile, "utf8"));
if (!settings.managedDir) throw new Error("GAME_DIRECTORY_NOT_FOUND: Run setup-workspace.");
const assets = join(dirname(settings.managedDir), "StreamingAssets");
if (!existsSync(join(assets, "GameModules"))) throw new Error("GAME_DIRECTORY_NOT_FOUND: Run setup-workspace.");
const keyword = query.trim().toLowerCase();
const matches = (...values) => values.some(value => typeof value === "string" && value.toLowerCase().includes(keyword));
const roots = [assets];
for (const project of ["DLCUGCProject/MDJX", "ExtraUGCProject/3098816861", "ExtraUGCProject/3149119351"]) {
  roots.push(join(assets, project, "Project_Depersonal/Assets/Resources/Config"));
}
let count = 0;
const skipped = [];
function emit(file, row) {
  count++;
  if (count <= 100) console.log(JSON.stringify({ file: relative(assets, file), ...row }));
}

// Unity local TRS, applied from the immediate parent up to the root.
function positionInRoot(local, ancestors) {
  if (!local) return undefined;
  let { x, y, z } = local;
  for (let i = ancestors.length - 1; i >= 1; i--) {
    const t = ancestors[i];
    if (!t?.localPosition || !t.localRotation || !t.localScale) return undefined;
    x *= t.localScale.x;
    y *= t.localScale.y;
    z *= t.localScale.z;
    const q = t.localRotation;
    const dx = 2 * (q.y * z - q.z * y);
    const dy = 2 * (q.z * x - q.x * z);
    const dz = 2 * (q.x * y - q.y * x);
    x += q.w * dx + q.y * dz - q.z * dy + t.localPosition.x;
    y += q.w * dy + q.z * dx - q.x * dz + t.localPosition.y;
    z += q.w * dz + q.x * dy - q.y * dx + t.localPosition.z;
  }
  return ancestors.length ? { x, y, z } : { x: 0, y: 0, z: 0 };
}

function inspect(file, template) {
  const data = parseEs3(readFileSync(file, "utf8"));
  if (!data) { skipped.push(relative(assets, file)); return; }
  const config = template ? data.Data?.value : data.Room?.value;
  if (!template && !config?.__type?.startsWith("ExploreRoomConfig,")) return;
  const name = template ? config?.TemplateName : config.RoomKey;
  const label = template ? config?.SceneTemName?.InputText : config.Localization_RoomName?.InputText;
  const branches = config?.ArtBranchConfig?.map(b => b.BranchSceneKey);
  if (matches(basename(file, ".txt"), name, label, ...(branches ?? []))) {
    emit(file, { kind: template ? "template" : "room", name, label, templates: branches });
  }
  function visit(node, path, enabled, ancestors) {
    if (!node) return;
    const location = [...path, node.name];
    const components = node.components ?? [];
    const active = enabled && node.active !== false;
    const transform = components.find(c => c.__type?.split(",")[0] === "Transform");
    const localPosition = transform?.localPosition;
    const sprite = components.find(c => c.Config?.SpriteTexture)?.Config.SpriteTexture;
    const renderer = components.find(c => c.__type?.includes("SpriteRenderer"));
    const event = components.find(c => c.__type?.startsWith("MOD_Data_"));
    if (matches(node.name, sprite?.Key, event?.Key, event?.NodeName?.InputText)) {
      emit(file, { kind: renderer || sprite ? "art" : event ? "interaction" : "object",
        path: location, objectRef: node._ES3Ref, active, localPosition, positionInRoot: positionInRoot(localPosition, ancestors),
        rendererEnabled: renderer?.enabled, sprite, spriteRef: renderer?.sprite?._ES3Ref, key: event?.Key });
    }
    const parents = [...ancestors, transform];
    for (const child of node.children ?? []) visit(child, location, active, parents);
  }
  for (const key of template ? ["SceneTemplate"] : ["Design", "Art"]) visit(data[key]?.value, [key], true, []);
}

for (const root of roots) {
  const modules = join(root, "GameModules");
  for (const module of existsSync(modules) ? readdirSync(modules, { withFileTypes: true }) : []) {
    if (!module.isDirectory()) continue;
    const rooms = join(modules, module.name, "Room");
    if (!existsSync(rooms)) continue;
    for (const f of readdirSync(rooms)) if (/^.+\.txt$/.test(f)) inspect(join(rooms, f), false);
  }
  const templates = join(root, "Game", "SceneTemplate");
  if (existsSync(templates)) for (const f of readdirSync(templates)) {
    if (/^.+[._]txt$/.test(f)) inspect(join(templates, f), true);
  }
}
console.log(JSON.stringify({ source: assets, matches: count, shown: Math.min(count, 100), unreadable: skipped }));

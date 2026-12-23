import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { isGameType } from "../.pi/lib/editor-types.ts";
import { basename, dirname, join, relative, resolve } from "node:path";
import { buildInConfigs } from "./shipped-configs.ts";
import { candidateIndex } from "../.pi/lib/candidate-index.ts";
import { editorSource } from "../.pi/lib/editor-source.ts";

const [filename, streamingAssets, ...extra] = process.argv.slice(2);
const file = filename && resolve(filename);
if (!file || !file.endsWith(".txt") || basename(dirname(file)) !== "Career" || basename(dirname(dirname(file))) !== "Game") {
  console.error("Usage: node tools/list-career-fields.mjs <Game/Career/record.txt> [StreamingAssets] [item-id ...]");
  process.exit(1);
}

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { careerDefinitions } = await import("../.pi/lib/apply-career-fields.ts");
const { readAssetConfig } = await import("../.pi/lib/editor-assets.ts");
const { readEs3Int32 } = await import("../.pi/lib/es3.ts");
const { itemEffectiveId } = await import("../.pi/lib/item-id.ts");
const { recordPath, tableRecordPaths } = await import("../.pi/lib/native-data.ts");
hooks.deregister();

const data = careerDefinitions(await readFile(file, "utf8"));
const config = dirname(dirname(dirname(file)));
const game = streamingAssets && resolve(streamingAssets);
const builtIn = game ? buildInConfigs(game) : [];
const roots = builtIn.includes(config) ? builtIn : [config, ...builtIn];
const itemIds = new Set(data.baseItems ?? []);
for (const arg of extra) {
  const id = readEs3Int32(arg);
  if (!id.ok) throw new Error(`CAREER_ITEM_ID_INVALID: ${arg}.`);
  itemIds.add(id.value);
}
const items = new Map();
for (const root of roots) {
  const remaining = new Set([...itemIds].filter(id => !items.has(id)));
  if (!remaining.size) break;
  const seen = new Set();
  async function add(candidate) {
    if (!candidate || seen.has(candidate)) return;
    seen.add(candidate);
    const entry = (await readAssetConfig(candidate))?.Data;
    const item = entry?.value;
    if (!item || !isGameType(item.__type ?? entry.__type, "MOD.ItemData")) return;
    const id = itemEffectiveId(item);
    if (remaining.delete(id)) items.set(id, { id, name: item.ItemName?.InputText ?? "",
      source: builtIn.includes(root) ? "game" : "project",
      ...editorSource(root, builtIn.includes(root) ? game : undefined, relative(root, candidate)) });
  }
  for (const id of remaining) await add(recordPath(root, "Item", String(id)));
  if (remaining.size) for (const candidate of tableRecordPaths(root, "Item")) {
    await add(candidate);
    if (!remaining.size) break;
  }
}

const skillNames = new Map();
if (!game) for (const id of itemIds) {
  if (items.has(id)) continue;
  const hit = candidateIndex().lookup("Item", id);
  if (hit) items.set(id, { id, name: hit.row.name ?? "", source: "game", ...hit.catalog.origin(hit.row.file) });
}
for (const root of game ? [config, game] : [config]) {
  const global = await readAssetConfig(join(root, "Game/MOD_GlobalData.txt"));
  for (const skill of global?.GlobalData?.value?.Skills ?? [])
    if (!skillNames.has(skill.Id)) skillNames.set(skill.Id, skill.Name?.InputText ?? "");
}
if (!game) for (const {key, name} of candidateIndex().base.records("GlobalSkills"))
  if (!skillNames.has(key)) skillNames.set(key, name ?? "");
const skills = ids => ids?.map(id => ({ id, name: skillNames.get(id) ?? "" }));
console.log(JSON.stringify({ ...data,
  itemOptions: [...itemIds].map(id => items.get(id) ?? { id, name: "", source: null }),
  skillMinimums: skills(data.skillIdsAtLeast), careerSpecialities: skills(data.skillIdsAtMost),
}, null, 2));

import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, join, relative, resolve } from "node:path";
import { buildInConfigs } from "./shipped-configs.ts";
import { candidateIndex } from "../.pi/lib/candidate-index.ts";
import { editorSource } from "../.pi/lib/editor-source.ts";

const [filename, flag, game, ...extra] = process.argv.slice(2);
const file = filename && resolve(filename);
const table = file && basename(dirname(file));
if (!file || !/\.txt$/.test(file) || !["Trait", "Buff"].includes(table) || basename(dirname(dirname(file))) !== "Game" ||
    (flag !== undefined && (flag !== "--game" || !game)) || extra.length) {
  console.error("Usage: node tools/list-trait-fields.mjs <Game/Trait/...txt or Game/Buff/...txt> [--game <StreamingAssets>]");
  process.exit(1);
}
const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { traitDefinitions } = await import("../.pi/lib/apply-trait-fields.ts");
const { readAssetConfig } = await import("../.pi/lib/editor-assets.ts");
const { tableRecordPaths } = await import("../.pi/lib/native-data.ts");
const { visitRecords } = await import("../.pi/lib/native-references.ts");
hooks.deregister();

const config = dirname(dirname(dirname(file)));
const { id, record, fields } = traitDefinitions(await readFile(file, "utf8"), table === "Trait" ? "trait" : "buff");
const array = value => Array.isArray(value) ? value : [];
const rows = values => array(values).filter(Boolean);
const intList = value => array(value).filter(Number.isInteger);
const shortType = entry => typeof entry?.__type === "string" ? entry.__type.split(",")[0] : undefined;
const labels = entries => rows(entries).map(entry => shortType(entry)).filter(Boolean);
const displayName = value => value?.Localization_Name?.InputText ?? value?.CharacterName?.InputText ?? value?.Name?.InputText ?? "";

function eventReferences(data) {
  const result = [];
  visitRecords(data, "", (row, path) => {
    if (!Number.isInteger(row.BuffId) || row.BuffId <= 0) return;
    const kind = /(?:Checks|CheckList)\[/.test(path) ? "condition" : "event";
    result.push({ id: row.BuffId, kind, path: `${path}.BuffId`, type: shortType(row) });
  });
  return result;
}

if (table === "Trait") {
  const detailLinks = intList(record.BuffsLink);
  const references = eventReferences(record);
  const statuses = [];
  const builtIn = game ? buildInConfigs(resolve(game)) : [];
  const roots = builtIn.includes(config) ? builtIn : [config, ...builtIn];
  for (const id of new Set([...detailLinks, ...references.map(ref => ref.id)])) {
    const path = `Game/Buff/${id}.txt`;
    let status;
    for (const root of roots) {
      const row = (await readAssetConfig(join(root, path)))?.Data?.value;
      if (!row) continue;
      status = { id, name: displayName(row), source: builtIn.includes(root) ? "game" : "project",
        ...editorSource(root, builtIn.includes(root) ? game : undefined, path) };
      break;
    }
    if (!status && !game) {
      const hit = candidateIndex().filename("Buff", String(id));
      if (hit) status = { id, name: hit.row.name ?? "", source: "game", ...hit.catalog.origin(hit.row.file) };
    }
    statuses.push(status ?? { id, name: "", source: null });
  }
  const lifecycle = ["CreateEvent", "WakeEvent", "SleepyEvent"].flatMap(key => {
    const event = record[key];
    if (!event) return [];
    return [{ field: key, description: event.Localization_Functin?.InputText, inherent: labels(event.Inherent),
      triggers: rows(event.Triggers).map(row => ({ trigger: row.TriggerType, actions: labels(row.Options) })) }];
  });
  console.log(JSON.stringify({ id, fields, detailLinks, eventReferences: references, statuses, lifecycle, traitType: record.Type, triggerLimit: record.TriggerLimit }, null, 2));
} else {
  const users = [];
  for (const sourceTable of ["Trait", "Charator", "BattleSkill", "MonsterBattleSkill", "Magic", "Item", "Buff"]) {
    for (const entry of tableRecordPaths(config, sourceTable)) {
      const data = (await readAssetConfig(entry))?.Data?.value;
      if (!data) continue;
      const use = { table: sourceTable, id: data.Id ?? data.CharacterId ?? data.ItemId, name: displayName(data),
        file: relative(config, entry).replaceAll("\\", "/") };
      for (const [path, kind, values] of [[".BuffsLink", "detail", array(data.BuffsLink)],
        [".Bufflist.Ids", "initial", array(data.Bufflist?.Ids)]])
        values.forEach((value, index) => { if (value === id) users.push({ ...use, kind, path: `${path}[${index}]` }); });
      for (const reference of eventReferences(data)) if (reference.id === id)
        users.push({ ...use, kind: reference.kind, path: reference.path, type: reference.type });
    }
  }
  const effects = rows(record.Events).map(event => ({ trigger: event.EBuffTrigger, conditions: labels(event.Checks),
    actions: rows(event.Funcs).map(row => ({ type: shortType(row), percent: row.Percent })) }));
  console.log(JSON.stringify({ id, fields, overlayType: record.OverlayType, maxLayer: record.MaxLayer, effects, users }, null, 2));
}

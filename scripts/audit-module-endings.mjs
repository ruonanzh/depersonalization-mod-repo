// node scripts/audit-module-endings.mjs <GameModules directory> [--details]
// Read-only corpus experiment. Paths describe serialized branches, not walkable routes.
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { parseEs3, roomDesignErrors } from "../.pi/lib/room-design.ts";

const [directory, flag] = process.argv.slice(2);
if (!directory || (flag && flag !== "--details") || process.argv.length > 4) {
  throw new Error("Usage: node scripts/audit-module-endings.mjs <GameModules directory> [--details]");
}
const root = resolve(directory);
const modules = new Map();
const issues = [];
const typeOf = (value) => typeof value?.__type === "string" ? value.__type.split(",")[0] : undefined;
const clearType = "GamePlayEvent.ModuleClearOption";
const worldKey = (value) => value.UseCustomWorldKey ? value.CustomWorldKey : value.WorldKey;
const counts = () => ({
  files: 0, parsed: 0, rooms: 0, interactions: 0, rawClearMarkers: 0,
  direct: 0, nested: 0, outsideInteraction: 0, roomReferenceErrors: 0,
  checksWithCandidateSource: 0, checksWithoutCandidateSource: 0,
});
function increment(map, key) {
  map[key] = (map[key] ?? 0) + 1;
}

function inspectFile(data, file, group) {
  function visit(value, path, interaction, node, enclosingEvents) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((child, i) => visit(child, path + "[" + i + "]", interaction, node, enclosingEvents));
      return;
    }
    if (Array.isArray(value.components)) node = value.name;
    const type = typeOf(value);
    if (type?.startsWith("GamePlayEvent.")) increment(group.eventTypes, type);
    if (type === clearType) {
      const branch = interaction ? path.slice(interaction.path.length) : path;
      let placement = "outsideInteraction";
      if (interaction) placement = /^\.Opts\[\d+\]$/.test(branch) ? "direct" : "nested";
      group.counts[placement]++;
      group.endings.push({ file, node, path, branch, placement, enclosingEvents, interaction: interaction?.path,
        key: value.EndingKey, title: value.Localization_Name?.InputText, mode: value.ClearMode });
    }
    if (type === "GamePlayEvent.Record.SaveRecordOption" && value.RecordType === 1 && worldKey(value)) {
      group.sources.push({ kind: "world", key: worldKey(value), operation: value.Result, value: value.Value, file, node, path });
    }
    if (type === "GamePlayEvent.Drop.AddItemOption") {
      const ids = value.Ids?.length ? value.Ids : [value.Id];
      for (const key of ids.filter((id) => id != null)) {
        group.sources.push({ kind: "item", key, file, node, path });
      }
    }
    // A serialized tag carries a Config and a Tag. Other containers (battle
    // callbacks, text events, module forms) are still traversed independently.
    let tag;
    if ("Tag" in value && value.Config && typeof value.Config === "object") {
      const cfg = value.Config;
      const checks = cfg.TagChecks ?? [];
      tag = { file, path: path + ".Config", node, title: value.TipTitle, type: typeOf(cfg),
        closeEnter: cfg.IsCloseEnter, checks, needItems: cfg.NeedItems, clue: cfg.ClueKey,
        task: cfg.TaskChainCheck, actionCost: cfg.ActionCostLimit, lookups: [] };
      for (const check of checks) {
        increment(group.checkTypes, typeOf(check) ?? "(untyped)");
        if (typeOf(check) === "RecordCheck" && check.Type === 1 && worldKey(check)) {
          tag.lookups.push({ kind: "world", key: worldKey(check) });
        }
      }
      for (const key of cfg.NeedItems?.Ids ?? []) tag.lookups.push({ kind: "item", key });
      group.interactions.push(tag);
      group.counts.interactions++;
    }
    const events = type?.startsWith("GamePlayEvent.") ? [...enclosingEvents, { type, path }] : enclosingEvents;
    for (const [key, child] of Object.entries(value)) {
      visit(child, path + "." + key, key === "Config" && tag ? tag : interaction, node, events);
    }
  }
  visit(data, "$", undefined, undefined, []);
}

const files = readdirSync(root, { recursive: true }).filter((file) =>
  file.endsWith(".txt") && !basename(file).startsWith("Localization_"),
).sort();
if (!files.length) throw new Error("No module data files found in " + root);
for (const relative of files) {
  const parts = relative.split(sep);
  const name = parts.length === 1 ? "(shared)" : parts[0];
  if (!modules.has(name)) modules.set(name, {
    counts: counts(), interactions: [], endings: [], sources: [], eventTypes: {}, checkTypes: {},
  });
  const group = modules.get(name);
  const file = parts.join("/");
  const room = parts[1] === "Room";
  group.counts.files++;
  if (room) group.counts.rooms++;
  const text = readFileSync(join(root, relative), "utf8");
  const markers = [...text.matchAll(/"__type"\s*:\s*"GamePlayEvent\.ModuleClearOption,Assembly-CSharp"/g)].length;
  group.counts.rawClearMarkers += markers;
  const data = parseEs3(text);
  if (!data) {
    issues.push({ file, error: "Unreadable ES3", markers });
    continue;
  }
  group.counts.parsed++;
  if (room) {
    const errors = data.Design?.value ? roomDesignErrors(data.Design.value) : ["Missing Design.value"];
    group.counts.roomReferenceErrors += errors.length;
    for (const error of errors) issues.push({ file, error });
  }
  const before = group.endings.length;
  inspectFile(data, file, group);
  if (group.endings.length - before !== markers) issues.push({ file, error: "Clear marker count mismatch" });
}

const totals = counts();
for (const group of modules.values()) {
  // Links identify candidate producers, including branches and other rooms.
  // Keep operations and locations so a reader can check the value and order.
  const byKey = new Map();
  group.sources.forEach(({ kind, key }, index) => {
    const lookup = JSON.stringify([kind, key]);
    if (!byKey.has(lookup)) byKey.set(lookup, []);
    byKey.get(lookup).push(index);
  });
  for (const tag of group.interactions) {
    for (const lookup of tag.lookups) {
      const candidates = byKey.get(JSON.stringify([lookup.kind, lookup.key])) ?? [];
      if (flag) lookup.candidateSourceIndices = candidates;
      if (candidates.length) group.counts.checksWithCandidateSource++;
      else group.counts.checksWithoutCandidateSource++;
    }
  }
  for (const key of Object.keys(totals)) totals[key] += group.counts[key];
}
const byModule = Object.fromEntries([...modules].map(([name, group]) => [name, flag ? group : group.counts]));
console.log(JSON.stringify({ scope: "Serialized branches and candidate sources; gameplay reachability untested", totals, byModule, issues }, null, 2));
if (issues.length) process.exitCode = 1;

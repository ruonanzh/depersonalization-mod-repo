// node tools/audit-module-endings.mjs <GameModules directory> [--details]
// Read-only corpus experiment. Paths describe serialized branches, not walkable routes.
import { readdirSync, readFileSync } from "node:fs";
import { basename, join, resolve, sep } from "node:path";
import { es3ReadMode, parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { referenceRangeErrors, roomReferenceErrors } from "../.pi/lib/room-design.ts";
import { collectSources, linkItemEffects, loadItemCatalog, worldLookup } from "./module-audit-sources.ts";
import { describeWorldGate, indexAction, indexOwner, indexTag, interactionIndex } from "./module-audit-interactions.mjs";

const [directory, flag] = process.argv.slice(2);
if (!directory || (flag && flag !== "--details") || process.argv.length > 4) {
  throw new Error("Usage: node tools/audit-module-endings.mjs <GameModules directory> [--details]");
}
const root = resolve(directory);
const modules = new Map();
const issues = [];
const otherTagCheckTypes = {};
const typeOf = (value) => typeof value?.__type === "string" ? value.__type.split(",")[0] : undefined;
const clearType = "GamePlayEvent.ModuleClearOption";
const counts = () => ({
  files: 0, parsed: 0, rooms: 0, interactions: 0, rawClearMarkers: 0,
  direct: 0, nested: 0, outsideInteraction: 0, roomReferenceErrors: 0,
  checksWithCandidateSource: 0, checksWithoutCandidateSource: 0,
  checksPassingWhenAbsent: 0, unknownWorldChecks: 0, otherTagChecks: 0,
});
function increment(map, key) {
  map[key] = (map[key] ?? 0) + 1;
}

function inspectFile(data, file, group) {
  const index = group.interactionIndex;
  const room = data.Room?.value?.RoomKey;
  if (basename(file) === "ModuleForm.txt") {
    for (const clue of data.ModuleRecord?.value?.ChaptClueConfigs ?? []) index.clues.add(clue.ClueKey);
  }
  function visit(value, path, interaction, node, enclosingEvents, owner) {
    if (!value || typeof value !== "object") return;
    if (Array.isArray(value)) {
      value.forEach((child, i) => visit(child, path + "[" + i + "]", interaction, node, enclosingEvents, owner));
      return;
    }
    if (Array.isArray(value.components)) node = value.name;
    const type = typeOf(value);
    const location = { file, room, node, path };
    if (room && path.startsWith("$.Design.value.") && /\.components\[\d+\]$/.test(path)) {
      owner = indexOwner(index, value, type, location);
    }
    indexAction(index, value, type, location, owner, interaction, enclosingEvents);
    if (type?.startsWith("GamePlayEvent.")) increment(group.eventTypes, type);
    if (type === clearType) {
      const branch = interaction ? path.slice(interaction.path.length) : path;
      let placement = "outsideInteraction";
      if (interaction) placement = /^\.Opts\[\d+\]$/.test(branch) ? "direct" : "nested";
      group.counts[placement]++;
      group.endings.push({ file, node, path, branch, placement, enclosingEvents, interaction: interaction?.path,
        key: value.EndingKey, title: value.Localization_Name?.InputText, mode: value.ClearMode });
    }
    collectSources(group, value, type, { file, node, path });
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
        if (typeOf(check) === "RecordCheck" && check.Type === 1) tag.lookups.push(worldLookup(check));
        else {
          group.counts.otherTagChecks++;
          const label = typeOf(check) === "RecordCheck" ? "RecordCheck.Type=" + (check.Type ?? 0) : typeOf(check);
          increment(otherTagCheckTypes, label ?? "(untyped)");
        }
      }
      for (const key of cfg.NeedItems?.Ids ?? []) tag.lookups.push({ kind: "item", key });
      group.interactions.push(tag);
      indexTag(index, owner, tag, cfg);
      group.counts.interactions++;
    }
    const events = type?.startsWith("GamePlayEvent.") ? [...enclosingEvents, { type, path }] : enclosingEvents;
    for (const [key, child] of Object.entries(value)) {
      visit(child, path + "." + key, key === "Config" && tag ? tag : interaction, node, events, owner);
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
    shopAccess: new Map(), shopOffers: [], npcHoldings: [], merchants: [], interactionIndex: interactionIndex(),
  });
  const group = modules.get(name);
  const file = parts.join("/");
  const room = parts[1] === "Room";
  group.counts.files++;
  if (room) group.counts.rooms++;
  const text = readFileSync(join(root, relative), "utf8");
  // Count declarations independently of object traversal, including duplicate keys.
  // Curly quotes in modern strings are dialogue, not ES3 delimiters.
  const legacy = text.includes(clearType) && /[“”]/.test(text) && es3ReadMode(text) === false;
  const raw = legacy ? text.replace(/[“”]/g, '"') : text;
  const markers = [...raw.matchAll(/"__type"\s*:\s*"GamePlayEvent\.ModuleClearOption,\s*(?:Assembly-CSharp|Project\.Scripts\.Runtime)"/g)].length;
  group.counts.rawClearMarkers += markers;
  let stringError;
  const data = parseCompatibleEs3(text, message => { stringError = message; });
  if (!data) {
    issues.push({ file, error: stringError ?? "Unreadable ES3", markers });
    continue;
  }
  group.counts.parsed++;
  if (room) {
    const errors = roomReferenceErrors(data);
    group.counts.roomReferenceErrors += errors.length;
    for (const error of errors) issues.push({ file, error });
  } else if (parts[1] === "BigMap") {
    for (const error of referenceRangeErrors(data, ["BigMap"])) issues.push({ file, error });
  }
  const before = group.endings.length;
  inspectFile(data, file, group);
  const parsed = group.endings.length - before;
  if (parsed !== markers) issues.push({ file, error: `Ending action count mismatch. Found ${markers} type markers and ${parsed} parsed actions. Check the __type values and ES3 structure in this file.` });
}

const totals = counts();
const { effects, tradableItems, catalog } = loadItemCatalog(root, issues);
const unresolved = [];
for (const [module, group] of modules) {
  linkItemEffects(group, effects, tradableItems);
  delete group.merchants;
  delete group.shopAccess;
  delete group.shopOffers;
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
      if (lookup.kind === "world" && (!lookup.key || !lookup.comparison)) {
        lookup.resolution = "unknownWorldCheck";
        group.counts.unknownWorldChecks++;
      } else if (lookup.acceptsMissing) {
        lookup.resolution = "passesWhenAbsent";
        group.counts.checksPassingWhenAbsent++;
      } else if (candidates.length) {
        lookup.resolution = "candidateSource";
        group.counts.checksWithCandidateSource++;
      } else {
        lookup.resolution = "noCandidateSource";
        group.counts.checksWithoutCandidateSource++;
        if (lookup.kind === "world") lookup.interaction = describeWorldGate(group.interactionIndex, tag, lookup);
        if (lookup.kind === "item") lookup.npcHoldings = group.npcHoldings.filter((entry) => entry.key === lookup.key);
      }
      if (lookup.resolution === "noCandidateSource" || lookup.resolution === "unknownWorldCheck") {
        unresolved.push({ module, file: tag.file, node: tag.node, path: tag.path, ...lookup });
      }
    }
  }
  delete group.npcHoldings;
  delete group.interactionIndex;
  for (const key of Object.keys(totals)) totals[key] += group.counts[key];
}
const byModule = Object.fromEntries([...modules].map(([name, group]) => [name, flag ? group : group.counts]));
console.log(JSON.stringify({ scope: "NeedItems and top-level world RecordChecks on serialized tags; candidate sources only",
  itemCatalog: catalog, totals, unresolved, otherTagCheckTypes, byModule, issues }, null, 2));
if (issues.length) process.exitCode = 1;

import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import { parseEs3 } from "../.pi/lib/es3.ts";
import { defaultHead, modelKey } from "../.pi/lib/role-model.ts";
import { previewCatalog } from "./asset-previews.ts";
import { fillGamePreviews } from "./game-sprites.ts";
import { candidateSheet } from "./candidate-sheet.ts";
import { shippedConfigs, tableFiles } from "./shipped-configs.ts";
import { collectSources } from "./module-audit-sources.ts";
import type { Preview } from "./asset-previews.ts";
import { AssetRank, assetKeywords, assetPageSize, filterRankedAssets, rankAssetMatch } from "../.pi/lib/asset-search.ts";

type ItemUse = { key: number, kind?: string, via?: string, node?: string, path: string };

export async function findCharacterItem(
  assets: string, kind: "character" | "item", terms: string[], page = 1, table?: Map<string, string>,
) {
  const character = kind === "character";
  const roots = shippedConfigs(assets);
  const fromAssets = file => relative(assets, file);
  const unreadable: string[] = [];
  function read(file: string): Record<string, any> | undefined {
    let result;
    try { result = parseEs3(readFileSync(file, "utf8")); } catch { /* Report unreadable originals below. */ }
    if (!result) unreadable.push(fromAssets(file));
    return result;
  }
  const keywords = assetKeywords(terms, table);
  const catalog = previewCatalog(roots, read);
  const entries = new Map();
  function record(root, id) {
    return entries.get(root + ":" + id) ?? entries.get(assets + ":" + id);
  }
  for (const root of roots) {
    for (const file of tableFiles(join(root, "Game", character ? "Charator" : "Item"))) {
      const row = read(file)?.Data?.value;
      if (!row) continue;
      const id = character ? row.CharacterId : row.ItemId;
      const name = (character ? row.CharacterName : row.ItemName)?.InputText;
      const description = (character ? row.CharacterDes : row.ItemDes)?.InputText;
      const ref = character ? row.ModelPathReference : row.IconPathReference;
      const key = character ? modelKey(row) : ref?.Key || row.IconPath?.split("/").pop();
      const rank = rankAssetMatch(keywords, { id, name, key });
      rank.add(keywords, { description }, 0.4);
      entries.set(root + ":" + id, { root, file: fromAssets(file), id, name, description, rank,
        ref, key, legacyIconPath: row.IconPath,
        itemType: row.ItemType, effect: row.ItemEffectDes?.InputText, places: [] });
    }
  }

  function visitNodes(node, fn) {
    if (!node) return;
    for (const c of node.components ?? []) if (c.__type?.split(",")[0] === "MOD_Data_Npc") fn(node, c);
    for (const child of node.children ?? []) visitNodes(child, fn);
  }
  function findNpc(root, file, room, node, npc) {
    const index = file + ":" + npc.RoleKey;
    let entry = record(root, npc.RoleConfigId) ?? entries.get(index);
    const match = entry?.rank ?? new AssetRank();
    const rank = match.add(keywords, { object: node.name, roleKey: npc.RoleKey,
      overrideName: npc.Localization_OverrideName?.InputText, modelKey: npc.ModelRes?.Key, overrideModel: npc.OverrideModelName });
    if (!entry) {
      if (!rank) return;
      entry = { root, id: npc.RoleConfigId, name: npc.RoleKey, rank: match, places: [] };
      entries.set(index, entry);
    }
    entry.places.push({ root, file, room, object: node.name, roleKey: npc.RoleKey,
      overrideName: npc.OverrideModelName || undefined, modelKey: npc.ModelRes?.Key || undefined,
      serializedModel: npc.Model?._ES3Ref, rank });
  }

  const itemCandidates = new Set([...entries.values()].filter(e => e.rank.score).map(e => e.id));
  function itemUses(root, file, data) {
    const group = { sources: [] as ItemUse[], npcHoldings: [] as ItemUse[], shopOffers: [] as ItemUse[], merchants: [], shopAccess: new Map() };
    function note(id, via, at) {
      const entry = record(root, id);
      if (entry && itemCandidates.has(id)) entry.places.push({ via, file, ...at });
    }
    function visit(o, path, node) {
      if (!o || typeof o !== "object") return;
      if (Array.isArray(o)) { o.forEach((v, i) => visit(v, path + "[" + i + "]", node)); return; }
      if (o.components) node = o.name;
      const type = o.__type?.split(",")[0];
      if (type) collectSources(group, o, type, { file, path, node });
      if (type === "GamePlayEvent.Drop.DeleteItemOption") {
        for (const id of o.IdList ?? []) note(id, "deleteItem", { node, path });
      }
      for (const id of o.NeedItems?.Ids ?? []) note(id, "required", { node, path: path + ".NeedItems" });
      for (const [key, v] of Object.entries(o)) visit(v, path + "." + key, node);
    }
    visit(data, "$", undefined);
    for (const e of group.sources) if (e.kind === "item") note(e.key, e.via, { node: e.node, path: e.path });
    for (const e of group.npcHoldings) note(e.key, e.via, { node: e.node, path: e.path });
    for (const e of group.shopOffers) note(e.key, "shopStock", { node: e.node, path: e.path });
  }
  if (character || itemCandidates.size) for (const root of roots) {
    const modules = join(root, "GameModules");
    if (!existsSync(modules)) continue;
    for (const dir of readdirSync(modules, { withFileTypes: true })) {
      if (!dir.isDirectory()) continue;
      const module = join(modules, dir.name);
      const files = tableFiles(join(module, "Room"));
      const form = join(module, "ModuleForm.txt");
      if (!character && existsSync(form)) files.push(form);
      for (const file of files) {
        const data = read(file);
        if (!data) continue;
        const source = fromAssets(file);
        if (character) visitNodes(data.Design?.value, (n, c) => findNpc(root, source, data.Room?.value?.RoomKey, n, c));
        else itemUses(root, source, data);
      }
    }
  }
  const models = new Map();
  function model(root, key) {
    if (!key) return;
    if (!models.has(root)) {
      const index = new Map();
      for (const file of tableFiles(join(root, "Game/RoleModel"))) {
        const data = read(file)?.Data?.value;
        if (data?.ModelName) index.set(data.ModelName, { file: fromAssets(file), portrait: defaultHead(data)?.IconResference,
          idle: data.AnimationList?.find(anim => anim.Key === "idle")?.SpriteDatas?.[0]?.AnimSprite });
      }
      models.set(root, index);
    }
    return models.get(root).get(key) ?? (root !== assets ? model(assets, key) : undefined);
  }
  function appearance(root, key) {
    if (!key) return;
    const config = model(root, key);
    // Prefer this model's own idle frame when a custom configuration supplies one.
    const image = catalog.find(root, config?.idle) ?? catalog.find(root, { ReferenceType: 10002, Key: key });
    return { key, config: config?.file, idleFrame: config?.idle?.Key, preview: image ?? null };
  }

  const rankedEntries = [...entries.values()].filter(e => e.rank.score).sort((a, b) =>
    AssetRank.compare(a.rank, b.rank) || a.id - b.id || (a.file ?? a.root).localeCompare(b.file ?? b.root));
  const { kept: ordered, filteredCount } = filterRankedAssets(rankedEntries);
  const from = (page - 1) * assetPageSize;
  const end = from + assetPageSize;
  const candidates = ordered.slice(from, end).map(e => {
    const result = { id: e.id, name: e.name, ...e.rank.result(), description: e.description?.slice(0, 180), definition: e.file };
    if (character) {
      const matchingPlaces = e.places.filter(p => p.rank);
      const places = (matchingPlaces.length ? matchingPlaces : e.places)
        .sort((a, b) => b.rank - a.rank).slice(0, 4).map(({ root, rank, ...p }) => ({
          ...p, model: appearance(root, p.overrideName || p.modelKey || (p.serializedModel ? null : e.key)) }));
      const portrait = model(e.root, e.key)?.portrait;
      return { ...result, model: appearance(e.root, e.key), portraitKey: portrait?.Key,
        portraitPreview: catalog.find(e.root, portrait), appearances: e.places.length, places };
    }
    const legacyType = e.legacyIconPath?.includes("/Item/") ? 1004 :
      e.legacyIconPath?.includes("/BattleSkill/") ? 1006 : undefined;
    const icon = e.ref?.Key ? e.ref : { ReferenceType: legacyType, Key: e.key };
    return { ...result, itemType: e.itemType, effect: e.effect, icon, legacyIconPath: e.legacyIconPath, preview: catalog.find(e.root, icon) ?? null,
      usageMatches: e.places.length, places: e.places.slice(0, 5) };
  });
  const resourceType = character ? 10002 : 1004;
  const rankedResources = catalog.resources.filter(r => r.type === resourceType)
    .map(r => ({ r, rank: rankAssetMatch(keywords, { key: r.key }) }))
    .filter(({ rank }) => rank.score)
    .sort((a, b) => AssetRank.compare(a.rank, b.rank) || a.r.key.localeCompare(b.r.key) || a.r.file.localeCompare(b.r.file));
  const { kept: resources, filteredCount: resourceFilteredCount } = filterRankedAssets(rankedResources);
  const assetMatches = resources.slice(from, end).map(({ r, rank }) => ({ key: r.key, ...rank.result(), source: fromAssets(r.file),
    preview: catalog.find(r.root, { Key: r.key, ReferenceType: r.type }) ?? null }));
  const missing: {key: string, target: {preview: Preview | null}}[] = [];
  for (const candidate of candidates) {
    if ("model" in candidate) {
      for (const target of [candidate.model, ...candidate.places.map(p => p.model)]) {
        if (target?.idleFrame && !target.preview) missing.push({ key: target.idleFrame, target });
      }
    } else if (!candidate.preview && candidate.icon.Key) {
      missing.push({ key: candidate.icon.Key, target: candidate });
    }
  }
  await fillGamePreviews(assets, missing, unreadable);
  return { source: assets, kind, page, shown: candidates.length, resourceShown: assetMatches.length,
    total: ordered.length, filteredCount, resourceFilteredCount,
    hasMore: end < ordered.length || end < resources.length, definitionMatches: ordered.length, candidates,
    resourceMatches: resources.length, assetMatches, unreadable, ...await candidateSheet(candidates, assetMatches, kind) };
}

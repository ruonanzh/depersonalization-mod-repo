import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseEs3 } from "../.pi/lib/room-design.ts";

export const worldKey = (v) => v.UseCustomWorldKey && v.CustomWorldKey ? v.CustomWorldKey : v.WorldKey;
const stateNames = ["exists", "absent", "equal", "notEqual", "greater", "atLeast", "less", "atMost"];

// RecordCheck.IsReach tests absence before the numeric comparison. For
// comparisons other than notEqual, a missing key can stand for zero only
// when UseNoExitCheck is enabled.
export function worldLookup(check) {
  const state = check.State ?? 0;
  const value = check.Value ?? 0;
  const name = Number.isInteger(state) ? stateNames[state] : undefined;
  const zeroMatches = [false, false, value === 0, false, 0 > value, 0 >= value, 0 < value, 0 <= value];
  const acceptsMissing = state === 1 || state === 3 || (check.UseNoExitCheck === true && zeroMatches[state] === true);
  return { kind: "world", key: worldKey(check), state, comparison: name, value, acceptsMissing };
}

function itemSources(group, ids, source) {
  for (const key of ids ?? []) {
    if (Number.isInteger(key) && key > 0) group.sources.push({ kind: "item", key, ...source });
  }
}

export function collectSources(group, value, type, location) {
  if (type === "GamePlayEvent.Record.SaveRecordOption" && value.RecordType === 1) {
    const selected = worldKey(value);
    if (selected) group.sources.push({ kind: "world", key: selected, operation: value.Result, value: value.Value, ...location });
    // Run calls SaveRecord(WorldKey) before selecting a non-empty custom key.
    if (value.WorldKey && value.WorldKey !== selected) {
      group.sources.push({ kind: "world", key: value.WorldKey, ...location });
    }
  }
  const grant = type === "GamePlayEvent.Drop.AddItemOption";
  if (grant || type === "GamePlayEvent.ModuleGamePlay.RuleModuleIntegrationOption") {
    const ids = grant ? (value.Ids?.length ? value.Ids : [value.Id]) : value.ItemIds;
    const target = value.Target_Role;
    if (target === null || target?.IsHero) {
      itemSources(group, ids, { via: grant ? "grant" : "integrationReward", ...location });
    } else if (target?.TargetNpcKey && !target.IsUseTriggerElement && !target.TargetNodeKey) {
      for (const key of ids ?? []) group.npcHoldings.push({ key, npc: target.TargetNpcKey, via: "npcGrant", ...location });
    }
  }
  if (type === "MOD_Data_Npc" && value.RoleKey) {
    for (const key of value.Items ?? []) group.npcHoldings.push({ key, npc: value.RoleKey, via: "npcInventory", ...location });
  }
  if (type === "GamePlayTag.StorageConfig") {
    for (const branch of ["DefaultStorage", "SuccessStorage"]) {
      if (branch === "SuccessStorage" && !value.CheckSkill && !value.CheckAttr) continue;
      itemSources(group, value[branch]?.Items, { via: "storage", ...location, path: location.path + "." + branch + ".Items" });
    }
  }
  const donor = value.Self_Role;
  if (type === "GamePlayEvent.Drop.RoleGiveItemOption" && value.Target_Role?.IsHero && donor && !donor.IsHero &&
      (donor.TargetNpcKey || donor.TargetNodeKey || donor.IsUseTriggerElement)) {
    itemSources(group, value.ItemList?.Ids, { via: "transfer", requiresDonorHoldingItem: true, donor: value.Self_Role, ...location });
  }
  const shopKey = type === "GamePlayEvent.EnterShopOption" ? value.OpenKey : value.IsUseKeyShop && value.ShoppingKey;
  if (shopKey) {
    if (!group.shopAccess.has(shopKey)) group.shopAccess.set(shopKey, []);
    group.shopAccess.get(shopKey).push(location);
  }
  if (type === "ModuleConfig") {
    for (const [i, shop] of (value.Shop ?? []).entries()) {
      for (const [j, entry] of (shop.ShopItemData ?? []).entries()) {
        group.shopOffers.push({ key: entry.ItemId, shop: shop.ShopKey, price: entry.Price, stock: entry.Count,
          ...location, path: location.path + ".Shop[" + i + "].ShopItemData[" + j + "]" });
      }
    }
  }
}

// Only follow an item's use effects after locating a source of the input
// item in this module. A global definition alone cannot supply an item.
export function loadItemEffects(root, issues) {
  const dir = join(root, "..", "Game", "Item");
  const effects = new Map();
  let files;
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".txt")).sort();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { effects, catalog: { directory: dir, available: false, files: 0, parsed: 0 } };
  }
  let parsed = 0;
  for (const name of files) {
    const file = "../Game/Item/" + name;
    const item = parseEs3(readFileSync(join(dir, name), "utf8"))?.Data?.value;
    if (!Number.isInteger(item?.ItemId)) {
      issues.push({ file, error: "Unreadable item definition" });
      continue;
    }
    parsed++;
    const outputs = [];
    for (const [i, cfg] of (item.ConfigData ?? []).entries()) {
      if (cfg.TargetSelect !== 1) continue; // Self: the hero can receive the item when using it.
      const configured = cfg.ConfigResultFuncs;
      const container = configured ? "ConfigResultFuncs" : "ResultFuncs";
      const branches = configured ? ["SuccessOpts", "FailOpts"] : Object.keys(cfg.ResultFuncs ?? {});
      if (configured?.IgnoreGreatResult) branches.push("GreatSuccessOpts", "GreatFailOpts");
      for (const branch of branches) {
        for (const [j, action] of (cfg[container][branch] ?? []).entries()) {
          if (action?.__type?.split(",")[0] !== "MOD.Item_AddItemOption" || action.IsRemove ||
              (action.IsRandom && !(action.RandomCount > 0))) continue;
          for (const key of action.Items ?? []) {
            if (!Number.isInteger(key) || key <= 0) continue;
            outputs.push({ kind: "item", key, via: "itemUse", inputItem: item.ItemId, file,
              skill: cfg.ExploreSkill, resultBranch: branch, random: !!action.IsRandom,
              path: "$.Data.value.ConfigData[" + i + "]." + container + "." + branch + "[" + j + "]" });
          }
        }
      }
    }
    if (outputs.length) effects.set(item.ItemId, outputs);
  }
  return { effects, catalog: { directory: dir, available: true, files: files.length, parsed } };
}

export function linkItemEffects(group, effects) {
  for (const offer of group.shopOffers) {
    if (offer.stock > 0 && group.shopAccess.has(offer.shop)) {
      itemSources(group, [offer.key], { ...offer, via: "shop", entrances: group.shopAccess.get(offer.shop) });
    }
  }
  const visited = new Set();
  // Newly discovered outputs join the queue. Each input is expanded once,
  // so effects that create one another cannot bootstrap a source or loop.
  for (const [index, source] of group.sources.entries()) {
    if (source.kind !== "item" || visited.has(source.key)) continue;
    visited.add(source.key);
    for (const output of effects.get(source.key) ?? []) {
      group.sources.push({ ...output, inputSourceIndex: index });
    }
  }
}

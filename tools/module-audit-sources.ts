import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";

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

const canTrade = (state) => state === 0 || state === -1; // Normal or Trust

// Follow only sequential actions and dialogue callbacks. An action in an
// arbitrary nested success/failure branch is not evidence for this route.
function dialogueRelationChange(ops, path, seller) {
  let change;
  for (const [i, op] of (ops ?? []).entries()) {
    const type = op?.__type?.split(",")[0];
    const action = path + "[" + i + "]";
    if (type === "GamePlayEvent.NPC.SetRoleRelationStateOption") {
      const target = op.Target_Role;
      if (target && !target.IsHero && (target.IsUseTriggerElement || (!target.TargetNodeKey && target.TargetNpcKey === seller))) {
        change = { path: action, state: op.TargetState ?? 0 };
      }
    } else if (type === "GamePlayEvent.TimeLine.NpcEachDialogOption") {
      for (const [j, line] of (op.Dialogs ?? []).entries()) {
        const result = dialogueRelationChange(line.Opts, action + ".Dialogs[" + j + "].Opts", seller);
        if (result === null) return null;
        if (result) change = { dialogue: line.Data?.Localization_DesKey?.InputText, ...result };
      }
    } else if (type !== "GamePlayEvent.NPC.RolePerformaceDataOption") {
      // This branch could move the actor or redirect the interaction.
      return null;
    }
  }
  return change;
}

function inventoryTrade(npc, location) {
  const config = npc.Relation;
  const relations = config?.RecordData?.Relations ?? [];
  const activeIndex = (id) => {
    const index = relations.findIndex((entry) => entry?.Id === id);
    return relations[index]?.State === 1 ? index : -1;
  };
  const trade = activeIndex(4);
  const events = npc.EventData?.RelationEvent;
  const overrides = events?.CommonSkillOverrideNodes ?? [];
  // BaseRelation.Enter invokes a common override instead of TradeRelation.Trigger.
  if (trade < 0 || config.IsUseKeyShop || overrides.some((o) => o?.RelationId === 4)) return;
  const start = config.OriginState ?? 0;
  const steps: { action: string, via?: string, path?: string, relationPath?: string, state?: number }[] = [];
  if (!canTrade(start)) {
    const appease = activeIndex(3);
    if (![2, 3].includes(start) || appease < 0 || config.RelationPool === null) return;
    const override = overrides.findIndex((o) => o?.RelationId === 3);
    const relationPath = location.path + ".Relation.RecordData.Relations[" + appease + "]";
    let nextState = 0;
    if (override >= 0) {
      const path = location.path + ".EventData.RelationEvent.CommonSkillOverrideNodes[" + override + "].Opts";
      const change = dialogueRelationChange(overrides[override].Opts, path, npc.RoleKey);
      if (!canTrade(change?.state)) return;
      nextState = change.state;
      steps.push({ action: "appease", via: "override", relationPath, ...change });
    } else {
      // For the ordinary skill, a successful check restores Normal. Leave
      // custom skill results for inspection rather than assuming their effects.
      if (events?.SkillOverrideNodes?.some((o) => o?.RelationId === 3)) return;
      steps.push({ action: "appease", via: "successfulCheck", relationPath, state: nextState });
    }
    if (events?.RelationTransitions?.some((t) =>
      t.FromStates?.includes(start) && t.ToStates?.includes(nextState) && t.Funcs?.length)) return;
  }
  steps.push({ action: "trade", path: location.path + ".Relation.RecordData.Relations[" + trade + "]" });
  return { ...location, seller: npc.RoleKey, initialState: start, multiplier: config.ShopMul ?? 1, steps };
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
    const merchant = inventoryTrade(value, location);
    if (merchant) group.merchants.push(merchant);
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
export function loadItemCatalog(root, issues) {
  const dir = join(root, "..", "Game", "Item");
  const effects = new Map();
  const tradableItems = new Map();
  let files;
  try {
    files = readdirSync(dir).filter((f) => f.endsWith(".txt")).sort();
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    return { effects, tradableItems, catalog: { directory: dir, available: false, files: 0, parsed: 0 } };
  }
  let parsed = 0;
  for (const name of files) {
    const file = "../Game/Item/" + name;
    let stringError;
    const parsedFile = parseCompatibleEs3(readFileSync(join(dir, name), "utf8"), message => { stringError = message; });
    const item = (parsedFile?.Data as { value?: { ItemId: number, ItemAttrValue?: number[], [key: string]: any } } | undefined)?.value;
    if (!item || !Number.isInteger(item.ItemId)) {
      issues.push({ file, error: stringError ?? "Unreadable item definition" });
      continue;
    }
    parsed++;
    // UIShopPanel.CreatShopBuyData excludes StoryProp, Mythical and CannotSell.
    if (!(item.ItemAttrValue ?? []).some((attr) => [2, 3, 6].includes(attr))) {
      tradableItems.set(item.ItemId, { file, price: item.Price ?? 0 });
    }
    const outputs: { kind: string, key: number, via: string, inputItem: number, file: string, skill: unknown, resultBranch: string, random: boolean, path: string }[] = [];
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
  return { effects, tradableItems, catalog: { directory: dir, available: true, files: files.length, parsed } };
}

export function linkItemEffects(group, effects, tradableItems) {
  for (const merchant of group.merchants) {
    const seen = new Set();
    for (const stock of group.npcHoldings) {
      if (stock.npc !== merchant.seller) continue;
      // An initial inventory belongs to this NPC definition. Explicit grants
      // target a module-local NPC key and must have run before the purchase.
      if (stock.via === "npcInventory" && (stock.file !== merchant.file || stock.path !== merchant.path)) continue;
      const item = tradableItems.get(stock.key);
      const identity = JSON.stringify([stock.key, stock.file, stock.path]);
      if (!item || seen.has(identity)) continue;
      seen.add(identity);
      group.sources.push({ kind: "item", key: stock.key, via: "npcInventoryTrade", ...merchant, stock,
        itemFile: item.file, basePrice: item.price * merchant.multiplier,
        requires: ["sellerAccessible", "sellerCanAct", "itemInSellerBag", "heroCanPay"] });
    }
  }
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

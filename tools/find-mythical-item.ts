import { AssetRank, assetKeywords } from "../.pi/lib/asset-search.ts";
import { combatRows, finishCombat } from "./combat-search.ts";

function triggerSummary(event: Record<string, any> | undefined) {
  if (!event) return;
  const operations: string[] = [];
  for (const op of Array.isArray(event.Opts) ? event.Opts : []) {
    if (typeof op?.__type === "string") operations.push(op.__type.split(",")[0].split(".").pop());
  }
  return { timing: event.TriggerTiming, operations: [...new Set(operations)] };
}

export async function findMythicalItem(assets: string, terms: string[], table?: Map<string, string>) {
  const unreadable: string[] = [];
  const keywords = assetKeywords(terms, table);
  const items = combatRows(assets, "Item", unreadable);
  const records = combatRows(assets, "MythicalItem", unreadable).flatMap(({ root, source, sourceType, data }) => {
    const index = data.Index, itemId = data.ItemId;
    if (!Number.isInteger(index)) {
      unreadable.push(source);
      return [];
    }
    // ItemId 0 is unassigned. A local override takes precedence over a base game item.
    const sameId = Number.isInteger(itemId) && itemId > 0 ? items.filter(i => i.data.ItemId === itemId) : [];
    const local = sameId.filter(i => i.root === root);
    const options = local.length ? local : sameId.filter(i => i.sourceType === "base_game");
    const item = options.length === 1 && options[0].data.MythicalId === index ? options[0] : undefined;
    const linkedItem = item && { name: item.data.ItemName?.InputText, source: item.source, sourceType: item.sourceType };
    const name = data.Localization_Name?.InputText, description = data.Localization_Des?.InputText;
    const effect = data.Localization_Effct?.InputText, trigger = triggerSummary(data.TriggerEven);
    const icon = data.IconReference, projectionIcon = data.ProjectionIconReference;
    const rank = new AssetRank();
    rank.add(keywords, { name, icon: icon?.Key, projectionIcon: projectionIcon?.Key });
    rank.add(keywords.filter(term => term === String(index)), { index });
    if (Number.isInteger(itemId) && itemId > 0)
      rank.add(keywords.filter(term => term === String(itemId)), { itemId }, 0.85);
    rank.add(keywords, { linkedItem: linkedItem?.name }, 0.8);
    rank.add(keywords, { description, effect, trigger: trigger?.operations.join(" ") }, 0.4);
    return rank.score ? [{ rank, table: "MythicalItem", source, sourceType, index, itemId, name, description, effect,
      linkedItem, icon, projectionIcon, trigger }] : [];
  });
  return finishCombat(assets, "mythicalItem", terms, table, records, [1005], unreadable);
}

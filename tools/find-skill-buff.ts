import { assetKeywords, rankAssetMatch } from "../.pi/lib/asset-search.ts";
import { combatRows, finishCombat } from "./combat-search.ts";

type Row = Record<string, any>;
type Reference = { ReferenceType: number, Key: string };
export const skillTables = ["BattleSkill", "MonsterBattleSkill", "ExploreInitiativeSkill", "RelationSkill"];
const iconFields = ["BattleSkillIconReference", "MonsterSkillIconReference", "CustomSkillElementIconReference",
  "Sprite", "RelationSprite"];

function reference(value: any): Reference | undefined {
  if (Number.isInteger(value?.ReferenceType) && value.ReferenceType > 0 && typeof value.Key === "string" && value.Key)
    return { ReferenceType: value.ReferenceType, Key: value.Key };
}

export function links(data: Row) {
  const buffs = new Set<number>(), common = new Set<number>(), names = new Set<string>();
  const effects = new Map<string, Reference>();
  function visit(o: Row) {
    const ref = reference(o);
    if (ref && ref.ReferenceType === 10001) effects.set(ref.Key, ref);
    if (o.UseCommonEffect && Number.isInteger(o.CommonEffectId)) common.add(o.CommonEffectId);
    if (typeof o.EffectName === "string" && o.EffectName) names.add(o.EffectName);
    for (const [key, value] of Object.entries(o)) {
      if (key === "FullConfigData" || key === "PresetData") continue;
      if (key === "BuffId" && Number.isInteger(value) && value > 0) buffs.add(value);
      if ((key === "BuffIds" || key === "BuffsLink") && Array.isArray(value))
        for (const id of value) if (Number.isInteger(id) && id > 0) buffs.add(id);
      if (value && typeof value === "object") visit(value);
    }
  }
  visit(data);
  return { buffIds: [...buffs], commonEffectIds: [...common], effects: [...effects.values()], effectNames: [...names] };
}

function attributeSummary(rows: Row[]) {
  if (!Array.isArray(rows)) return [];
  const attributes: { group: string, type: number, value?: string | number, ratio?: number }[] = [];
  for (const row of rows) {
    for (const [group, modifiers] of Object.entries(row ?? {})) {
      if (!/^Role(Attr|ExAttr|Skill|SystemAttr)s?$/.test(group)) continue;
      for (const mod of Array.isArray(modifiers) ? modifiers : [modifiers]) {
        if (!Number.isInteger(mod?.Type) || mod.Type <= 0) continue;
        attributes.push({ group, type: mod.Type, ...(mod.IsRatio ? { ratio: mod.Ratio } : { value: mod.Value }) });
        if (attributes.length === 8) return attributes;
      }
    }
  }
  return attributes;
}

function text(value: any) {
  return typeof value === "string" ? value : value?.InputText;
}

export async function findSkillBuff(assets: string, kind: "skill" | "buff", terms: string[], table?: Map<string, string>) {
  const keywords = assetKeywords(terms, table);
  const unreadable: string[] = [];
  const buff = kind === "buff";
  const records = (buff ? ["Buff"] : skillTables).flatMap(sheet =>
    combatRows(assets, sheet, unreadable).flatMap(({ source, sourceType, data: d }) => {
      if (!Number.isInteger(d.Id)) {
        unreadable.push(source);
        return [];
      }
      const preset = buff && d.UseSimplifiedConfig ? d.PresetData : undefined;
      const basic = preset?.BasicConfig;
      const events = preset?.EffectConfig?.EventConfig?.EventQuickConfigs ?? d.Events ?? [];
      const attrs = preset?.EffectConfig?.AttrConfig?.Arrts ?? d.Arrts ?? [];
      const name = text(d.Name) || basic?.BuffName;
      const description = text(d.Description ?? d.Des) || basic?.BuffDesc;
      const effect = text(d.EffectDesc), comment = text(d.Comment);
      const icon = reference(d.IconPathReference);
      const icons = iconFields.flatMap(field => {
        const ref = reference(d[field]);
        return ref ? [{ field, reference: ref }] : [];
      });
      const linked = links({ ...d, quickEvents: preset?.EffectConfig?.EventConfig?.EventQuickConfigs });
      const rank = rankAssetMatch(keywords, { id: d.Id, name });
      for (const ref of [icon, ...icons.map(i => i.reference)]) rank.add(keywords, { key: ref?.Key });
      for (const ref of linked.effects) rank.add(keywords, { effectKey: ref.Key }, 0.8);
      for (const value of linked.effectNames) rank.add(keywords, { effectName: value }, 0.8);
      const presetFx = basic?.VisualConfig?.UseFxPrefabFileName;
      rank.add(keywords, { presetFx, iconName: basic?.BuffIconName }, 0.8);
      // Search numeric settings by field name and value without treating bare IDs as settings.
      for (const field of buff ? ["BuffType", "BuffEffectType", "OverlayType", "Duration", "MaxLayer"]
        : ["SkillType", "ActionType"]) {
        const value = d[field] ?? basic?.[field];
        if (value != null) rank.add(keywords.filter(term => /[a-z]/i.test(term)), { [field]: field + " " + value }, 0.6);
      }
      rank.add(keywords, { description, effect, comment }, 0.4);
      if (!rank.score) return [];
      const fields = buff ? {
        icon, presetFx, simplified: !!d.UseSimplifiedConfig, buffType: d.BuffType ?? basic?.BuffType,
        buffEffectType: d.BuffEffectType ?? basic?.BuffEffectType, overlayType: d.OverlayType ?? basic?.OverlayType,
        duration: d.Duration ?? basic?.Duration, layerCount: d.LayerCount ?? basic?.LayerCountValue,
        maxLayer: d.MaxLayer ?? basic?.MaxLayer,
        triggers: Array.isArray(events) ? [...new Set(events.map(e => e?.EBuffTrigger).filter(Number.isInteger))] : [],
        attributes: attributeSummary(attrs),
      } : { icons, skillType: d.SkillType, actionType: d.ActionType };
      return [{ rank, table: sheet, source, sourceType, id: d.Id, name, description, effect, comment, ...fields, ...linked }];
    }));
  return finishCombat(assets, kind, terms, table, records, buff ? [1007] : [1006, 1010], unreadable);
}

import { assetKeywords, AssetRank } from "../.pi/lib/asset-search.ts";
import { combatRows, finishCombat } from "./combat-search.ts";

type Ref = { ReferenceType: number, Key: string };

export function effectParts(common: boolean, entries: Record<string, any>[] | undefined) {
  const refs = new Map<string, Ref>(), paths = new Set<string>(), actions = new Set<string>();
  const frames = new Set<string>(), linked = new Set<string>();
  const add = (values: Set<string>, value: unknown) => {
    if (typeof value === "string" && value) values.add(value);
  };
  const resource = (ref: Ref | undefined, type: number, path: unknown) => {
    if (ref?.ReferenceType === type && typeof ref.Key === "string" && ref.Key)
      refs.set(ref.Key, { ReferenceType: type, Key: ref.Key });
    else add(paths, path);
  };
  for (const part of entries ?? []) {
    if (common) {
      if (part?.UseFrameEffect) {
        add(linked, part.EffectName);
        add(actions, part.EffectAnimName);
      } else resource(part?.FxPathReference, 10001, part?.FxPath);
      if (part?.PointUseFrameEffect) {
        add(linked, part.PointEffectName);
        add(actions, part.PointEffectAnimName);
      } else resource(part?.PointFxPathReference, 10001, part?.PlayCenterPointFxPath);
      add(actions, part?.SpriteAnimName);
      add(actions, part?.AnimtorName);
    } else {
      add(actions, part?.AnimName);
      if (!Array.isArray(part?.ExtraAnims)) continue;
      for (const frame of part.ExtraAnims) {
        resource(frame?.AnimSprite, 1023, frame?.ResLoadPath);
        add(frames, frame?.SpriteName);
      }
    }
  }
  return { refs, paths, actions, frames, linked };
}

export async function findEffect(assets: string, terms: string[], table?: Map<string, string>) {
  const keywords = assetKeywords(terms, table);
  const unreadable: string[] = [];
  const records = ["CommonBattleEffectShow", "ExtraAnim"].flatMap(name =>
    combatRows(assets, name, unreadable).flatMap(({ data, source, sourceType }) => {
      const common = name === "CommonBattleEffectShow";
      const title = common ? data.Key : data.EffectName;
      const entries = common ? data.EffectShow?.EffectShows : data.AnimationList;
      if (typeof title !== "string" || !title || (common && !Number.isInteger(data.Id)) ||
          (entries != null && !Array.isArray(entries))) {
        unreadable.push(source);
        return [];
      }
      const rank = new AssetRank();
      rank.add(keywords, common ? { id: data.Id, name: title } : { effectName: title });
      rank.add(keywords, { comment: data.Comment }, 0.4);
      const {refs, paths, actions, frames, linked} = effectParts(common, entries);
      // Rank all frames, but return a short sample with matching entries first.
      function sample(values: Iterable<string>, field: string) {
        return Array.from(values, value => ({ value, score: rank.add(keywords, { [field]: value }, 0.75) }))
          .sort((a, b) => b.score - a.score).slice(0, 5).map(row => row.value);
      }
      const result = {
        rank, table: name, source, sourceType, name: title,
        ...(common ? { id: data.Id, duration: data.EffectShow?.Duration, comment: data.Comment,
          frameEffects: sample(linked, "frameEffect") }
          : { effectName: title, defaultAction: data.DefaultPlayAnim, spriteNames: sample(frames, "spriteName") }),
        actions: sample(actions, "action"), paths: sample(paths, "path"),
        references: sample(refs.keys(), "resourceKey").map(key => refs.get(key)!),
      };
      return rank.score ? [result] : [];
    }));
  return finishCombat(assets, "effect", terms, table, records, [10001, 1023], unreadable);
}

import { indexProject } from "./mod-files.ts";
import { sceneReferences } from "./es3-objects.ts";
import { hiddenStoryFields } from "./story-event-text.ts";

function animationUses(data: Record<string, any>) {
  const { isCopy } = sceneReferences(data);
  const uses: { name: string; title?: string; clip?: string; duration?: number; loop?: boolean }[] = [];
  function walk(o: any, path: string, title?: string) {
    if (!o || typeof o !== "object" || isCopy(o)) return;
    if (Array.isArray(o)) {
      o.forEach((part, i) => walk(part, path + "[" + i + "]", title));
      return;
    }
    const type = o.__type?.split?.(",")[0];
    if (type === "RTECustomAnimConfig" && o.ConfigName) {
      uses.push({ name: o.ConfigName, title, clip: o.PlayAnimName });
    } else if (type === "GamePlayEvent.TimeLine.DeletFXOption" && !o.IsClear && o.EffectName) {
      uses.push({ name: o.EffectName, title: "移除特效" });
    } else {
      // A separate centre effect replaces the normal target effect. Both
      // branches can retain stale names when switched back to a prefab.
      const centre = !o.IsSelf && o.PlayCenterPoint;
      const point = centre && o.UseSameFx === false;
      const name = point ? o.PointEffectName : o.EffectName;
      if (name && (point ? o.PointUseFrameEffect : o.UseFrameEffect))
        uses.push({
          name, title: o.PerformanceNodeKey || (centre ? "目标中心" : title),
          clip: point ? o.PointEffectAnimName : o.EffectAnimName || o.FrameAnimName,
          duration: o.Duration ?? o.Duartion, loop: o.IsLoop,
        });
    }
    if (Array.isArray(o.components)) {
      const pos = o.components.find(c => c?.localPosition)?.localPosition;
      title = o.name?.replace?.(/^Custom_FrameAnim(\(Clone\))*$/, "") || "场景物件";
      if (Number.isFinite(pos?.x) && Number.isFinite(pos?.y))
        title += `（相对位置 ${Number(pos.x.toFixed(2))}，${Number(pos.y.toFixed(2))}）`;
    }
    const hidden = hiddenStoryFields(o, path);
    for (const key in o) {
      if (typeof o[key] !== "object" || hidden?.includes(key)) continue;
      if (key === "Options" && (o.NOptions || type === "GamePlayEvent.OptionsToCommandLine")) continue;
      if (key === "EffectShow" && o.UseCommonEffect) continue;
      walk(o[key], path ? path + "." + key : key, title);
    }
  }
  walk(data, "");
  return uses;
}

// Only the ExtraAnim editor needs reverse links. Collect them while the
// candidate index already has each ES3 document open.
export async function animationCandidates(modRoot: string) {
  const links = new Map<string, ReturnType<typeof animationUses>>();
  const { rows, unreadable } = await indexProject(modRoot, undefined, (file, data) => {
    if (!/\/(Game|GameModules)\//.test(file) || file.includes("/Game/ExtraAnim/")) return;
    const uses = animationUses(data);
    if (uses.length) links.set(file, uses);
  });
  for (const row of rows)
    if (row.table !== "clue" && links.has(row.file)) Object.assign(row, { extraUses: links.get(row.file) });
  return { rows, unreadable };
}

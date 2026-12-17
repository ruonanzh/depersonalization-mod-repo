// MOD.AI.EActionPreferType and EActionPreferBuffType, interpreted in
// BattleBaseAI.GetPreferTarget and GetPreferTargets.
const simple = ["无偏好", "当前生命值最高", "当前生命值最低", "距离最近", "距离最远"];
const buffs = ["持有该状态", "持有该状态", "优先未持有者，其次层数最少", "层数最多"];

export function targetPreference(raw: unknown): string {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return "未配置";
  const { Type, Ids, BuffId, BuffType } = raw as Record<string, unknown>;
  if (Type == null) return "未配置";
  if (typeof Type !== "number" || !Number.isInteger(Type)) return "未知偏好";
  if (simple[Type]) return simple[Type];
  if (Type === 5 || Type === 6) {
    const label = Type === 5 ? "持有任一道具" : "指定角色";
    const ids = Array.isArray(Ids) ? Ids.filter(Number.isInteger) : [];
    return label + " · " + (ids.length ? "ID " + ids.join("、") : "未指定 ID");
  }
  if (Type === 7) {
    if (!Number.isInteger(BuffId) || BuffId === 0) return "指定状态 · 未指定 ID";
    const filter = typeof BuffType === "number" && Number.isInteger(BuffType)
      ? buffs[BuffType] ?? "未知筛选 " + BuffType
      : "未配置筛选";
    return "状态 ID " + BuffId + " · " + filter;
  }
  return "未知偏好 " + Type;
}

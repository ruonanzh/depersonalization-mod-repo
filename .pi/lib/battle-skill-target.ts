import { readFileSync } from "node:fs";
import { officialFile } from "./game-config-files.ts";
import { join } from "node:path";
import { buildInConfigs } from "../../tools/shipped-configs.ts";
import { object } from "./room-design.ts";
import { parseCompatibleEs3 } from "./es3.ts";
import { candidateIndex } from "./candidate-index.ts";
import { skillTable, type Skill } from "./character-battle-skills.ts";

// ETargetSelect and the branches that call BattleBaseAI.GetPreferTarget.
const labels = ["", "自身", "敌方单体", "敌方全体", "敌方随机", "我方全体", "我方随机",
  "我方单体", "敌我单体", "敌我随机", "敌我全体", "固定目标", "除自身外的友方", "除自身外的敌我单体"];
const single = new Set([2, 7, 8, 12, 13]);
type Target = {targetLabel: string; preferenceApplicable: boolean | undefined};

function read(file?: string) {
  if (!file) return;
  try { return object(object(parseCompatibleEs3(readFileSync(file, "utf8"))?.Data)?.value); }
  catch { return; }
}

function buffName(id: number, project: string, game?: string) {
  for (const root of [project, ...(game ? buildInConfigs(game) : [])]) {
    const row = read(officialFile(join(root, "Game", "Buff", id + ".txt")));
    if (row?.Id !== id) continue;
    const name = object(row.Name)?.InputText;
    if (typeof name === "string" && name.trim()) return "「" + name + "」（" + id + "）";
    return "状态 " + id;
  }
  const label = !game && candidateIndex().lookup("Buff", id)?.row.name;
  if (label) return "「" + label + "」（" + id + "）";
  return "状态 " + id;
}

function filterLabel(checks: unknown, project: string, game?: string) {
  if (!Array.isArray(checks) || !checks.length) return "";
  const filters: string[] = [];
  for (const raw of checks) {
    const check = object(raw);
    if (String(check?.__type).split(",")[0] !== "BattleSkillEvent.FilterCheck" || check?.FilterType !== 1) continue;
    const conditions = object(check.RoleFilter)?.RoleFilter;
    if (!Array.isArray(conditions)) continue;
    for (const condition of conditions) {
      const filter = object(condition), id = filter?.BuffId;
      if (filter?.FilterType !== 2 || typeof id !== "number" || !Number.isInteger(id) || id <= 0) continue;
      filters.push((filter.Not === true ? "未持有" : "持有") + buffName(id, project, game));
    }
  }
  return " · 条件筛选" + (filters.length ? " · " + filters.join("、") : "");
}

export function skillTarget(skill: Skill, project: string, game?: string): Target {
  const row = read(skill.file);
  const candidate = !game && !skill.file && skill.source === "game"
    ? candidateIndex().lookup(skillTable[skill.kind], skill.id)?.row : undefined;
  const unknown = (targetLabel: string): Target => ({targetLabel, preferenceApplicable: undefined});
  if (row?.UseItemTargetType === true || candidate?.useItemTarget) return unknown("由道具决定");
  const entries = row?.TargetSelectDatas ?? candidate?.targets?.map(t => ({
    TargetType: t.type, TargetId: t.id, UseWeaponTargetType: t.weapon, conditional: t.conditional,
  }));
  if (!Array.isArray(entries) || !entries.length) return unknown("目标未核实");
  const options: Target[] = [];
  for (const entry of entries) {
    const target = object(entry), type = target?.TargetType;
    if (!target) return unknown("目标未核实");
    if (target.UseWeaponTargetType === true) options.push(unknown("由武器决定"));
    else if (typeof type === "number" && Number.isInteger(type) && labels[type]) {
      const fixed = type === 11 && Number.isInteger(target.TargetId) ? " " + target.TargetId : "";
      const condition = candidate && target.conditional ? " · 条件筛选" : filterLabel(target.Checks, project, game);
      options.push({targetLabel: labels[type] + fixed + condition,
        preferenceApplicable: single.has(type)});
    } else options.push(unknown("目标未核实"));
    // UpdateValidTargetSelectData stops at the first unconditional entry.
    if (candidate ? !target.conditional : target.Checks == null || (Array.isArray(target.Checks) && !target.Checks.length)) break;
  }
  if (options.length === 1) return options[0];
  const first = options[0].preferenceApplicable;
  return {targetLabel: "按条件选择 · " + options.map(o => o.targetLabel).join(" / "),
    preferenceApplicable: options.every(o => o.preferenceApplicable === first) ? first : undefined};
}

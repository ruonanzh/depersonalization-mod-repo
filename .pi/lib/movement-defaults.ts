export const combatActions = ["attack", "shoot", "magic", "throw", "brawl", "death"] as const;
export const videoActions = ["idle", "move", "walk", "run"] as const;
export const animationTypes = [...videoActions, ...combatActions] as const;
export type CombatAction = typeof combatActions[number];
export type AnimationType = typeof animationTypes[number];
export const combatLabels: Record<CombatAction, string> = {
  attack: "近战攻击", shoot: "远程射击", magic: "施法", throw: "投掷", brawl: "徒手攻击", death: "倒地",
};
const combatSeconds: Record<CombatAction, number> = {
  attack: 0.3, shoot: 0.8, magic: 1, throw: 0.3, brawl: 0.3, death: 0.1,
};
export function isCombatAction(type: string): type is CombatAction {
  return combatActions.some(action => action === type);
}

export function animationDefaults(type: AnimationType) {
  if (isCombatAction(type)) return { frameCount: 1, frameDuration: combatSeconds[type] };
  return { frameCount: type === "run" ? 36 : 18, frameDuration: 0.1 };
}

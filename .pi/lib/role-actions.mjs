import { pointGroup } from "./role-model.ts";

// Shared by the appearance editor and exploration room inspector.
export const roleActions = {
  names: {
    idle: "待机",
    walk: "行走",
    run: "奔跑",
    move: "通用移动",
    attack: "近战攻击",
    shoot: "远程射击",
    magic: "施法",
    throw: "投掷",
    brawl: "徒手攻击",
    death: "倒地",
    sit: "坐下",
    sleep: "睡眠",
    coma: "昏迷",
    battle_idle: "战斗待机",
    sp_idle: "特殊待机",
    sp_move: "特殊移动",
    sp_sit: "特殊坐姿",
    sp_death: "特殊倒地",
    throw_0: "投掷变体 1",
    throw_1: "投掷变体 2",
    throw_2: "投掷变体 3",
    sp_walk: "特殊行走",
    sp_run: "特殊奔跑",
    vertigo: "眩晕",
    hit: "受击",
    anim_0: "编号动作 0",
    anim_1: "编号动作 1",
    anim_2: "编号动作 2",
    anim_3: "编号动作 3",
    anim_4: "编号动作 4",
    anim_5: "编号动作 5",
    anim_6: "编号动作 6",
    anim_7: "编号动作 7",
    anim_8: "编号动作 8",
    anim_9: "编号动作 9",
    anim_10: "编号动作 10",
    anim_11: "编号动作 11",
    anim_12: "编号动作 12",
    anim_13: "编号动作 13",
  },
  name(key) {
    return Object.hasOwn(this.names, key) ? this.names[key] : key;
  },
  pointGroup,
  add(role, key, clip) {
    (role.AnimationList ??= []).push({ ...clip, Key: key });
    if (!this.pointGroup(role, key)) this.pointGroup(role, "idle")?.AnimKeys.push(key);
  },
  assign(role, key, target) {
    const groups = (role.PointPosDatas ??= []);
    let group = groups[target];
    if (target === "separate") {
      group = structuredClone(
        this.pointGroup(role, key) || {
          HeadPos: role.HeadPos,
          CenterPos: role.CenterPos,
          BasePos: role.BasePos,
          Col_Center: role.ModelBoxColiderCenter,
          Col_Size: role.ModelBoxColiderSize,
          Shadow_Pos: role.ShadowPos,
          Shadow_Size: role.ShadowSize,
          ExtendPointActive: false,
        },
      );
      group.AnimKeys = [];
      groups.push(group);
    }
    // Shipped models can list a key in several groups. Only the first one takes effect.
    for (let i = groups.length - 1; i >= 0; i--) {
      const other = groups[i];
      if (other === group || !other?.AnimKeys?.includes(key)) continue;
      other.AnimKeys = other.AnimKeys.filter((k) => k !== key);
      if (!other.AnimKeys.length) groups.splice(i, 1);
    }
    if (group && !group.AnimKeys?.includes(key)) (group.AnimKeys ??= []).push(key);
  },
  select(npc, key) {
    if (!key) {
      npc.InitAnim = null;
      return;
    }
    const init = (npc.InitAnim ??= {
      AnimSpeed: 1,
      IsLoop: false,
      IsEndToDefault: false,
      UseDefaultAnimInBattle: false,
    });
    init.SpriteAnimName = key;
  },
  mode(init) {
    return init.IsLoop ? "repeat" : init.IsEndToDefault ? "return" : "inherit";
  },
  playback(init, mode) {
    init.IsLoop = mode === "repeat";
    init.IsEndToDefault = mode === "return";
  },
};

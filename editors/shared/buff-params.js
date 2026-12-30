// A Buff can use the same field name for different tables. Keep the type with the field.
function buffReference(t, k, o) {
  if (typeof itemEffectReference === "function") {
    const ref = itemEffectReference(t, k, o);
    if (ref) return ref;
  }
  if (
    k === "Id" &&
    (t === "MOD.Buff_BattleSkillFixedResultOption" || t === "MOD.Buff_BattleSkillSkipDiceOption")
  )
    return o.IsMagic ? "Magic" : o.IsMonsterSkill ? "MonsterBattleSkill" : "BattleSkill";
  if ((t === "MOD.Buff_CheckBattleActionOption" || t === "BattleSkillEvent.CheckBattleActionOption") && k === "SkillId")
    return o.CheckMagicSkill ? "Magic" : o.CheckMonsterSkill ? "MonsterBattleSkill" : "BattleSkill";
  if (k === "SkillId" && t === "MOD.Buff_AddBattleSkillOption")
    return o.IsMonsterSkill ? "MonsterBattleSkill" : "BattleSkill";
  if (k === "CharacterId" || k === "CharacterIds") return "Charator";
  if (k === "MonsterSkillId") return "MonsterBattleSkill";
  if (k === "MagicSkillId") return "Magic";
  if (k === "SourceSkillId" && t === "MOD.Buff_MultiSourceDamageOption")
    return o.SourceIsMonsterSkill ? "MonsterBattleSkill" : "BattleSkill";
  if (k === "BattleSkillId" || k === "SkillID" || (k === "SkillId" && t === "MOD.Buff_SetBattleSkill"))
    return "BattleSkill";
  if (k === "RelationId") return "RelationSkill";
}

// The game stores these single choices as several flags. Keep the original flags until edited.
const buffModes = {
  "MOD.Buff_ChangeAddOrReducePercentOption": [
    ["调整方式", { IsRemove: "移除调整", ChangeByValue: "固定数值" }, "按比例"],
  ],
  "MOD.Buff_AdditionalDamageOption": [
    [
      "伤害倍率来源",
      { UseAllyCount: "友方数量", RatioByBuffLayer: "状态层数", RatioByCrazyTrait: "疯狂特质数量" },
      "固定值",
    ],
  ],
  "MOD.Buff_ChangeRolePositionInBattleOption": [
    [
      "移动到哪里",
      {
        ChangeToFront: "前移一位",
        ChangeToBack: "后移一位",
        ChangeToFirstPos: "最前排",
        ChangeToLastPos: "最后排",
      },
      "未指定",
    ],
  ],
  "MOD.Buff_AddAttrMaxValueOption": [
    ["计算方式", { ChangeByRatio: "按比例", IsBuffType: "按状态数量" }, "固定值"],
  ],
  "MOD.Buff_CheckBattleActionOption": [
    [
      "检查内容",
      {
        CheckId: "具体技能",
        CheckBattleSkillType: "行动类型",
        CheckBattleSkillTargetType: "选择目标的方式",
      },
      "技能类别",
    ],
    ["技能来源", { CheckMagicSkill: "法术", CheckMonsterSkill: "敌方战技" }, "我方战技", "CheckId"],
  ],
  "MOD.Buff_TriggerBattleActionEffect": [
    [
      "技能来源",
      {
        TriggerBattleSkillEffect: "我方战技",
        TriggerMonsterSkillEffect: "敌方战技",
        TriggerMagicEffect: "法术",
        UseLastRecord: "上回合技能",
      },
      "自动选择",
    ],
  ],
  "MOD.Buff_BattleSkillFixedResultOption": [
    ["技能来源", { IsMagic: "法术", IsMonsterSkill: "敌方战技" }, "我方战技"],
  ],
  "MOD.Buff_BattleSkillSkipDiceOption": [
    ["技能来源", { IsMagic: "法术", IsMonsterSkill: "敌方战技" }, "我方战技"],
  ],
};

const buffModeHelp = {
  调整方式: "可以按比例或固定点数调整伤害，也可以撤销这项调整。",
  伤害倍率来源: "选择按哪种数量放大伤害。选固定值时，不随数量变化。",
  移动到哪里: "选择角色在战斗队列中的新位置。移动一位只会和相邻角色换位。",
  计算方式: "选择直接增减上限、按比例计算，或按符合要求的状态数量计算。",
  检查内容: "指定要检查的技能，或按技能类别、行动类型和选择目标的方式来判断。",
  技能来源: "选择技能属于哪一类，下面会列出这一类技能。",
  比较基准: "选择用什么数值作比较。例如要判断生命是否低于一半，选上限的比例并填 0.5。",
};

function buffModeFields(t, o, picker) {
  const hidden = new Set();
  for (const [label, choices, fallback, when] of buffModes[t] || []) {
    const keys = Object.keys(choices);
    for (const k of keys) hidden.add(k);
    if (when && !o[when]) continue;
    picker(
      label,
      keys[0],
      keys.find((k) => o[k]) || "",
      [["", fallback], ...Object.entries(choices)],
      (key) => {
        for (const k of keys) o[k] = k === key;
      },
    );
  }
  if (t === "MOD.Buff_SelfValueCheck") {
    hidden.add("CompareWithMaxValue");
    hidden.add("IsRoundCompareType");
    // CompareBuffLayer is read directly by IsReach. Preserve unrelated bits on older records.
    const flags = o.Buff_SelfValueCheckQuickFlags || 0;
    const mode = o.IsRoundCompareType ? 2 : o.CompareWithMaxValue ? 1 : flags & 4;
    picker(
      "比较基准",
      "CompareWithMaxValue",
      mode,
      [
        [0, "固定值"],
        [1, "上限的比例"],
        [2, "上回合数值"],
        [4, "当前状态层数"],
      ],
      (v) => {
        o.CompareWithMaxValue = v === 1;
        o.IsRoundCompareType = v === 2;
        if (v === 4 || "Buff_SelfValueCheckQuickFlags" in o)
          o.Buff_SelfValueCheckQuickFlags = (flags & ~7) | v;
      },
    );
  }
  return hidden;
}

function buffTargetType(owner, field) {
  return owner[field === "TargetAddData" ? "TargetType" : field.slice(0, -"AddData".length)];
}

function buffFieldVisible(t, k, o, targetType) {
  if (typeof battleCheckVisible === "function") {
    const visible = battleCheckVisible(t, k, o) ?? battleEffectVisible(t, k, o);
    if (visible !== undefined) return visible;
  }
  if (typeof itemEffectVisible === "function") {
    const visible = itemEffectVisible(t, k, o);
    if (visible !== undefined) return visible;
  }
  // Quick switches belong to the game's own inspector. Edit the individual settings instead.
  if (k === "ChangeAttrQuickFlags" || k === "QuickConfigFlags" || k === "EffectFlags") return false;
  if (t === "MOD.BaseBuffOption+BuffTargetAdditionalData")
    return buffTargetFields({ TargetType: targetType }).includes(k);
  if (t === "MOD.Buff_DiceCheckOption") {
    if (k === "OncePerRoundRecordKey") return !!o.OncePerRound;
    if (k === "UseCompareOutcomeBranches") return o.DiceType === 2;
    if (
      k.includes("DiceRoleTarget") &&
      (!o.UseBuffOptionRoleTargets || (k.startsWith("Oppose") && o.DiceType !== 2))
    )
      return false;
  }
  if (
    t === "MOD.Buff_MadnessEffectOption" &&
    !o.SpecificTarget &&
    (k === "TargetType" || k === "TargetAddData")
  )
    return false;
  if (k.endsWith("TargetAddData"))
    return buffTargetFields({ TargetType: buffTargetType(o, k) }).length > 0;
  switch (t) {
    case "MOD.EquipmentRuleData": {
      const parameters = {
        2: ["Amount"],
        3: ["BuffIds", "FeedbackItemId"],
        6: ["Key", "Amount", "Health", "FeedbackItemId"],
        7: ["Health", "BuffId", "Layers", "FeedbackItemId"],
        9: [],
        20: ["Skills", "BattleSkillIds", "ReplacementSkill"],
      };
      return k === "Kind" || !!parameters[o.Kind]?.includes(k);
    }
    case "MOD.Buff_RoleAttrTransferOption":
      return k !== "RoundCounterKey" || !!o.OncePerRound;
    case "MOD.Buff_StableRoleAnimationOption":
      return !["HolderBuffId", "HostageBuffId"].includes(k) || !!o.RequireValidGrabRelation;
    case "MOD.Buff_CensureJudgmentSettlementOption":
    case "MOD.Buff_WarApostleRoundEndOption":
      if (k === "Damage" || k === "ExecutionEffect") return !(o.ExecutionSkillId > 0);
      if (k === "AwaitingExecutionBuffId") return o.ExecutionSkillId > 0;
      if (k === "BeforeExecutionSkillTrigger") return o.BeforeExecutionSkillId > 0;
      break;
    case "AudioClipData":
      return ["AudioReference", "Volume", "FadeTime", "RepeatCount"].includes(k);
    case "GamePlayEvent.TimeLine.DialogBoxData":
      return k !== "Target_Role" && k !== "IsCloseHead";
    case "MOD.Buff_FlashLightEffectOption":
      if (k === "TargetValue" || k === "RewardDiceCount") return !o.TriggerRemoveEffect;
      break;
    case "MOD.Buff_WildMaskEffectOption":
      if (k === "AddSkillValue") return !o.IsRemove;
      break;
    case "MOD.Buff_OralLiquidEffectOption":
      if (k === "Luck") return !o.IsLoad;
      break;
    case "MOD.EquipFreedomData":
      if (k === "EquipTypes" || k === "ItemId") return !!o.IsOpen;
      break;
    case "MOD.Buff_RedRiteActionEvidenceObserverOption":
      if (k === "ExemptActionSkillId" || k === "ActionEndExemptionBuffId")
        return !!o.AddShelterOnActionEnd;
      break;
    case "BattleSkillEvent.BattleItemFilter+SelfItemFilterData":
      return (
        k === "FilterType" ||
        k === "Not" ||
        k ===
          [
            "ItemId",
            "ItemAttr",
            "DamageAttr",
            "AttackType",
            "MaxAttackCount",
            "InState",
            "WeaponType",
            "ItemType",
            "IsOffhandWeapon",
          ][o.FilterType ?? 0]
      );
    case "BattleSkillEvent.BattleTraitFilter+SelfTraitFilterData":
      return (
        k === "FilterType" ||
        k === "Not" ||
        k === ["TraitId", "TraitTypes", "TraitState"][o.FilterType ?? 0]
      );
    case "BattleSkillEvent.BattleRoleFilter+RoleFilterData":
      if (k === "FilterType" || k === "Not") return true;
      if (o.FilterType === 12) {
        if (k === "MaxValueRatio") return !!o.CompareWithMaxValue;
        if (k === "ValueCompareValue") return !(o.CompareWithSelf || o.CompareWithMaxValue);
        if (["CompareSkill", "CompareAttribute", "CompareExtraAttr"].includes(k))
          return !!o.CompareWithSelf;
        return [
          "Attribute",
          "Skill",
          "ExtraAttr",
          "ValueCompareType",
          "CompareWithSelf",
          "CompareWithMaxValue",
        ].includes(k);
      }
      if (o.FilterType === 3) return ["BuffId", "CompareType", "CompareValue"].includes(k);
      return (
        k ===
        {
          0: "RoleSide",
          1: "RoleTypes",
          2: "BuffId",
          4: "TraitId",
          5: "TraitType",
          6: "LifeState",
          7: "RoleTag",
          11: "CanRemoveBuffs",
          14: "BuffType",
          16: "EquipItemId",
          18: "RoleId",
        }[o.FilterType ?? 0]
      );
    case "BattleSkillEvent.BattleRoleFilter":
    case "BattleSkillEvent.BattleRoleFallbackFilter":
      if (["Attribute", "Skill", "ExtraAttr", "MaxMinType"].includes(k)) return !!o.EnableMaxMinFilter;
      if (k === "DistanceFilterType") return !!o.EnableDistanceFilter;
      if (k === "BuffId" || k === "BuffLayerMaxMinType") return !!o.EnableBuffLayerFilter;
      break;
    case "MOD.DisableBuffElementData":
      if (k === "Round") return !o.AlwaysDisable;
      break;
    case "MOD.ImmunBuffData":
      if (k === "BuffList") return !!o.IsOpen && !(o.BuffType || o.BuffEffectType);
      return k === "IsOpen" || !!o.IsOpen;
    case "MOD.ImmunDamageData":
      if (!o.IsOpen) return k === "IsOpen";
      if (k === "MaxRangeValue") return !!o.IsRangeLimit && !o.NoMaxRangeLimit;
      if (k === "MinRangeValue") return !!o.IsRangeLimit && !!o.UseMinRangeLimit;
      if (["UseMinRangeLimit", "RangeResult", "NoMaxRangeLimit"].includes(k)) return !!o.IsRangeLimit;
      if (["OnlyImmuEnemyDamage", "DamageTypeList", "ReductionList"].includes(k))
        return !o.ImmuMaxDamage;
      break;
    case "MOD.DamageData":
      if (k.startsWith("AttributeDamage")) return !!o.UseAttributeBasedDamage;
      if (k === "CommonEffectId") return !!o.UseCommonEffect;
      if (k === "SuckBloodRatio") return !!o.WithSuckBlood;
      break;
    case "MOD.DiceCheckElementData":
      if (k === "Skill") return o.CheckType === 1 || o.CheckType === 5;
      if (k === "UniteSkill") return o.CheckType === 5;
      if (k === "Attr") return o.CheckType === 2;
      if (k === "ExtraAttr") return o.CheckType === 3;
      if (k === "OverrideCheckValue" || k === "OverrideCheckString") return !!o.IsOverrideCheck;
      break;
    case "MOD.FixedDiceResultData+FixedResultElement":
      if (["Attribute", "Skill", "ExtraAttr", "IncludeCustomSkill"].includes(k)) return !o.IsAll;
      break;
    case "MOD.Buff_ChangeAddOrReducePercentOption":
      if (k === "Percent" || k === "FloorValue") return !o.IsRemove && !o.ChangeByValue;
      if (k === "ChangeValue" || k === "ChangeByBuff") return !o.IsRemove && !!o.ChangeByValue;
      if (k === "BuffId" || k === "BuffLayerOffset")
        return !o.IsRemove && !!o.ChangeByValue && !!o.ChangeByBuff;
      if (k === "DamageTypes") return !o.IsRemove;
      break;
    case "MOD.Buff_AdditionalDamageOption":
      if (k === "BuffId") return !!o.RatioByBuffLayer;
      if (k === "MaxRatio") return !!(o.RatioByBuffLayer || o.UseAllyCount || o.RatioByCrazyTrait);
      break;
    case "ItemEvent.UseMagicCheck":
      if (k === "MagicId") return !o.IsAllMagic;
      break;
    case "ItemEvent.ItemRecordCheck":
      if (k === "Value") return o.ContrastType >= 2;
      break;
    case "ItemEvent.ExploreSucCheck":
      if (["CheckAttr", "CheckSkillId", "CheckExtraId"].includes(k)) return !o.AnyDiceCheck;
      if (k === "TarType" || k === "CheckValue") return !!o.CheckIsValue;
      break;
    case "BattleSkillEvent.BattleRecordCheck":
    case "ItemEvent.Item_BattleRecordCheck":
    case "MOD.Buff_BattleRecordCheck":
    case "MOD.BuffRecordCheck":
      if (k === "Not") return !o.IsCompareValue;
      if (k === "CompareValue") return !!o.IsCompareValue && !o.CompareWithBattleRound;
      if (k === "CompareType" || k === "CompareWithBattleRound") return !!o.IsCompareValue;
      break;
    case "MOD.Buff_BattleRecordOption":
      if (k === "Key") return !o.KeySource;
      if (k === "Count" || k === "Value") return !!o.IsAddRecord;
      break;
    case "ItemEvent.Item_FilterCheck":
    case "BattleSkillEvent.FilterCheck":
    case "MOD.Buff_FilterCheck":
      if (k.endsWith("Filter"))
        return k === ["", "RoleFilter", "SelfItemFilter", "SelfTraitFilter"][o.FilterType];
      break;
    case "MOD.Buff_SelfValueCheck":
      if (k === "MaxValueRatio") return !o.IsRoundCompareType && !!o.CompareWithMaxValue;
      if (k === "CompareValue")
        return !(o.IsRoundCompareType || o.CompareWithMaxValue || o.Buff_SelfValueCheckQuickFlags & 4);
      break;
    case "MOD.Buff_RewardAndPunishDiceOption":
      if (["Attributes", "Skills", "ExtraAttrs"].includes(k))
        return k === ["Attributes", "Skills", "ExtraAttrs"][o.AddType - 3];
      break;
    case "MOD.Buff_AddAttrMaxValueOption":
      if (k === "ChangeRatio") return !!o.ChangeByRatio;
      if (k === "AddValue") return !o.ChangeByRatio;
      if (k === "BuffEffectType" || k === "MaxCount") return !o.ChangeByRatio && !!o.IsBuffType;
      break;
    case "MOD.Buff_CheckBattleActionOption":
      if (k === "SkillId") return !!o.CheckId;
      if (k === "BattleSkillType") return !!o.CheckBattleSkillType;
      if (k === "TargetSelectList") return !!o.CheckBattleSkillTargetType;
      if (["IsBattleSkill", "IsMagicSkill", "IsAttackSkill"].includes(k))
        return !(o.CheckId || o.CheckBattleSkillType || o.CheckBattleSkillTargetType);
      break;
    case "MOD.Buff_BuffChangeCheck":
      if (k === "BuffEffectType" || k === "Id")
        return k === (o.CheckBuffEffectType ? "BuffEffectType" : "Id");
      break;
    case "MOD.Buff_DamageCheck":
      if (k === "CheckDamageValue") return !o.IgnoreDamageValue;
      if (k === "DamageCompareType" || k === "CompareWithMaxHp")
        return !o.IgnoreDamageValue && !!o.CheckDamageValue;
      if (k === "DamageCompareValue" || k === "CompareRatio")
        return (
          !o.IgnoreDamageValue &&
          !!o.CheckDamageValue &&
          k === (o.CompareWithMaxHp ? "CompareRatio" : "DamageCompareValue")
        );
      if (k === "DamageType") return !!o.CheckDamageType;
      if (k === "WeaponId" || k === "WeaponAttackType") return !!o.CheckWeapon;
      if (k === "MonsterSkillId") return !!o.CheckMonsterSkill && !!o.IsMonsterSkill;
      if (k === "IsMonsterSkill") return !!o.CheckMonsterSkill;
      if (k === "IsHero") return !!(o.CheckTarget || o.CheckAttacker);
      if (k === "CharacterId") return !o.IsHero && !!(o.CheckTarget || o.CheckAttacker);
      if (k === "IsEnemy") return !!o.CheckAllySide;
      break;
    case "MOD.Buff_TriggerBattleActionEffect":
      if (k === "BattleSkillId") return !!o.TriggerBattleSkillEffect;
      if (k === "MonsterSkillId") return !!o.TriggerMonsterSkillEffect;
      if (k === "MagicSkillId") return !!o.TriggerMagicEffect;
      if (k === "UseLastActionTargets") return !!o.UseLastRecord;
      break;
    case "MOD.Buff_ChangeAIStrategyOption":
      if (k === "StrategyKey" || k === "BindingElements")
        return k === (o.UseSameKey ? "StrategyKey" : "BindingElements");
      break;
    case "MOD.Buff_AddSummonRoleOption":
      if (k === "NpcData") return !!o.AddNpc;
      if (k === "CharacterIds" || k === "RandomSelectOneRole") return !o.AddNpc;
      if (k === "IsBack") return !o.RandomPos;
      break;
    case "MOD.Buff_MadnessEffectOption":
      if (k === "SpecificBuffId") return !!o.SpecificBuff;
      break;
    case "MOD.Buff_EnemyBuffCheck":
      if (k === "BuffId" || k === "Not") return !o.BuffType;
      break;
    case "MOD.Buff_GetStorageItemCheck":
      if (k === "ItemId" || k === "ExtraAttr") return k === (o.IsItem ? "ItemId" : "ExtraAttr");
      if (k === "CharacterId") return !!o.CheckSourceRole;
      break;
    case "MOD.Buff_StealOrTransferItemCheck":
      if (k === "CheckHaveItem") return !o.CheckToken;
      if (k === "CheckToken") return !o.CheckHaveItem;
      if (k === "ItemIds") return !!o.CheckHaveItem;
      if (k === "TokenTypes") return !!o.CheckToken;
      break;
    case "MOD.Buff_CauseAttrChangeEffect":
    case "MOD.Buff_CauseBuffChangeEffect":
      if (k === "IsAlly" || k === "IncludeSelf") return !!o.CheckTarget;
      if (k === "BuffId" || k === "BuffEffectType") return !!o.CheckBuff;
      if (["Attribute", "Skill", "ExtraAttr"].includes(k)) return !!o.CheckAttr;
      break;
    case "MOD.Buff_ChangeHpBottomLimitOption":
    case "MOD.Buff_ChangeSanBottomLimitOption":
      if (k === "BottomValue") return !o.UseCurValue && !o.IsRemove;
      break;
    case "MOD.Buff_TraitStateChangeCheck":
      if (k === "TraitId") return !!o.CheckTrait;
      if (k === "TraitType") return !!o.CheckTraitType;
      if (k === "State") return !!o.CheckState;
      break;
    case "MOD.Buff_BattleSkillFixedResultOption":
      if (k === "Id" || k === "ActionTypeList")
        return k === (o.ChangeByActionType ? "ActionTypeList" : "Id");
      break;
    case "MOD.Buff_ShowConfirmPopup":
      if (k === "ConfirmLoc" || k === "CancelLoc") return !!o.ShowConfirmButtons;
      break;
  }
  return true;
}

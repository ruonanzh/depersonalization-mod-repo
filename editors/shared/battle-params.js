function battleFieldHidden(path, parent) {
  if (path === "CustomDamage.CommonEffectId") return !parent.UseCommonEffect;
  if (path === "CustomDamage.EffectShow") return !!parent.UseCommonEffect;
  return false;
}

function battleEffectVisible(t, k, o) {
  switch (t) {
    case "MOD.DamageData":
      if (k === "EffectShow") return !o.UseCommonEffect;
      break;
    case "BattleSkillEvent.AddSummonRoleOption":
      if (k === "NpcData") return !!o.AddNpc;
      if (k === "AddPartner") return !o.AddNpc;
      if (k === "CharacterId") return !o.AddNpc && !o.AddPartner;
      if (k === "IsBack") return !o.AddToEnd;
      break;
    case "BattleSkillEvent.BatchDiceStageData":
      if (k === "Skill") return (o.CheckType ?? 1) === 1;
      if (k === "Attr") return o.CheckType === 2;
      if (k === "ExtraAttr") return o.CheckType === 3;
      if (k === "CheckDifficulty") return !o.CheckAdjustmentMode;
      if (k === "PenaltyDiceCount") return o.CheckAdjustmentMode === 1;
      if (k === "FixedReductionValue") return o.CheckAdjustmentMode === 2;
      break;
    case "BattleSkillEvent.BattleRecordOption":
      if (k === "Count" || k === "Value") return !!o.IsAddRecord;
      break;
    case "BattleSkillEvent.BattleSequenceRollOption":
      if (k === "DiceExpression") return !o.DiceCountBuffId;
      if (k === "BuffDieSides") return !!o.DiceCountBuffId;
      break;
    case "BattleSkillEvent.BattleTargetSequenceOption":
      if (k === "TargetType") return !o.TargetScope;
      break;
    case "BattleSkillEvent.BuffChangeOption": {
      const mode = o.ChangeType ?? 1;
      if (k === "BuffId") return !(mode === 2 && o.RemoveByEffectType);
      if (k === "IsTemp") return mode === 1 || mode === 3;
      if (k === "CustomChangeCount") return mode === 1;
      if (k === "ChangeCount") return mode === 1 && !!o.CustomChangeCount;
      if (k === "RemoveByEffectType") return mode === 2;
      if (k === "RemoveAllInstances") return mode === 2 && !o.RemoveByEffectType;
      if (k === "BuffEffectType" || k === "ExceptList") return mode === 2 && !!o.RemoveByEffectType;
      if (k === "LayerValue" || k === "IgnoreLayerChangeOnFirstRound") return mode === 3;
      break;
    }
    case "BattleSkillEvent.ChangeAIStrategyOption":
      if (k === "StrategyKey") return !!o.UseSameKey;
      if (k === "BindingElements") return !o.UseSameKey;
      break;
    case "BattleSkillEvent.ChangeLifeStateOption":
      if (k === "EnableFracture") return o.LifeState === 2 || o.LifeState === 3;
      break;
    case "BattleSkillEvent.ChangePassiveCheckSkillInBattleOption":
      if (k === "OverrideAttr") return !o.IsRemove;
      if (k === "OverrideSkill") return !o.IsRemove && !o.OverrideAttr;
      if (k === "OverrideExtraAttr") return !o.IsRemove && !o.OverrideAttr && !o.OverrideSkill;
      break;
    case "BattleSkillEvent.ChangeValueOption":
      if (k === "ExtraAttribute") return !o.Attribute;
      if (k === "Skill") return !o.Attribute && !o.ExtraAttribute;
      if (k === "Value") return !!o.IsCover || (!o.ChangeByRatio && !o.ChangeToMax);
      if (k === "ChangeByRatio") return !o.IsCover;
      if (k === "ChangeRatio") return !o.IsCover && !!o.ChangeByRatio;
      if (k === "ChangeToMax") return !o.IsCover && !o.ChangeByRatio;
      if (k === "MaxRatio") return !o.IsCover && !o.ChangeByRatio && !!o.ChangeToMax;
      if (k === "IsRemove") return !!o.IsTrackSource;
      break;
    case "BattleSkillEvent.CreateShowModelOption":
      if (k === "TargetData") return !o.IsRemove && !!o.UseCurNpc;
      if (k === "ModelRes") return !o.IsRemove && !o.UseCurNpc;
      if (["UseCurNpc", "InvisibleOnCreate", "Dir"].includes(k)) return !o.IsRemove;
      if (k === "ObserverPosIndex") return !!o.UseBattleObserverPos;
      if (k === "IsSelf") return !o.UseBattleObserverPos;
      if (k === "IsHero") return !o.UseBattleObserverPos && !o.IsSelf;
      if (k === "CharacterId") return !o.UseBattleObserverPos && !o.IsSelf && !o.IsHero;
      break;
    case "BattleSkillEvent.DirectDamageOption":
      if (k === "BuffId") return !!o.IsBuffLayer;
      if (k === "HitToSevereWound") return !o.IsBuffLayer;
      if (k === "DamageCount") return !o.UseBuffLayerCount && !o.UseActiveCrazyTraitCount;
      if (k === "DamageCountBuffId") return !!o.UseBuffLayerCount;
      if (k === "UseActiveCrazyTraitCount") return !o.UseBuffLayerCount;
      break;
    case "BattleSkillEvent.ExecuteBuffMarkedTargetsOption":
      if (k === "BypassDamageProtection") return !o.UseCalculatedDamage;
      break;
    case "BattleSkillEvent.GetRoleValueCompareResultOption":
      if (k === "SelfSkill") return !o.SelfAttr;
      if (k === "TargetSkill") return !o.TargetAttr;
      if (k === "SelfExtraAttr") return !o.SelfAttr && !o.SelfSkill;
      if (k === "TargetExtraAttr") return !o.TargetAttr && !o.TargetSkill;
      break;
    case "BattleSkillEvent.ItemChangeOption": {
      const choices = ["ItemId", "ItemTag", "ItemAttr", "DamageAttr"];
      if (choices.includes(k)) return choices[o.ItemType ?? 0] === k;
      break;
    }
    case "BattleSkillEvent.OpenItemSelectOption+ItemFilterData":
      if (k === "TargetSelectList") return !o.FilterType;
      if (k === "DamageAttr") return o.FilterType === 1;
      break;
    case "BattleSkillEvent.PlayEffectShowOption":
      if (k === "CommonEffectId") return !!o.UseCommonEffect;
      if (k === "EffectShow") return !o.UseCommonEffect;
      break;
    case "BattleSkillEvent.PlayRoleAnimationOption":
      if (["SpriteAnim", "ModelAnim", "IsWait", "KeepAnimationUntilReplaced"].includes(k))
        return !o.RoleAnimationEffectShow?.EffectShows?.length;
      break;
    case "BattleSkillEvent.RecoverOption":
      if (k === "RecoverValue") return !o.RecoverByMaxHpRatio;
      if (k === "MaxHpRecoverRatio") return !!o.RecoverByMaxHpRatio;
      break;
    case "BattleSkillEvent.RedRiteConfessionOption":
      if (k === "IncludeAllBattleRoles" || k === "ExemptionBuffId") return !!o.PerTargetConfession;
      break;
    case "BattleSkillEvent.ReduceRuleModuleActionCostOption":
      if (k === "ChangeValue") return !!o.TriggerActionCostEffect;
      break;
    case "BattleSkillEvent.RepeatBattleSkillEffectByCheckOption":
      if (k === "ApplyComaBuffId") return o.CheckRole === 1;
      if (k === "FrontRowBuffId" || k === "RepeatTargetType") return o.ReselectTargetEachRepeat !== false;
      break;
    case "BattleSkillEvent.ResetSelfBattleAnimationOption":
      if (k === "PlayModelIdle") return !o.ResetEffect?.EffectShows?.length;
      break;
    case "BattleSkillEvent.RewardAndPunishDiceOption+DiceChangeData":
      if (k === "Attribute") return o.AddType === 3;
      if (k === "Skill") return o.AddType === 4;
      if (k === "ExtraAttr") return o.AddType === 5;
      if (k === "UseCustomRoundDice") return !!o.UseDiceCheckedCount;
      if (k === "CustomRoundDiceTable") return !!o.UseDiceCheckedCount && !!o.UseCustomRoundDice;
      if (k === "ClueCountBase") return !!o.UseCurrentClueCount;
      if (k === "DiceCount") return !o.UseTargetCount && !o.UseDiceCheckedCount && !o.UseCurrentClueCount;
      break;
    case "BattleSkillEvent.ShowHUDTextOption":
      if (k === "LocData") return !o.UseRandomPool;
      if (k === "RandomPool") return !!o.UseRandomPool;
      break;
    case "BattleSkillEvent.SwitchRoleModelOption":
      if (k === "CharacterId") return !o.IsSelf;
      break;
    case "BattleSkillEvent.TransformRolePostionOption":
      if (k === "Distance") return !o.IsBack;
      break;
    case "BattleSkillEvent.TriggerBattleActionEffect":
      if (k === "BattleSkillId") return !!o.TriggerBattleSkillEffect;
      if (k === "MonsterSkillId") return !!o.TriggerMonsterSkillEffect;
      if (k === "MagicSkillId") return !!o.TriggerMagicEffect;
      if (k === "MagicNoCost") return !!o.TriggerMagicEffect || !!o.UseLastSkillRecord || !!o.AIActionSelectFirst;
      break;
    case "BattleSkillEvent.TriggerWeaponThrowEffect":
      if (k === "GreatSuccessRatio") return o.Result === 1;
      if (k === "BrokenChance") return o.Result !== 1;
      break;
  }
}

// The game rejects a stage carrying settings from a different adjustment mode.
function changeStageAdjustment(t, k, o) {
  if (t !== "BattleSkillEvent.BatchDiceStageData" || k !== "CheckAdjustmentMode") return;
  if (o.CheckAdjustmentMode !== 0) o.CheckDifficulty = 2;
  o.PenaltyDiceCount = o.CheckAdjustmentMode === 1 ? o.PenaltyDiceCount || 1 : 0;
  if (o.CheckAdjustmentMode !== 2) o.FixedReductionValue = 0;
}

// These mutually exclusive choices are stored as separate switches in ES3.
function changeBattleSwitch(t, k, o) {
  if (!o[k]) return;
  const choices = {
    "BattleSkillEvent.InsertRoleToPositionOption": ["ChangeToFront", "ChangeToBack"],
    "BattleSkillEvent.RewardAndPunishDiceOption+DiceChangeData": [
      "UseTargetCount", "UseDiceCheckedCount", "UseCurrentClueCount",
    ],
    "BattleSkillEvent.TriggerBattleActionEffect": [
      "TriggerBattleSkillEffect", "TriggerMonsterSkillEffect", "TriggerMagicEffect", "UseLastSkillRecord",
    ],
  }[t];
  if (choices?.includes(k))
    for (const key of choices) if (key !== k && o[key]) o[key] = false;
}

function itemEffectReference(t, k, o) {
  if (
    (t === "MOD.Item_CoverBattleSkillOption" && (k === "OrginSkill" || k === "CoverSkill")) ||
    (t === "MOD.Item_HideBattleSkillOption" && k === "SkillId")
  )
    return o.IsMonsterSkill ? "MonsterBattleSkill" : "BattleSkill";
}

// Only the item-specific choices live here. Shared damage, dice and effect fields use their usual controls.
function itemEffectVisible(t, k, o) {
  switch (t) {
    case "MOD.EquipmentRuleData": {
      const parameters = {
        1: ["DamageSkill", "SkillDivisor", "RewardDamage"],
        3: ["BuffIds", "FeedbackItemId"],
        5: ["Amount"],
        8: ["BuffId", "Layers", "Threshold", "AfterBuffId", "AfterBuffLayers"],
        10: ["Amount"],
        12: ["Amount"],
        13: ["Key", "BuffIds", "Amount", "ChargeAmount"],
        14: ["Skills", "RequiredResult", "Amount"],
        15: ["Skills", "Result", "OnlySuccess", "OnlyFailure", "OncePerBattle"],
        16: ["BuffId", "ConsumeItem"],
        17: ["Key", "BuffIds", "ChargeCost", "Damage", "PerLayerDice"],
        18: ["KeepEquippedWhenEmpty", "ClampCharge"],
        19: ["Key", "CounterLabel"],
        21: ["Skills", "SkillDivisor"],
        22: ["Skills", "SkillDivisor"],
        23: ["Key", "BuffIds", "Amount", "ChargeAmount"],
      };
      if (o.Kind === 15) {
        if (k === "Key") return !!o.OncePerBattle;
        if (k === "OnlySuccess") return !o.OnlyFailure;
        if (k === "OnlyFailure") return !o.OnlySuccess;
      }
      return k === "Kind" || !!parameters[o.Kind]?.includes(k);
    }
    case "MOD.Item_GrowUpCheck":
      if (k === "SkillType" || k === "RoleExtra") return !o.State;
      if (k === "IsIncludeGoodAtSkill") return o.State === 1;
      break;
    case "MOD.Item_AddItemOption":
      if (k === "IsSelf") return !!o.IsRemove;
      if (k === "Items" || k === "IsRandom") return !(o.IsRemove && o.IsSelf);
      if (k === "RandomCount") return !!o.IsRandom && !(o.IsRemove && o.IsSelf);
      break;
    case "MOD.Item_DestoryItemOption":
      if (k === "Items") return o.IsSelf === false;
      break;
    case "MOD.Item_ChargingOption":
      if (k === "ItemId") return !o.IsSelf;
      break;
    case "MOD.Item_AddBuffOption":
    case "MOD.Item_ChangeBuffLayerOption":
    case "MOD.Item_SyncRecordToBuffLayerOption":
      if (k === "AddToSource") return !o.AddToHero;
      if (k === "AddToAttackTarget") return !o.AddToHero && !o.AddToSource;
      if (k === "SaveToTarget") return !o.SaveToSelf;
      break;
    case "MOD.Item_RemoveBuffOption":
      if (k === "RemoveSource") return !o.RemoveHero;
      break;
    case "MOD.Item_RoleAttrOption":
    case "MOD.Item_AddAttrMaxValueOption":
      if (k === "IsRemove") return !o.IsConversionBuff;
      break;
    case "MOD.Item_ChangeLifeState":
      if (k === "EnableFracture") return o.LifeState === 2 || o.LifeState === 3;
      break;
    case "MOD.Item_AddMagicOption":
      if (k === "Magic") return !o.IsRandom;
      if (k === "RandomCount") return !!o.IsRandom && !o.IsRemove;
      break;
    case "MOD.Item_WakeOrSleepCrazyTraitOption":
      if (k === "TraitId") return !o.IsRandom;
      break;
    case "MOD.Item_ChangeExploreDiceResult":
      if (["CheckAttr", "CheckSkillId", "CheckExtraId", "SaveToCombat"].includes(k))
        return !!o.IsSetTarSkill;
      if (k === "SetTarSkillReult") return !!o.IsSetTarSkill && !!o.SaveToCombat;
      break;
    case "MOD.Item_ChangeBattleDiceResult":
      if (k === "Elements" || k === "IsRepeat") return o.ChangeType === 1;
      break;
    case "MOD.Item_ChangeAttackRewardDiceCountOption":
    case "MOD.Item_ChangeAttackCount":
      if (k === "Count" || k === "AddOnce" || k === "IsTemp") return !o.IsRemove;
      break;
    case "MOD.Item_DamageOption":
      if (k === "TargetType") return !!o.OverrideTarget;
      break;
    case "MOD.Item_AddItemExtraDamage":
      if (k === "FixedValue") return !!o.UseFixed;
      if (k === "DiceValue") return !o.UseFixed;
      break;
    case "MOD.Item_PlayEffectShowOption":
    case "MOD.Item_PlayTargetEffectShowOption":
      if (k === "CommonEffectId") return !!o.UseCommonEffect;
      if (k === "EffectShow") return !o.UseCommonEffect;
      break;
    case "MOD.Item_BattleRecordOption":
      if (k === "Count" || k === "Value") return !!o.IsAddRecord;
      break;
    case "MOD.Item_SaveRecordOption":
      if (k === "SaveToTarget") return !o.SaveToSelf;
      if (k === "Value") return o.Result === 1 || o.Result === 4;
      if (k === "RandomList" || k === "RecordCount") return o.Result === 2;
      if (k === "FinalFixedValue") return o.Result === 2 && o.RecordCount > 0;
      break;
  }
}

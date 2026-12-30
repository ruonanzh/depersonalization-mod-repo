function battleCheckChange(t, k, o) {
  if (t !== "BattleSkillEvent.SelfValueCheck+SelfValueCheckData" || k !== "CheckType") return;
  // The game reads the first nonzero attribute when it compares with the maximum.
  if (o.CheckType !== 0) o.Attribute = 0;
  if (o.CheckType !== 1) o.Skill = 0;
  if (o.CheckType !== 2) o.ExtraAttr = 0;
  if (o.CheckType === 3) o.CompareWithMaxValue = false;
}

function battleCheckVisible(t, k, o) {
  switch (t) {
    case "BattleSkillEvent.CheckBattleActionOption":
      if (k === "CheckHaveLastRecord") return !!o.CheckLastUseRecord;
      if (k === "CheckLastUseRecord" || k === "Not") return true;
      if (o.CheckLastUseRecord && o.CheckHaveLastRecord) return false;
      if (k === "CheckId") return true;
      if (k === "CheckMonsterSkill") return !!o.CheckId && !o.CheckMagicSkill;
      if (k === "CheckMagicSkill" || k === "SkillId") return !!o.CheckId;
      if (o.CheckId) return false;
      if (k === "BattleSkillType") return !!o.CheckBattleSkillType;
      if (k === "CheckBattleSkillType") return true;
      if (o.CheckBattleSkillType) return false;
      if (k === "IsMagicSkill") return !o.IsBattleSkill;
      if (k === "IsAttackSkill") return !o.IsBattleSkill && !o.IsMagicSkill;
      break;
    case "BattleSkillEvent.TargetBehaviorCheck":
      if (k === "IsSingleEnemyTarget") return o.CheckType === 1;
      break;
    case "BattleSkillEvent.BulletOrChargeCheck":
      if (k === "LeastBulletOrCharge") return !o.CheckByAllEnemyCount;
      break;
    case "BattleSkillEvent.ItemChargingCheck":
      if (k === "CheckOffhandWeapon") return !o.CheckMasterWeapon;
      if (k === "ItemId" || k === "EquipOnly") return !o.CheckMasterWeapon && !o.CheckOffhandWeapon;
      break;
    case "MOD.ExtraDiceCountCondition":
      if (k === "Attribute") return !o.ValueType;
      if (k === "Skill") return o.ValueType === 1;
      if (k === "CompareType" || k === "Count") return o.DiceKind !== 2;
      break;
    case "BattleSkillEvent.TargetAttrCheck":
      if (k === "CompareWithSource") return !o.CompareWithMaxValue;
      if (k === "MaxValueRatio") return !!o.CompareWithMaxValue;
      if (k === "TargetValue") return !o.CompareWithMaxValue && !o.CompareWithSource;
      break;
    case "BattleSkillEvent.SelfValueCheck":
      if (k === "AnyReach") return !!o.CheckTargets;
      break;
    case "BattleSkillEvent.SelfValueCheck+SelfValueCheckData": {
      const status = o.CheckType === 3;
      if (k === "Attribute") return !o.CheckType;
      if (k === "Skill") return o.CheckType === 1;
      if (k === "ExtraAttr") return o.CheckType === 2;
      if (k === "BuffId" || k === "CheckBuffLayer") return status;
      if (k === "StateType") return status && !o.CheckBuffLayer;
      if (k === "CompareType") return !status || !!o.CheckBuffLayer;
      if (k === "CompareValue") return status ? !!o.CheckBuffLayer : !o.CompareWithMaxValue;
      if (k === "CompareWithMaxValue") return !status;
      if (k === "MaxValueRatio") return !status && !!o.CompareWithMaxValue;
      break;
    }
  }
}

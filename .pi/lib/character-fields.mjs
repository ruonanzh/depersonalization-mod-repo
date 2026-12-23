import { int32, validBattleDice } from "./character-battle-fields.ts";

// Windows Steam 27502592. Normalized path, Mod file count, base file count, observed JSON shapes.
const characterPaths = `Data 240 205 object
Data.__type 240 205 string
Data.value 240 205 object
Data.value.__type 240 205 string
Data.value.CharacterId 240 205 number
Data.value.UseNamePool 240 205 boolean
Data.value.CharacterName 240 205 object
Data.value.CharacterName.TarKey 240 205 string
Data.value.CharacterName.SheetKey 240 205 string
Data.value.CharacterName.InputText 240 205 string|null
Data.value.CharacterName.Characteristic 171 205 null
Data.value.CharacterNamePool 240 205 array
Data.value.CharacterDes 240 205 object
Data.value.CharacterDes.TarKey 240 205 string|null
Data.value.CharacterDes.SheetKey 240 205 string
Data.value.CharacterDes.InputText 240 205 string|null
Data.value.CharacterDes.Characteristic 171 205 null
Data.value.CharacterIconReference 240 205 object
Data.value.CharacterIconReference.ReferenceType 240 205 number
Data.value.CharacterIconReference.Key 240 205 null|string
Data.value.ModelPathReference 240 205 object
Data.value.ModelPathReference.ReferenceType 240 205 number
Data.value.ModelPathReference.Key 240 205 string|null
Data.value.RoleModeName 240 205 string|null
Data.value.BattleTips 240 205 array
Data.value.BattleTips[] 24 34 object
Data.value.BattleTips[].TarKey 24 34 string
Data.value.BattleTips[].SheetKey 24 34 string
Data.value.BattleTips[].InputText 24 34 string
Data.value.BattleTips[].Characteristic 14 34 null
Data.value.Strength 240 205 number
Data.value.Dexterity 240 205 number
Data.value.Intelligence 240 205 number
Data.value.WillPower 240 205 number
Data.value.Constitution 240 205 number
Data.value.HP_Extra 240 205 number
Data.value.MP_Extra 240 205 number
Data.value.DB_Extra 240 205 null|string
Data.value.WalkSpeed 240 205 number
Data.value.Dodge_Extra 240 205 number
Data.value.Speed_Extra 169 205 number
Data.value.Gold 240 205 number
Data.value.Bullets 240 205 number
Data.value.MoonLightStone 240 205 number
Data.value.Components 240 205 number
Data.value.Luck 240 205 number
Data.value.Armor 240 205 number
Data.value.AutoRecoverHp 240 205 number
Data.value.AutoRecoverMp 240 205 number
Data.value.SkillSets 240 205 array
Data.value.SkillSets[] 183 203 object
Data.value.SkillSets[].Id 183 203 number
Data.value.SkillSets[].Value 183 203 number
Data.value.ItemBagList 240 205 object
Data.value.ItemBagList.Type 240 205 number
Data.value.ItemBagList.Ids 240 205 array
Data.value.ItemEquipmentList 240 205 object
Data.value.ItemEquipmentList.Type 240 205 number
Data.value.ItemEquipmentList.Ids 240 205 array
Data.value.ItemWeaponList 240 205 object
Data.value.ItemWeaponList.Type 240 205 number
Data.value.ItemWeaponList.Ids 240 205 array
Data.value.ItemBagBindList 240 205 object
Data.value.ItemBagBindList.Type 240 205 number
Data.value.ItemBagBindList.Ids 240 205 array
Data.value.ItemEquipmentBindList 240 205 object
Data.value.ItemEquipmentBindList.Type 240 205 number
Data.value.ItemEquipmentBindList.Ids 240 205 array
Data.value.ItemWeaponBindList 240 205 object
Data.value.ItemWeaponBindList.Type 240 205 number
Data.value.ItemWeaponBindList.Ids 240 205 array
Data.value.BaseWeapon 240 205 number
Data.value.ItemPoolList 240 205 object|null
Data.value.ItemPoolList.Type 240 204 number
Data.value.ItemPoolList.Ids 240 204 array
Data.value.ItemPoolList.Ids[] 18 17 number
Data.value.MinItemCount 240 205 number
Data.value.MaxItemCount 240 205 number
Data.value.Magiclist 240 205 object
Data.value.Magiclist.Type 240 205 number
Data.value.Magiclist.Ids 240 205 array
Data.value.Bufflist 240 205 object
Data.value.Bufflist.Type 240 205 number
Data.value.Bufflist.Ids 240 205 array
Data.value.Bufflist.Ids[] 67 90 number
Data.value.Specialist 240 205 object
Data.value.Specialist.Type 240 205 number
Data.value.Specialist.Ids 240 205 array
Data.value.CharacterSkillList 240 205 object|null
Data.value.CharacterSkillList.Type 239 201 number
Data.value.CharacterSkillList.Ids 239 201 array
Data.value.MonsterSkillList 240 205 object
Data.value.MonsterSkillList.Type 240 205 number
Data.value.MonsterSkillList.Ids 240 205 array
Data.value.MonsterSkillList.Ids[] 75 89 number
Data.value.Career 240 205 object
Data.value.Career.Type 240 205 number
Data.value.Career.Id 240 205 number
Data.value.AlarmDistance 240 205 number
Data.value.CharacterType 240 205 number
Data.value.CharacterTags 240 205 array
Data.value.CustomTags 240 205 array
Data.value.BattleClueOption 240 205 null|object
Data.value.CanControlInBattle 240 205 boolean
Data.value.AI 240 205 object|null
Data.value.AI.CommonActions 143 141 array
Data.value.AI.CommonActions[] 93 118 object
Data.value.AI.CommonActions[].IsMonster 93 118 boolean
Data.value.AI.CommonActions[].IsMagic 93 118 boolean
Data.value.AI.CommonActions[].IsItemUsage 93 118 boolean
Data.value.AI.CommonActions[].IsThrowItem 93 118 boolean
Data.value.AI.CommonActions[].Name 93 118 string|null
Data.value.AI.CommonActions[].Id 93 118 number
Data.value.AI.CommonActions[].RandomUseItem 93 118 boolean
Data.value.AI.CommonActions[].ItemId 93 118 number
Data.value.AI.CommonActions[].ItemConfigIndex 93 118 number
Data.value.AI.CommonActions[].PreferData 93 118 object|null
Data.value.AI.CommonActions[].PreferData.Type 86 106 number
Data.value.AI.CommonActions[].PreferData.Ids 86 106 array
Data.value.AI.CommonActions[].PreferData.BuffId 61 106 number
Data.value.AI.CommonActions[].PreferData.BuffType 61 106 number
Data.value.AI.CommonActions[].PreferData.Priority 86 106 number
Data.value.AI.FixedOrderAction 143 141 boolean
Data.value.AI.RandomAction 143 141 boolean
Data.value.AI.ReserveAfterSelect 143 141 boolean
Data.value.AI.Strategys 143 141 array
Data.value.EditorSheetKey 240 205 null
Data.value.Specialist.Ids[] 41 97 number
Data.value.ItemWeaponList.Ids[] 14 13 number
Data.value.CharacterSkillList.Ids[] 19 3 number
Data.value.AI.Strategys[] 5 14 object
Data.value.AI.Strategys[].Key 5 14 string
Data.value.AI.Strategys[].Actions 5 14 array
Data.value.AI.Strategys[].Actions[] 5 14 object
Data.value.AI.Strategys[].Actions[].IsMonster 5 14 boolean
Data.value.AI.Strategys[].Actions[].IsMagic 5 14 boolean
Data.value.AI.Strategys[].Actions[].IsItemUsage 5 14 boolean
Data.value.AI.Strategys[].Actions[].IsThrowItem 5 14 boolean
Data.value.AI.Strategys[].Actions[].Name 5 14 string
Data.value.AI.Strategys[].Actions[].Id 5 14 number
Data.value.AI.Strategys[].Actions[].RandomUseItem 5 14 boolean
Data.value.AI.Strategys[].Actions[].ItemId 5 14 number
Data.value.AI.Strategys[].Actions[].ItemConfigIndex 5 14 number
Data.value.AI.Strategys[].Actions[].PreferData 5 14 object
Data.value.AI.Strategys[].Actions[].PreferData.Type 5 14 number
Data.value.AI.Strategys[].Actions[].PreferData.Ids 5 14 array
Data.value.AI.Strategys[].Actions[].PreferData.BuffId 5 14 number
Data.value.AI.Strategys[].Actions[].PreferData.BuffType 5 14 number
Data.value.AI.Strategys[].Actions[].PreferData.Priority 5 14 number
Data.value.AI.Strategys[].FixedOrderAction 5 14 boolean
Data.value.AI.Strategys[].RandomAction 5 14 boolean
Data.value.AI.Strategys[].ReserveAfterSelect 5 14 boolean
Data.value.ItemBagList.Ids[] 18 57 number
Data.value.ItemEquipmentList.Ids[] 16 4 number
Data.value.ItemBagBindList.Ids[] 6 7 number
Data.value.ItemWeaponBindList.Ids[] 17 11 number
Data.value.CharacterNamePool[] 4 1 object
Data.value.CharacterNamePool[].TarKey 4 1 string
Data.value.CharacterNamePool[].SheetKey 4 1 string
Data.value.CharacterNamePool[].InputText 4 1 null|string
Data.value.Magiclist.Ids[] 21 6 number
Data.value.BattleClueOption.ClueKey 8 16 string|null
Data.value.BattleClueOption.SetMultiple 8 16 boolean
Data.value.BattleClueOption.data 8 16 array
Data.value.BattleClueOption._baseKey 8 16 string|null
Data.value.CharacterTags[] 3 15 number
Data.value.ItemEquipmentBindList.Ids[] 9 17 number
Data.value.BattleClueOption.data[] 1 0 object
Data.value.BattleClueOption.data[].ClueKey 1 0 string
Data.value.AI.CommonActions[].PreferData.Ids[] 6 0 number
Data.value.CharacterNamePool[].Characteristic 3 1 null
Data.value.PresetData 0 150 object
Data.value.PresetData.StrengthAttrs 0 122 array
Data.value.PresetData.WeaknesseAttrs 0 122 array
Data.value.PresetData.StrengthSkills 0 122 array
Data.value.PresetData.WeaknesseSkills 0 122 array
Data.value.PresetData.PositiveProfiles 0 122 array
Data.value.PresetData.NegativeProfiles 0 122 array
Data.value.SV_Extra 0 168 number
Data.value.IsTempDiscarded 0 133 boolean
Data.value.IsMobile 0 177 boolean
Data.value.PresetData.StrengthAttrs[] 0 73 number
Data.value.PresetData.WeaknesseAttrs[] 0 55 number
Data.value.PresetData.StrengthSkills[] 0 80 number
Data.value.PresetData.WeaknesseSkills[] 0 113 number
Data.value.PresetData.PositiveProfiles[] 0 80 number
Data.value.PresetData.NegativeProfiles[] 0 38 number
Data.value.BattleClueOption.WaitNetworkPlayer 0 16 boolean
Data.value.BattleClueOption.OnlyOwner 0 15 boolean
Data.value.PresetData.BasicConfig 0 28 object
Data.value.PresetData.BasicConfig.CharacterId 0 28 number
Data.value.PresetData.BasicConfig.CharacterName 0 28 string
Data.value.PresetData.BasicConfig.CharacterDesc 0 28 string
Data.value.PresetData.BasicConfig.RoleModelPathReference 0 28 object
Data.value.PresetData.BasicConfig.RoleModelPathReference.ReferenceType 0 28 number
Data.value.PresetData.BasicConfig.RoleModelPathReference.Key 0 28 string
Data.value.PresetData.BasicConfig.RoleModelName 0 28 string
Data.value.PresetData.BasicConfig.CareerId 0 28 number
Data.value.PresetData.BasicConfig.BattleTips 0 28 array
Data.value.PresetData.BasicConfig.OverrideCharacterType 0 28 boolean
Data.value.PresetData.BasicConfig.CharacterType 0 28 number
Data.value.PresetData.BasicConfig.BasicRandomConfig 0 28 object
Data.value.PresetData.BasicConfig.BasicRandomConfig.StrengthAttrs 0 28 array
Data.value.PresetData.BasicConfig.BasicRandomConfig.WeaknesseAttrs 0 28 array
Data.value.PresetData.BasicConfig.BasicRandomConfig.WeaknesseAttrs[] 0 1 number
Data.value.PresetData.BasicConfig.BasicRandomConfig.StrengthSkills 0 28 array
Data.value.PresetData.BasicConfig.BasicRandomConfig.WeaknesseSkills 0 28 array
Data.value.PresetData.BasicConfig.BasicRandomConfig.WeaknesseSkills[] 0 27 number
Data.value.PresetData.BasicConfig.BasicRandomConfig.PositiveProfiles 0 28 array
Data.value.PresetData.BasicConfig.BasicRandomConfig.NegativeProfiles 0 28 array
Data.value.PresetData.FunctionConfig 0 28 object
Data.value.PresetData.FunctionConfig.FunctionTags 0 28 array
Data.value.PresetData.FunctionConfig.FunctionTags[] 0 24 number
Data.value.PresetData.FunctionConfig.ItemConfig 0 28 object
Data.value.PresetData.FunctionConfig.ItemConfig.BaseWeapon 0 28 number
Data.value.PresetData.FunctionConfig.ItemConfig.ItemBagConfigs 0 28 array
Data.value.PresetData.FunctionConfig.ItemConfig.ItemEquipmentConfigs 0 28 array
Data.value.PresetData.FunctionConfig.ItemConfig.ItemWeaponConfigs 0 28 array
Data.value.PresetData.FunctionConfig.ItemConfig.ItemPoolIds 0 28 array
Data.value.PresetData.FunctionConfig.ItemConfig.MinItemCount 0 28 number
Data.value.PresetData.FunctionConfig.ItemConfig.MaxItemCount 0 28 number
Data.value.PresetData.FunctionConfig.MagicConfig 0 28 object
Data.value.PresetData.FunctionConfig.MagicConfig.MagicIds 0 28 array
Data.value.PresetData.FunctionConfig.BuffConfig 0 28 object
Data.value.PresetData.FunctionConfig.BuffConfig.BuffIds 0 28 array
Data.value.PresetData.FunctionConfig.BuffConfig.BuffIds[] 0 8 number
Data.value.PresetData.FunctionConfig.TraitConfig 0 28 object
Data.value.PresetData.FunctionConfig.TraitConfig.TraitIds 0 28 array
Data.value.PresetData.FunctionConfig.BattleConfig 0 28 object
Data.value.PresetData.FunctionConfig.BattleConfig.AlarmDistance 0 28 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI 0 28 object
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions 0 28 array
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[] 0 11 object
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].IsMonster 0 11 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].IsMagic 0 11 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].IsItemUsage 0 11 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].IsThrowItem 0 11 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].Name 0 11 string
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].Id 0 11 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].RandomUseItem 0 11 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].ItemId 0 11 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].ItemConfigIndex 0 11 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].PreferData 0 11 object
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].PreferData.Type 0 11 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].PreferData.Ids 0 11 array
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].PreferData.BuffId 0 11 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].PreferData.BuffType 0 11 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].PreferData.Priority 0 11 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.FixedOrderAction 0 28 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.RandomAction 0 28 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.ReserveAfterSelect 0 28 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys 0 28 array
Data.value.FullConfigData 0 24 object
Data.value.FullConfigData.Fields 0 24 array
Data.value.FullConfigData.Fields[] 0 23 object
Data.value.FullConfigData.Fields[].DeclaringTypeName 0 23 string
Data.value.FullConfigData.Fields[].FieldName 0 23 string
Data.value.FullConfigData.Fields[].FieldTypeName 0 23 string
Data.value.FullConfigData.Fields[].ValueBytes 0 23 string
Data.value.CharacterName.SyncVersion 0 28 number
Data.value.CharacterName.AutoNetworkSyncNetKey 0 28 null
Data.value.CharacterDes.SyncVersion 0 28 number
Data.value.CharacterDes.AutoNetworkSyncNetKey 0 28 null
Data.value.Career.SyncVersion 0 28 number
Data.value.Career.AutoNetworkSyncNetKey 0 28 null
Data.value.ItemBagList.SyncVersion 0 28 number
Data.value.ItemBagList.AutoNetworkSyncNetKey 0 28 null
Data.value.ItemEquipmentList.SyncVersion 0 28 number
Data.value.ItemEquipmentList.AutoNetworkSyncNetKey 0 28 null
Data.value.ItemWeaponList.SyncVersion 0 28 number
Data.value.ItemWeaponList.AutoNetworkSyncNetKey 0 28 null
Data.value.ItemBagBindList.SyncVersion 0 28 number
Data.value.ItemBagBindList.AutoNetworkSyncNetKey 0 28 null
Data.value.ItemEquipmentBindList.SyncVersion 0 28 number
Data.value.ItemEquipmentBindList.AutoNetworkSyncNetKey 0 28 null
Data.value.ItemWeaponBindList.SyncVersion 0 28 number
Data.value.ItemWeaponBindList.AutoNetworkSyncNetKey 0 28 null
Data.value.ItemPoolList.SyncVersion 0 28 number
Data.value.ItemPoolList.AutoNetworkSyncNetKey 0 28 null
Data.value.Magiclist.SyncVersion 0 28 number
Data.value.Magiclist.AutoNetworkSyncNetKey 0 28 null
Data.value.Bufflist.SyncVersion 0 28 number
Data.value.Bufflist.AutoNetworkSyncNetKey 0 28 null
Data.value.Specialist.SyncVersion 0 28 number
Data.value.Specialist.AutoNetworkSyncNetKey 0 28 null
Data.value.CharacterSkillList.SyncVersion 0 28 number
Data.value.CharacterSkillList.AutoNetworkSyncNetKey 0 28 null
Data.value.MonsterSkillList.SyncVersion 0 28 number
Data.value.MonsterSkillList.AutoNetworkSyncNetKey 0 28 null
Data.value.UseSimplifiedConfig 0 29 boolean
Data.value.HasSimplifiedConfigData 0 29 boolean
Data.value.HasFullConfigData 0 24 boolean
Data.value.SheetDataFlags 0 28 number
Data.value.CustomTags[] 0 1 string
Data.value.PresetData.BasicConfig.Strength 0 15 number
Data.value.PresetData.BasicConfig.Dexterity 0 15 number
Data.value.PresetData.BasicConfig.Intelligence 0 15 number
Data.value.PresetData.BasicConfig.WillPower 0 15 number
Data.value.PresetData.BasicConfig.Constitution 0 15 number
Data.value.PresetData.BasicConfig.HasExplicitBaseAttributes 0 15 boolean
Data.value.PresetData.BasicConfig.ProjectionSchemaVersion 0 15 number
Data.value.PresetData.FunctionConfig.ItemConfig.ItemBagConfigs[] 0 9 object
Data.value.PresetData.FunctionConfig.ItemConfig.ItemBagConfigs[].ItemId 0 9 number
Data.value.PresetData.FunctionConfig.ItemConfig.ItemBagConfigs[].IsLocked 0 9 boolean
Data.value.PresetData.FunctionConfig.TraitConfig.TraitIds[] 0 10 number
Data.value.ForceFullConfigModeOnLoad 0 20 boolean
Data.value.PresetData.FunctionConfig.ItemConfig.ItemWeaponConfigs[] 0 4 object
Data.value.PresetData.FunctionConfig.ItemConfig.ItemWeaponConfigs[].ItemId 0 4 number
Data.value.PresetData.FunctionConfig.ItemConfig.ItemWeaponConfigs[].IsLocked 0 4 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].PriorityAction 0 10 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].UseOncePerBattle 0 10 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].MinRound 0 10 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.CommonActions[].MaxRound 0 10 number
Data.value.AI.CommonActions[].PriorityAction 0 11 boolean
Data.value.AI.CommonActions[].UseOncePerBattle 0 11 boolean
Data.value.AI.CommonActions[].MinRound 0 11 number
Data.value.AI.CommonActions[].MaxRound 0 11 number
Data.value.PresetData.FunctionConfig.ItemConfig.ItemEquipmentConfigs[] 0 1 object
Data.value.PresetData.FunctionConfig.ItemConfig.ItemEquipmentConfigs[].ItemId 0 1 number
Data.value.PresetData.FunctionConfig.ItemConfig.ItemEquipmentConfigs[].IsLocked 0 1 boolean
Data.value.PresetData.BasicConfig.BattleTips[] 0 2 string
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[] 0 2 object
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Key 0 2 string
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions 0 2 array
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[] 0 2 object
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].IsMonster 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].IsMagic 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].IsItemUsage 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].IsThrowItem 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].Name 0 2 string
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].Id 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].RandomUseItem 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].ItemId 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].ItemConfigIndex 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].PreferData 0 2 object
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].PreferData.Type 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].PreferData.Ids 0 2 array
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].PreferData.BuffId 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].PreferData.BuffType 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].PreferData.Priority 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].PriorityAction 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].UseOncePerBattle 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].MinRound 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].Actions[].MaxRound 0 2 number
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].FixedOrderAction 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].RandomAction 0 2 boolean
Data.value.PresetData.FunctionConfig.BattleConfig.AI.Strategys[].ReserveAfterSelect 0 2 boolean
Data.value.AI.Strategys[].Actions[].PriorityAction 0 2 boolean
Data.value.AI.Strategys[].Actions[].UseOncePerBattle 0 2 boolean
Data.value.AI.Strategys[].Actions[].MinRound 0 2 number
Data.value.AI.Strategys[].Actions[].MaxRound 0 2 number
Data.value.BattleTips[].SyncVersion 0 1 number
Data.value.BattleTips[].AutoNetworkSyncNetKey 0 1 null
Data.value.PresetData.FunctionConfig.ItemConfig.ItemPoolIds[] 0 1 number
Data.value.PresetData.BasicConfig.BasicRandomConfig.PositiveProfiles[] 0 1 number`;

// One rule per semantic field. Keep occurrences separate even where a preset repeats a full record.
export function createCharacterBook(explore = {}) {
  const columns = {
    path: "原始字段名",
    name: "中文显示名",
    help: "用途解释",
    widget: "推荐控件",
    scope: "引用范围",
    from: "候选值来源",
    check: "校验规则与时机",
    reset: "默认值与恢复",
  };
  const types = {
    item: { page: "Item", label: "物品" },
    career: { page: "Career", label: "职业" },
    magic: { page: "Magic", label: "法术" },
    buff: { page: "Buff", label: "状态" },
    trait: { page: "Trait", label: "特质" },
    battle: { page: "BattleSkill", label: "角色战技" },
    skill: { page: "MonsterBattleSkill", label: "敌方战技" },
    person: { page: "Charator", label: "人物与敌人" },
    model: { page: "RoleModel", label: "模型名称" },
    prefab: { page: "Registry", resource: 10002, label: "模型资源" },
    portrait: { page: "Registry", resource: 1001, label: "头像" },
    clue: { page: "Module", label: "线索" },
  };
  const slots = {
    skill: "MonsterSkillList",
    battle: "CharacterSkillList",
    magic: "Magiclist",
  };
  const groupNames = [
    "身份与外观",
    "属性与资源",
    "背包与装备",
    "技能与状态",
    "行动与策略",
    "战斗线索",
    "简化预设",
    "格式与兼容",
  ];
  const enums = {
    CharacterType: ["人类", "怪物", "神话生物", "旧日支配者", "调查员", "伙伴"],
    CharacterTags: [
      "无",
      "可对话",
      "不可选作目标",
      "被魅惑",
      "不可燃运",
      "法术免疫",
      "不被旧日支配者或神话生物选中",
      "护甲失效",
      "可被抓取",
      "小丑战斗礼物盒",
      "忽略不可选限制",
    ],
    explore: {
      0: "无",
      ...explore,
    },
    prefer: [
      "无偏好",
      "当前生命最高",
      "当前生命最低",
      "最近",
      "最远",
      "持有道具",
      "指定角色",
      "指定状态",
    ],
    buffFilter: ["持有", "持有", "未持有优先，其次最少层", "最多层"],
    FunctionTags: ["道具", "法术", "状态", "特质", "战斗"],
  };
  const source = {
    item: "Game/Item · 按 GetUniqueId 的有效编号匹配，存在 UniqueKey 时不能直接拿文件名或 ItemId 代替。",
    career:
      "Game/Career · Data.value.Id，名称取 Name.InputText。已有 0 保留为未指定。",
    model:
      "Game/RoleModel · Data.value.ModelName。附带的说话人取自 Speaker，仅供检索。与备用资源键分开选择。",
    prefab:
      "InternalConfigure.txt · ResourceMap[10002] 的模型预制体键。旧格式查 RoleModelUnitDatas。这里只列登记项，其他模型键仍可保留。",
    portrait:
      "InternalConfigure.txt · ResourceReferenceConfigure.value 下优先查 ResourceMap[1001][].Key。仅当整个 ResourceMap 缺失或为空时查旧版 HeadIconResUnitDatas[].Key。结合 ReferenceType 和登记路径核对，见 .pi/lib/editor-assets.ts 的 resourceRows。",
    magic: "Game/Magic · Data.value.Id / Name.InputText",
    buff: "Game/Buff · Data.value.Id / Name.InputText",
    trait: "Game/Trait · Data.value.Id / Localization_Name.InputText",
    battle: "Game/BattleSkill · Data.value.Id / Name.InputText",
    skill:
      "Game/MonsterBattleSkill · Data.value.Id / Name.InputText，兼容两种战技记录签名。",
    person:
      "Game/Charator · 按文件名中的编号查找，核对 CharacterId。显示 CharacterName.InputText。",
    clue: "当前 Mod 的对应模块 ModuleForm.txt → ModuleRecord.value.ChaptClueConfigs[].ClueKey。跨模块共用角色时先选模块。",
    own: "本角色 CharacterSkillList、MonsterSkillList、Magiclist 的 Ids，按类别和编号与可用战技、法术取交集，保留顺序。",
    explore:
      "EExploreSkill 枚举。显示 MOD_GlobalData.txt 的 Skills 名称，同号异名附上 BaseSkillDataTableConfig.txt 的名称。0 表示无。",
  };
  const lists = {
    ItemBagList: ["背包物品", "item", "开局放进背包，可正常处理。"],
    ItemEquipmentList: ["装备", "item", "角色携带的装备，与锁定装备分开。"],
    ItemWeaponList: ["武器", "item", "角色携带的武器，与基础武器分开。"],
    ItemBagBindList: [
      "锁定背包",
      "item",
      "放在锁定背包列表，不与普通背包合并。",
    ],
    ItemEquipmentBindList: [
      "锁定装备",
      "item",
      "归入锁定装备列表，保留绑定关系。",
    ],
    ItemWeaponBindList: [
      "锁定武器",
      "item",
      "归入锁定武器列表，保留绑定关系。",
    ],
    ItemPoolList: [
      "随机道具池",
      "item",
      "从这个列表抽取物品，抽取数量由上下限控制。",
    ],
    Magiclist: ["法术", "magic", "角色可用的法术，也可供 AI 选取。"],
    Bufflist: ["状态", "buff", "给角色配置的状态，保留顺序。"],
    Specialist: ["特质", "trait", "角色配置的特质，和状态分开。"],
    CharacterSkillList: [
      "角色战技",
      "battle",
      "普通角色战技。检查行动是否仍引用被替换的招式。",
    ],
    MonsterSkillList: [
      "敌方战技",
      "skill",
      "怪物战技。检查行动是否仍引用被替换的招式。",
    ],
    Career: ["职业", "career", "关联职业定义，保留未指定职业的记录。"],
  };
  const textNames = {
    CharacterName: "角色名",
    CharacterDes: "人物简介",
    CharacterNamePool: "候选姓名",
    BattleTips: "战斗提示",
  };
  const stats = {
    Strength: ["力量", "参与徒手伤害估算。"],
    Dexterity: ["敏捷", "影响基础闪避与速度。"],
    Intelligence: ["智力", "参与基础魔法值估算。"],
    WillPower: ["意志", "参与基础精神值计算。"],
    Constitution: ["体质", "参与基础生命值估算。"],
    HP_Extra: ["额外生命", "在基础生命上加减。"],
    MP_Extra: ["额外魔法值", "在基础魔法值上加减。"],
    SV_Extra: ["精神值加成", "叠加到意志对应的精神值。"],
    Dodge_Extra: ["闪避加成", "在敏捷折算值上加减。"],
    Speed_Extra: ["速度加成", "在敏捷基础上调整战斗速度，区别于场景移动。"],
    Armor: ["护甲", "战斗防护数值，战斗状态也可能影响它。"],
    AutoRecoverHp: ["每回合耐久回复", "配置回合回复量。"],
    AutoRecoverMp: ["每回合魔法值回复", "配置魔法值的回复加成。"],
    Gold: ["现金", "角色持有的现金数量。"],
    Bullets: ["弹药", "角色持有的弹药数量。"],
    MoonLightStone: ["月光石", "角色表标为游乐园模组专用。"],
    Components: ["零件", "角色持有的零件数量。"],
    Luck: ["幸运", "角色的幸运数值。"],
    MinItemCount: ["随机最少件数", "非正值按 1 处理。"],
    MaxItemCount: ["随机最多件数", "非正值使用道具池长度。"],
    AlarmDistance: ["警戒距离", "调整角色的警戒范围，实际单位待核。"],
  };
  const flags = {
    UseNamePool: ["使用名字池", "启用后有候选名才可抽取。保留原固定姓名。"],
    CanControlInBattle: [
      "战斗中可操作",
      "控制战斗中的操作权限，不改变敌我归属。",
    ],
    SetMultiple: [
      "一次解锁多条",
      "开启时看 data，关闭时看单个 ClueKey，保留另一侧配置。",
    ],
    IsLocked: ["锁定物品", "把此项标记为锁定。"],
    OverrideCharacterType: ["覆盖角色类型", "是否采用预设中的类型。"],
    IsMonster: ["敌方战技标记", "与法术、道具标记一起决定招式类别。"],
    IsMagic: ["法术标记", "按法术类别解释编号。"],
    IsItemUsage: ["使用道具", "启用时核对物品与效果位置。"],
    IsThrowItem: ["投掷道具", "投掷与普通使用分开处理。"],
    RandomUseItem: ["随机使用道具", "随机选取时仍保留指定道具编号。"],
    PriorityAction: ["优先行动", "与偏好权重分开记录。"],
    UseOncePerBattle: ["每战仅一次", "限制这项行动的使用次数。"],
    FixedOrderAction: ["按顺序行动", "非随机时，开启为固定顺序，关闭按权重。"],
    RandomAction: ["随机选招", "随机模式优先于固定顺序。"],
    ReserveAfterSelect: ["选后保留", "选中后仍保留该项。"],
  };
  const internals = {
    __type: [
      "类型签名",
      "决定记录按哪种结构读取。保留类型、程序集和原有顺序。",
    ],
    SyncVersion: ["同步版本", "保留同步元数据。"],
    AutoNetworkSyncNetKey: ["网络同步键", "随原记录保存，勿自行分配。"],
    EditorSheetKey: ["编辑表键", "样本均为空，具体引用对象未确认。"],
    _baseKey: ["动作内部键", "保持原动作标识，避免无意改变事件联系。"],
    WaitNetworkPlayer: ["等待联机玩家", "联机选项，具体作用时机待核。"],
    OnlyOwner: ["仅所有者", "联机归属标记，具体限制待核。"],
    IsTempDiscarded: ["暂弃标志", "编辑器内部标记，加载影响待核。"],
    IsMobile: ["移动端标记", "保留平台标志，加载影响待核。"],
    HasExplicitBaseAttributes: ["显式基础属性标记", "记录是否提供了基础属性。"],
    ProjectionSchemaVersion: ["预设映射版本", "用于区分映射版本。"],
    FullConfigData: [
      "完整配置快照",
      "封装独立的字段快照。不能当作当前生效值直接覆盖。",
    ],
    Fields: ["快照字段", "保存每项的声明类型、名字、类型和字节内容。"],
    DeclaringTypeName: ["声明类型", "该字段所属的类型。"],
    FieldName: ["快照字段名", "快照对应的字段名。"],
    FieldTypeName: ["字段类型名", "用于解释快照内容。"],
    ValueBytes: ["序列化内容", "不透明的字节载荷，不在表单解码或重写。"],
    UseSimplifiedConfig: ["使用简化配置", "切换可能改变生效值。"],
    HasSimplifiedConfigData: ["含简化数据", "会影响外观等字段的回填。"],
    HasFullConfigData: ["含完整配置", "标记记录是否含完整配置。"],
    SheetDataFlags: ["数据标志位", "保留所有位，避免丢失未知标志。"],
    ForceFullConfigModeOnLoad: [
      "加载时强制完整配置",
      "可能改变读取模式，不随表单开关修改。",
    ],
  };
  const groups = {
    Data: ["文件根", "包含本条角色记录和外层类型。"],
    value: ["角色数据", "人物与敌人共用的角色内容。"],
    PresetData: ["简化预设", "简化模式下的基础信息和功能配置。"],
    BasicConfig: ["预设基础资料", "可向角色资料提供初始值。"],
    BasicRandomConfig: ["随机生成配置", "指定优势、劣势和随机特征。"],
    FunctionConfig: ["预设功能", "按功能组织物品、法术、状态、特质与战斗。"],
    ItemConfig: ["物品预设", "控制初始道具与随机池。"],
    MagicConfig: ["法术预设", "选择预设法术。"],
    BuffConfig: ["状态预设", "选择预设状态。"],
    TraitConfig: ["特质预设", "选择预设特质。"],
    BattleConfig: ["战斗预设", "含警戒距离和 AI。"],
    AI: ["战斗 AI", "安排普通行动和按键切换的特殊策略。"],
    CommonActions: ["常规行动", "通常使用的行动，按位置区别重复项。"],
    Strategys: ["特殊策略", "按策略键区分行动组合，切换可能由其他事件触发。"],
    Actions: ["策略行动", "只属于当前特殊策略，保留顺序。"],
    PreferData: ["目标偏好", "技能先限定目标，偏好只在适用的单体选择中生效。"],
    BattleClueOption: [
      "战斗解锁线索",
      "本角色关联的线索动作，实际触发时机需试玩。",
    ],
    data: ["多条线索", "多条模式下逐项选择。"],
    SkillSets: ["探索技能", "探索技能编号与技能数值成对保存。"],
    ItemBagConfigs: ["预设背包", "每项记录道具编号和是否锁定。"],
    ItemWeaponConfigs: ["预设武器", "每项记录武器编号和是否锁定。"],
    ItemEquipmentConfigs: ["预设装备", "每项记录装备编号和是否锁定。"],
  };

  const both = "Both",
    mod = "Mod",
    game = "游戏本体",
    none = "无",
    unknown = "待核";
  function describe([path, m, g, type]) {
    const short = path.replace(/^Data\.value\./, ""),
      root = short.split(".")[0].replace("[]", ""),
      leaf = short.split(".").at(-1).replace("[]", ""),
      element = path.endsWith("[]"),
      array = type.includes("array"),
      preset = root === "PresetData",
      ai = /(^|\.)AI(\.|$)/.test(short),
      action = short.includes("Actions[].");
    let group = preset
      ? 6
      : ai
        ? 4
        : root === "BattleClueOption"
          ? 5
          : root.startsWith("Item") ||
              ["BaseWeapon", "MinItemCount", "MaxItemCount"].includes(root)
            ? 2
            : root === "SkillSets" || (lists[root] && root !== "Career")
              ? 3
              : stats[root] ||
                  ["WalkSpeed", "DB_Extra", "CanControlInBattle"].includes(root)
                ? 1
                : internals[root] || path.split(".").length < 3
                  ? 7
                  : 0;
    const prefix = preset
      ? "预设 · "
      : short.includes("Strategys[]")
        ? "策略 · "
        : "";
    const ev = ai
      ? "AI"
      : preset
        ? "预设"
        : group === 7
          ? "格式"
          : group === 5
            ? "线索"
            : group === 3
              ? "技能"
              : group === 2
                ? "道具"
                : group === 1
                  ? "属性"
                  : "角色";
    const restore = "不补缺项，恢复本行原值。";
    const numberCheck = "改动时检查 32 位整数，允许负值。";
    function row(
      name,
      help,
      widget,
      scope = none,
      from = "手动填写，无候选。",
      check = "编辑时提示，保存时保留原类型。",
      reset = restore,
      lookup = "",
      evidence = ev,
    ) {
      const control = type.includes("object")
        ? "group"
        : array
          ? "list"
          : lookup
            ? enums[lookup]
              ? "enum"
              : "reference"
            : leaf === "TarKey"
              ? "textKey"
              : leaf === "InputText" &&
                  ["CharacterDes", "BattleTips"].includes(root)
                ? "textarea"
                : leaf === "DB_Extra"
                  ? "dice"
                  : leaf === "WalkSpeed"
                    ? "decimal"
                    : leaf === "FixedOrderAction"
                      ? "mode"
                      : leaf === "RandomAction"
                        ? "derived"
                        : type === "boolean"
                          ? "toggle"
                          : type === "number"
                            ? "integer"
                            : "text";
      const readOnly =
        preset ||
        root === "FullConfigData" ||
        short.includes("Strategys") ||
        [
          "CharacterId",
          "Characteristic",
          "ReferenceType",
          "RandomAction",
        ].includes(leaf) ||
        (lists[root] && leaf === "Type") ||
        (action &&
          [
            "Name",
            "IsMonster",
            "IsMagic",
            "IsItemUsage",
            "IsThrowItem",
            "RandomUseItem",
            "ItemConfigIndex",
            "ItemId",
          ].includes(leaf));
      return {
        path,
        short,
        m: +m,
        g: +g,
        type,
        group: groupNames[group],
        name: prefix + name,
        help,
        control,
        readOnly: !!readOnly,
        widget,
        scope,
        from,
        check,
        reset:
          !readOnly &&
          (["integer", "decimal"].includes(control) ||
            (control === "reference" && lookup === "skill"))
            ? "格式错误时，离开或回车恢复上次有效值。" + reset
            : reset,
        lookup,
        evidence,
      };
    }
    const readonly = (
      name,
      help,
      scope = none,
      from = "原文直接读取，不生成候选。",
    ) => ({
      ...row(
        name,
        help,
        "只读 · 源码保留",
        scope,
        from,
        "打开时展示，不参与表单写入。",
        "保留原始表示与缺省状态。",
      ),
      control: "readonly",
      readOnly: true,
    });
    const ref = (name, help, key, rule = "", scope = both) =>
      row(
        name,
        help,
        type.includes("object")
          ? "引用分组"
          : array
            ? "可搜索多选列表"
            : key === "portrait"
              ? "头像键搜索与选择"
              : "搜索选择＋原值",
        scope,
        source[key] +
          (key === "own"
            ? " 可跳转到角色战技、敌方战技或法术。"
            : " 可跳转到 " +
              types[key].label +
              "（" +
              types[key].page +
              "）。"),
        (["model", "prefab", "clue", "portrait"].includes(key)
          ? "核对键名和来源。"
          : "改动编号检查 Int32。") +
          rule +
          " 查不到只提示，保存保留原值。",
        "不自动选首项。恢复原键或编号。",
        key,
      );
    const enumeration = (name, help, from, key) =>
      row(
        name,
        help,
        array ? "多选标签" : "枚举选择",
        game,
        from,
        "选择时显示名称和数字。未知旧编号原样保留。",
        restore,
        key,
      );
    if (leaf === "Characteristic")
      return row(
        textNames[root] + " · 译文区分标记",
        "同一个文本键可以匹配多行，用此标记选中对应行。样本均为空。",
        "只读 · 随译文核对",
        both,
        "LocalizationHandler.GetValue 取同键候选，GameHelper.GetTarSheet 逐行匹配 Characteristic。",
        "核对所选键下的同名标记。旧人物工具不支持自定义绑定，勿自动改写。",
        "保留原值，不把 null 写成空字符串。",
      );
    if (internals[leaf])
      return readonly(
        ...internals[leaf],
        leaf === "EditorSheetKey" ? unknown : none,
      );
    if (leaf === "CharacterId")
      return row(
        "角色编号",
        "此处定义角色。房间人物实例通过 RoleConfigId 找它。",
        "数字＋重复提示",
        none,
        "手动分配。比对当前 Mod 的 Game/Charator 文件名及 CharacterId。",
        "检查 Int32、同号记录和文件名。改名时提示现有引用。",
        "不自动编号，恢复原编号。",
      );
    if (leaf === "CharacterType")
      return enumeration(
        "角色类型",
        "影响可用战技，不能只据类型判断敌我。",
        "ERoleType · 0 人类、1 怪物、2 神话生物、3 旧日支配者、4 调查员、5 伙伴。",
        "CharacterType",
      );
    if (leaf === "CharacterTags")
      return enumeration(
        "角色标签",
        "为角色附加游戏预设的特性。",
        "ERoleTag · 0–10，见候选列表。",
        "CharacterTags",
      );
    if (leaf === "CustomTags")
      return row(
        "自定义标签",
        "由作者命名，保留大小写和重复顺序。",
        array ? "标签列表" : "单行文本",
        none,
        "手填，可参考当前 Mod 已用字符串。",
        "空项和重复仅提示。",
      );
    if (leaf === "RoleModeName" || leaf === "RoleModelName")
      return ref(
        "模型名称",
        "优先使用显式名称。为空时核对简化预设和模型资源键。",
        "model",
        "同名时核实实际模型。",
      );
    if (/(IconReference|ModelPathReference)/.test(short)) {
      const icon = short.includes("CharacterIconReference");
      if (leaf === "ReferenceType")
        return row(
          "资源类别",
          "区分头像和角色模型，不能单独猜填。",
          "只读 · 随资源核对",
          game,
          icon
            ? "ETextureReferenceType.HeadIcon。样本另有 0。"
            : "EPrefabReferenceType.RoleModel。样本另有 0。",
          "换资源时按登记的类别核对，未知值不转换。",
        );
      return ref(
        icon ? "头像资源" : "模型资源",
        icon
          ? "记录中的头像引用。显示头像还要核对外观的 HeadIcons 和房间覆盖。"
          : "备用模型键。核对显式外观名称是否生效。",
        icon ? "portrait" : "prefab",
      );
    }
    if (textNames[root]) {
      const n = textNames[root];
      if (leaf === "SheetKey")
        return readonly(
          n + " · 表键",
          "角色文本的 GetSheetKey() 固定返回 CharacterDataKey。原 SheetKey 保留。",
          game,
          "LocalizationCharacterKeyData.GetSheetKey() · CharacterDataKey。",
        );
      if (leaf === "TarKey")
        return row(
          n + " · 文本键",
          "查找译文用的键。为空时游戏可生成键。修改可能影响共用文本。",
          "键名提示＋原值",
          both,
          "译文来自游戏本体语言包及 Mod 的 Localization_*.xlsx。离线提示只列本体和 MDJX 同字段出现过的 TarKey，不能证明译文存在。重名时核对 Characteristic。",
          "输入时提示同字段已用键。离线不判断译文是否存在，不自动生成键。",
        );
      if (leaf === "InputText")
        return row(
          n,
          root === "CharacterNamePool"
            ? "名字池的一项，只有启用名字池时才参与选择。"
            : root === "BattleTips"
              ? "给玩家的战斗提示，保留顺序。"
              : "编辑显示原文，已有译文需要另行同步。",
          root === "CharacterDes" || root === "BattleTips"
            ? "多行文本"
            : "单行文本",
          none,
          "手动输入，译文按实际文本键查。",
          "保留换行和空值。修改后请核对译文。",
        );
      return row(
        n + (array ? "列表" : "文本组"),
        "文本内容与本地化键成组保留。",
        array ? "可排序列表" : "本地化分组",
        none,
        "本记录的 InputText、TarKey 和 SheetKey。",
        "增删时保持文字与键对应，不重排其他条目。",
      );
    }
    if (
      preset &&
      ["CharacterName", "CharacterDesc", "BattleTips"].includes(leaf)
    )
      return row(
        {
          CharacterName: "角色名",
          CharacterDesc: "人物描述",
          BattleTips: "战斗提示",
        }[leaf],
        "预设内存放普通字符串，与完整记录的本地化结构不同。",
        array ? "文本列表" : "文本框",
      );
    if (stats[leaf])
      return row(
        ...stats[leaf],
        "整数输入",
        none,
        "手动输入。",
        numberCheck + (/ItemCount/.test(leaf) ? " 上下限倒置时提示。" : ""),
        leaf === "Speed_Extra"
          ? "缺失时旧工具显示 0，不自动补写。"
          : preset &&
              [
                "Strength",
                "Dexterity",
                "Intelligence",
                "WillPower",
                "Constitution",
              ].includes(leaf)
            ? "预设构造初值 50。现有值恢复原文。"
            : restore,
      );
    if (leaf === "WalkSpeed")
      return row(
        "移动速度",
        "影响场景移动，与战斗速度加成分开。",
        "小数输入",
        none,
        "手动输入。",
        "编辑时检查有限数值，不猜范围。",
        "构造初值 1，已有值按原值恢复。",
      );
    if (leaf === "DB_Extra")
      return row(
        "徒手伤害覆盖",
        "留空按力量估算，例 1D6+2。",
        "骰式输入",
        none,
        "手填。可参考当前 Mod 已用骰式。",
        "旧工具接受整数、骰式和加项，最多 128 字符。超出支持范围仅提示。",
        "恢复原值，区分 null 与空串。",
      );
    if (flags[leaf])
      return row(
        ...flags[leaf],
        ["RandomAction", "FixedOrderAction"].includes(leaf)
          ? "联合模式单选"
          : /IsMonster|IsMagic|IsThrowItem|IsItemUsage/.test(leaf)
            ? "随行动类型联动"
            : "开关",
        none,
        "布尔值 true / false。",
        ai
          ? "核对同一行动与作用条件，不清空未启用的参数。"
          : "切换时保留关联数据，保持布尔类型。",
      );
    if (leaf === "BaseWeapon" || leaf === "ItemId" || leaf === "ItemPoolIds")
      return ref(
        leaf === "BaseWeapon"
          ? "基础武器"
          : leaf === "ItemPoolIds"
            ? "随机道具编号"
            : "道具编号",
        leaf === "BaseWeapon"
          ? "独立于携带列表，角色配置构造初值为 100。"
          : ai
            ? "指定使用或投掷的道具，随机使用时保留旧值。"
            : "指定预设物品。",
        "item",
      );
    if (leaf === "SkillSets" && element)
      return row(
        "探索技能条目",
        "成对维护技能和数值。",
        "分组",
        none,
        "本行 Id 与 Value。",
        "保留原行位置。",
      );
    if (root === "SkillSets" && leaf === "Id")
      return enumeration(
        "探索技能",
        "固定技能种类，选择名称后写入对应编号。",
        source.explore,
        "explore",
      );
    if (root === "SkillSets" && leaf === "Value")
      return row(
        "技能数值",
        "角色对本行探索技能的掌握程度。",
        "整数输入",
        none,
        "手动输入。",
        numberCheck + " 不自行限定 0–100。",
      );
    if (lists[root]) {
      const [n, key, h] = lists[root];
      if (leaf === "Type")
        return row(
          n + " · 表类别",
          "标明编号所属的数据表。不同版本样本有差异。",
          "只读 · 保留原值",
          game,
          "ESheetType 枚举。按父字段确定目标表，不能用旧数字推断表名。",
          "不自动重编号。",
        );
      return ref(
        n + (element ? "编号" : ""),
        h,
        key,
        ["battle", "skill", "magic"].includes(key)
          ? " 候选排除 IsCover 和非正编号。检查常规与策略行动占用。"
          : "",
      );
    }
    if (leaf === "CareerId") return ref("职业编号", "关联职业。", "career");
    if (["MagicIds", "BuffIds", "TraitIds"].includes(leaf))
      return ref(
        { MagicIds: "法术", BuffIds: "状态", TraitIds: "特质" }[leaf],
        "预设功能中选择的记录。",
        { MagicIds: "magic", BuffIds: "buff", TraitIds: "trait" }[leaf],
      );
    if (leaf === "ClueKey")
      return ref(
        "线索键",
        "按单条或多条模式选择当前剧情使用的线索。",
        "clue",
        "不确定所属模块时不代选。",
        mod,
      );
    if (ai) {
      if (leaf === "Key")
        return row(
          "策略键",
          "供事件、战技或状态切换策略，改名前核对使用位置。",
          "输入＋反查",
          none,
          "作者定义。比对本角色 AI.Strategys[].Key。",
          "重名、空名和已有调用只提示。",
        );
      if (leaf === "Name")
        return row(
          "行动名称",
          "与招式编号、类别一起更新，不能只凭名字定位。",
          "招式联动",
          both,
          source.own,
          "选择后核对名称与编号。找不到时保留原名。",
        );
      if (leaf === "Id")
        return ref(
          "行动招式",
          "先查法术标记，再区分敌方或角色战技。道具动作另看 ItemId。",
          "own",
          " 核对本角色是否配置此招。",
        );
      if (leaf === "ItemConfigIndex")
        return row(
          "道具效果序号",
          "从指定道具选择哪一个效果。",
          "按下标选择",
          both,
          "跟随 ItemId 实际来源，读取该物品的 ConfigData[] 下标。快照未收录效果列表，示例只读。",
          "能读到目标时提示下标越界。",
          "构造初值 −1，恢复原位置。",
        );
      if (leaf === "Type")
        return enumeration(
          "目标偏好",
          "仅适用的单体行动使用。5 查道具，6 查角色，7 查状态。",
          "MOD.AI.EActionPreferType · 0–7，见候选列表。",
          "prefer",
        );
      if (leaf === "Ids")
        return row(
          "目标匹配编号",
          "偏好 5 按持有道具筛选，6 按角色筛选。其他类型保留但不使用此列表。",
          array ? "联动多选" : "联动选择",
          both,
          "5 → " +
            source.item +
            " 6 → " +
            source.person +
            " 按类型跳转到物品或人物。",
          "切换偏好时保留原列表，编号检查 Int32。",
          restore,
          "preferIds",
        );
      if (leaf === "BuffId")
        return ref("目标状态", "偏好类型为 7 时才按状态筛选。", "buff");
      if (leaf === "BuffType")
        return enumeration(
          "状态筛选",
          "仅在状态偏好下使用。",
          "MOD.AI.EActionPreferBuffType，按 battle-target-preference.ts 的分支显示。",
          "buffFilter",
        );
      if (["Priority", "MinRound", "MaxRound"].includes(leaf))
        return row(
          ...{
            Priority: ["优先权重", "优先级模式下数值大者靠前。"],
            MinRound: ["最早回合", "行动从该回合起可用。"],
            MaxRound: ["最晚回合", "0 表示不限制。"],
          }[leaf],
          "整数输入",
          none,
          "手动输入。",
          numberCheck + " 检查适用模式和回合上下限。",
          leaf === "MinRound" ? "构造初值 1，已有值保留。" : restore,
        );
    }
    if (leaf === "FunctionTags")
      return enumeration(
        "启用的预设功能",
        "指定预设含哪些功能组。",
        "MOD.ECharacterPresetFunctionTag，按声明顺序。",
        "FunctionTags",
      );
    if (/^(Strength|Weaknesse|Positive|Negative)/.test(leaf)) {
      const n = {
        StrengthAttrs: "优势属性",
        WeaknesseAttrs: "劣势属性",
        StrengthSkills: "优势技能",
        WeaknesseSkills: "劣势技能",
        PositiveProfiles: "正面特征",
        NegativeProfiles: "负面特征",
      }[leaf];
      return enumeration(
        n,
        "影响预设生成范围，保留已有选择。",
        leaf.endsWith("Attrs")
          ? "EHeroAttribute 枚举。"
          : leaf.endsWith("Skills")
            ? source.explore
            : leaf.startsWith("Positive")
              ? "EPositiveProfile 枚举。"
              : "ENegativeProfile 枚举。",
        leaf.endsWith("Skills") ? "explore" : "",
      );
    }
    if (groups[leaf])
      return row(
        ...groups[leaf],
        array ? "有序列表" : "分组",
        none,
        "当前文件中此结构的子字段。",
        "按原类型及顺序保留，逐项检查子字段。",
      );
    throw Error("Unclassified field " + path);
  }
  const fields = characterPaths
    .split("\n")
    .map((line) => describe(line.split(" ")));
  const paths = new Map(fields.map((r) => [r.short, r]));
  function field(path) {
    return paths.get(
      path.replace(/^Data\.value\./, "").replace(/\[\d+\]/g, "[]"),
    );
  }
  function kindFor(lookup, owner = {}) {
    if (lookup === "own") {
      if (owner.IsItemUsage || owner.IsThrowItem) return;
      return owner.IsMagic ? "magic" : owner.IsMonster ? "skill" : "battle";
    }
    if (lookup === "preferIds")
      return owner.Type === 5
        ? "item"
        : owner.Type === 6
          ? "person"
          : undefined;
    if (Object.hasOwn(types, lookup)) return lookup;
  }
  function target(r, owner) {
    const kind = kindFor(r.lookup, owner);
    if (kind) return { kind, ...types[kind] };
  }
  function locked(r, owner = {}) {
    if (r.readOnly) return true;
    if (r.lookup === "own" || r.lookup === "preferIds")
      return !kindFor(r.lookup, owner);
    if (/PreferData\.Buff/.test(r.short)) return owner.Type !== 7;
    const resource = types[r.lookup]?.resource;
    return (
      !!resource &&
      r.control === "reference" &&
      ![0, resource].includes(owner.ReferenceType)
    );
  }

  // Inputs are projected by the shared snapshot reader and the current Mod adapter.
  // Preserve every origin for navigation. Only the bare key is stored in ES3.
  function candidates(snapshot, local = {}) {
    const sources = { base: "游戏本体", MDJX: "MDJX", Mod: "当前 Mod" };
    const byKind = new Map(),
      choices = new Map();
    const matches = (kind, key) => byKind.get(kind)?.get(key) ?? [];
    for (const [kind, definition] of Object.entries(types)) {
      const order =
        kind === "clue"
          ? ["Mod"]
          : kind === "person"
            ? ["base", "MDJX", "Mod"]
            : definition.resource
              ? ["Mod", "MDJX", "base"]
              : ["Mod", "base", "MDJX"];
      const map = new Map();
      byKind.set(kind, map);
      for (const source of order) {
        const values = source === "Mod" ? local : snapshot[source].values;
        for (const [key, name, itemType] of values[kind] ?? []) {
          if (!map.has(key)) map.set(key, []);
          const category = ["", "道具", "武器", "装备"][itemType];
          const title =
            (category ? category + " · " : "") +
            (name || (typeof key === "number" ? "未命名" : definition.label));
          map.get(key).push({
            ...definition,
            key,
            title,
            itemType,
            source,
            label: sources[source],
            kind,
          });
        }
      }
      choices.set(
        kind,
        Array.from(map, ([key, hits]) => [
          key,
          hits[0].title,
          [...new Set(hits.map((h) => h.label))].join(" / "),
        ]),
      );
    }
    function options(lookup, character = {}, owner = {}, path = "") {
      if (lookup === "own")
        return Object.entries(slots).flatMap(([kind, slot]) => {
          const ids = character[slot]?.Ids;
          if (!Array.isArray(ids)) return [];
          return [...new Set(ids)].flatMap((id) => {
            const hit = matches(kind, id)[0];
            return hit ? [[kind + ":" + id, hit.title, hit.label]] : [];
          });
        });
      if (Object.hasOwn(enums, lookup))
        return Object.entries(enums[lookup]).map(([key, name]) => [
          Number(key),
          name,
          game,
        ]);
      const kind = kindFor(lookup, owner),
        rows = choices.get(kind) ?? [];
      if (kind === "item" && /Weapon|Equipment/.test(path)) {
        const preferred = path.includes("Weapon") ? 2 : 3;
        const rank = ([id]) =>
          Number(matches(kind, id)[0]?.itemType === preferred);
        return rows.toSorted((a, b) => rank(b) - rank(a));
      }
      return rows;
    }
    return { matches, options };
  }

  // A malformed draft cannot replace a committed row. Missing evidence only warns.
  function validate(r, raw, previous, { catalog, owner, character } = {}) {
    const error = (message) => ({ level: "error", message, value: previous });
    if (!r || locked(r, owner) || ["group", "list"].includes(r.control))
      return error("此处保留原值。");
    const text = String(raw ?? "");
    let value = raw;
    if (r.control === "decimal") {
      if (
        !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(text) ||
        !Number.isFinite(Number(text))
      )
        return error("请填有限数值。");
      value = Number(text);
    } else if (r.type === "number") {
      if (!/^[+-]?\d+$/.test(text) || !int32(Number(text)))
        return error("请填 32 位整数（−2147483648 至 2147483647）。");
      value = Number(text);
    } else if (r.type === "boolean") {
      if (typeof raw !== "boolean") return error("请使用开关。");
    } else if (r.type.includes("string")) {
      value =
        !text && previous === null && r.type.includes("null") ? null : text;
    }
    const warn = (message) => ({ level: "warning", value, message });
    if (r.control === "dice" && text && !validBattleDice(text))
      return warn("超出常见骰式，建议核对。");
    if (r.control === "enum" && !Object.hasOwn(enums[r.lookup], value))
      return warn("未收录的枚举值，原值可保留。");
    if (r.control === "reference" && catalog) {
      const kind = kindFor(r.lookup, owner);
      const hits = catalog.matches(kind, value);
      if (!hits.length)
        return warn(
          !text ? "未指定，可保留空值。" : "当前范围内未找到，值可保留并保存。",
        );
      if (
        r.lookup === "own" &&
        !catalog
          .options("own", character)
          .some(([key]) => key === kind + ":" + value)
      )
        return warn("本角色未配置此招式，请核对技能列表。");
      if (hits.length > 1)
        return warn("多个来源使用同一键，保存只写键值。请查看各来源。");
      if (hits[0].source === "MDJX")
        return warn("来自 MDJX，请确认玩家拥有此 DLC。");
    }
    return { level: "ok", value, message: "" };
  }
  function select(r, key, { owner = {}, character, catalog }) {
    if (
      !r ||
      locked(r, owner) ||
      key === "" ||
      !["enum", "reference"].includes(r.control)
    )
      return;
    const option = catalog
      .options(r.lookup, character, owner)
      .find(([value]) => String(value) === key);
    if (!option) return;
    if (r.lookup === "own") {
      const [kind, id] = option[0].split(":");
      if (!int32(Number(id))) return;
      return {
        value: Number(id),
        patch: {
          Name: option[1],
          IsMonster: kind === "skill",
          IsMagic: kind === "magic",
        },
      };
    }
    const result = validate(r, option[0], undefined, {
      owner,
      character,
      catalog,
    });
    if (result.level === "error") return;
    const resource = types[r.lookup]?.resource;
    if (resource && owner.ReferenceType === 0)
      return { value: result.value, patch: { ReferenceType: resource } };
    return { value: result.value };
  }
  function entryRule(path) {
    const suffix =
      {
        SkillSets: ".Id",
        "AI.CommonActions": ".Id",
        "BattleClueOption.data": ".ClueKey",
      }[path] ?? "";
    return field(path + "[]" + suffix);
  }
  function newEntry(path, key, context) {
    const list = field(path);
    if (list?.control !== "list" || locked(list, context.owner)) return;
    if (path === "CustomTags") return "";
    if (path === "CharacterNamePool" || path === "BattleTips")
      return { TarKey: "", SheetKey: "", InputText: "" };
    const hit = select(entryRule(path), key, context);
    if (!hit) return;
    if (path === "SkillSets") return { Id: hit.value, Value: 0 };
    if (path === "BattleClueOption.data") return { ClueKey: hit.value };
    // MDJX Charator/458489003 supplies the action shape. Start with no preference.
    if (path === "AI.CommonActions")
      return {
        ...hit.patch,
        Id: hit.value,
        IsItemUsage: false,
        IsThrowItem: false,
        RandomUseItem: false,
        ItemId: 0,
        ItemConfigIndex: -1,
        PreferData: { Type: 0, Ids: [], BuffId: 0, BuffType: 0, Priority: 10 },
      };
    return hit.value;
  }
  return {
    entryRule,
    newEntry,
    columns,
    fields,
    groupNames,
    enums,
    types,
    field,
    target,
    locked,
    candidates,
    validate,
    select,
  };
}

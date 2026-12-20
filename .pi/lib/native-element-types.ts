import type { ReaderBuild } from "./game-build";
import { addedTypes } from "./es3-27439983";

// Types from the game build that deserialize into the two element hierarchies
// that this check understands. Build 21475384, Assembly-CSharp.dll SHA-256
// 456552dae90bcdc19835eaf67ded204f2614933319c6bf61daff8cd295518fff.
//
// Derived with the repo's api-probe (ICSharpCode.Decompiler): walk every type's
// direct base and keep the transitive subclasses of GamePlayEvent.BaseOption and
// BaseBranchCheck. The readers that consume these hierarchies are
// ES3UserType_GamePlayTag_TouchTriggerConfig.ReadObject (Opts, TagChecks),
// ES3UserType_GamePlayEvent_Check_CheckOption.ReadObject (ConfigChecks,
// ConfigSuccessOpts, ConfigFailOpts), ES3UserType_GamePlayEvent_OptionData.ReadObject
// (Checks, ConfigFuncs), ES3UserType_GamePlayEvent_BranchContent.ReadObject
// (ConfigChecks) and ES3UserType_MOD_ResultFuncData.ReadObject (GreatSuccessOpts,
// SuccessOpts, FailOpts, GreatFailOpts). BaseBranchCheck has no namespace in this
// build.
const optionTypes: readonly string[] = [
  "GamePlayEvent.ActiveTargetSelectOption",
  "GamePlayEvent.ActiveTutorialTipPanelOption",
  "GamePlayEvent.AddEventContentOption",
  "GamePlayEvent.AddLibraryRoleOption",
  "GamePlayEvent.AddShopItemsOption",
  "GamePlayEvent.BaseOption",
  "GamePlayEvent.Battle.AddRoleInBattle",
  "GamePlayEvent.Battle.BuffChangeInBattle",
  "GamePlayEvent.Battle.ChangeImmuDeathInBattle",
  "GamePlayEvent.Battle.ConvertToBattleSkillOption",
  "GamePlayEvent.Battle.SetAIStrategyKeyOption",
  "GamePlayEvent.Battle.SkillGrowUpOption",
  "GamePlayEvent.CallbackOption",
  "GamePlayEvent.ChangeRoleValueOption",
  "GamePlayEvent.Check.CheckOption",
  "GamePlayEvent.Check.CheckSwitchOption",
  "GamePlayEvent.ChooseTutorialOption",
  "GamePlayEvent.ClearAvgShowContent",
  "GamePlayEvent.CloseCharacterInfoPanelOption",
  "GamePlayEvent.CloseCharacterItemPanelOption",
  "GamePlayEvent.CloseSelectPanelOpiton",
  "GamePlayEvent.CloseShopOption",
  "GamePlayEvent.CreateRoleOption",
  "GamePlayEvent.DamageOption",
  "GamePlayEvent.DarkDiceCheckOption",
  "GamePlayEvent.DelayOption",
  "GamePlayEvent.DiceCheckOption",
  "GamePlayEvent.Drop.AddAllItemOption",
  "GamePlayEvent.Drop.AddEquipToRoleOption",
  "GamePlayEvent.Drop.AddGoldOption",
  "GamePlayEvent.Drop.AddItemOption",
  "GamePlayEvent.Drop.AddMagicOption",
  "GamePlayEvent.Drop.AddMythicalItem",
  "GamePlayEvent.Drop.AddTraitOption",
  "GamePlayEvent.Drop.ChangeItemChargeOption",
  "GamePlayEvent.Drop.DeleteItemOption",
  "GamePlayEvent.Drop.RandomDeleteItemOption",
  "GamePlayEvent.Drop.RoleGiveItemOption",
  "GamePlayEvent.Drop.StorageOption",
  "GamePlayEvent.EnterShopOption",
  "GamePlayEvent.Event.ActiveDoorRunOption",
  "GamePlayEvent.Event.ActiveTagRunOption",
  "GamePlayEvent.Event.CheckSelectOption",
  "GamePlayEvent.Event.SwitchActiveElement",
  "GamePlayEvent.Explore.BackRoomBgmOption",
  "GamePlayEvent.Explore.PlaySoundOption",
  "GamePlayEvent.Explore.SetBgmOption",
  "GamePlayEvent.Explore.StopSoundOption",
  "GamePlayEvent.ExploreOpenAVGOption",
  "GamePlayEvent.FreshSelectPanelOption",
  "GamePlayEvent.GameHelpSystemOption",
  "GamePlayEvent.Hall.ActiveMythicalItemPanel",
  "GamePlayEvent.Hall.ActivePersonChatOptions",
  "GamePlayEvent.Hall.ActivePersonDialogOptions",
  "GamePlayEvent.Hall.AddAndReduceMythologicalItem",
  "GamePlayEvent.Hall.ChangeSpacePoint",
  "GamePlayEvent.Hall.DeleteModuleSaveData",
  "GamePlayEvent.Hall.EnterMainHall",
  "GamePlayEvent.Hall.FirstPersonDialogue",
  "GamePlayEvent.Hall.HallCheckOption",
  "GamePlayEvent.Hall.OpenAndCloseHallFunction",
  "GamePlayEvent.Hall.OpenSceneBlindPanelOption",
  "GamePlayEvent.Hall.SaveHallOption",
  "GamePlayEvent.Hall.SaveHallRecord",
  "GamePlayEvent.Hall.UINetMainPanelWakeUpOption",
  "GamePlayEvent.Hall.UlockModule",
  "GamePlayEvent.Hall.UlockNewRole",
  "GamePlayEvent.Hall.UlockTextModule",
  "GamePlayEvent.Helper.ListOption",
  "GamePlayEvent.Hero.ActiveTransferMapOption",
  "GamePlayEvent.Hero.ForceHeroMoveOption",
  "GamePlayEvent.Hero.FreshHeroPosOption",
  "GamePlayEvent.Hero.FreshNpcPosOption",
  "GamePlayEvent.Hero.HeroAddBuff",
  "GamePlayEvent.Hero.NpcSwitchModelOption",
  "GamePlayEvent.Hero.OpenTransferMapPanelOption",
  "GamePlayEvent.Hero.SetTransferMapEntranceOption",
  "GamePlayEvent.Hero.StopHeroOption",
  "GamePlayEvent.LeaveEventOption",
  "GamePlayEvent.LibraryOption",
  "GamePlayEvent.ModuleClearOption",
  "GamePlayEvent.ModuleGamePlay.ChangeRuleModuleActionPoint",
  "GamePlayEvent.ModuleGamePlay.ChangeRuleModuleRoomEnterRecord",
  "GamePlayEvent.ModuleGamePlay.ClearAvgShowContent",
  "GamePlayEvent.ModuleGamePlay.CompleteTutorialOption",
  "GamePlayEvent.ModuleGamePlay.FreshRuleModuleMeshMapOption",
  "GamePlayEvent.ModuleGamePlay.LookAtRuleModuleMapNode",
  "GamePlayEvent.ModuleGamePlay.OpenMeshMapPanelOption",
  "GamePlayEvent.ModuleGamePlay.RuleModuleIntegrationOption",
  "GamePlayEvent.ModuleGamePlay.ScenarioConfigOption",
  "GamePlayEvent.ModuleGamePlay.SearchRuleModuleRoomOption",
  "GamePlayEvent.ModuleGamePlay.SetBaseLightStenth",
  "GamePlayEvent.ModuleGamePlay.SetLightByDistanceTrigger",
  "GamePlayEvent.ModuleGamePlay.SwitchRuleModuleRoomState",
  "GamePlayEvent.ModuleGamePlay.SwitchRuleModuleStage",
  "GamePlayEvent.ModuleSelectOption",
  "GamePlayEvent.NPC.AreaRoleSetStateOption",
  "GamePlayEvent.NPC.EnterFightOption",
  "GamePlayEvent.NPC.HeroCamouflageOption",
  "GamePlayEvent.NPC.HeroLookToNodeOption",
  "GamePlayEvent.NPC.LookToHeroOption",
  "GamePlayEvent.NPC.LookToTargetOption",
  "GamePlayEvent.NPC.MedicineOption",
  "GamePlayEvent.NPC.PlayAlpha",
  "GamePlayEvent.NPC.PlayAnimOption",
  "GamePlayEvent.NPC.PlayAnimtorOption",
  "GamePlayEvent.NPC.RestRoleState",
  "GamePlayEvent.NPC.RoleActionNegativeOption",
  "GamePlayEvent.NPC.RoleAttackAnimtorOption",
  "GamePlayEvent.NPC.RoleMoveByWayOption",
  "GamePlayEvent.NPC.RoleMoveRoleNearby",
  "GamePlayEvent.NPC.RoleMoveToRoomOption",
  "GamePlayEvent.NPC.RolePerformaceDataOption",
  "GamePlayEvent.NPC.RoleRelationDataOption",
  "GamePlayEvent.NPC.RoleSetRoleNearbyPos",
  "GamePlayEvent.NPC.RoleUseTransPosOption",
  "GamePlayEvent.NPC.SetRoleLayerOption",
  "GamePlayEvent.NPC.SetRoleMoveStateOption",
  "GamePlayEvent.NPC.SetRoleNpcTypeOption",
  "GamePlayEvent.NPC.SetRoleRelationStateOption",
  "GamePlayEvent.NPC.TeleportRolePosOption",
  "GamePlayEvent.NPC.UnitFlyTargetPos",
  "GamePlayEvent.NPC.UseNpcConfigEnterFightOption",
  "GamePlayEvent.NumLoopOption",
  "GamePlayEvent.OldLibraryOption",
  "GamePlayEvent.OpenDevListPanel",
  "GamePlayEvent.OpenInterludePanelOption",
  "GamePlayEvent.OpenModPanel",
  "GamePlayEvent.OpenPlayerLeavingMessage",
  "GamePlayEvent.OpenRoleBagPanel",
  "GamePlayEvent.OpenStarSkyOption",
  "GamePlayEvent.OptionsToCommandLine",
  "GamePlayEvent.OrderLoopOption",
  "GamePlayEvent.OverrideAvatarOption",
  "GamePlayEvent.PartnerOption",
  "GamePlayEvent.QuitTutorialModule",
  "GamePlayEvent.RTE.EnterRTEPlayerModActivityList",
  "GamePlayEvent.RTE.EnterRTEScene",
  "GamePlayEvent.RandomOption",
  "GamePlayEvent.Record.AutoSaveDataOption",
  "GamePlayEvent.Record.CounterOption",
  "GamePlayEvent.Record.DeleteMutiHallRecordOption",
  "GamePlayEvent.Record.DeleteMutiRecordOption",
  "GamePlayEvent.Record.DeleteRecordOption",
  "GamePlayEvent.Record.DeltaTimeOption",
  "GamePlayEvent.Record.EnableSaveOption",
  "GamePlayEvent.Record.ItemProcessLockOption",
  "GamePlayEvent.Record.ItemProcessUnlockOption",
  "GamePlayEvent.Record.RecordSwitchOption",
  "GamePlayEvent.Record.RuleModuleClueOption",
  "GamePlayEvent.Record.SaveCurRoleGameRecord",
  "GamePlayEvent.Record.SaveRecordOption",
  "GamePlayEvent.Record.SaveStageOption",
  "GamePlayEvent.Record.SaveTaskChainOption",
  "GamePlayEvent.Record.SetClueStateOption",
  "GamePlayEvent.Record.SetNodeMapPowerOption",
  "GamePlayEvent.RoleUsePerformanceStatus",
  "GamePlayEvent.RoleWeaponConfiscateOption",
  "GamePlayEvent.SanCheckOption",
  "GamePlayEvent.Save.DeleteGameSaveOption",
  "GamePlayEvent.Save.SavePointOption",
  "GamePlayEvent.SaveShopRecord",
  "GamePlayEvent.SetBribeStateOption",
  "GamePlayEvent.SetRoleLifeStateDeath",
  "GamePlayEvent.SetUIMapAutoActive",
  "GamePlayEvent.ShopChangeAllPrice",
  "GamePlayEvent.ShopPriceOption",
  "GamePlayEvent.ShopSelectOption",
  "GamePlayEvent.ShopSpeakOption",
  "GamePlayEvent.ShowContentOption",
  "GamePlayEvent.ShowDeathPanelOption",
  "GamePlayEvent.ShowEventSelectOption",
  "GamePlayEvent.ShowFullScreenEventInfoOption",
  "GamePlayEvent.ShowHintPanelOption",
  "GamePlayEvent.ShowMsgInfoOption",
  "GamePlayEvent.ShowNarratorOption",
  "GamePlayEvent.ShowSelectPanelOption",
  "GamePlayEvent.Skill.SkillCompareOption",
  "GamePlayEvent.Skill.SleightOfHandOption",
  "GamePlayEvent.Skill.StealItemOption",
  "GamePlayEvent.SwitchAvgCoverOption",
  "GamePlayEvent.SwitchContentOption",
  "GamePlayEvent.SwitchRoleModelOption",
  "GamePlayEvent.TeamOption",
  "GamePlayEvent.TextParserOption",
  "GamePlayEvent.TimeLine.ActiveHeroModelOption",
  "GamePlayEvent.TimeLine.ActiveNodeOption",
  "GamePlayEvent.TimeLine.ActiveNpcAndFadeOption",
  "GamePlayEvent.TimeLine.ActiveUnitNodeOption",
  "GamePlayEvent.TimeLine.BackCameraToHeroOption",
  "GamePlayEvent.TimeLine.BackRoomCameraSizeOption",
  "GamePlayEvent.TimeLine.CameraFollowToNodeOption",
  "GamePlayEvent.TimeLine.CameraFollowToNpcOption",
  "GamePlayEvent.TimeLine.CameraShakeOption",
  "GamePlayEvent.TimeLine.CameraSizeOption",
  "GamePlayEvent.TimeLine.CloseFirestPersonPanel",
  "GamePlayEvent.TimeLine.DeletFXOption",
  "GamePlayEvent.TimeLine.EnterAnimFirestPersonPanel",
  "GamePlayEvent.TimeLine.HideNodeOption",
  "GamePlayEvent.TimeLine.NpcEachDialogOption",
  "GamePlayEvent.TimeLine.PlayDeathFxOption",
  "GamePlayEvent.TimeLine.PlayShaderFxOption",
  "GamePlayEvent.TimeLine.PlayUnitNodeAnimatorOption",
  "GamePlayEvent.TimeLine.ScreenBlackSwitchOption",
  "GamePlayEvent.TimeLine.ScreenForwardSwitchOption",
  "GamePlayEvent.TimeLine.SetCameraBlendTimeOption",
  "GamePlayEvent.TimeLine.SetDoorStateOption",
  "GamePlayEvent.TimeLine.SetUnitNodeSpriteOption",
  "GamePlayEvent.TimeLine.SetVolumeEffectOption",
  "GamePlayEvent.TimeLine.ShowBlackScreenOption",
  "GamePlayEvent.TimeLine.ShowFXSreenOption",
  "GamePlayEvent.TimeLine.ShowFXToNodeOption",
  "GamePlayEvent.TimeLine.ShowFirestPersonPanel",
  "GamePlayEvent.TimeLine.ShowStorySwitchOption",
  "GamePlayEvent.TimeLine.ShowStoryTimePanelOption",
  "GamePlayEvent.TimeLine.ShowWhiteScreenOption",
  "GamePlayEvent.TimeLine.StorySwitchAddContentOption",
  "GamePlayEvent.TimeLine.StorySwitchPlayAnimOption",
  "GamePlayEvent.TimeLine.SwitchFirestPersonPanel",
  "GamePlayEvent.TimeLine.UnBlockOptions",
  "GamePlayEvent.TimeLine.VisibleNpcNameOption",
  "GamePlayEvent.Transfer.AwakeElmentOption",
  "GamePlayEvent.Transfer.BackCurrentActiveRoomOption",
  "GamePlayEvent.Transfer.BackToHomeOption",
  "GamePlayEvent.Transfer.ChangeRoomPath",
  "GamePlayEvent.Transfer.EditorMapPower",
  "GamePlayEvent.Transfer.EnterPersonRoom",
  "GamePlayEvent.Transfer.EnterRoomOption",
  "GamePlayEvent.Transfer.FreshTransferMapOption",
  "GamePlayEvent.Transfer.LeaveCurrentActiveRoomOption",
  "GamePlayEvent.Transfer.LeavePersonRoom",
  "GamePlayEvent.Transfer.LoadRestartGameOption",
  "GamePlayEvent.Transfer.OpenMapView",
  "GamePlayEvent.Transfer.SaveMapRecord",
  "GamePlayEvent.Transfer.SetRoomActiveOption",
  "GamePlayEvent.Transfer.SetTimeScale",
  "GamePlayEvent.Transfer.SetWeatherOption",
  "GamePlayEvent.Transfer.ShowSystemColorTips",
  "GamePlayEvent.Transfer.SwitchDeathRoomOption",
  "GamePlayEvent.Transfer.SwitchRoomIndexOption",
  "GamePlayEvent.Transfer.SwitchRoomPlotIndexOption",
  "GamePlayEvent.TransferRoleItemOption",
  "GamePlayEvent.UnlockAchievementOption",
  "GamePlayEvent.UnlockLibraryPartnerOption",
  "GamePlayEvent.UnlockPartnerOption",
  "GamePlayEvent.WorkShopExtra.ChangeRoleMoveSpeed",
  "GamePlayEvent.WorkShopExtra.CommonWhileOption",
  "GamePlayEvent.WorkShopExtra.CustomRandomOption",
  "GamePlayEvent.WorkShopExtra.FollowTargetOption",
  "GamePlayEvent.WorkShopExtra.HeroSwitchRoleModel",
  "GamePlayEvent.WorkShopExtra.PlayVideoOption",
  "GamePlayEvent.WorkShopExtra.SetTraitStateOption",
];

const branchCheckTypes: readonly string[] = [
  "BaseBranchCheck",
  "BuffCheck",
  "BuffInfoCheck",
  "Check.Battle.BattleResultCheck",
  "Check.Battle.BattleRoleCheck",
  "Check.Battle.BattleRoleLifeStateCheck",
  "Check.Battle.EnterModuleCheck",
  "Check.Battle.EnterRuleModuleCheck",
  "Check.Battle.InBattleCheck",
  "Check.Battle.LocalizationCheck",
  "Check.Battle.N_BattleRoleCheck",
  "Check.Battle.TeamInfoDataCheck",
  "Check.Battle.TimeScaleCheck",
  "Check.NPC.AlertStateCheck",
  "Check.NPC.CompleteModuleEndingNumCheck",
  "Check.NPC.CompleteModuleNumCheck",
  "Check.NPC.HaveTeammateCheck",
  "Check.NPC.MapPowerCheck",
  "Check.NPC.MapRecordCheck",
  "Check.NPC.MythicalItemTakenCheck",
  "Check.NPC.MythicalTakenCheck",
  "Check.NPC.N_ShopItemCheck",
  "Check.NPC.NodeMapPowerCheck",
  "Check.NPC.ShopItemCheck",
  "Check.NPC.ShopRecordCheck",
  "Check.NPC.TeammateCheck",
  "Check.NPC.TransferMapStateCheck",
  "ClueCheck",
  "CurRoleGameRecordCheck",
  "CurrentModuleKeyCheck",
  "DeltaTimeRecordCheck",
  "DoorOpenCheck",
  "GameObjectCheck",
  "HallModuleExpCheck",
  "HallRecordCheck",
  "HaveModuleInProgram",
  "HaveMythicalItemCheck",
  "HeroAttrCheck",
  "HeroCamouflageCheck",
  "IsHeroCheck",
  "ItemCheck",
  "ItemCountCheck",
  "LibraryHaveRoleCheck",
  "LibraryPartnerCheck",
  "LibraryRoleCheck",
  "MagicCheck",
  "ModuleClearCheck",
  "ModuleClueCheck",
  "ModuleCompleteCheck",
  "ModuleEndingCheck",
  "ModuleHaveRoleCheck",
  "ModuleInProgress",
  "ModuleSaveDataCheck",
  "MoneyCheck",
  "MoveStateCheck",
  "MythologicalItemCheck",
  "N_ItemCheck",
  "NpcAttrCheck",
  "PerformanceStatusCheck",
  "PlayerPrefsValueCheck",
  "PrefabModuleCheck",
  "QuitStateCheck",
  "RecordCheck",
  "RecyclebinLibRoleCheck",
  "RoleBagItemsStealCheck",
  "RoleCustomTagCheck",
  "RoleDynamicDataCheck",
  "RoleItemCheck",
  "RoleMoveStateCheck",
  "RolePackgeItemNumCheck",
  "RoleProfessionCheck",
  "RoleRelationStateCheck",
  "RoleRoomCheck",
  "RoleSameroomCheck",
  "RoleStateCheck",
  "RoomBranchCheck",
  "RoomCheck",
  "RuleModuleActionCostCheck",
  "RuleModuleClueCheck",
  "RuleModuleStageKeyCheck",
  "StartCheck",
  "TaskChainCheck",
  "TextModuleInProgress",
  "TimeCheck",
  "TraitCheck",
  "UnionCheck",
];

// The four element hierarchies the Buff and battle-skill readers declare. The
// generated readers read MOD.BuffEventData.Funcs as List<MOD.BaseBuffOption>,
// MOD.BattleSkillEffectData.EffectOption as
// List<BattleSkillEvent.BattleSkillBaseOption>, MOD.BuffEventData.Checks as
// List<MOD.BaseBuffCheck> and MOD.BattleSkillEffectData.EffectChecks as
// List<BattleSkillEvent.BattleSkillBaseCheck>, so each element must be a type of
// the named hierarchy. Derived against build 21475384 by walking every type of
// Assembly-CSharp to its direct base and keeping the transitive subclasses of
// each root (ICSharpCode.Decompiler 11.1.0.9782, the library the repo api-probe
// links; the probe has no subtype action). Each root derives MOD_ES3Data, every
// other base is a type of its own list, and the four sets share no name; no type
// of any set has a base in another assembly. The two condition lists were
// cross-checked against the probe's whole-assembly dump: the classes declared
// `: MOD.BaseBuffCheck` and `: BattleSkillEvent.BattleSkillBaseCheck` and their
// own subclasses are exactly the 61 and 35 names below.
const buffOptionTypes: readonly string[] = [
  "MOD.BaseBuffOption",
  "MOD.BUff_AdrenalineOption",
  "MOD.Buff_ActiveBattleAcion",
  "MOD.Buff_ActiveBottomSkillButtonsOption",
  "MOD.Buff_ActiveHUDElementsOption",
  "MOD.Buff_AddAttrMaxValueOption",
  "MOD.Buff_AddDamageValueOption",
  "MOD.Buff_AddExtraDiceBuff",
  "MOD.Buff_AddMagicEffectRound",
  "MOD.Buff_AddMarkRoleByCharacterIdOption",
  "MOD.Buff_AddMarkRoleInBattleOption",
  "MOD.Buff_AddRelationSkillPassDataOption",
  "MOD.Buff_AddRuleModuleLogOption",
  "MOD.Buff_AddSummonRoleOption",
  "MOD.Buff_AddTraitOption",
  "MOD.Buff_AddTraitTriggerCount",
  "MOD.Buff_AdditionalDamageOption",
  "MOD.Buff_BattleBehaviorDamageAddDataOption",
  "MOD.Buff_BattleRecordOption",
  "MOD.Buff_BattleSkillFixedResultOption",
  "MOD.Buff_BattleSkillSkipDiceOption",
  "MOD.Buff_BuffChangeOption",
  "MOD.Buff_BuffLayerOption",
  "MOD.Buff_CauseAttrChangeEffect",
  "MOD.Buff_CauseBuffChangeEffect",
  "MOD.Buff_ChangeAIStrategyOption",
  "MOD.Buff_ChangeAddOrReducePercentOption",
  "MOD.Buff_ChangeBattleDiceElementDataBuff",
  "MOD.Buff_ChangeBattleRoomCamBuff",
  "MOD.Buff_ChangeDiceBorderValueOption",
  "MOD.Buff_ChangeHpBottomLimitOption",
  "MOD.Buff_ChangeItemChargeOption",
  "MOD.Buff_ChangeItemOption",
  "MOD.Buff_ChangePassiveCheckSkillInBattleOption",
  "MOD.Buff_ChangeRatioAttrValueOption",
  "MOD.Buff_ChangeRatioSkillValueOption",
  "MOD.Buff_ChangeRoleModelAlpha",
  "MOD.Buff_ChangeRolePositionInBattleOption",
  "MOD.Buff_ChangeRoleTag",
  "MOD.Buff_ChangeSanBottomLimitOption",
  "MOD.Buff_ChangeSelfBaseWeapon",
  "MOD.Buff_ChangeWeaponAttackCount",
  "MOD.Buff_CheckOption",
  "MOD.Buff_ClearActionTargetOption",
  "MOD.Buff_ClearCurrentAction",
  "MOD.Buff_ClearDeathRoleImmediately",
  "MOD.Buff_ComaBuff",
  "MOD.Buff_ConvertToGameOption",
  "MOD.Buff_CoverBattleSkillOption",
  "MOD.Buff_CustomRandomOption",
  "MOD.Buff_DamageEffectOption",
  "MOD.Buff_DamageOption",
  "MOD.Buff_DamageWithRestMana",
  "MOD.Buff_DelayOption",
  "MOD.Buff_DiceCheckOption",
  "MOD.Buff_DisableBuffOption",
  "MOD.Buff_DisableOverlayBuff",
  "MOD.Buff_DisableRewardAndPunishDiceOption",
  "MOD.Buff_DisasterDelusionEffectOption",
  "MOD.Buff_EnableLuckAtkNoCostEffectOption",
  "MOD.Buff_EnemyTargetBuff",
  "MOD.Buff_EnterHideStateOption",
  "MOD.Buff_EquipFreedomOption",
  "MOD.Buff_EscapeBattleOption",
  "MOD.Buff_ExchangeOption",
  "MOD.Buff_ExploreSkillFixedResultOption",
  "MOD.Buff_FirstAidOption",
  "MOD.Buff_FixedDamageTypeOption",
  "MOD.Buff_FixedDiceResult",
  "MOD.Buff_FlashLightEffectOption",
  "MOD.Buff_ForgetBuff",
  "MOD.Buff_FortitudeTraitEffectOption",
  "MOD.Buff_FractureBuff",
  "MOD.Buff_GrabRoleOption",
  "MOD.Buff_HideBattleSkillOption",
  "MOD.Buff_HpChangeBuff",
  "MOD.Buff_HumanDirectDeathInBattleOption",
  "MOD.Buff_IgnoreMagicSanCostOption",
  "MOD.Buff_ImmuneBuffOption",
  "MOD.Buff_ImmuneDamageOption",
  "MOD.Buff_ImmuneDeathInBattleOption",
  "MOD.Buff_ImmuneSkillOption",
  "MOD.Buff_ItemChargeChangeOption",
  "MOD.Buff_LightBuff",
  "MOD.Buff_LionCheckMindBuff",
  "MOD.Buff_LionViolentBuff",
  "MOD.Buff_MadnessEffectOption",
  "MOD.Buff_MagicCostChangeOption",
  "MOD.Buff_MagicMaxDamageOption",
  "MOD.Buff_OpenUpEffectOption",
  "MOD.Buff_OralLiquidEffectOption",
  "MOD.Buff_ParasitismBuff",
  "MOD.Buff_PlayEffectShowOption",
  "MOD.Buff_PlaySoundOption",
  "MOD.Buff_PurityOfBodyOption",
  "MOD.Buff_RandomOption",
  "MOD.Buff_RandomSelectSkillAndTargetOption",
  "MOD.Buff_RemoveGrabRoleOption",
  "MOD.Buff_RemoveRecordOption",
  "MOD.Buff_RemoveRole",
  "MOD.Buff_RemoveSummonRoleInBattleOption",
  "MOD.Buff_RestoreBattleRoleOption",
  "MOD.Buff_ReversalExtraDiceBuff",
  "MOD.Buff_RewardAndPunishDiceOption",
  "MOD.Buff_RoleAttrOption",
  "MOD.Buff_RoleGoodSkillOption",
  "MOD.Buff_SaveRecordOption",
  "MOD.Buff_SetBattleSkill",
  "MOD.Buff_SetCanReduceSanInExploreState",
  "MOD.Buff_SetChangeAttrDataOption",
  "MOD.Buff_SetExtraAttackCount",
  "MOD.Buff_SetItemLastMagicOption",
  "MOD.Buff_SetLibRoleLockBuff",
  "MOD.Buff_SetRoleLifeState",
  "MOD.Buff_SetRoleToValueOption",
  "MOD.Buff_ShatteredMemorieOption",
  "MOD.Buff_ShatteredMemoryEffectOption",
  "MOD.Buff_ShowConfirmPopup",
  "MOD.Buff_ShowDialogOption",
  "MOD.Buff_ShowHUDAttValueOption",
  "MOD.Buff_ShowHUDTextOption",
  "MOD.Buff_SkipNextAction",
  "MOD.Buff_SleepOrWakeCrazyTraitOption",
  "MOD.Buff_SongofHasturOption",
  "MOD.Buff_StopSoundOption",
  "MOD.Buff_StrickBackOption",
  "MOD.Buff_SuckBloodByDamageOption",
  "MOD.Buff_SwitchRoleModelOption",
  "MOD.Buff_TarotCardOption",
  "MOD.Buff_TheKingInYellowSkillOption",
  "MOD.Buff_TimeFluctuationBuff",
  "MOD.Buff_TriggerBattleActionEffect",
  "MOD.Buff_TriggerCrazyTraitEffectOption",
  "MOD.Buff_TriggerItemLastMagicOption",
  "MOD.Buff_TriggerRandomConceptTraitEffect",
  "MOD.Buff_TriggerRandomMagicSkillWihtNoCost",
  "MOD.Buff_TriggerRoleConceptTraitEffect",
  "MOD.Buff_TriggerRuleModuleActionCostOption",
  "MOD.Buff_TriggerSpecificBuffsOption",
  "MOD.Buff_TruthBuff",
  "MOD.Buff_UnBlockOption",
  "MOD.Buff_UnEquipWeaponBuff",
  "MOD.Buff_UpdateCrazyBuffStateOption",
  "MOD.Buff_VampirismBuff",
  "MOD.Buff_WhileOption",
  "MOD.Buff_WhistleBuff",
  "MOD.Buff_WildMaskEffectOption",
  "MOD.Buff__ChangeAttackRewardDiceCountOption",
];

const battleSkillOptionTypes: readonly string[] = [
  "BattleSkillEvent.BattleSkillBaseOption",
  "BattleSkillEvent.AIRandomUseItemOption",
  "BattleSkillEvent.ActiveHUDElementsOption",
  "BattleSkillEvent.AddRoleToTeammateOption",
  "BattleSkillEvent.AddSummonRoleOption",
  "BattleSkillEvent.AncientIncantationEffectOption",
  "BattleSkillEvent.BattleRecordOption",
  "BattleSkillEvent.BattleResultOption",
  "BattleSkillEvent.BattleSkillRandom",
  "BattleSkillEvent.BattleSkill_DisableBuffOption",
  "BattleSkillEvent.BuffChangeOption",
  "BattleSkillEvent.BuffLayerDamageOption",
  "BattleSkillEvent.BulletSparyOption",
  "BattleSkillEvent.ChangeAIStrategyOption",
  "BattleSkillEvent.ChangeLifeStateOption",
  "BattleSkillEvent.ChangeMagicSkipCostCountOption",
  "BattleSkillEvent.ChangeModelAlphaOption",
  "BattleSkillEvent.ChangePassiveCheckSkillInBattleOption",
  "BattleSkillEvent.ChangeRoleTagOption",
  "BattleSkillEvent.ChangeValueOption",
  "BattleSkillEvent.CheckOption",
  "BattleSkillEvent.ChooseItemOption",
  "BattleSkillEvent.ClearCurrentActionOption",
  "BattleSkillEvent.ConfusionEffectOption",
  "BattleSkillEvent.ConvertToGameOption",
  "BattleSkillEvent.CreateShowModelOption",
  "BattleSkillEvent.CrimsonImprintEffectOption",
  "BattleSkillEvent.CriticalAttackOption",
  "BattleSkillEvent.CthughaEmberSkillEffect",
  "BattleSkillEvent.DelayOption",
  "BattleSkillEvent.DialogOption",
  "BattleSkillEvent.DiceCheckOption",
  "BattleSkillEvent.DirectDamageOption",
  "BattleSkillEvent.DisarmOption",
  "BattleSkillEvent.DrawRandomEventOption",
  "BattleSkillEvent.EscapeBattleOption",
  "BattleSkillEvent.ExecutionerHookEffectOption",
  "BattleSkillEvent.FeelPainEffectOption",
  "BattleSkillEvent.FirstAidOption",
  "BattleSkillEvent.ForceUnarmedOption",
  "BattleSkillEvent.GetRandomItemOption",
  "BattleSkillEvent.GetRoleValueCompareResultOption",
  "BattleSkillEvent.GetTargetWeaponOption",
  "BattleSkillEvent.GrabRoleOption",
  "BattleSkillEvent.InsertRoleToPositionOption",
  "BattleSkillEvent.InterceptOption",
  "BattleSkillEvent.ItemChangeOption",
  "BattleSkillEvent.LightUpSurroundEffectOption",
  "BattleSkillEvent.ListOption",
  "BattleSkillEvent.NyarlathotepAvatarSkillOption",
  "BattleSkillEvent.OpenItemSelectOption",
  "BattleSkillEvent.PlayAudioOption",
  "BattleSkillEvent.PlayEffectShowOption",
  "BattleSkillEvent.PlayRoleAnimationOption",
  "BattleSkillEvent.PsychicDominationOption",
  "BattleSkillEvent.PuppetControlOption",
  "BattleSkillEvent.RandomOption",
  "BattleSkillEvent.RecoverOption",
  "BattleSkillEvent.ReduceRuleModuleActionCostOption",
  "BattleSkillEvent.RemoveBattleRoleOption",
  "BattleSkillEvent.ReselectTargetOption",
  "BattleSkillEvent.RestoreBattleRole",
  "BattleSkillEvent.RewardAndPunishDiceOption",
  "BattleSkillEvent.ScareMagicEffectOption",
  "BattleSkillEvent.SearchBodyOption",
  "BattleSkillEvent.SetRoleLayerOption",
  "BattleSkillEvent.SetSecondaryAttributeOption",
  "BattleSkillEvent.ShowFXSreenOption",
  "BattleSkillEvent.ShowHUDTextOption",
  "BattleSkillEvent.StealOption",
  "BattleSkillEvent.StrickBackOption",
  "BattleSkillEvent.SummonFireVampireSkillOption",
  "BattleSkillEvent.SwitchRoleModelOption",
  "BattleSkillEvent.TransformRolePostionOption",
  "BattleSkillEvent.TriggerBattleActionEffect",
  "BattleSkillEvent.TriggerDeathOption",
  "BattleSkillEvent.TriggerRandomEventOption",
  "BattleSkillEvent.TriggerRoleConceptTraitEffect",
  "BattleSkillEvent.TriggerSelectItemEffect",
  "BattleSkillEvent.TriggerThrowItemEffect",
  "BattleSkillEvent.TriggerWeaponThrowEffect",
];

// The two condition hierarchies. MOD.BaseBuffCheck has 60 subclasses in this
// build and BattleSkillEvent.BattleSkillBaseCheck has 34; nothing outside MOD.*
// and BattleSkillEvent.* is in either set.
const buffCheckTypes: readonly string[] = [
  "MOD.BaseBuffCheck",
  "MOD.BuffRecordCheck",
  "MOD.Buff_AICheck",
  "MOD.Buff_BaseWeaponIDCheck",
  "MOD.Buff_BattleCanEscapeCheck",
  "MOD.Buff_BattleRecordCheck",
  "MOD.Buff_BattleResultCheck",
  "MOD.Buff_BattleRoundCheck",
  "MOD.Buff_BattleTriggerKeyCheck",
  "MOD.Buff_BuffChangeCheck",
  "MOD.Buff_BulletOrChargeCheck",
  "MOD.Buff_ChanceCheck",
  "MOD.Buff_CheckBattleActionOption",
  "MOD.Buff_CheckUseSameSkillWithLast",
  "MOD.Buff_ConvertToGameBranchCheck",
  "MOD.Buff_CurrentTargetTypeCheck",
  "MOD.Buff_CurrentWeapon",
  "MOD.Buff_DamageCheck",
  "MOD.Buff_DiceGoodAtSkillCheck",
  "MOD.Buff_DiceValueCheck",
  "MOD.Buff_EffectRoundCheck",
  "MOD.Buff_EnemyBuffCheck",
  "MOD.Buff_ExploreRelationSkillCheck",
  "MOD.Buff_FilterCheck",
  "MOD.Buff_GetStorageItemCheck",
  "MOD.Buff_HaveActionCheck",
  "MOD.Buff_HaveMarkedRoleCheck",
  "MOD.Buff_HaveRoleCheck",
  "MOD.Buff_HeroHaveEnterModuleMythicalItemCheck",
  "MOD.Buff_HitTypeCheck",
  "MOD.Buff_InSceneCheck",
  "MOD.Buff_ItemChargingCheck",
  "MOD.Buff_LayerCheck",
  "MOD.Buff_MagicGetTypeCheck",
  "MOD.Buff_NotCheck",
  "MOD.Buff_OtherBuffLayerAddCheck",
  "MOD.Buff_ProcessItemCheck",
  "MOD.Buff_RoleAttrResultCheck",
  "MOD.Buff_RoleBattleBehaviorCompleteCheck",
  "MOD.Buff_RuleModuleClueCountCheck",
  "MOD.Buff_RuleModuleStageCheck",
  "MOD.Buff_SelfBuffCheck",
  "MOD.Buff_SelfBuffTypeNumCheck",
  "MOD.Buff_SelfCharacterIdCheck",
  "MOD.Buff_SelfCheckEscape",
  "MOD.Buff_SelfHeroCheck",
  "MOD.Buff_SelfIsAllyCheck",
  "MOD.Buff_SelfLastActionCheck",
  "MOD.Buff_SelfLifeStateCheck",
  "MOD.Buff_SelfSanStateCheck",
  "MOD.Buff_SelfValueCheck",
  "MOD.Buff_SkipMagicCostCheck",
  "MOD.Buff_StealOrTransferItemCheck",
  "MOD.Buff_TargetCharacterIdCheck",
  "MOD.Buff_TargetRoleTypeheck",
  "MOD.Buff_TraitStateChangeCheck",
  "MOD.Buff_TraitStateCheck",
  "MOD.Buff_WeaponIDCheck",
  "MOD.Buff_WeaponTypeCheck",
  "MOD.DiceResultCheck",
  "MOD.TeammatesCountCheck",
];

const battleSkillCheckTypes: readonly string[] = [
  "BattleSkillEvent.BattleSkillBaseCheck",
  "BattleSkillEvent.AIStrategyKeyCheck",
  "BattleSkillEvent.BattleCanEscapeCheck",
  "BattleSkillEvent.BattleRecordCheck",
  "BattleSkillEvent.BattleRoleImmuneBuffCheck",
  "BattleSkillEvent.BattleTriggerKeyCheck",
  "BattleSkillEvent.BuffCheck",
  "BattleSkillEvent.Buff_RoleBehaviourCheck",
  "BattleSkillEvent.BulletOrChargeCheck",
  "BattleSkillEvent.CareerSpecialSkillUnlockCheck",
  "BattleSkillEvent.CheckBattleActionOption",
  "BattleSkillEvent.CheckListOption",
  "BattleSkillEvent.ConvertToGameBranchCheck",
  "BattleSkillEvent.FilterCheck",
  "BattleSkillEvent.HaveNotInTeamUnlockPartnerCheck",
  "BattleSkillEvent.HaveSuccessBattleInModel",
  "BattleSkillEvent.ItemChargingCheck",
  "BattleSkillEvent.ItemToAbominationCheck",
  "BattleSkillEvent.RoleHitTypeCheck",
  "BattleSkillEvent.RuleModuleStageCheck",
  "BattleSkillEvent.SelfAllyCheck",
  "BattleSkillEvent.SelfHaveGrabRoleCheck",
  "BattleSkillEvent.SelfHeroCheck",
  "BattleSkillEvent.SelfInStateCheck",
  "BattleSkillEvent.SelfValueCheck",
  "BattleSkillEvent.SkillTargetTypeCheck",
  "BattleSkillEvent.TargetAttrCheck",
  "BattleSkillEvent.TargetBehaviorCheck",
  "BattleSkillEvent.TargetLifeStateCheck",
  "BattleSkillEvent.TargetRoleCheck",
  "BattleSkillEvent.TargetRoleSideCheck",
  "BattleSkillEvent.TargetRoleTypeCheck",
  "BattleSkillEvent.TargetSanStateCheck",
  "BattleSkillEvent.TeammatesCountCheck",
  "BattleSkillEvent.WeaponThrowTypeCheck",
];

// The trait action and trait condition hierarchies, build 21475384. The
// generated readers read MOD.TraitEventData.Inherent, a trigger record's
// Options, the four MOD.ResultTraitFuncData branches, a buff trigger's Effects,
// a role-attribute result's Funcs and a trait check's two branches as
// List<MOD.TraitEvent.BaseTraitOption>, and MOD.TraitEvent.CheckOption.Checks as
// List<MOD.TraitEvent.BaseTraitCheck>, so each element must be a type of the
// named hierarchy. Derived with the repo api-probe by walking every type of
// Assembly-CSharp to its direct base and keeping the transitive subclasses of
// each root: 45 names under BaseTraitOption and 13 under BaseTraitCheck. Both
// roots derive MOD_ES3Data, the two sets share no name, neither shares a name
// with the six hierarchies above, and no type of either set has a base in
// another assembly. A whole-assembly decompile of every ES3UserType_* reader
// found no other serialized List field of either base; the
// MOD.TraitEvent.DiceResultCheckOption.ResultFuncs value is a Dictionary value
// and stays with the dictionary check.
const traitOptionTypes: readonly string[] = [
  "MOD.TraitEvent.ActiveBuffOption",
  "MOD.TraitEvent.AddConceptTraitOverrideEffectOption",
  "MOD.TraitEvent.AddItemOption",
  "MOD.TraitEvent.AddMagicOption",
  "MOD.TraitEvent.AddRandomItemOption",
  "MOD.TraitEvent.AddRandomTraitOption",
  "MOD.TraitEvent.AddTraitOption",
  "MOD.TraitEvent.BaseTraitOption",
  "MOD.TraitEvent.BuffTriggerCheckOption",
  "MOD.TraitEvent.ChangeBuffLayer",
  "MOD.TraitEvent.ChangeHpToFixValue",
  "MOD.TraitEvent.ChangeMaxRoleValueDataOption",
  "MOD.TraitEvent.ChangeMpToFixValue",
  "MOD.TraitEvent.ChangeRandomAttrOption",
  "MOD.TraitEvent.ChangeRandomSkillOption",
  "MOD.TraitEvent.ChangeRoleValueDataOption",
  "MOD.TraitEvent.ChangeSanToFixValue",
  "MOD.TraitEvent.CheckOption",
  "MOD.TraitEvent.CounterOption",
  "MOD.TraitEvent.DeleteRecordOption",
  "MOD.TraitEvent.DiceResultCheckOption",
  "MOD.TraitEvent.EventSelectLimitOption",
  "MOD.TraitEvent.GrowUpOption",
  "MOD.TraitEvent.OverrideMaxHpOption",
  "MOD.TraitEvent.RecoverLibRoleOption",
  "MOD.TraitEvent.RecoverOption",
  "MOD.TraitEvent.RemoveBuffOption",
  "MOD.TraitEvent.RoleAttrResultOption",
  "MOD.TraitEvent.SaveMaxSanLimitOption",
  "MOD.TraitEvent.SaveRecordOption",
  "MOD.TraitEvent.SetCharacterFixedValueOption",
  "MOD.TraitEvent.SetLifeStateOption",
  "MOD.TraitEvent.SetNeedUnlockAllOption",
  "MOD.TraitEvent.TraitToGameOption",
  "MOD.TraitEvent.Trait_AddAttrMaxValueOption",
  "MOD.TraitEvent.Trait_AdditionalBattleSuccessGetItemOption",
  "MOD.TraitEvent.Trait_ChangeSpacePointOption",
  "MOD.TraitEvent.Trait_ComeByDayAndComeOutByNightEffectOption",
  "MOD.TraitEvent.Trait_ImmuneBuffOption",
  "MOD.TraitEvent.Trait_ItemChargeChangeOption",
  "MOD.TraitEvent.Trait_TriggerSpecificBuffsOption",
  "MOD.TraitEvent.TransforLibRoleOption",
  "MOD.TraitEvent.TriggerCrazyTraitEffectOption",
  "MOD.TraitEvent.UnequipItemOption",
  "MOD.TraitEvent.WakeOrSleepOption",
];

const traitCheckTypes: readonly string[] = [
  "MOD.TraitEvent.AddTeammateCheck",
  "MOD.TraitEvent.BaseTraitCheck",
  "MOD.TraitEvent.BattleResultCheck",
  "MOD.TraitEvent.BuffCheck",
  "MOD.TraitEvent.CounterCheck",
  "MOD.TraitEvent.CurrentStateCheck",
  "MOD.TraitEvent.RecordCheck",
  "MOD.TraitEvent.RoleCheck",
  "MOD.TraitEvent.RoleValueCompareCheck",
  "MOD.TraitEvent.TraitCountCheck",
  "MOD.TraitEvent.TraitExitCheck",
  "MOD.TraitEvent.TraitRepeateCountCheck",
  "MOD.TraitEvent.Trait_FilterCheck",
];

// Build 21475384: the root and its 47 subclasses come from the installed
// assemblies' base-type metadata. All 48 types are in Assembly-CSharp.
const itemOptionTypes: readonly string[] = [
  "MOD.ItemBaseOption",
  "MOD.Item_AIReselectTargetOption",
  "MOD.Item_AddAttrMaxValueOption",
  "MOD.Item_AddBuffOption",
  "MOD.Item_AddItemExtraDamage",
  "MOD.Item_AddItemOption",
  "MOD.Item_AddMagicOption",
  "MOD.Item_AddTraitOption",
  "MOD.Item_BattleRecordOption",
  "MOD.Item_Bringback",
  "MOD.Item_BurningGemstoneEffet",
  "MOD.Item_BurningGemstoneThrowEffet",
  "MOD.Item_ChangeAttackCount",
  "MOD.Item_ChangeAttackRewardDiceCountOption",
  "MOD.Item_ChangeBattleDiceResult",
  "MOD.Item_ChangeBuffLayerOption",
  "MOD.Item_ChangeExploreDiceResult",
  "MOD.Item_ChangeFixedDamageTypeOption",
  "MOD.Item_ChangeLifeState",
  "MOD.Item_ChangeNoConsumeLuckCount",
  "MOD.Item_ChargingOption",
  "MOD.Item_CheckOption",
  "MOD.Item_ClearBattleActionOption",
  "MOD.Item_ConvertToGameOption",
  "MOD.Item_CoverBattleSkillOption",
  "MOD.Item_DamageOption",
  "MOD.Item_DestoryItemOption",
  "MOD.Item_DiceCheckOption",
  "MOD.Item_EnableExtraStrick",
  "MOD.Item_ExtraAttrOption",
  "MOD.Item_GrowUpCheck",
  "MOD.Item_HideBattleSkillOption",
  "MOD.Item_ImmuneBuffOption",
  "MOD.Item_ImmuneDamageOption",
  "MOD.Item_PlayEffectShowOption",
  "MOD.Item_PursueAttack",
  "MOD.Item_RandomAddMagicOption",
  "MOD.Item_RandomEnemyBuff",
  "MOD.Item_RemoveBuffOption",
  "MOD.Item_RemoveRecordOption",
  "MOD.Item_RoleAttrOption",
  "MOD.Item_SaveRecordOption",
  "MOD.Item_ToGameFuntionOption",
  "MOD.Item_UnEquipItemOption",
  "MOD.Item_WakeOrSleepCrazyTraitOption",
  "MOD.Item_WrenchEffectOption",
  "MOD.TriggerRoleConceptTraitEffect",
  "MOD.WakeCrazyTraitOption",
];

export type ElementBase =
  | "BaseOption"
  | "BaseBranchCheck"
  | "BaseBuffOption"
  | "BattleSkillBaseOption"
  | "BaseBuffCheck"
  | "BattleSkillBaseCheck"
  | "BaseTraitOption"
  | "BaseTraitCheck"
  | "ItemBaseOption";

export interface ElementSlot {
  readonly field: string;
  readonly base: ElementBase;
  // "list" (the default) is a List<Base> field: the reader takes it with
  // ES3JSONReader.StartReadCollection. "single" is a Base field: the reader
  // takes one object with StartReadObject, as the action table records with
  // EventActionField.list = 0.
  readonly read?: "list" | "single";
}

export interface ReaderSchema {
  readonly method: string;
  /** Case labels in the reader. Other properties are read with reader.Skip(). */
  readonly fields: ReadonlySet<string>;
  readonly slots: readonly ElementSlot[];
}

// Build 21475384: all 769 types in the nine hierarchies above are declared in
// Assembly-CSharp. Assembly-CSharp-firstpass has no GamePlayEvent namespace even though it
// carries the ES3 runtime and the generated reader base classes. The assembly is
// therefore part of a verdict, not a detail of where the readers live:
// ES3Reflection.GetType hands the whole __type text to Type.GetType, which
// searches only the assembly named in that string.
const hierarchyAssembly = "Assembly-CSharp";

const elementHierarchies: readonly (readonly [ElementBase, readonly string[]])[] = [
  ["BaseOption", optionTypes],
  ["BaseBranchCheck", branchCheckTypes],
  ["BaseBuffOption", buffOptionTypes],
  ["BattleSkillBaseOption", battleSkillOptionTypes],
  ["BaseBuffCheck", buffCheckTypes],
  ["BattleSkillBaseCheck", battleSkillCheckTypes],
  ["BaseTraitOption", traitOptionTypes],
  ["BaseTraitCheck", traitCheckTypes],
  ["ItemBaseOption", itemOptionTypes],
];

const declaredTypes = new Map<string, { base: ElementBase; assembly: string }>();
for (const [base, names] of elementHierarchies) {
  for (const name of names) declaredTypes.set(name, { base, assembly: hierarchyAssembly });
}

// Only these two assemblies were enumerated for the hierarchies above; a __type
// that names any other assembly stays unverified instead of passing.
export const checkedAssemblies: ReadonlySet<string> = new Set([
  "Assembly-CSharp",
  "Assembly-CSharp-firstpass",
]);

// Both generated readers have the same four cases, including the inherited
// BaseOptions field on ReplaceChargingConfigData.
const itemConfigActions: Pick<ReaderSchema, "fields" | "slots"> = {
  fields: new Set(["DisableTrigger", "TriggerType", "ItemCheckList", "BaseOptions"]),
  slots: [{ field: "BaseOptions", base: "ItemBaseOption" }],
};

export const readerSchemas: ReadonlyMap<string, ReaderSchema> = new Map([
  [
    "GamePlayTag.TouchTriggerConfig",
    {
      method: "ES3UserType_GamePlayTag_TouchTriggerConfig.ReadObject",
      fields: new Set([
        "__type",
        "_baseKey",
        "Opts",
        "IsCloseEnter",
        "TagChecks",
        "ClueKey",
        "TaskChainCheck",
        "NeedItems",
        "Localization_ButtonDes",
        "IsNoAwakeOpen",
        "IsNoTitleShow",
        "UseNormalLocOnLocked",
        "IsDouble",
        "IsStageRest",
        "Localization_ButtonName",
        "Button_IconTip",
        "ActionCostLimit",
      ]),
      slots: [
        { field: "Opts", base: "BaseOption" },
        { field: "TagChecks", base: "BaseBranchCheck" },
      ],
    },
  ],
  [
    "GamePlayEvent.Check.CheckOption",
    {
      method: "ES3UserType_GamePlayEvent_Check_CheckOption.ReadObject",
      fields: new Set(["__type", "_baseKey", "ConfigChecks", "ConfigSuccessOpts", "ConfigFailOpts"]),
      slots: [
        { field: "ConfigChecks", base: "BaseBranchCheck" },
        { field: "ConfigSuccessOpts", base: "BaseOption" },
        { field: "ConfigFailOpts", base: "BaseOption" },
      ],
    },
  ],
  [
    "GamePlayEvent.BranchContent",
    {
      // The branches a ShowContentOption carries. Its generated reader reads the
      // twelve case labels below and skips every other property, including the
      // obsolete Checks property. __type and _baseKey are listed for parity with
      // the other readers in this table. ConfigChecks holds the conditions that
      // gate the branch; Contents is declared in declaredElementTypes instead,
      // because ShowContent is not an element of either hierarchy here.
      method: "ES3UserType_GamePlayEvent_BranchContent.ReadObject",
      fields: new Set([
        "__type",
        "_baseKey",
        "IsNoMoveCamera",
        "ConfigChecks",
        "Localization_Name",
        "Contents",
        "IsUseRealScene",
        "Speaker",
        "CharaSprite",
        "CharaSpriteReference",
        "CharaObj",
        "CharaObjReference",
        "SceneSprite",
        "SceneBgObj",
      ]),
      slots: [{ field: "ConfigChecks", base: "BaseBranchCheck" }],
    },
  ],
  [
    "MOD.ResultFuncData",
    {
      // The four result branches of a check. Its generated reader reads exactly
      // the five case labels below and skips every other property; ES3Properties
      // names the same five, so the row has no __type or _baseKey case. All four
      // lists are read as List<BaseOption>, so each element must be a
      // GamePlayEvent.BaseOption. The sibling result readers reuse the same four
      // field names with other element bases (MOD.ResultItemFuncData reads
      // List<ItemBaseOption>, MOD.ResultTraitFuncData reads List<BaseTraitOption>,
      // InitiativeResultFuncData reads List<BaseInitiativeSkillOption>), so this
      // schema applies to rows whose reader is MOD.ResultFuncData only.
      method: "ES3UserType_MOD_ResultFuncData.ReadObject",
      fields: new Set([
        "IgnoreGreatResult",
        "GreatSuccessOpts",
        "SuccessOpts",
        "FailOpts",
        "GreatFailOpts",
      ]),
      slots: [
        { field: "GreatSuccessOpts", base: "BaseOption" },
        { field: "SuccessOpts", base: "BaseOption" },
        { field: "FailOpts", base: "BaseOption" },
        { field: "GreatFailOpts", base: "BaseOption" },
      ],
    },
  ],
  [
    "GamePlayEvent.OptionData",
    {
      // One button of a selection panel. Its generated reader reads exactly the
      // seven case labels below and skips every other property, including the
      // private _cachFuncs, so only these can reach the object. __type selects
      // the reader in ES3ObjectType.Read and _baseKey is written as null; both
      // are listed for parity with the other readers in this table. ConfigFuncs
      // holds the actions the button runs and Checks the conditions that hide or
      // show it; both are read as element lists of their base class.
      method: "ES3UserType_GamePlayEvent_OptionData.ReadObject",
      fields: new Set([
        "__type",
        "Localization_Description",
        "Localization_OptionTip",
        "Button_IconTip",
        "TraitLocks",
        "TraitAwards",
        "Checks",
        "ConfigFuncs",
      ]),
      slots: [
        { field: "Checks", base: "BaseBranchCheck" },
        { field: "ConfigFuncs", base: "BaseOption" },
      ],
    },
  ],
  [
    "MOD.BuffEventData",
    {
      // One trigger of a buff. Its generated reader reads exactly the six case
      // labels below and skips every other property; ES3Properties names the same
      // six, so the row has no __type or _baseKey case. Checks is read as
      // List<BaseBuffCheck>, so each element must be a MOD.BaseBuffCheck, and
      // Funcs as List<BaseBuffOption>, so each element must be a
      // MOD.BaseBuffOption. DiceCheckElements is a plain data list; it is walked
      // for references but is not an element slot here.
      method: "ES3UserType_MOD_BuffEventData.ReadObject",
      fields: new Set([
        "EBuffTrigger",
        "DiceCheckElements",
        "Checks",
        "SatisfyAny",
        "Funcs",
        "CanBeDisabled",
      ]),
      slots: [
        { field: "Checks", base: "BaseBuffCheck" },
        { field: "Funcs", base: "BaseBuffOption" },
      ],
    },
  ],
  ["MOD.ItemConfigInfoData", { ...itemConfigActions, method: "ES3UserType_MOD_ItemConfigInfoData.ReadObject" }],
  ["MOD.ReplaceChargingConfigData", { ...itemConfigActions, method: "ES3UserType_MOD_ReplaceChargingConfigData.ReadObject" }],
  [
    "MOD.BattleSkillEffectData",
    {
      // One effect of a battle skill. Its generated reader reads exactly the four
      // case labels below and skips every other property; ES3Properties names the
      // same four, so the row has no __type or _baseKey case. EffectOption is read
      // as List<BattleSkillBaseOption>, so each element must be a
      // BattleSkillEvent.BattleSkillBaseOption, and EffectChecks as
      // List<BattleSkillBaseCheck>, so each element must be a
      // BattleSkillEvent.BattleSkillBaseCheck.
      method: "ES3UserType_MOD_BattleSkillEffectData.ReadObject",
      fields: new Set(["Trigger", "EffectChecks", "EffectOption", "AnyCheckReach"]),
      slots: [
        { field: "EffectChecks", base: "BattleSkillBaseCheck" },
        { field: "EffectOption", base: "BattleSkillBaseOption" },
      ],
    },
  ],
]);

// Nested action lists of the three specialization hierarchies, build 21475384.
// Both readerSchemas rows above check the two outer lists (MOD.BuffEventData.Funcs
// and MOD.BattleSkillEffectData.EffectOption). Every other serialized field that
// the generated ES3 readers read as List<MOD.BaseBuffOption>,
// List<BattleSkillEvent.BattleSkillBaseOption> or
// List<MOD.TraitEvent.BaseTraitOption> is registered here, keyed by the type
// whose reader declares it. Derived with the repo api-probe by decompiling
// every ES3UserType_*.ReadObject of Assembly-CSharp and keeping the reads whose
// generic argument is one of the three bases: 22 fields of List<BaseBuffOption>,
// 17 of List<BattleSkillBaseOption> and 10 of List<BaseTraitOption>, the two
// outer slots above among them, so the table below holds the remaining 37 field
// entries over 23 parent types plus 10 trait field entries over six parent types.
// The trait condition's ResultFuncs is a Dictionary value, not a list field, and
// stays with the dictionary check. The same
// probe found no other serialized field of either list type; the four
// List<BaseBuffOption> locals of the BattleHelper iterators are compiler-generated
// and carry no reader. Each row's method is the reader that runs the read, so a
// diagnostic names the reader of the parent that owns the field, not the reader of
// the record the action sits in. The shared field names
// DiceCheckOption.SuccessOptions/GreatSuccessOptions and CheckOption.Opts mean two
// different bases depending on the parent type, which is why the parent type and
// the reader are part of the key.
//
// The element type of each list is read by ES3Reader.ReadObject(elementType), so
// the same null/element/__type rules as the two outer slots apply
// (slotShapeIssue and slotElementIssue), and an element that omits __type reads
// as the declared base instance, as it does in every other slot.
export interface NestedListSchema {
  /** Generated reader that reads these fields. */
  readonly method: string;
  readonly slots: readonly ElementSlot[];
}

const nestedListRows: readonly (readonly [string, NestedListSchema])[] = [
  [
    "BattleSkillEvent.BattleSkillRandomData",
    {
      method: "ES3UserType_BattleSkillEvent_BattleSkillRandomData.ReadObject",
      slots: [{ field: "SkillOpts", base: "BattleSkillBaseOption" }],
    },
  ],
  [
    "BattleSkillEvent.CheckOption",
    {
      method: "ES3UserType_BattleSkillEvent_CheckOption.ReadObject",
      slots: [
        { field: "Opts", base: "BattleSkillBaseOption" },
        { field: "FailOpts", base: "BattleSkillBaseOption" },
      ],
    },
  ],
  [
    "BattleSkillEvent.CthughaEmberSkillEffect",
    {
      method: "ES3UserType_BattleSkillEvent_CthughaEmberSkillEffect.ReadObject",
      slots: [
        { field: "TargetCheckSuccessOpts", base: "BattleSkillBaseOption" },
        { field: "TargetCheckFailOpts", base: "BattleSkillBaseOption" },
      ],
    },
  ],
  [
    "BattleSkillEvent.DiceCheckOption",
    {
      method: "ES3UserType_BattleSkillEvent_DiceCheckOption.ReadObject",
      slots: [
        { field: "SuccessOptions", base: "BattleSkillBaseOption" },
        { field: "DiffSuccessOptions", base: "BattleSkillBaseOption" },
        { field: "GreatSuccessOptions", base: "BattleSkillBaseOption" },
        { field: "FailOptions", base: "BattleSkillBaseOption" },
        { field: "GreatFailOptions", base: "BattleSkillBaseOption" },
      ],
    },
  ],
  [
    "BattleSkillEvent.GetRoleValueCompareResultOption",
    {
      method: "ES3UserType_BattleSkillEvent_GetRoleValueCompareResultOption.ReadObject",
      slots: [{ field: "Opts", base: "BattleSkillBaseOption" }],
    },
  ],
  [
    "BattleSkillEvent.ListOption",
    {
      method: "ES3UserType_BattleSkillEvent_ListOption.ReadObject",
      slots: [{ field: "List", base: "BattleSkillBaseOption" }],
    },
  ],
  [
    "BattleSkillEvent.NyarlathotepAvatarSkillOption",
    {
      method: "ES3UserType_BattleSkillEvent_NyarlathotepAvatarSkillOption.ReadObject",
      slots: [{ field: "SuccessOpts", base: "BattleSkillBaseOption" }],
    },
  ],
  [
    "BattleSkillEvent.RandomOption",
    {
      method: "ES3UserType_BattleSkillEvent_RandomOption.ReadObject",
      slots: [{ field: "RandomList", base: "BattleSkillBaseOption" }],
    },
  ],
  [
    "BattleSkillEvent.TriggerSelectItemEffect",
    {
      method: "ES3UserType_BattleSkillEvent_TriggerSelectItemEffect.ReadObject",
      slots: [{ field: "Effects", base: "BattleSkillBaseOption" }],
    },
  ],
  [
    "GamePlayEvent.Battle.ConvertToBattleSkillOption",
    {
      method: "ES3UserType_GamePlayEvent_Battle_ConvertToBattleSkillOption.ReadObject",
      slots: [{ field: "List", base: "BattleSkillBaseOption" }],
    },
  ],
  [
    "MOD.BuffRandomData",
    {
      method: "ES3UserType_MOD_BuffRandomData.ReadObject",
      slots: [{ field: "BuffOpts", base: "BaseBuffOption" }],
    },
  ],
  [
    "MOD.Buff_CauseAttrChangeEffect",
    {
      method: "ES3UserType_MOD_Buff_CauseAttrChangeEffect.ReadObject",
      slots: [
        { field: "SuccessOpts", base: "BaseBuffOption" },
        { field: "FailOpts", base: "BaseBuffOption" },
      ],
    },
  ],
  [
    "MOD.Buff_CauseBuffChangeEffect",
    {
      method: "ES3UserType_MOD_Buff_CauseBuffChangeEffect.ReadObject",
      slots: [
        { field: "SuccessOpts", base: "BaseBuffOption" },
        { field: "FailOpts", base: "BaseBuffOption" },
      ],
    },
  ],
  [
    "MOD.Buff_CheckOption",
    {
      method: "ES3UserType_MOD_Buff_CheckOption.ReadObject",
      slots: [
        { field: "SuccessList", base: "BaseBuffOption" },
        { field: "FailList", base: "BaseBuffOption" },
      ],
    },
  ],
  [
    "MOD.Buff_ClearActionTargetOption",
    {
      method: "ES3UserType_MOD_Buff_ClearActionTargetOption.ReadObject",
      slots: [{ field: "Opts", base: "BaseBuffOption" }],
    },
  ],
  [
    "MOD.Buff_DamageEffectOption",
    {
      method: "ES3UserType_MOD_Buff_DamageEffectOption.ReadObject",
      slots: [
        { field: "HitTargetOptions", base: "BaseBuffOption" },
        { field: "AttackerOptions", base: "BaseBuffOption" },
      ],
    },
  ],
  [
    "MOD.Buff_DiceCheckOption",
    {
      method: "ES3UserType_MOD_Buff_DiceCheckOption.ReadObject",
      slots: [
        { field: "SuccessOptions", base: "BaseBuffOption" },
        { field: "GreatSuccessOptions", base: "BaseBuffOption" },
        { field: "FailOptions", base: "BaseBuffOption" },
        { field: "GreatFailOptions", base: "BaseBuffOption" },
      ],
    },
  ],
  [
    "MOD.Buff_RandomOption",
    {
      method: "ES3UserType_MOD_Buff_RandomOption.ReadObject",
      slots: [{ field: "Opts", base: "BaseBuffOption" }],
    },
  ],
  [
    "MOD.Buff_ShowConfirmPopup",
    {
      method: "ES3UserType_MOD_Buff_ShowConfirmPopup.ReadObject",
      slots: [
        { field: "ConfirmOpts", base: "BaseBuffOption" },
        { field: "CancelOpts", base: "BaseBuffOption" },
      ],
    },
  ],
  [
    "MOD.Buff_TriggerBattleActionEffect",
    {
      method: "ES3UserType_MOD_Buff_TriggerBattleActionEffect.ReadObject",
      slots: [{ field: "Opts", base: "BaseBuffOption" }],
    },
  ],
  [
    "MOD.Buff_TriggerItemLastMagicOption",
    {
      method: "ES3UserType_MOD_Buff_TriggerItemLastMagicOption.ReadObject",
      slots: [{ field: "Opts", base: "BaseBuffOption" }],
    },
  ],
  [
    "MOD.Buff_UnBlockOption",
    {
      method: "ES3UserType_MOD_Buff_UnBlockOption.ReadObject",
      slots: [{ field: "Opts", base: "BaseBuffOption" }],
    },
  ],
  [
    "MOD.Buff_WhileOption",
    {
      method: "ES3UserType_MOD_Buff_WhileOption.ReadObject",
      slots: [{ field: "WhileOpts", base: "BaseBuffOption" }],
    },
  ],
  [
    "MOD.ResultTraitFuncData",
    {
      // The four result branches of a trait check. The reader reads exactly these
      // four lists and IgnoreGreatResult; every other property is skipped.
      method: "ES3UserType_MOD_ResultTraitFuncData.ReadObject",
      slots: [
        { field: "GreatSuccessOpts", base: "BaseTraitOption" },
        { field: "SuccessOpts", base: "BaseTraitOption" },
        { field: "FailOpts", base: "BaseTraitOption" },
        { field: "GreatFailOpts", base: "BaseTraitOption" },
      ],
    },
  ],
  [
    "MOD.TraitEvent.BuffTriggerCheckOption",
    {
      // A trait condition that runs its actions when the role carries the buff.
      method: "ES3UserType_MOD_TraitEvent_BuffTriggerCheckOption.ReadObject",
      slots: [{ field: "Effects", base: "BaseTraitOption" }],
    },
  ],
  [
    "MOD.TraitEvent.CheckOption",
    {
      // A trait action that runs its two action lists when the conditions hold.
      // Its Checks list is the one trait condition list; it lives in the check
      // table, this row covers the two action branches.
      method: "ES3UserType_MOD_TraitEvent_CheckOption.ReadObject",
      slots: [
        { field: "SuccessOpts", base: "BaseTraitOption" },
        { field: "FailOpts", base: "BaseTraitOption" },
      ],
    },
  ],
  [
    "MOD.TraitEvent.RoleAttrResultOption",
    {
      method: "ES3UserType_MOD_TraitEvent_RoleAttrResultOption.ReadObject",
      slots: [{ field: "Funcs", base: "BaseTraitOption" }],
    },
  ],
  [
    "MOD.TraitEventData",
    {
      // The inherent actions of a trait event. The reader also reads Triggers as
      // List<TriggerFunctionData>; that row owns its own Options list.
      method: "ES3UserType_MOD_TraitEventData.ReadObject",
      slots: [{ field: "Inherent", base: "BaseTraitOption" }],
    },
  ],
  [
    "MOD.TraitEventData.TriggerFunctionData",
    {
      // One trigger record of a trait event. The generated reader reads five
      // case labels and skips every other property; ES3Properties names the same
      // five, so the row has no __type or _baseKey case.
      method: "ES3UserType_MOD_TriggerFunctionData.ReadObject",
      slots: [{ field: "Options", base: "BaseTraitOption" }],
    },
  ],
];

export const nestedListSchemas: ReadonlyMap<string, NestedListSchema> = new Map(nestedListRows);

// The conditions of the three condition hierarchies, build 21475384. The four
// Buff lists and the seven battle-skill lists below plus the two outer slots in
// readerSchemas (MOD.BuffEventData.Checks, MOD.BattleSkillEffectData.EffectChecks)
// are the eleven Buff and battle-skill fields this check covers; the trait row at
// the end adds the single trait condition list, MOD.TraitEvent.CheckOption.Checks,
// read as List<MOD.TraitEvent.BaseTraitCheck>. A whole-assembly decompile this
// session found no other field read as List<BaseBuffCheck>,
// List<BattleSkillBaseCheck> or List<BaseTraitCheck>; the two single-object fields
// of the battle-skill hierarchy (BattleSkillEvent.CheckOption.Check and
// MOD.OverrideBattleSkillNameData.Check, both read with an explicit
// ES3UserType_BattleSkillEvent_BattleSkillBaseCheck instance and no __type
// lookup) are not lists and stay with the reference walk.
//
// Every row is a generated ES3UserType_*.ReadObject decompiled this session;
// each reads its field with reader.Read<List<...>>() and calls reader.Skip() for
// every other property. The element type reaches ES3Reader.ReadObject, so the
// same null/element/__type rules as every other slot apply. Keying by parent
// type matters here for the same reason as in the action table: the same field
// name carries different bases on different parents, as MOD.TraitEvent.CheckOption
// reads Checks as List<BaseTraitCheck> while MOD.TargetSelectData reads Checks as
// List<BattleSkillBaseCheck>, and MOD.Buff_CheckOption reads CheckList as
// List<BaseBuffCheck> while MOD.MagicData reads CheckList as
// List<BattleSkillBaseCheck>.
const nestedCheckRows: readonly (readonly [string, NestedListSchema])[] = [
  [
    "BattleSkillEvent.CheckListOption",
    {
      // The reader reads AnyReach and Checks; a check-list condition that holds
      // further conditions, so it is itself a BattleSkillBaseCheck.
      method: "ES3UserType_BattleSkillEvent_CheckListOption.ReadObject",
      slots: [{ field: "Checks", base: "BattleSkillBaseCheck" }],
    },
  ],
  [
    "BattleSkillEvent.ReselectTargetOption",
    {
      method: "ES3UserType_BattleSkillEvent_ReselectTargetOption.ReadObject",
      slots: [{ field: "Checks", base: "BattleSkillBaseCheck" }],
    },
  ],
  [
    "MOD.BattleSkillTableData",
    {
      method: "ES3UserType_MOD_BattleSkillTableData.ReadObject",
      slots: [{ field: "ShowCheck", base: "BattleSkillBaseCheck" }],
    },
  ],
  [
    "MOD.Buff_CheckOption",
    {
      // A Buff action that runs its two action lists when the conditions hold.
      method: "ES3UserType_MOD_Buff_CheckOption.ReadObject",
      slots: [{ field: "CheckList", base: "BaseBuffCheck" }],
    },
  ],
  [
    "MOD.Buff_NotCheck",
    {
      // The reader reads NotChecks only; a nested condition whose own list is the
      // only field the game loads from it.
      method: "ES3UserType_MOD_Buff_NotCheck.ReadObject",
      slots: [{ field: "NotChecks", base: "BaseBuffCheck" }],
    },
  ],
  [
    "MOD.Buff_WhileOption",
    {
      method: "ES3UserType_MOD_Buff_WhileOption.ReadObject",
      slots: [{ field: "WhileChecks", base: "BaseBuffCheck" }],
    },
  ],
  [
    "MOD.MagicData",
    {
      // One reader reads both condition lists of a magic record.
      method: "ES3UserType_MOD_MagicData.ReadObject",
      slots: [
        { field: "CheckList", base: "BattleSkillBaseCheck" },
        { field: "ShowCheckList", base: "BattleSkillBaseCheck" },
      ],
    },
  ],
  [
    "MOD.TargetSelectData",
    {
      // One target selector of a battle skill or magic record. The workshop
      // writes these rows without __type, so the declaring field supplies this
      // reader; declaredElementTypes below carries that hop.
      method: "ES3UserType_MOD_TargetSelectData.ReadObject",
      slots: [{ field: "Checks", base: "BattleSkillBaseCheck" }],
    },
  ],
  [
    "MOD.TraitEvent.CheckOption",
    {
      // A trait action whose two branches run when its conditions hold. The
      // reader reads Checks, SuccessOpts, FailOpts and AnyReach; the two action
      // branches are in the action table, keyed by this same parent type.
      method: "ES3UserType_MOD_TraitEvent_CheckOption.ReadObject",
      slots: [{ field: "Checks", base: "BaseTraitCheck" }],
    },
  ],
];

export const nestedCheckListSchemas: ReadonlyMap<string, NestedListSchema> = new Map(nestedCheckRows);

// In this build the only field declared with GamePlayEvent.Check.CheckOption is
// SearchRuleModuleRoomOption.Results (List<GamePlayEvent.Check.CheckOption>).
// An element there without __type is still read by the CheckOption reader, so
// its slots and skipped fields follow that reader. In the workshop project,
// EventData.Search objects have empty SearchTags lists; MOD.SearchConfig reads
// those lists as List<TouchTriggerConfig>. Every touch-trigger row in this
// project carries __type. GameTag.Config is declared BaseTagConfig, so a Config row
// without __type is a base instance and its slots are never read.
//
// Five of the fourteen fields Assembly-CSharp declares with
// GamePlayEvent.OptionData carry the buttons: ShowContent.Options,
// ShowSelectPanelOption.Options and ShowEventSelectOption.Opts are OptionData[],
// ShowSelectPanelOption.NOptions and ShopSelectOption.ShopSelects are
// List<OptionData>. The other nine belong to runtime state and to
// compiler-generated closures (UIMapEventPanel.CurrentOptData,
// UISelectBoxElement.OptData, OperationViewData.OptionViewData.OptData, and the
// locals of AvgPresenterHelper.<AddOptionData>d__20,
// GameHelper.<>c__DisplayClass20_1, UIMapEventPanel.<_ShowOrginOption>d__28 and
// UIShopPanel.<ShowShopSelect>d__117). None of those types has an ES3UserType
// reader, so none is deserialized and none can carry a button from the project.
// An element without __type is read by the OptionData reader, so its ConfigFuncs
// slot follows that reader.
//
// The editor writes a button and the rows above it without __type. A real room
// file holds a ShowContentOption in a TouchTriggerConfig Opts list; that option
// carries __type, but its Data (BranchContent) and Data.Contents[j]
// (ShowContent) do not. These two hops are therefore declared here as well;
// without them no reader type reaches a real button. The readers name the
// fields: ES3UserType_GamePlayEvent_ShowContentOption.ReadObject reads Data as
// BranchContent, and ES3UserType_GamePlayEvent_BranchContent.ReadObject reads
// Contents as List<ShowContent>. No other serialized field of Assembly-CSharp
// declares ShowContent. A Data row without __type is read by the BranchContent
// reader, so its ConfigChecks slot follows that reader and not this table.
//
// Four serialized fields of Assembly-CSharp are declared MOD.ResultFuncData, and
// the generated reader of each one names that type directly:
// GamePlayEvent.DiceCheckOption.ConfigResultFuncs,
// GamePlayEvent.Event.CheckSelectOption.ResultData,
// GamePlayEvent.SkillContent.ConfigResultFuncs and
// RoleSkillOverrideNode.ConfigResultFuncs all run
// reader.Read<ResultFuncData>(ES3UserType_MOD_ResultFuncData.Instance). The editor
// writes the result row without __type, so the declared type supplies the reader.
// Fields with the same names and a sibling result type are not listed here:
// MOD.ItemInfoData.ConfigResultFuncs is MOD.ResultItemFuncData and
// MOD.TraitEvent.DiceResultCheckOption.ConfigResultFuncs is
// MOD.ResultTraitFuncData, each read with its own element base.
// The base equipment reader and the two generated subclass readers each read
// InfoDatas as List<ItemConfigInfoData>. The editor omits __type on its rows.
const equipmentTriggerFields = { InfoDatas: "MOD.ItemConfigInfoData" };

// The annotation gives each row a common value type for the Map constructor.
const declaredElementRows: readonly (readonly [string, Readonly<Record<string, string>>])[] = [
  // These component readers load Trans_Nodes as List<GameObject>. The GameObject
  // reader reads children recursively and chooses each component by its own type.
  ["MOD_Data_BaseUnit", { Trans_Nodes: "UnityEngine.GameObject" }],
  ["MOD_Data_Door", { Trans_Nodes: "UnityEngine.GameObject" }],
  ["MOD_Data_MapNode", { Trans_Nodes: "UnityEngine.GameObject" }],
  ["MOD_Data_Node", { Trans_Nodes: "UnityEngine.GameObject" }],
  ["MOD_Data_Npc", { Trans_Nodes: "UnityEngine.GameObject" }],
  ["MOD_Data_TransferMapNode", { Trans_Nodes: "UnityEngine.GameObject" }],
  ["UnityEngine.GameObject", { children: "UnityEngine.GameObject" }],
  // ES3UserType_MOD_BuffTableData reads Events as List<BuffEventData>,
  // ES3UserType_MOD_BattleSkillTableData reads EffectList as
  // List<BattleSkillEffectData>, and ES3UserType_MOD_MagicData reads
  // MagicEffectList as List<BattleSkillEffectData>. Those are the only three
  // generated readers of Assembly-CSharp that declare List<BuffEventData> or
  // List<BattleSkillEffectData>. The editor writes the rows of both effect lists
  // without __type, so only the declaring field can supply their reader.
  ["MOD.BuffTableData", { Events: "MOD.BuffEventData" }],
  // ES3UserType_MOD_BattleSkillTableData reads TargetSelectDatas as
  // List<TargetSelectData> and ES3UserType_MOD_MagicData reads it the same way;
  // no other reader of Assembly-CSharp reads a List<TargetSelectData>. The
  // workshop writes those rows without __type, so only the declaring field can
  // supply the reader that owns Checks.
  ["MOD.BattleSkillTableData", { EffectList: "MOD.BattleSkillEffectData", TargetSelectDatas: "MOD.TargetSelectData" }],
  ["MOD.MagicData", { MagicEffectList: "MOD.BattleSkillEffectData", TargetSelectDatas: "MOD.TargetSelectData" }],
  ["MOD.ItemData", { EquipmentConfigData: "MOD.BaseEquipmentConfigData", ReplaceChargingConfig: "MOD.ReplaceChargingConfigData" }],
  ["MOD.BaseEquipmentConfigData", equipmentTriggerFields],
  ["MOD.EquipConfigData", equipmentTriggerFields],
  ["MOD.WeaponConfigData", equipmentTriggerFields],
  // ES3UserType_MOD_Buff_CustomRandomOption reads ConfigData as
  // List<BuffRandomData>; ES3UserType_BattleSkillEvent_BattleSkillRandom reads its
  // ConfigData as List<BattleSkillRandomData>. One probe over every field of
  // Assembly-CSharp found no other field with either list type. The editor writes
  // those random-group rows without __type, so only the declaring field can supply
  // the reader that owns BuffOpts/SkillOpts. The battle-skill hop is already the
  // declared target of BattleSkillEvent.BattleSkillRandom in eventActionFields
  // below, so it is not repeated here.
  ["MOD.Buff_CustomRandomOption", { ConfigData: "MOD.BuffRandomData" }],
  ["GamePlayEvent.BranchContent", { Contents: "GamePlayEvent.ShowContent" }],
  ["GamePlayEvent.DiceCheckOption", { ConfigResultFuncs: "MOD.ResultFuncData" }],
  ["GamePlayEvent.Event.CheckSelectOption", { ResultData: "MOD.ResultFuncData" }],
  ["GamePlayEvent.SkillContent", { ConfigResultFuncs: "MOD.ResultFuncData" }],
  ["RoleSkillOverrideNode", { ConfigResultFuncs: "MOD.ResultFuncData" }],
  ["GamePlayEvent.ModuleGamePlay.SearchRuleModuleRoomOption", { Results: "GamePlayEvent.Check.CheckOption" }],
  ["GamePlayEvent.ShowContent", { Options: "GamePlayEvent.OptionData" }],
  ["GamePlayEvent.ShowContentOption", { Data: "GamePlayEvent.BranchContent" }],
  ["GamePlayEvent.ShowEventSelectOption", { Opts: "GamePlayEvent.OptionData" }],
  ["GamePlayEvent.ShowSelectPanelOption", { Options: "GamePlayEvent.OptionData", NOptions: "GamePlayEvent.OptionData" }],
  ["GamePlayEvent.ShopSelectOption", { ShopSelects: "GamePlayEvent.OptionData" }],
  // ES3UserType_MOD_TraitData reads CreateEvent, WakeEvent and SleepyEvent with
  // an explicit ES3UserType_MOD_TraitEventData instance, and the workshop writes
  // those rows without __type, so only the declaring field supplies the reader
  // that owns Inherent and Triggers. The other two readers of TraitEventData
  // (OverrideConceptTraitEffectRecord and
  // MOD.TraitEvent.AddConceptTraitOverrideEffectOption) already carry that hop in
  // eventActionFields.
  ["MOD.TraitData", { CreateEvent: "MOD.TraitEventData", WakeEvent: "MOD.TraitEventData", SleepyEvent: "MOD.TraitEventData" }],
];

export const declaredElementTypes: ReadonlyMap<string, Readonly<Record<string, string>>> = new Map(declaredElementRows);

export function splitTypeName(typeText: string): { name: string; assembly: string } {
  const comma = typeText.indexOf(",");
  const name = (comma < 0 ? typeText : typeText.slice(0, comma)).trim();
  const assembly = comma < 0 ? "" : typeText.slice(comma + 1).trim();
  return { name, assembly };
}

export function baseName(base: ElementBase): string {
  switch (base) {
    case "BaseOption":
      return "GamePlayEvent.BaseOption";
    case "BaseBuffOption":
      return "MOD.BaseBuffOption";
    case "BattleSkillBaseOption":
      return "BattleSkillEvent.BattleSkillBaseOption";
    case "BaseBranchCheck":
      return "BaseBranchCheck";
    case "BaseBuffCheck":
      return "MOD.BaseBuffCheck";
    case "BattleSkillBaseCheck":
      return "BattleSkillEvent.BattleSkillBaseCheck";
    case "BaseTraitOption":
      return "MOD.TraitEvent.BaseTraitOption";
    case "BaseTraitCheck":
      return "MOD.TraitEvent.BaseTraitCheck";
    case "ItemBaseOption":
      return "MOD.ItemBaseOption";
  }
}

export interface SlotIssue {
  /** A checked verdict (error). Unchecked means the value could not be verified (PARTIAL). */
  readonly checked: boolean;
  readonly message: string;
}

// Names the JSON shape of a value that reached a slot check. Both checks return
// early for null and undefined, which the readers accept, so those never arrive.
function jsonShape(value: unknown): string {
  if (Array.isArray(value)) return "a JSON array";
  switch (typeof value) {
    case "string":
      return "a JSON string";
    case "number":
      return "a JSON number";
    case "boolean":
      return "a JSON boolean";
    default:
      return "a JSON object";
  }
}

// ES3ListType.Read calls ES3JSONReader.StartReadCollection, which accepts only
// "[" or null. A slot that holds an object or a scalar fails to load; null
// loads as a null list and is reported nowhere.
export function slotShapeIssue(value: unknown, slot: ElementSlot, method: string): SlotIssue | undefined {
  if (value === null || value === undefined) return undefined;
  const expected = baseName(slot.base);
  if (slot.read === "single") {
    if (typeof value === "object" && !Array.isArray(value)) return undefined;
    return {
      checked: true,
      message:
        `${slot.field} is ${jsonShape(value)}, not a JSON object. The reader runs ` +
        `${slot.field} = reader.Read<${slot.base}>(...) (${method}), whose StartReadObject ` +
        `accepts only "{" or null, so this value fails to load. Expected an object of ${expected}.`,
    };
  }
  if (Array.isArray(value)) return undefined;
  return {
    checked: true,
    message:
      `${slot.field} is ${jsonShape(value)}, not a JSON array. The reader runs ` +
      `${slot.field} = reader.Read<List<${slot.base}>>() (${method}), and ES3JSONReader.StartReadCollection ` +
      `accepts only "[" or null, so this value fails to load. Expected an array of ${expected}.`,
  };
}

// ES3Reflection.TryResolveProjectMovedType retries only project assemblies.
const projectAssemblies = new Set([...checkedAssemblies, "Project.Scripts.Runtime",
  "Project.Data.Runtime", "Project.ES3.Generated", "Project.Plugins"]);

const runtimeBases = new Map<string, ElementBase>();
for (const base of ["BaseOption", "BaseBranchCheck", "BaseBuffOption", "BattleSkillBaseOption",
  "BaseBuffCheck", "BattleSkillBaseCheck", "BaseTraitOption", "BaseTraitCheck", "ItemBaseOption"] as const)
  runtimeBases.set(baseName(base), base);

function runtimeBase(name: string, hierarchy?: ReadonlyMap<string, string>): ElementBase | undefined {
  if (!hierarchy?.has(name) || name.startsWith("#")) return;
  const seen = new Set<string>();
  while (name && !seen.has(name)) {
    const base = runtimeBases.get(name);
    if (base) return base;
    seen.add(name);
    name = hierarchy.get(name) ?? "";
  }
  return undefined;
}

export function slotElementIssue(
  element: unknown,
  slot: ElementSlot,
  method: string,
  build: ReaderBuild = "legacy",
  hierarchy?: ReadonlyMap<string, string>,
): SlotIssue | undefined {
  const expected = baseName(slot.base);
  const slotText =
    slot.read === "single"
      ? `${slot.field} is declared ${slot.base} (${method})`
      : `${slot.field} reads List<${slot.base}> elements (${method})`;
  // ES3ListType.Read takes each element with reader.Read<object>(elementType),
  // which runs ES3Reader.ReadObject<T>. ReadObject calls StartReadObject() first;
  // ES3JSONReader.StartReadObject is ReadNullOrCharIgnoreWhitespace('{'), which
  // returns true for null, and ReadObject then returns default. A null element is
  // therefore read as the default value and never enters ES3ObjectType.Read.
  if (element === null || element === undefined) return undefined;
  // A scalar or an array is neither "{" nor null, so StartReadObject throws
  // before the element type is read.
  if (typeof element !== "object" || Array.isArray(element)) {
    return {
      checked: true,
      message:
        `element is ${jsonShape(element)}, not a JSON object. ${slotText} through ES3Reader.ReadObject, ` +
        `whose StartReadObject accepts only "{" or null, so this value fails to load. ` +
        `Expected an object of ${expected} or a subclass.`,
    };
  }
  const typeText = (element as Record<string, unknown>).__type;
  // ES3 reads an element without __type as the declared base instance.
  if (typeof typeText !== "string" || !typeText.trim()) return undefined;
  const { name, assembly } = splitTypeName(typeText);
  if (build !== "legacy") {
    const source = assembly.split(",")[0].trim();
    const base = build === "unverified" ? runtimeBase(name, hierarchy) : addedTypes.get(name) ?? declaredTypes.get(name)?.base;
    if ((source && !projectAssemblies.has(source)) ||
        !base || name === "GamePlayEvent.Drop.AddAllItemOption") {
      return { checked: false, message: `Element type ${JSON.stringify(typeText)} could not be verified against this build. ${slotText}. Expected ${expected}.` };
    }
    if (base === slot.base) return undefined;
    return { checked: true, message: `element __type ${JSON.stringify(typeText)} is a ${base} type, not the expected ${expected}. ${slotText}.` };
  }
  if (!assembly) {
    return {
      checked: false,
      message:
        `element __type ${JSON.stringify(typeText)} is not assembly-qualified. The build resolves it with ` +
        `Type.GetType, so this element could not be verified. ${slotText}. Expected ${expected}.`,
    };
  }
  if (!checkedAssemblies.has(assembly)) {
    return {
      checked: false,
      message:
        `element __type ${JSON.stringify(typeText)} uses unchecked assembly ${JSON.stringify(assembly)}, ` +
        `so its element type could not be verified. ${slotText}. Expected ${expected}.`,
    };
  }
  const declared = declaredTypes.get(name);
  if (declared && declared.assembly !== assembly) {
    return {
      checked: true,
      message:
        `element __type ${JSON.stringify(typeText)} names assembly ${JSON.stringify(assembly)}, but ` +
        `${JSON.stringify(name)} is declared in ${JSON.stringify(declared.assembly)}. ES3Reflection.GetType ` +
        `resolves __type with Type.GetType, which searches the named assembly only, so this element fails ` +
        `to load. ${slotText}. Expected ${expected}.`,
    };
  }
  if (declared?.base === slot.base) return undefined;
  if (declared) {
    return {
      checked: true,
      message:
        `element __type ${JSON.stringify(typeText)} is a ${declared.base} type, not the expected ${expected}. ${slotText}.`,
    };
  }
  return {
    checked: true,
    message:
      `unknown element __type ${JSON.stringify(typeText)}: no type of that name is in the verified ` +
      `${expected} hierarchy of ${JSON.stringify(assembly)} for this build. ${slotText}.`,
  };
}


// Room event actions, build 21475384 (Assembly-CSharp.dll SHA-256
// 456552dae90bcdc19835eaf67ded204f2614933319c6bf61daff8cd295518fff). Each entry
// lists the fields that the generated ES3 reader for that type reads and that
// lead to a List<BaseOption> action slot. Derived with the repo's api-probe by
// decompiling every ES3UserType_*.ReadObject/ReadComponent in Assembly-CSharp
// and keeping the fields on a path to a List<BaseOption> read. A type without a
// generated reader is serialized by reflection, so all of its public instance
// fields are hops. Branch-check lists lead to no BaseOption slot in this build and
// are omitted. ES3ObjectType.Read checks the FIRST property of an object: a
// leading "__type" selects that reader, otherwise the declared type's reader
// reads the value. The table therefore must follow the declared type only when no
// __type comes first.
//
// visitRecords checks every slot list (list = 1) and single slot (list = 0) this
// table names, except where readerSchemas already checks the same field. The
// workshop project of build 21475384 also uses three ordinary action fields that
// the first derivation missed, all decompiled for this check:
// MOD.Item_ToGameFuntionOption.Opts, MOD.Buff_ConvertToGameOption.Opts and
// MOD.Item_ConvertToGameOption.Opts are List<BaseOption> in items and buffs, and
// MOD_Data_Door has ConfigFailOpts, ConfigAfterOpts and ConfigBeforeOpts next to
// the inherited EventData. MOD_Data_Door is read by
// ES3UserType_MOD_Data_Door.ReadComponent, which reads the three lists as
// List<BaseOption>.
// Components whose ES3 reader reads MOD_EventData. Each subclass reader lists
// the inherited EventData field (ES3UserType_MOD_Data_BaseUnit), and the table
// below carries that hop for each of them; the room-target collection starts
// from the same set.
export const eventActionRoots: ReadonlySet<string> = new Set([
  "MOD_Data_BaseUnit",
  "MOD_Data_Node",
  "MOD_Data_Npc",
  "MOD_Data_Door",
  "MOD_Data_MapNode",
  "MOD_Data_TransferMapNode",
]);

export type EventActionField = readonly [field: string, target: string, list: 0 | 1, slot: 0 | 1];

export const eventActionFields: ReadonlyMap<string, readonly EventActionField[]> = new Map([
  ["BaseStoryData", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["BattleSkillEvent.BattleSkillRandom", [["ConfigData", "BattleSkillEvent.BattleSkillRandomData", 1, 0]]],
  ["BattleSkillEvent.BattleSkillRandomData", [["SkillOpts", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.CheckOption", [["Check", "BattleSkillEvent.BattleSkillBaseCheck", 0, 0], ["Opts", "BattleSkillEvent.BattleSkillBaseOption", 1, 0], ["FailOpts", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.ConvertToGameOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["BattleSkillEvent.CthughaEmberSkillEffect", [["TargetCheckSuccessOpts", "BattleSkillEvent.BattleSkillBaseOption", 1, 0], ["TargetCheckFailOpts", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.DiceCheckOption", [["SuccessOptions", "BattleSkillEvent.BattleSkillBaseOption", 1, 0], ["DiffSuccessOptions", "BattleSkillEvent.BattleSkillBaseOption", 1, 0], ["GreatSuccessOptions", "BattleSkillEvent.BattleSkillBaseOption", 1, 0], ["FailOptions", "BattleSkillEvent.BattleSkillBaseOption", 1, 0], ["GreatFailOptions", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.FilterCheck", [["SceneAddFilter", "Game.BattleRole", 1, 0]]],
  ["BattleSkillEvent.GetRoleValueCompareResultOption", [["Opts", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.ListOption", [["List", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.NyarlathotepAvatarSkillOption", [["SuccessOpts", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.RandomOption", [["RandomList", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BattleSkillEvent.ReselectTargetOption", [["Checks", "BattleSkillEvent.BattleSkillBaseCheck", 1, 0]]],
  ["BattleSkillEvent.SummonFireVampireSkillOption", [["Opt", "BattleSkillEvent.BattleSkillBaseOption", 0, 0]]],
  ["BattleSkillEvent.TriggerSelectItemEffect", [["Effects", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["BeforeModuleStartConfig", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigAfterOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["CGPrefabData", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["CGStoryData", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["Game.BattleNpcRole", [["Data", "RoleData", 0, 0]]],
  ["Game.BattlePlayerRole", [["Data", "RoleData", 0, 0]]],
  ["Game.BattleRole", [["Data", "RoleData", 0, 0]]],
  ["Game.Role.AI.BattleBaseAI", [["Self", "Game.BattleRole", 0, 0]]],
  ["Game.SkillData.BattleSkillData", [["<TargetSelectCheckFilterRole>k__BackingField", "Game.BattleRole", 1, 0]]],
  ["GamePlayEvent.Battle.ConvertToBattleSkillOption", [["List", "BattleSkillEvent.BattleSkillBaseOption", 1, 0]]],
  ["GamePlayEvent.BranchContent", [["Contents", "GamePlayEvent.ShowContent", 1, 0]]],
  ["GamePlayEvent.Check.CheckOption", [["ConfigSuccessOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigFailOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.Check.CheckSwitchOption", [["CheckOptions", "GamePlayEvent.Check.CheckSwitchOption.SwitchOption", 1, 0]]],
  ["GamePlayEvent.Check.CheckSwitchOption.SwitchOption", [["Options", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.CreateRoleOption", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.DarkDiceCheckOption", [["ConfigSuccessOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigFailOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.DiceCheckOption", [["ConfigResultFuncs", "MOD.ResultFuncData", 0, 0]]],
  ["GamePlayEvent.Drop.StorageOption", [["Data", "ItemStorageData", 0, 0]]],
  ["GamePlayEvent.Event.CheckSelectOption", [["ResultData", "MOD.ResultFuncData", 0, 0]]],
  ["GamePlayEvent.ExploreOpenAVGOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.Hall.DeleteModuleSaveData", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.Helper.ListOption", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigBaseOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.Hero.OpenTransferMapPanelOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.ModuleClearOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.ModuleGamePlay.LookAtRuleModuleMapNode", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.ModuleGamePlay.SearchRuleModuleRoomOption", [["DiceCheckOpt", "GamePlayEvent.DiceCheckOption", 0, 0], ["Results", "GamePlayEvent.Check.CheckOption", 1, 0]]],
  ["GamePlayEvent.ModuleGamePlay.SetLightByDistanceTrigger", [["BeLeaveOtps", "GamePlayEvent.BaseOption", 1, 1], ["BeFadeOtps", "GamePlayEvent.BaseOption", 1, 1], ["BeSlakeOtps", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.NPC.EnterFightOption", [["ConfigBeforeBattleOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigBeforeBattleStartOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigAfterBattleOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigSuc_Opt", "GamePlayEvent.BaseOption", 1, 1], ["ConfigFail_Opt", "GamePlayEvent.BaseOption", 1, 1], ["ConfigEscape_Opt", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.NPC.RoleMoveByWayOption", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.NPC.RoleMoveToRoomOption", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.OptionData", [["ConfigFuncs", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.OptionsToCommandLine", [["Options", "GamePlayEvent.Helper.ListOption", 0, 0], ["TextParser", "GamePlayEvent.TextParserOption", 0, 0]]],
  ["GamePlayEvent.OrderLoopOption", [["SelectPanelOption", "GamePlayEvent.ShowSelectPanelOption", 0, 0], ["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.RandomOption", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.Record.RecordSwitchOption", [["ConfigSwitchDict", "GamePlayEvent.Record.RecordSwitchOption.RecordSwitchData", 1, 0]]],
  ["GamePlayEvent.Record.RecordSwitchOption.RecordSwitchData", [["TarOpt", "GamePlayEvent.BaseOption", 0, 1]]],
  ["GamePlayEvent.Record.SaveStageOption", [["TriggerOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.RoleUsePerformanceStatus", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.ShopSelectOption", [["ShopSelects", "GamePlayEvent.OptionData", 1, 0]]],
  ["GamePlayEvent.ShowContent", [["Options", "GamePlayEvent.OptionData", 1, 0], ["ConfigTriggerContents", "GamePlayEvent.BaseOption", 1, 1], ["ConfirmFuncs", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.ShowContentOption", [["Data", "GamePlayEvent.BranchContent", 0, 0]]],
  ["GamePlayEvent.ShowEventSelectOption", [["Opts", "GamePlayEvent.OptionData", 1, 0]]],
  ["GamePlayEvent.ShowMsgInfoOption", [["ConfigConfirmOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigCancelOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.ShowSelectPanelOption", [["Options", "GamePlayEvent.OptionData", 1, 0], ["NOptions", "GamePlayEvent.OptionData", 1, 0], ["Skills", "GamePlayEvent.SkillContent", 1, 0]]],
  ["GamePlayEvent.Skill.SkillCompareOption", [["ConfigSucOpt", "GamePlayEvent.BaseOption", 1, 1], ["ConfigFailOpt", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.SkillContent", [["TrackData", "GamePlayEvent.TrackInfoData", 0, 0], ["ConfigResultFuncs", "MOD.ResultFuncData", 0, 0]]],
  ["GamePlayEvent.TextParserOption", [["OptLines", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.TimeLine.NpcEachDialogOption", [["Dialogs", "GamePlayEvent.TimeLine.NpcEachDialogOption.EachData", 1, 0]]],
  ["GamePlayEvent.TimeLine.NpcEachDialogOption.EachData", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.TimeLine.ScreenBlackSwitchOption", [["ConfigOptions", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.TimeLine.ShowBlackScreenOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.TimeLine.ShowStorySwitchOption", [["Nodes", "BaseStoryData", 1, 0]]],
  ["GamePlayEvent.TimeLine.ShowStoryTimePanelOption", [["ConfigOptions", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.TimeLine.StorySwitchAddContentOption", [["Nodes", "BaseStoryData", 1, 0]]],
  ["GamePlayEvent.TimeLine.UnBlockOptions", [["ConfigOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.TrackInfoData", [["ConfigSuccessOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigFailOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.TriggerEvent", [["ConfigFuncs", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.WorkShopExtra.CommonWhileOption", [["WhileOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayEvent.WorkShopExtra.CustomRandomOption", [["AllDatas", "GamePlayEvent.WorkShopExtra.RandomOptionData", 1, 0]]],
  ["GamePlayEvent.WorkShopExtra.RandomOptionData", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayTag.BaseContentData", [["ConfigOpts", "GamePlayEvent.BaseOption", 0, 1]]],
  ["GamePlayTag.GameTag", [["Config", "GamePlayTag.BaseTagConfig", 0, 0]]],
  ["GamePlayTag.ItemTagConfig", [["CanUseItems", "GamePlayTag.ItemTagConfig.UseItemActionData", 1, 0]]],
  ["GamePlayTag.ItemTagConfig.UseItemActionData", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayTag.JudgeTagConfig", [["SucOpt", "GamePlayEvent.BaseOption", 1, 1], ["FailOpt", "GamePlayEvent.BaseOption", 1, 1], ["CreatSucOpt", "GamePlayEvent.BaseOption", 1, 1], ["CreatFailOpt", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayTag.LoopDialogConfig", [["Dialogs", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayTag.MoveTagConfig", [["SucOpt", "GamePlayEvent.BaseOption", 1, 1], ["FailOpt", "GamePlayEvent.BaseOption", 1, 1], ["CreatSucOpt", "GamePlayEvent.BaseOption", 1, 1], ["CreatFailOpt", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayTag.OnlyTriggerConfig", [["Trigger_Opt", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayTag.StorageConfig", [["ConfigFirstOpt", "GamePlayEvent.BaseOption", 0, 1], ["ConfigSuccessOpt", "GamePlayEvent.BaseOption", 0, 1], ["SuccessStorage", "ItemStorageData", 0, 0], ["ConfigFailOpt", "GamePlayEvent.BaseOption", 0, 1], ["DefaultStorage", "ItemStorageData", 0, 0]]],
  ["GamePlayTag.TagsConfig", [["Tags", "GamePlayTag.GameTag", 1, 0], ["BaseContent", "GamePlayTag.BaseContentData", 0, 0]]],
  ["GamePlayTag.TouchTriggerConfig", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["GamePlayTag.UseSkillConfig", [["Skill", "GamePlayEvent.DiceCheckOption", 0, 0]]],
  ["HeroRoleData", [["AI", "Game.Role.AI.BattleBaseAI", 0, 0], ["BattleSkills", "Game.SkillData.BattleSkillData", 1, 0], ["StrikeBackSkill", "Game.SkillData.BattleSkillData", 0, 0], ["OverrideConceptTraitEffect", "OverrideConceptTraitEffectData", 0, 0]]],
  ["Initiative_ConvertToGameOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["ItemOptionData", [["options", "GamePlayEvent.BaseOption", 1, 1]]],
  ["ItemStorageData", [["ConfigGetCallBack", "GamePlayEvent.BaseOption", 1, 1]]],
  ["MOD.Buff_ConvertToGameOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["MOD.Item_ConvertToGameOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["MOD.Item_ToGameFuntionOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["MOD.ResultFuncData", [["GreatSuccessOpts", "GamePlayEvent.BaseOption", 1, 1], ["SuccessOpts", "GamePlayEvent.BaseOption", 1, 1], ["FailOpts", "GamePlayEvent.BaseOption", 1, 1], ["GreatFailOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["MOD.ResultTraitFuncData", [["GreatSuccessOpts", "MOD.TraitEvent.BaseTraitOption", 1, 0], ["SuccessOpts", "MOD.TraitEvent.BaseTraitOption", 1, 0], ["FailOpts", "MOD.TraitEvent.BaseTraitOption", 1, 0], ["GreatFailOpts", "MOD.TraitEvent.BaseTraitOption", 1, 0]]],
  ["MOD.SearchConfig", [["SearchTags", "GamePlayTag.TouchTriggerConfig", 1, 0]]],
  ["MOD.TraitEvent.AddConceptTraitOverrideEffectOption", [["OverrideData", "MOD.TraitEventData", 0, 0]]],
  ["MOD.TraitEvent.BuffTriggerCheckOption", [["Effects", "MOD.TraitEvent.BaseTraitOption", 1, 0]]],
  ["MOD.TraitEvent.CheckOption", [["Checks", "MOD.TraitEvent.BaseTraitCheck", 1, 0], ["SuccessOpts", "MOD.TraitEvent.BaseTraitOption", 1, 0], ["FailOpts", "MOD.TraitEvent.BaseTraitOption", 1, 0]]],
  ["MOD.TraitEvent.DiceResultCheckOption", [["ConfigResultFuncs", "MOD.ResultTraitFuncData", 0, 0]]],
  ["MOD.TraitEvent.RoleAttrResultOption", [["Funcs", "MOD.TraitEvent.BaseTraitOption", 1, 0]]],
  ["MOD.TraitEvent.TraitToGameOption", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["MOD.TraitEvent.Trait_FilterCheck", [["SceneAddFilter", "Game.BattleRole", 1, 0]]],
  ["MOD.TraitEventData", [["Inherent", "MOD.TraitEvent.BaseTraitOption", 1, 0], ["Triggers", "MOD.TraitEventData.TriggerFunctionData", 1, 0]]],
  ["MOD.TraitEventData.TriggerFunctionData", [["Options", "MOD.TraitEvent.BaseTraitOption", 1, 0]]],
  ["MOD_Data_BaseUnit", [["EventData", "MOD_EventData", 0, 0]]],
  ["MOD_Data_Door", [["ConfigFailOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigAfterOpts", "GamePlayEvent.BaseOption", 1, 1], ["ConfigBeforeOpts", "GamePlayEvent.BaseOption", 1, 1], ["EventData", "MOD_EventData", 0, 0]]],
  ["MOD_Data_MapNode", [["EventData", "MOD_EventData", 0, 0], ["OptionsDatas", "MapOptionsData", 1, 0]]],
  ["MOD_Data_MapNodeUnit", [["OptionsDatas", "MapOptionsData", 1, 0]]],
  ["MOD_Data_Node", [["EventData", "MOD_EventData", 0, 0]]],
  ["MOD_Data_Npc", [["EventData", "MOD_EventData", 0, 0]]],
  ["MOD_Data_TransferMapNode", [["EventData", "MOD_EventData", 0, 0]]],
  ["MOD_EventData", [["Search", "MOD.SearchConfig", 0, 0], ["RelationEvent", "RoleRelationEvent", 0, 0], ["Triggers", "GamePlayEvent.TriggerEvent", 1, 0], ["Tags", "GamePlayTag.TagsConfig", 0, 0]]],
  ["MOD_Pack_Shop", [["OpenOpt", "GamePlayEvent.BaseOption", 1, 1], ["CloseOpt", "GamePlayEvent.BaseOption", 1, 1], ["TouchRoleOpt", "GamePlayEvent.BaseOption", 1, 1], ["PriceSucOpt", "ShopCheckOptonData", 0, 0], ["PriceFailOpt", "ShopCheckOptonData", 0, 0], ["ItemOptDatas", "ItemOptionData", 1, 0]]],
  ["MapOptionsData", [["Options", "GamePlayEvent.BaseOption", 1, 1]]],
  ["ModuleConfig", [["IntroduceConfig", "ModuleIntroduceConfig", 0, 0], ["Shop", "MOD_Pack_Shop", 1, 0]]],
  ["ModuleIntroduceConfig", [["BeforeStartConfig", "BeforeModuleStartConfig", 0, 0]]],
  ["ShopCheckOptonData", [["options", "GamePlayEvent.BaseOption", 1, 1]]],
  ["NpcRoleData", [["AI", "Game.Role.AI.BattleBaseAI", 0, 0], ["BattleSkills", "Game.SkillData.BattleSkillData", 1, 0], ["StrikeBackSkill", "Game.SkillData.BattleSkillData", 0, 0], ["OverrideConceptTraitEffect", "OverrideConceptTraitEffectData", 0, 0]]],
  ["OverrideConceptTraitEffectData", [["Records", "OverrideConceptTraitEffectData.OverrideConceptTraitEffectRecord", 1, 0]]],
  ["OverrideConceptTraitEffectData.OverrideConceptTraitEffectRecord", [["OverrideData", "MOD.TraitEventData", 0, 0]]],
  ["PartnerRoleData", [["AI", "Game.Role.AI.BattleBaseAI", 0, 0], ["BattleSkills", "Game.SkillData.BattleSkillData", 1, 0], ["StrikeBackSkill", "Game.SkillData.BattleSkillData", 0, 0], ["OverrideConceptTraitEffect", "OverrideConceptTraitEffectData", 0, 0]]],
  ["RoleCommonSkillOverrideNode", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["RoleData", [["AI", "Game.Role.AI.BattleBaseAI", 0, 0], ["BattleSkills", "Game.SkillData.BattleSkillData", 1, 0], ["StrikeBackSkill", "Game.SkillData.BattleSkillData", 0, 0], ["OverrideConceptTraitEffect", "OverrideConceptTraitEffectData", 0, 0]]],
  ["RoleRelationEvent", [["RelationNodes", "RoleRelationNode", 1, 0], ["RelationTransitions", "RoleRelationTransition", 1, 0], ["SkillOverrideNodes", "RoleSkillOverrideNode", 1, 0], ["CommonSkillOverrideNodes", "RoleCommonSkillOverrideNode", 1, 0], ["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["RoleRelationNode", [["OverrideOpts", "GamePlayEvent.BaseOption", 1, 1], ["TouchOpts", "GamePlayEvent.BaseOption", 1, 1]]],
  ["RoleRelationTransition", [["Funcs", "GamePlayEvent.BaseOption", 1, 1]]],
  ["RoleSkillOverrideNode", [["ConfigResultFuncs", "MOD.ResultFuncData", 0, 0]]],
  ["TextStoryData", [["Opts", "GamePlayEvent.BaseOption", 1, 1]]],
]);

// The reader behind each ordinary action slot above. Each value is the generated
// ES3 reader class whose ReadObject (or ReadComponent, for the component types)
// was decompiled to confirm the slot: the switch reads the field as
// List<BaseOption>, and as BaseOption for the single-object slots (EventActionField
// list = 0). Types whose reader is already in readerSchemas are absent: that
// table supplies the same name. Names follow the build, not the type: the nested
// GamePlayEvent.Check.CheckSwitchOption.SwitchOption is read by
// ES3UserType_GamePlayEvent_Check_SwitchOption and
// GamePlayEvent.Record.RecordSwitchOption.RecordSwitchData by
// ES3UserType_GamePlayEvent_Record_RecordSwitchData.
export const actionSlotReaders: ReadonlyMap<string, string> = new Map([
  ["BaseStoryData", "ES3UserType_BaseStoryData.ReadObject"],
  ["BattleSkillEvent.ConvertToGameOption", "ES3UserType_BattleSkillEvent_ConvertToGameOption.ReadObject"],
  ["CGPrefabData", "ES3UserType_CGPrefabData.ReadObject"],
  ["CGStoryData", "ES3UserType_CGStoryData.ReadObject"],
  ["GamePlayEvent.Check.CheckSwitchOption.SwitchOption", "ES3UserType_GamePlayEvent_Check_SwitchOption.ReadObject"],
  ["GamePlayEvent.CreateRoleOption", "ES3UserType_GamePlayEvent_CreateRoleOption.ReadObject"],
  ["GamePlayEvent.DarkDiceCheckOption", "ES3UserType_GamePlayEvent_DarkDiceCheckOption.ReadObject"],
  ["GamePlayEvent.ExploreOpenAVGOption", "ES3UserType_GamePlayEvent_ExploreOpenAVGOption.ReadObject"],
  ["GamePlayEvent.Hall.DeleteModuleSaveData", "ES3UserType_GamePlayEvent_Hall_DeleteModuleSaveData.ReadObject"],
  ["GamePlayEvent.Helper.ListOption", "ES3UserType_GamePlayEvent_Helper_ListOption.ReadObject"],
  ["GamePlayEvent.Hero.OpenTransferMapPanelOption", "ES3UserType_GamePlayEvent_Hero_OpenTransferMapPanelOption.ReadObject"],
  ["GamePlayEvent.ModuleClearOption", "ES3UserType_GamePlayEvent_ModuleClearOption.ReadObject"],
  ["GamePlayEvent.ModuleGamePlay.LookAtRuleModuleMapNode", "ES3UserType_GamePlayEvent_ModuleGamePlay_LookAtRuleModuleMapNode.ReadObject"],
  ["GamePlayEvent.ModuleGamePlay.SetLightByDistanceTrigger", "ES3UserType_GamePlayEvent_ModuleGamePlay_SetLightByDistanceTrigger.ReadObject"],
  ["GamePlayEvent.NPC.EnterFightOption", "ES3UserType_GamePlayEvent_NPC_EnterFightOption.ReadObject"],
  ["GamePlayEvent.NPC.RoleMoveByWayOption", "ES3UserType_GamePlayEvent_NPC_RoleMoveByWayOption.ReadObject"],
  ["GamePlayEvent.NPC.RoleMoveToRoomOption", "ES3UserType_GamePlayEvent_NPC_RoleMoveToRoomOption.ReadObject"],
  ["GamePlayEvent.OrderLoopOption", "ES3UserType_GamePlayEvent_OrderLoopOption.ReadObject"],
  ["GamePlayEvent.RandomOption", "ES3UserType_GamePlayEvent_RandomOption.ReadObject"],
  ["GamePlayEvent.Record.RecordSwitchOption.RecordSwitchData", "ES3UserType_GamePlayEvent_Record_RecordSwitchData.ReadObject"],
  ["GamePlayEvent.Record.SaveStageOption", "ES3UserType_GamePlayEvent_Record_SaveStageOption.ReadObject"],
  ["GamePlayEvent.RoleUsePerformanceStatus", "ES3UserType_GamePlayEvent_RoleUsePerformanceStatus.ReadObject"],
  ["GamePlayEvent.ShowContent", "ES3UserType_GamePlayEvent_ShowContent.ReadObject"],
  ["GamePlayEvent.ShowMsgInfoOption", "ES3UserType_GamePlayEvent_ShowMsgInfoOption.ReadObject"],
  ["GamePlayEvent.Skill.SkillCompareOption", "ES3UserType_GamePlayEvent_Skill_SkillCompareOption.ReadObject"],
  ["GamePlayEvent.TextParserOption", "ES3UserType_GamePlayEvent_TextParserOption.ReadObject"],
  ["GamePlayEvent.TimeLine.NpcEachDialogOption.EachData", "ES3UserType_GamePlayEvent_TimeLine_EachData.ReadObject"],
  ["GamePlayEvent.TimeLine.ScreenBlackSwitchOption", "ES3UserType_GamePlayEvent_TimeLine_ScreenBlackSwitchOption.ReadObject"],
  ["GamePlayEvent.TimeLine.ShowBlackScreenOption", "ES3UserType_GamePlayEvent_TimeLine_ShowBlackScreenOption.ReadObject"],
  ["GamePlayEvent.TimeLine.ShowStoryTimePanelOption", "ES3UserType_GamePlayEvent_TimeLine_ShowStoryTimePanelOption.ReadObject"],
  ["GamePlayEvent.TimeLine.UnBlockOptions", "ES3UserType_GamePlayEvent_TimeLine_UnBlockOptions.ReadObject"],
  ["GamePlayEvent.TrackInfoData", "ES3UserType_GamePlayEvent_TrackInfoData.ReadObject"],
  ["GamePlayEvent.TriggerEvent", "ES3UserType_GamePlayEvent_TriggerEvent.ReadObject"],
  ["GamePlayEvent.WorkShopExtra.CommonWhileOption", "ES3UserType_GamePlayEvent_WorkShopExtra_CommonWhileOption.ReadObject"],
  ["GamePlayEvent.WorkShopExtra.RandomOptionData", "ES3UserType_GamePlayEvent_WorkShopExtra_RandomOptionData.ReadObject"],
  ["GamePlayTag.BaseContentData", "ES3UserType_GamePlayTag_BaseContentData.ReadObject"],
  ["GamePlayTag.ItemTagConfig.UseItemActionData", "ES3UserType_GamePlayTag_UseItemActionData.ReadObject"],
  ["GamePlayTag.JudgeTagConfig", "ES3UserType_GamePlayTag_JudgeTagConfig.ReadObject"],
  ["GamePlayTag.LoopDialogConfig", "ES3UserType_GamePlayTag_LoopDialogConfig.ReadObject"],
  ["GamePlayTag.MoveTagConfig", "ES3UserType_GamePlayTag_MoveTagConfig.ReadObject"],
  ["GamePlayTag.OnlyTriggerConfig", "ES3UserType_GamePlayTag_OnlyTriggerConfig.ReadObject"],
  ["GamePlayTag.StorageConfig", "ES3UserType_GamePlayTag_StorageConfig.ReadObject"],
  ["BeforeModuleStartConfig", "ES3UserType_BeforeModuleStartConfig.ReadObject"],
  ["Initiative_ConvertToGameOption", "ES3UserType_Initiative_ConvertToGameOption.ReadObject"],
  ["ItemOptionData", "ES3UserType_ItemOptionData.ReadObject"],
  ["ItemStorageData", "ES3UserType_ItemStorageData.ReadObject"],
  ["MapOptionsData", "ES3UserType_MapOptionsData.ReadObject"],
  ["MOD_Pack_Shop", "ES3UserType_MOD_Pack_Shop.ReadObject"],
  ["MOD.Buff_ConvertToGameOption", "ES3UserType_MOD_Buff_ConvertToGameOption.ReadObject"],
  ["MOD.Item_ConvertToGameOption", "ES3UserType_MOD_Item_ConvertToGameOption.ReadObject"],
  ["MOD.Item_ToGameFuntionOption", "ES3UserType_MOD_Item_ToGameFuntionOption.ReadObject"],
  ["MOD.TraitEvent.TraitToGameOption", "ES3UserType_MOD_TraitEvent_TraitToGameOption.ReadObject"],
  ["MOD_Data_Door", "ES3UserType_MOD_Data_Door.ReadComponent"],
  ["RoleCommonSkillOverrideNode", "ES3UserType_RoleCommonSkillOverrideNode.ReadObject"],
  ["RoleRelationEvent", "ES3UserType_RoleRelationEvent.ReadObject"],
  ["RoleRelationNode", "ES3UserType_RoleRelationNode.ReadObject"],
  ["RoleRelationTransition", "ES3UserType_RoleRelationTransition.ReadObject"],
  ["ShopCheckOptonData", "ES3UserType_ShopCheckOptonData.ReadObject"],
  ["TextStoryData", "ES3UserType_TextStoryData.ReadObject"],
]);

export function actionSlotReader(type: string): string {
  return actionSlotReaders.get(type) ?? readerSchemas.get(type)?.method ?? `the ES3 reader of ${type}`;
}

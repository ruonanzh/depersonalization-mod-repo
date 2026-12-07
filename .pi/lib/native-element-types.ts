// Types from the game build that deserialize into the two element hierarchies
// that this check understands. Build 21475384, Assembly-CSharp.dll SHA-256
// 456552dae90bcdc19835eaf67ded204f2614933319c6bf61daff8cd295518fff.
//
// Derived with the repo's api-probe (ICSharpCode.Decompiler): walk every type's
// direct base and keep the transitive subclasses of GamePlayEvent.BaseOption and
// BaseBranchCheck. The readers that consume these hierarchies are
// ES3UserType_GamePlayTag_TouchTriggerConfig.ReadObject (Opts, TagChecks) and
// ES3UserType_GamePlayEvent_Check_CheckOption.ReadObject (ConfigChecks,
// ConfigSuccessOpts, ConfigFailOpts). BaseBranchCheck has no namespace in this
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

export type ElementBase = "BaseOption" | "BaseBranchCheck";

export interface ElementSlot {
  readonly field: string;
  readonly base: ElementBase;
}

export interface ReaderSchema {
  readonly method: string;
  /** Case labels in the reader. Other properties are read with reader.Skip(). */
  readonly fields: ReadonlySet<string>;
  readonly slots: readonly ElementSlot[];
}

// Build 21475384: every type of both hierarchies above is declared in
// Assembly-CSharp. All 338 names resolve there and none in
// Assembly-CSharp-firstpass, which has no GamePlayEvent namespace even though it
// carries the ES3 runtime and the generated reader base classes. The assembly is
// therefore part of a verdict, not a detail of where the readers live:
// ES3Reflection.GetType hands the whole __type text to Type.GetType, which
// searches only the assembly named in that string.
const hierarchyAssembly = "Assembly-CSharp";

const declaredTypes = new Map<string, { base: ElementBase; assembly: string }>();
for (const name of optionTypes) declaredTypes.set(name, { base: "BaseOption", assembly: hierarchyAssembly });
for (const name of branchCheckTypes) declaredTypes.set(name, { base: "BaseBranchCheck", assembly: hierarchyAssembly });

// Only these two assemblies were enumerated for the hierarchies above; a __type
// that names any other assembly stays unverified instead of passing.
export const checkedAssemblies: ReadonlySet<string> = new Set([
  "Assembly-CSharp",
  "Assembly-CSharp-firstpass",
]);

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
]);

// In this build the only field declared with GamePlayEvent.Check.CheckOption is
// SearchRuleModuleRoomOption.Results (List<GamePlayEvent.Check.CheckOption>).
// An element there without __type is still read by the CheckOption reader, so
// its slots and skipped fields follow that reader. No field is declared with
// TouchTriggerConfig: GameTag.Config is declared BaseTagConfig, so an element
// without __type is a base instance and its slots are never read.
export const declaredElementTypes: ReadonlyMap<string, Readonly<Record<string, string>>> = new Map([
  ["GamePlayEvent.ModuleGamePlay.SearchRuleModuleRoomOption", { Results: "GamePlayEvent.Check.CheckOption" }],
]);

export function splitTypeName(typeText: string): { name: string; assembly: string } {
  const comma = typeText.indexOf(",");
  const name = (comma < 0 ? typeText : typeText.slice(0, comma)).trim();
  const assembly = comma < 0 ? "" : typeText.slice(comma + 1).trim();
  return { name, assembly };
}

function baseName(base: ElementBase): string {
  return base === "BaseOption" ? "GamePlayEvent.BaseOption" : "BaseBranchCheck";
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
  if (value === null || value === undefined || Array.isArray(value)) return undefined;
  const expected = baseName(slot.base);
  return {
    checked: true,
    message:
      `${slot.field} is ${jsonShape(value)}, not a JSON array. The reader runs ` +
      `${slot.field} = reader.Read<List<${slot.base}>>() (${method}), and ES3JSONReader.StartReadCollection ` +
      `accepts only "[" or null, so this value fails to load. Expected an array of ${expected}.`,
  };
}

export function slotElementIssue(
  element: unknown,
  slot: ElementSlot,
  method: string,
): SlotIssue | undefined {
  const expected = baseName(slot.base);
  const slotText = `${slot.field} reads List<${slot.base}> elements (${method})`;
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

type EventRow = Record<string, unknown>;

export const moduleStoryRoots = [
  "IntroduceConfig.BeforeStartConfig",
  "MeshMap.ActionCostTriggerEvents",
  "MeshMap.RuleModuleStageTriggers",
  "Shop",
];
export const roleStoryRoots = ["CreateOpts", "DeathOpts"];

// Room dialogue has its own native text reader. The event command and the
// two story editors use this same list for nested options and choices.
export function storyTextReader(add: (path: string, value: unknown) => void, room = false) {
  // Each registered leaf has a native reader. Array paths also cover records
  // that ES3 stores without an explicit child type under a declared list.
  function slots(row: unknown, path: string, name: string) {
    const [head, ...rest] = name.split(".");
    const isList = head.endsWith("[]");
    const key = isList ? head.slice(0, -2) : head;
    const value = (row as EventRow | undefined)?.[key];
    const current = `${path}.${key}`;
    function child(value: unknown, at: string) {
      if (rest.length) slots(value, at, rest.join("."));
      else add(at, value);
    }
    if (isList) {
      if (Array.isArray(value)) value.forEach((entry, index) => child(entry, `${current}[${index}]`));
    } else child(value, current);
  }

  function showContent(row: EventRow, path: string, standalone = false) {
    slots(row, path, "OverrideTitle");
    if (!room || !standalone) {
      for (const key of ["Localization_ShowDesList[]", "Options[].Localization_Description", "Options[].Localization_OptionTip"])
        slots(row, path, key);
    }
  }

  function story(row: EventRow, path: string) {
    if (row.TriggerLoc && /^\.?Module\.value\.MeshMap\.(ActionCostTriggerEvents|RuleModuleStageTriggers)\[\d+\]$/.test(path))
      slots(row, path, "TriggerLoc");
    const className = typeof row.__type === "string" && row.__type.split(",")[0];
    switch (className) {
      case "MOD_Data_Door":
        for (const key of ["Localization_ButtonName", "Localization_ButtonDes"]) slots(row, path, key);
        break;
      case "GamePlayEvent.TimeLine.NpcEachDialogOption":
        slots(row, path, "Dialogs[].Data.Override_Localization_Name");
        if (!room) slots(row, path, "Dialogs[].Data.Localization_DesKey");
        break;
      case "GamePlayEvent.ShowNarratorOption":
        if (!room) slots(row, path, "Localization_Des");
        break;
      case "GamePlayEvent.TimeLine.ShowBlackScreenOption":
        slots(row, path, "Localization_Des");
        break;
      case "GamePlayEvent.ClearAvgShowContent":
      case "GamePlayEvent.ModuleGamePlay.ClearAvgShowContent":
      case "GamePlayEvent.Event.CheckSelectOption":
        slots(row, path, "Title");
        break;
      case "GamePlayEvent.SwitchAvgCoverOption":
      case "GamePlayEvent.ExploreOpenAVGOption":
        slots(row, path, "CoverTitle");
        break;
      case "GamePlayEvent.ShowHintPanelOption":
        slots(row, path, "LocalizationKey_Des");
        break;
      case "GamePlayEvent.ShowMsgInfoOption":
        for (const key of ["LocalizationKey_ShowDes", "LocalizationKey_ConfirmDes", "LocalizationKey_CancelDes"]) slots(row, path, key);
        break;
      case "GamePlayEvent.ShowFullScreenEventInfoOption":
        slots(row, path, "Localization_Name");
        slots(row, path, Array.isArray(row.Texts) && row.Texts.length ? "Texts[].Localization_Desc" : "DesKeyList[]");
        break;
      case "GamePlayEvent.ShowContentOption": {
        slots(row, path, "Data.Localization_Name");
        const contents = (row.Data as EventRow | undefined)?.Contents;
        if (Array.isArray(contents)) contents.forEach((value, index) => {
          const content = value as EventRow | null;
          if (content && !content.__type) showContent(content, `${path}.Data.Contents[${index}]`);
        });
        break;
      }
      case "GamePlayEvent.ShowContent":
        showContent(row, path, true);
        break;
      case "GamePlayEvent.TimeLine.ShowStoryTimePanelOption":
        slots(row, path, "MutiDescList[].Infos[].Localization_Desc");
        break;
      case "TextStoryData":
        slots(row, path, "Texts[].Localization_Desc");
        break;
      case "GamePlayEvent.ShowSelectPanelOption":
        if (!room) {
          const options = row.NOptions == null ? "Options" : "NOptions";
          slots(row, path, `${options}[].Localization_Description`);
          slots(row, path, `${options}[].Localization_OptionTip`);
        }
        slots(row, path, "Skills[].Localization_TipDes");
        break;
      case "GamePlayEvent.ShowEventSelectOption":
        if (!room) {
          for (const key of ["Localization_Name", "Opts[].Localization_Description", "Opts[].Localization_OptionTip"]) slots(row, path, key);
        }
        break;
      case "GamePlayEvent.ShopSpeakOption":
        slots(row, path, "Content.Localization_Desc");
        break;
      case "GamePlayEvent.ShopSelectOption":
        slots(row, path, "ShopSelects[].Localization_Description");
        slots(row, path, "ShopSelects[].Localization_OptionTip");
        break;
    }
  }
  return { slots, story };
}

// The Editor and event text command use the same native text slots.
export function buffEventTextSlots(
  row: Record<string, unknown>,
  path: string,
  add: (path: string, value: unknown) => void,
) {
  const type = typeof row.__type === "string" && row.__type.split(",")[0];
  if (/^\.?Data\.value\.OverrideNames\[\d+\]$/.test(path)) add(path + ".OverrideName", row.OverrideName);
  switch (type) {
    case "BattleSkillEvent.DialogOption":
    case "MOD.Buff_ShowDialogOption": {
      const data = row.DialogData as Record<string, unknown> | undefined;
      for (const key of ["Localization_DesKey", "Override_Localization_Name"])
        add(path + ".DialogData." + key, data?.[key]);
      break;
    }
    case "MOD.Buff_ShowConfirmPopup":
      add(path + ".ContentLoc", row.ContentLoc);
      if (row.ShowConfirmButtons === true) {
        add(path + ".ConfirmLoc", row.ConfirmLoc);
        add(path + ".CancelLoc", row.CancelLoc);
      }
      break;
    case "MOD.Buff_ShowHUDTextOption":
      add(path + ".LocData", row.LocData);
      break;
    case "MOD.PlayHudData":
    case "BattleSkillEvent.ShowHUDTextOption": {
      const clip = type === "MOD.PlayHudData";
      const hud = (clip ? row.HudOption : row) as Record<string, unknown> | undefined;
      // A typed child is visited separately.
      if (!hud || (clip && hud.__type)) break;
      if (clip) path += ".HudOption";
      if (hud.UseRandomPool !== true) add(path + ".LocData", hud.LocData);
      else if (Array.isArray(hud.RandomPool))
        hud.RandomPool.forEach((v, i) => add(path + ".RandomPool[" + i + "]", v));
      break;
    }
  }
}

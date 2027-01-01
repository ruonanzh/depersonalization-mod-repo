import { hiddenStoryFields } from "./story-event-text.ts";
import { sceneReferences } from "./es3-objects.ts";

// Task definitions and successor links aren't event uses. Keep the owning
// option's path so a multi-task operation can be opened as a single step.
export function taskUses(data: Record<string, any>) {
  const { isCopy } = sceneReferences(data);
  const uses: { chain: string; node?: string; next?: string; action?: number; path: string; title?: string }[] = [];
  const routes: Record<string, string> = {
    SuccessOpts: "成功", FailOpts: "失败", GreatSuccessOpts: "大成功", GreatFailOpts: "大失败",
    ConfigSuccessOpts: "条件满足", ConfigFailOpts: "条件不满足",
  };
  function walk(o: any, path: string, label?: string) {
    if (!o || typeof o !== "object" || isCopy(o)) return;
    let title = o.Localization_ButtonName?.InputText || o.NodeName?.InputText || o.name || label;
    const choice = o.Localization_Description?.InputText;
    if (choice) title = [title, choice].filter(Boolean).join(" › ");
    if (path.includes(".BranchDatas[") && o.Index != null) title = "房间分支 " + o.Index;
    if (/\.AudioTriggers\[\d+\]$/.test(path)) title = "切换背景音乐";
    if (o.ChainKey && o.CloseChecks) title = (o.ChainName?.InputText || o.ChainKey) + " · 关闭条件";
    if (o.DisplayChecks && path.includes(".GuideRooms[")) title = (o.RoomKey || "房间引导") + " · 显示条件";
    if (o.TaskChainKey)
      uses.push({ chain: o.TaskChainKey, node: o.TaskNodeKey, path, title });
    const type = o.__type?.split?.(",")[0];
    if (type === "GamePlayEvent.Record.SaveTaskChainOption" && Array.isArray(o.taskList))
      for (const t of o.taskList)
        if (t?.ChainKey)
          uses.push({ chain: t.ChainKey, node: t.NodeKey, next: t.SubTaskDataNodeKey, action: t.TaskDataType, path, title });
    if (Array.isArray(o)) {
      for (let i = 0; i < o.length; i++) walk(o[i], path + "[" + i + "]", title);
    } else {
      const hidden = hiddenStoryFields(o, path);
      for (const key in o) {
        // Command wrappers execute TextParser. Options holds the editor's source copy.
        if ((key === "Options" && (o.NOptions || type === "GamePlayEvent.OptionsToCommandLine")) || hidden?.includes(key)) continue;
        if (typeof o[key] === "object")
          walk(o[key], path ? path + "." + key : key,
            Object.hasOwn(routes, key) ? [title, routes[key]].filter(Boolean).join(" › ") : title);
      }
    }
  }
  walk(data, "");
  return uses;
}

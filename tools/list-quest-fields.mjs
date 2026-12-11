import { readdir } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, join, resolve } from "node:path";

const form = process.argv[2] && resolve(process.argv[2]);
if (!form || basename(form) !== "ModuleForm.txt" || basename(dirname(dirname(form))) !== "GameModules") {
  console.error("Usage: node tools/list-quest-fields.mjs <GameModules/.../ModuleForm.txt> [chain key]");
  process.exitCode = 1;
} else {
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
  } });
  const { questDefinitions } = await import("../.pi/lib/apply-quest-fields.ts");
  const { readAssetConfig } = await import("../.pi/lib/editor-assets.ts");
  const { visitRecords } = await import("../.pi/lib/native-references.ts");
  hooks.deregister();

  const row = await readAssetConfig(form);
  if (!row) throw new Error("QUEST_MODULE_UNREADABLE: Cannot read the module form.");
  const { module, tasks, clues, categories, records } = questDefinitions(row, basename(dirname(form)));
  const filter = process.argv[3];
  if (filter && !tasks.some(task => task.key === filter)) throw new Error(`QUEST_CHAIN_NOT_FOUND: ${JSON.stringify(filter)}.`);
  const nodesByChain = new Map(tasks.map(task => [task.key, new Map(task.nodes.map(node => [node.key, node]))]));
  const references = new Set(["GamePlayEvent.Record.SaveTaskChainOption,Assembly-CSharp", "TaskChainCheck,Assembly-CSharp",
    "GamePlayEvent.Record.SetClueStateOption,Assembly-CSharp", "ClueCheck,Assembly-CSharp"]);
  const index = { taskActions: [], taskChecks: [], clueActions: [], clueChecks: [], unreadableRooms: [] };
  const roomDirectory = join(dirname(form), "Room");
  const roomFiles = await readdir(roomDirectory, { withFileTypes: true }).catch(error => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  for (const entry of roomFiles) {
    if (!entry.isFile() || !entry.name.endsWith(".txt")) continue;
    const data = await readAssetConfig(join(roomDirectory, entry.name));
    if (!data?.Room?.value?.RoomKey) { index.unreadableRooms.push(entry.name); continue; }
    const room = data.Room.value.RoomKey;
    const triggers = new Map();
    visitRecords(data, "", (row, path) => {
      const type = row.__type;
      if (type === "GamePlayTag.TouchTriggerConfig,Assembly-CSharp")
        triggers.set(path, typeof row.Localization_ButtonName?.InputText === "string" ? row.Localization_ButtonName.InputText : undefined);
      // TouchTriggerConfig's own reader declares this slot as TaskChainCheck.
      // The inline object usually omits the type tag that list elements carry.
      const inlineTaskCheck = path.endsWith(".TaskChainCheck") && triggers.has(path.slice(0, -".TaskChainCheck".length));
      if (!references.has(type) && !inlineTaskCheck) return;
      const trigger = [...triggers.keys()].findLast(key => path.startsWith(key + "."));
      const location = { room, file: `Room/${entry.name}`, path: path.slice(1), button: triggers.get(trigger) };
      if (type === "GamePlayEvent.Record.SaveTaskChainOption,Assembly-CSharp" && Array.isArray(row.taskList)) {
        for (const [i, action] of row.taskList.entries()) {
          if (!action?.ChainKey || (filter && action.ChainKey !== filter)) continue;
          const mode = ["new", "complete", "change", "delete", "close"][action.TaskDataType ?? 0];
          if (!mode) continue;
          const node = nodesByChain.get(action.ChainKey)?.get(action.NodeKey);
          index.taskActions.push({ ...location, path: `${location.path}.taskList[${i}]`, mode, chain: action.ChainKey,
            node: ["new", "complete", "change"].includes(mode) ? action.NodeKey : undefined,
            selectedNext: mode === "complete" && node && !node.endpoint ? action.SubTaskDataNodeKey || undefined : undefined });
        }
      } else if ((type === "TaskChainCheck,Assembly-CSharp" || inlineTaskCheck) && row.TaskChainKey && (!filter || row.TaskChainKey === filter)) {
        const checkType = row.CheckType ?? 1;
        index.taskChecks.push({ ...location, chain: row.TaskChainKey, node: checkType === 2 || checkType === 3 ? row.TaskNodeKey : undefined, checkType });
      } else if (type === "GamePlayEvent.Record.SetClueStateOption,Assembly-CSharp") {
        const keys = row.SetMultiple === false ? [row.ClueKey] : Array.isArray(row.data) ? row.data.map(item => item?.ClueKey) : [];
        for (const key of keys) if (key) index.clueActions.push({ ...location, clue: key });
      } else if (type === "ClueCheck,Assembly-CSharp" && row.ClueKey) {
        index.clueChecks.push({ ...location, clue: row.ClueKey, checkType: row.Type ?? 0 });
      }
    });
  }
  console.log(JSON.stringify({ module, tasks: filter ? tasks.filter(task => task.key === filter) : tasks, clues, categories, records, ...index }, null, 2));
}

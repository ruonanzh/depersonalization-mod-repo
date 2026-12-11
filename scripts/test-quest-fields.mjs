import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { planQuestFields, questDefinitions } = await import("../.pi/lib/apply-quest-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const config = "Assets/Resources/Config/GameModules";
const form = `${config}/Harbor/ModuleForm.txt`;
const room = `${config}/Harbor/Room/Pier.txt`;
const mod = "your_mods/Quest test";
const entry = `${mod}/.preview/overview.modpage.html`;
const quest = `${mod}/.preview/quests.modpage.html`;
const field = "quest/Harbor/node/Delivery/Find/description";
const loc = InputText => ({ InputText, TarKey: "", SheetKey: "" });
const sample = { Module: { value: { ModuleKey: "Harbor", Stages: [{ Rooms: [{ DataKey: "Pier", ModuleKey: "Harbor", IsBornRoom: true }] }] } },
  ModuleRecord: { value: { TaskChainConfigs: [{ ChainKey: "Delivery", ChainName: loc("港口的委托"), Nodes: [
    { ChainKey: "Delivery", NodeKey: "Find", NodeName: loc("找回货单"), Description: loc("去码头看看。"), TargetNodeKeys: ["Return"], IsEndpoint: false },
    { ChainKey: "Delivery", NodeKey: "Return", NodeName: loc("归还货单"), Description: loc("交给值班员。"), TargetNodeKeys: [], IsEndpoint: true },
  ] }], ChaptClueConfigs: [{ ClueKey: "Receipt", Localization_Name: loc("货单"), Localization_Des: loc("角落盖着印章。") }] } } };
const action = { Room: { value: { __type: "TextRoomConfig,Assembly-CSharp", RoomKey: "Pier", ModuleKey: "Harbor" } },
  Design: { value: { Opts: [{ __type: "GamePlayEvent.Record.SaveTaskChainOption,Assembly-CSharp",
    taskList: [{ TaskDataType: 1, ChainKey: "Delivery", NodeKey: "Find", SubTaskDataNodeKey: "Return" }] }] } } };

async function put(dir, file, value) {
  const target = join(dir, file);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, typeof value === "string" ? value : JSON.stringify(value));
}
const block = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);

test("save quest and clue text from a sibling page while preserving room references", async t => {
  if (!["win32", "darwin"].includes(process.platform)) return t.skip("Desktop game path fixture");
  const cwd = await mkdtemp(join(tmpdir(), "dp-quest-fields-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, mod, "Project_Depersonal");
  await put(root, form, sample);
  await put(root, room, action);
  const originalRoom = await readFile(join(root, room), "utf8");
  const game = join(cwd, "fixture-game");
  const mac = process.platform === "darwin";
  const data = mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data";
  await put(game, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "fixture");
  await put(game, `${data}/Managed/Assembly-CSharp.dll`, "fixture");
  for (const dir of ["Game", "GameModules"]) await mkdir(join(game, data, "StreamingAssets", dir), { recursive: true });
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url), "utf8"));
  await put(cwd, ".gamer-agent.local.json", { gameDir: game });
  await put(cwd, quest, '<body><a href="overview.modpage.html">返回</a></body>');
  const entries = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  async function save(id, field, expectedValue, newValue) {
    const request = { id, sourcePage: "quests.modpage.html", changes: [{ field, expectedValue, newValue }] };
    await put(cwd, entry, `<body><script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request }).replaceAll("<", "\\u003c")}</script></body>`);
    await applyFieldPage(cwd, entries, `${entry} ${id}`);
    return block(await readFile(join(cwd, entry), "utf8"));
  }
  const title = "  去港务仓查 <货单>。\n带回原件。  ";
  const result = await save("quest-node", field, "去码头看看。", title);
  assert.equal(result.result.status, "saved", result.result.message);
  const clue = "quest/Harbor/clue/Receipt/name";
  assert.equal((await save("clue-title", clue, "货单", "港务货单")).result.status, "saved");
  const actual = JSON.parse(await readFile(join(root, form), "utf8"));
  const expected = structuredClone(sample);
  const nodeText = actual.ModuleRecord.value.TaskChainConfigs[0].Nodes[0].Description;
  assert.equal(nodeText.InputText, title);
  const clueText = actual.ModuleRecord.value.ChaptClueConfigs[0].Localization_Name;
  assert.equal(clueText.InputText, "港务货单");
  expected.ModuleRecord.value.TaskChainConfigs[0].Nodes[0].Description = nodeText;
  expected.ModuleRecord.value.ChaptClueConfigs[0].Localization_Name = clueText;
  assert.deepEqual(actual, expected);
  assert.equal(await readFile(join(root, room), "utf8"), originalRoom);
  const workbook = await readEndingWorkbook(join(root, config, "Localization_Quest_Harbor.xlsx"));
  assert.deepEqual(workbook, [["Key", "Chinese"], [nodeText.TarKey, title], [clueText.TarKey, "港务货单"]]);
  assert.deepEqual(block(await readFile(join(cwd, quest), "utf8")).saved, { [field]: title, [clue]: "港务货单" });
  assert.match((await save("stale", field, "去码头看看。", "旧页面改动")).result.message, /QUEST_FIELD_CONFLICT/);
  assert.match((await save("changed-key", "quest/Harbor/node/Delivery/Find/key", "Find", "New")).result.message, /QUEST_FIELDS_INVALID/);
});

test("legacy nodes use their enclosing chain, and duplicate IDs cannot be edited", () => {
  const old = structuredClone(sample);
  const [chain] = old.ModuleRecord.value.TaskChainConfigs;
  delete chain.Nodes[0].ChainKey;
  assert(questDefinitions(old, "Harbor").fields.has(field));
  chain.Nodes.push(structuredClone(chain.Nodes[0]));
  assert(!questDefinitions(old, "Harbor").fields.has(field));
  assert(questDefinitions(old, "Harbor").fields.has("quest/Harbor/node/Delivery/Return/description"));
});

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
test("save the East Island guide tip without changing another tip, its conditions, or the task route", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-quest-guide-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const directory = "NIZHUAISHAOHUAN";
  const path = `${config}/${directory}/ModuleForm.txt`;
  const original = await readFile(join(workshop, "GameModules", directory, "ModuleForm.txt"), "utf8");
  await put(project, path, original);
  const before = parseEs3(original);
  const definitions = questDefinitions(before, directory);
  const chain = definitions.tasks.find(task => task.key === "东岛研究所之秘");
  const guide = chain.nodes.find(node => node.key === "东岛01").guides[0];
  const expectedValue = "第二天白天前往东岛研究所";
  const newValue = "第二天白天，前往东岛研究所报到。";
  assert.equal(guide.text, expectedValue);
  assert.match(guide.field, /\/guide\/0$/);
  const plan = await planQuestFields(parent, new Set([path]), [{ field: guide.field, expectedValue, newValue }]);
  assert.equal(plan.writes.length, 2);
  const after = parseEs3(plan.writes[0].bytes.toString());
  const slot = questDefinitions(after, directory).fields.get(guide.field).slot;
  assert.equal(slot.InputText, newValue);
  assert.deepEqual(plan.workbookChecks[0].rows, [["Key", "Chinese"], [slot.TarKey, newValue]]);
  Object.assign(definitions.fields.get(guide.field).slot, slot);
  assert.deepEqual(after, before);
  await writeFile(join(project, path), plan.writes[0].bytes);
  await assert.rejects(planQuestFields(parent, new Set([path]), [{ field: guide.field, expectedValue, newValue }]), /QUEST_FIELD_CONFLICT/);
});

test("Reversal Summon links the east-wing task actions to the same keys after editing display text", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-quest-workshop-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const directory = "NIZHUAISHAOHUAN";
  const source = join(workshop, "GameModules", directory);
  const files = ["ModuleForm.txt", "Room/YANJIUSUODONGOU.txt"];
  const original = new Map();
  const paths = new Set();
  for (const file of files) {
    const raw = await readFile(join(source, file), "utf8");
    const path = `${config}/${directory}/${file}`;
    original.set(file, raw);
    paths.add(path);
    await put(project, path, raw);
  }
  const cli = resolve(import.meta.dirname, "../tools/list-quest-fields.mjs");
  const run = () => JSON.parse(execFileSync(process.execPath, [cli, join(project, config, directory, files[0]), "锻造冠军侯"], { encoding: "utf8" }));
  const first = run();
  const [chain] = first.tasks;
  assert.deepEqual(chain.nodes.map(({ key, next, endpoint }) => [key, next, endpoint]), [
    ["寻找能源", ["重铸神兵"], false], ["重铸神兵", [], true],
  ]);
  assert(first.taskActions.some(action => action.room === "研究所东区" && action.mode === "new" && action.node === "寻找能源"));
  assert(first.taskActions.some(action => action.room === "研究所东区" && action.mode === "complete" && action.node === "寻找能源" && action.selectedNext === "重铸神兵"));
  assert(first.taskActions.some(action => action.room === "研究所东区" && action.mode === "complete" && action.node === "重铸神兵" && !action.selectedNext));
  assert(first.taskChecks.some(check => check.node === "寻找能源"));
  const name = chain.nodes[0].fields.find(slot => slot.field.endsWith("/name"));
  const clue = first.clues.find(entry => entry.key === "码头").fields.find(slot => slot.field.endsWith("/description"));
  const edits = [{ field: name.field, expectedValue: name.text, newValue: "寻找高性能电池组" },
    { field: clue.field, expectedValue: clue.text, newValue: "在接头处核对码头的线索。" }];
  const plan = await planQuestFields(parent, paths, edits);
  assert.equal(plan.writes.length, 2);
  assert(!plan.writes.some(write => write.file.endsWith("YANJIUSUODONGOU.txt")));
  for (const write of plan.writes) await writeFile(write.file, write.bytes);
  const second = run();
  assert.deepEqual(second.taskActions, first.taskActions);
  assert.deepEqual(second.taskChecks, first.taskChecks);
  assert.equal(second.tasks[0].nodes[0].name, edits[0].newValue);
  assert.deepEqual(second.tasks[0].nodes[0].next, chain.nodes[0].next);
  assert.equal(second.clues.find(entry => entry.key === "码头").description, edits[1].newValue);
  const candidate = parseEs3(await readFile(join(project, config, directory, files[0]), "utf8"));
  const expected = parseEs3(original.get(files[0]));
  const old = questDefinitions(expected, directory).fields, latest = questDefinitions(candidate, directory).fields;
  for (const edit of edits) Object.assign(old.get(edit.field).slot, latest.get(edit.field).slot);
  assert.deepEqual(candidate, expected, "keys, guides, branch graph and every unrelated record stay intact");
  const [{ file: workbook, rows }] = plan.workbookChecks;
  assert.deepEqual(rows.slice(1).map(x => x[1]), edits.map(x => x.newValue));
  assert.deepEqual(await readEndingWorkbook(join(project, workbook)), rows);
  for (const [file, raw] of original) assert.equal(await readFile(join(source, file), "utf8"), raw);
  assert.equal(await readFile(join(project, config, directory, files[1]), "utf8"), original.get(files[1]));
});

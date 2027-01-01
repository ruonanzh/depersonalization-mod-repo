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
const { planTextRoomFields, textRoomFields } = await import("../.pi/lib/apply-text-room-fields.ts");
const { planEventTextFields, eventTextFields } = await import("../.pi/lib/apply-event-text-fields.ts");
const { areaMapPoints } = await import("../.pi/lib/apply-area-map-fields.ts");
const { settlementActions } = await import("../.pi/lib/apply-module-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const current = name => name + ",Project.Scripts.Runtime";
const path = "Assets/Resources/Config/GameModules/Harbor/Room/Pier.txt";
const room = (type, components) => ({
  Room: { value: { __type: current(type), ModuleKey: "Harbor", RoomKey: "Pier" } },
  Design: { value: { components } },
});
async function fixture(t, data) {
  const parent = await mkdtemp(join(tmpdir(), "editor-room-types-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const file = join(parent, "Project_Depersonal", path);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify(data));
  return { parent, file };
}

test("room and event tools list one owner and mirror its translated text and key", async t => {
  const actor = { _ES3Ref:"31", components:[{
    __type:current("MOD_Data_Node"), _ES3Ref:"32", goID:"31", NodeName:{InputText:"电话"},
    EventData:{Triggers:[{ ConfigFuncs:[{
      __type:current("GamePlayEvent.ShowNarratorOption"), Localization_Des:{InputText:"投币"},
    }, {__type:current("GamePlayEvent.ShowHintPanelOption"), LocalizationKey_Des:{InputText:"使用电话"}}] }]},
  }] };
  const source = room("ExploreRoomConfig", [{__type:current("MOD_Data_Node"), Trans_Nodes:[structuredClone(actor)]}]);
  source.Design.value.children = [actor];
  const {parent, file} = await fixture(t, source);
  const fields = textRoomFields(source, "Harbor", "Pier");
  assert.deepEqual([...fields.values()].map(row=>row.text), ["电话","投币"]);
  const events = eventTextFields(source, "GameModules/Harbor/Room/Pier.txt");
  assert.deepEqual([...events.values()].map(row=>row.text), ["使用电话"]);
  for (const [plan, rows] of [[planTextRoomFields,fields], [planEventTextFields,events]]) {
    const changes = [...rows].map(([field, row]) => ({field, expectedValue:row.text, newValue:row.text+"!"}));
    const {writes} = await plan(parent, new Set([path]), changes);
    const root = parseEs3(writes.find(w=>w.file===file).bytes.toString()).Design.value;
    assert.deepEqual(root.components[0].Trans_Nodes[0], root.children[0]);
    assert.ok(JSON.stringify(root.children[0]).includes("TarKey"));
  }
});

test("save text from both assemblies in one exploration room without changing type tags", async t => {
  const source = room("ExploreRoomConfig", [
    { __type: current("MOD_Data_Npc"), Localization_OverrideName: { InputText: "NPC" } },
    { __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp", Localization_Des: { InputText: "story" } },
    { __type: "GamePlayEvent.ShowNarratorOption,Other", Localization_Des: { InputText: "untouched" } },
  ]);
  const { parent, file } = await fixture(t, source);
  const fields = textRoomFields(source, "Harbor", "Pier");
  assert.deepEqual([...fields.values()].map(row => row.text), ["NPC", "story"]);
  const plan = await planTextRoomFields(parent, new Set([path]), [...fields].map(([field, row]) =>
    ({ field, expectedValue: row.text, newValue: row.text + "!" })));
  for (const write of plan.writes) await writeFile(write.file, write.bytes);
  const saved = parseEs3(await readFile(file, "utf8"));
  assert.equal(saved.Room.value.__type, source.Room.value.__type);
  assert.deepEqual(saved.Design.value.components.map(row => row.__type), source.Design.value.components.map(row => row.__type));
  assert.deepEqual(saved.Design.value.components[2], source.Design.value.components[2]);
  assert.deepEqual([...textRoomFields(saved, "Harbor", "Pier").values()].map(row => row.text), ["NPC!", "story!"]);
});

test("new map tags keep branch destinations, clue gates and world checks visible", () => {
  const map = room("MapRoomConfig", [{
    __type: current("MOD_Data_MapNode"), _ES3Ref: "12", Key: "north",
    DisplayChecks: [{ __type: current("ClueCheck"), ClueKey: "Permit", Type: 0 }],
    TriggerChecks: [{ __type: current("RecordCheck"), WorldKey: "Open", Type: 1, State: 1 }],
    EnterRoomOpt: { RoomKey: "Dock", Target_Role: { IsHero: true } },
    OptionsDatas: [{ EType: 3, Checks: [], Options: [{
      __type: current("GamePlayEvent.Transfer.SwitchRoomIndexOption"), RoomKey: "Dock", Index: 2,
    }] }],
  }]);
  const { fields } = areaMapPoints(map, "Harbor", "Pier").points[0];
  assert.deepEqual(fields.map(row => row.value), ['["Dock",2]', '["Permit",0]', '["Open",1]']);
});

test("new settlement actions retain their ending key", () => {
  const data = room("TextRoomConfig", [{ __type: current("GamePlayEvent.ModuleClearOption"), EndingKey: "Dawn" }]);
  assert.deepEqual(settlementActions(data, path).map(row => row.key), ["Dawn"]);
});

test("quest listing recognizes new triggers, inline task checks and clue references", async t => {
  const data = room("TextRoomConfig", [{
    __type: current("GamePlayTag.TouchTriggerConfig"), Localization_ButtonName: { InputText: "Open" },
    TaskChainCheck: { TaskChainKey: "Delivery" },
    Opts: [{ __type: current("GamePlayEvent.Record.SaveTaskChainOption"), taskList: [{ ChainKey: "Delivery" }] },
      { __type: current("GamePlayEvent.Record.SetClueStateOption"), SetMultiple: false, ClueKey: "Permit" },
      { __type: current("ClueCheck"), ClueKey: "Permit" }],
  }]);
  const { file } = await fixture(t, data);
  const form = resolve(dirname(file), "../ModuleForm.txt");
  await writeFile(form, JSON.stringify({ Module: { value: { ModuleKey: "Harbor" } } }));
  const cli = resolve(import.meta.dirname, "../tools/list-quest-fields.mjs");
  const index = JSON.parse(execFileSync(process.execPath, [cli, form], { encoding: "utf8" }));
  for (const kind of ["taskActions", "taskChecks", "clueActions", "clueChecks"])
    assert.deepEqual(index[kind].map(row => row.button), ["Open"]);
});

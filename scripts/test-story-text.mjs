import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { projectDefinition } from "../.pi/lib/project-sheets.mjs";
import { sheetTextChanges } from "../.pi/lib/sheet-document.mjs";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") &&
      !/\.(?:ts|cjs|mjs)$/.test(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { saveDocument } = await import("../.pi/lib/sheet-save.ts");
const { eventTextFields } = await import("../.pi/lib/apply-event-text-fields.ts");
const { questDefinitions } = await import("../.pi/lib/apply-quest-fields.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
hooks.deregister();

const text = (InputText, TarKey = "") => ({ InputText, TarKey });
const say = (line) => ({ __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp", Localization_Des: text(line) });
const modulePath = "GameModules/Test/ModuleForm.txt";
const form = () => ({ Module: { __type: "BaseSheetData,Project.Scripts.Runtime", value: {
  __type: "ModuleConfig,Project.Scripts.Runtime", ModuleKey: "试验", IntroduceConfig: { Localization_Name: text("原名称") },
} } });
const def = projectDefinition("module");

async function save(t, file, previous, content) {
  const modRoot = await mkdtemp(join(tmpdir(), "story-text-"));
  t.after(() => rm(modRoot, { recursive: true, force: true }));
  const config = join(modRoot, "Project_Depersonal/Assets/Resources/Config");
  const filePath = join(config, file);
  const books = join(config, "GameModules");
  await mkdir(books, { recursive: true });
  await mkdir(dirname(filePath), { recursive: true });
  await writeFile(filePath, previous);
  const output = await saveDocument({ modRoot, filePath, previous, content });
  assert.equal(output, await readFile(filePath, "utf8"));
  return {
    data: JSON.parse(output),
    rows: async name => (await readEndingWorkbook(join(books, "Localization_" + name + ".xlsx"))).slice(1),
  };
}

test("Both native enemy skill types expose their HUD lines", () => {
  for (const name of ["MOD.MonsterBattleSkillTableData", "MOD.BattleSkillTableData"]) {
    const value = { __type: name + ",Project.Scripts.Runtime", EffectList: [
      { __type: "BattleSkillEvent.ShowHUDTextOption,Project.Scripts.Runtime", LocData: text("宣读罪名") },
    ] };
    assert.equal(eventTextFields({ Data: { value } }, "Game/MonsterBattleSkill/116.txt").size, 1);
  }
});

test("RoleModel saves creation and death dialogue, keeping a moved line and external keys", async t => {
  const file = "Game/RoleModel/Model_NPC_057.txt";
  const external = say("外部");
  external.Localization_Des.SheetKey = "external";
  const value = { __type: "RoleModelData,Project.Scripts.Runtime", ModelName: "Model_NPC_057",
    CreateOpts: [say("原句"), say("保留"), external], DeathOpts: [] };
  const previous = JSON.stringify({ Data: { value } });
  const before = structuredClone(value);
  value.CreateOpts.reverse();
  assert.deepEqual(sheetTextChanges("role_model", before, value), []);
  value.CreateOpts[2].Localization_Des.InputText = "你好";
  value.CreateOpts[0].Localization_Des.InputText = "外部改动";
  value.DeathOpts.push({ __type: "GamePlayEvent.Check.CheckOption", ConfigSuccessOpts: [{
    __type: "GamePlayEvent.TimeLine.NpcEachDialogOption", Dialogs: [{ Data: { Localization_DesKey: text("再见") } }],
  }] });
  const { data, rows } = await save(t, file, previous, JSON.stringify({ Data: { value } }));
  const lines = [...eventTextFields(data, file).values()].map(x => x.slot);
  assert.deepEqual(lines.map(x => x.InputText), ["保留", "你好", "再见"]);
  assert.deepEqual(await rows("EventText"), lines.slice(1).map(x => [x.TarKey, x.InputText]));
  assert.equal(data.Data.value.CreateOpts[0].Localization_Des.SheetKey, "external");
});

test("One module save writes task, event and title text to their original workbooks", async t => {
  const previous = JSON.stringify(form(), null, 2) + "\n";
  const model = def.open(previous);
  const v = model.data.Data.value;
  v.IntroduceConfig.Localization_Name.InputText = "新名称";
  v.IntroduceConfig.BeforeStartConfig = { ConfigOpts: [say("开篇")], ConfigAfterOpts: [say("后记")] };
  v.MeshMap = {
    ActionCostTriggerEvents: [{ TriggerLoc: text("行动结束"), Opts: [say("行动")] }],
    RuleModuleStageTriggers: [{ TriggerLoc: text("黄昏"), Opts: [say("进阶")] }],
  };
  v.Shop = [{ OverridePriceConfig: true, PriceSucOpt: [say("成交")] }, { OverridePriceConfig: false, PriceSucOpt: [say("未启用")] }];
  (v.Records ??= {}).TaskChainConfigs = [{ ChainKey: "主线", ChainName: text("寻路"), Nodes: [
    { NodeKey: "门口", NodeName: text("找到入口"), Description: text("拜访馆长"), GuideRooms: [{ Localization_Tip: text("博物馆") }] },
  ] }];
  const content = model.encode();
  const { data, rows } = await save(t, modulePath, previous, content);
  assert.equal(data.ModuleRecord.value.__type, "RecordSignConfig,Project.Scripts.Runtime");
  assert.equal(data.ModuleRecord.value.ModuleKey, "试验");
  assert.equal(data.Module.value.Records, undefined);
  const tasks = [...questDefinitions(data, "Test").fields.values()];
  assert.equal(tasks.length, 4);
  const events = [...eventTextFields(data, modulePath).values()];
  assert.deepEqual(events.map(x => x.text), ["开篇", "后记", "行动结束", "行动", "黄昏", "进阶", "成交"]);
  for (const [book, slots] of [["Quest_Test", tasks], ["EventText", events]])
    assert.deepEqual(await rows(book), slots.map(({ slot }) => [slot.TarKey, slot.InputText]));
  assert.deepEqual(await rows("Module_Test"), [[data.Module.value.IntroduceConfig.Localization_Name.TarKey, "新名称"]]);
  assert.equal(data.Module.value.Shop[1].PriceSucOpt[0].Localization_Des.TarKey, "");
  assert.deepEqual(def.textChanges(model.data, def.open(content).data), []);
});

test("Moving tasks preserves bindings and does not schedule another localization write", () => {
  const before = form();
  before.ModuleRecord = { value: { TaskChainConfigs: [
    { ChainKey: "a", ChainName: text("甲", "original"), Nodes: [] }, { ChainKey: "b", ChainName: text("乙"), Nodes: [] },
  ] } };
  const a = def.open(JSON.stringify(before)), b = def.open(JSON.stringify(before));
  const chains = b.data.Data.value.Records.TaskChainConfigs;
  chains.reverse();
  assert.deepEqual(def.textChanges(a.data, b.data), []);
  chains[1].ChainName.InputText = "新甲";
  const changes = def.textChanges(a.data, b.data);
  assert.equal(changes.length, 1);
  assert.deepEqual(changes[0].previous, text("甲", "original"));
});

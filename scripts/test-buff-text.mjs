import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { sheetTextChanges } from "../.pi/lib/sheet-document.ts";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") &&
      !/\.(?:ts|cjs|mjs)$/.test(specifier) ? specifier + ".ts" : specifier, context);
  },
});
const { saveDocument } = await import("../.pi/lib/sheet-save.ts");
const { eventTextFields } = await import("../.pi/lib/apply-event-text-fields.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { profileLocalizationWorkbook } = await import("../.pi/lib/profile-localization-workbook.ts");
hooks.deregister();

const text = (InputText, TarKey = "") => ({ InputText, TarKey });
const dialog = {
  __type: "MOD.Buff_ShowDialogOption,Assembly-CSharp",
  DialogData: { Localization_DesKey: text("你好", "shared"), Override_Localization_Name: text("老王") },
};
const hud = { __type: "MOD.Buff_ShowHUDTextOption,Project.Scripts.Runtime", LocData: text("命中") };
const row = (Funcs) => ({
  __type: "MOD.BuffTableData,Project.Scripts.Runtime",
  Id: 304, Name: text("提示"), Events: [{ Funcs }],
});

test("Story dialogue inside a Buff and HUD text inside an Item save to the event workbook", async (t) => {
  const modRoot = await mkdtemp(join(tmpdir(), "nested-text-"));
  t.after(() => rm(modRoot, { recursive: true, force: true }));
  const config = join(modRoot, "Project_Depersonal/Assets/Resources/Config");
  await mkdir(join(config, "GameModules"), { recursive: true });
  const story = { __type: "GamePlayEvent.TimeLine.NpcEachDialogOption,Project.Scripts.Runtime",
    Dialogs: [{ Data: { Localization_DesKey: text("对白") } }] };
  const show = { __type: "MOD.PlayHudData,Project.Scripts.Runtime", HudOption: { LocData: text("提示") } };
  const result = { SuccessOpts: [{ EffectShow: { EffectShows: [show] } }] };
  const cases = [
    ["Buff", row([{ __type: "MOD.Buff_ConvertToGameOption", Opts: [story] }]), story.Dialogs[0].Data.Localization_DesKey],
    ["Item", { ItemId: 304, ConfigData: [{ ConfigResultFuncs: result, ResultFuncs: { 2: structuredClone(result.SuccessOpts) } }] }, show.HudOption.LocData],
  ];
  for (const [kind, value, slot] of cases) {
    await mkdir(join(config, "Game", kind), { recursive: true });
    const filePath = join(config, "Game", kind, "304.txt");
    const previous = JSON.stringify({ Data: { value } });
    await writeFile(filePath, previous);
    slot.InputText += "改";
    const content = JSON.stringify({ Data: { value } });
    const saved = await saveDocument({ modRoot, filePath, previous, content });
    const lines = await readEndingWorkbook(join(config, "GameModules/Localization_EventText.xlsx"));
    const entry = lines.find(r => r[1] === slot.InputText);
    assert.ok(entry?.[0] && saved.includes(entry[0]), kind);
  }
});

test("Exploration hints and trait overrides use the event text slots", () => {
  const Loc = text("零件不足");
  const skill = { Opts: [{ ResultData: { FailOpts: [{ __type: "ShowTipOption", Loc }] } }] };
  const trait = { WakeEvent: { Inherent: [{ __type: "MOD.TraitEvent.AddConceptTraitOverrideEffectOption",
    OverrideData: { Localization_Functin: Loc } }] } };
  for (const [kind, data] of [["explore_skill", skill], ["trait", trait]]) {
    const changes = sheetTextChanges(kind, {}, data);
    assert.equal(changes[0]?.current, Loc);
    assert.equal(changes[0].event, true);
  }
});

test("Editing a moved Buff line keeps its translation source, moving only does nothing", () => {
  const old = row([dialog, hud]);
  const moved = structuredClone(row([hud, dialog]));
  assert.deepEqual(sheetTextChanges("buff", old, moved), []);
  const next = moved.Events[0].Funcs[1].DialogData;
  next.Localization_DesKey.InputText = "再见";
  next.Override_Localization_Name.InputText = "阿福";
  const changes = sheetTextChanges("buff", old, moved);
  assert.equal(changes.length, 2);
  const line = changes.find((c) => c.current === next.Localization_DesKey);
  assert.equal(line.previous, dialog.DialogData.Localization_DesKey);
  assert.equal(line.manual, false);
  next.Localization_DesKey.SheetKey = "external";
  assert.equal(sheetTextChanges("buff", old, moved).find((c) => c.current === next.Localization_DesKey).manual, true);
});

test("A Buff save updates active dialogue, HUD, popup and nested clips together with the status title", async (t) => {
  const modRoot = await mkdtemp(join(tmpdir(), "buff-text-"));
  t.after(() => rm(modRoot, { recursive: true, force: true }));
  const config = join(modRoot, "Project_Depersonal/Assets/Resources/Config");
  const file = "Game/Buff/304.txt";
  const filePath = join(config, file);
  const books = join(config, "GameModules");
  await mkdir(join(config, "Game/Buff"), { recursive: true });
  await mkdir(books, { recursive: true });
  const book = join(books, "Localization_EventText.xlsx");
  await writeFile(book, profileLocalizationWorkbook([
    ["Key", "Chinese", "English"], ["shared", "你好", "Hello"],
  ]));
  const previous = JSON.stringify({ Data: { value: row([dialog, hud]) } });
  await writeFile(filePath, previous);
  const value = JSON.parse(previous).Data.value;
  value.Name.InputText = "提示二";
  const funcs = value.Events[0].Funcs;
  funcs[0].DialogData.Localization_DesKey.InputText = "再见";
  funcs[0].DialogData.Override_Localization_Name.InputText = "阿福";
  funcs[1].LocData.InputText = "击中";
  const popup = {
    __type: "MOD.Buff_ShowConfirmPopup", ContentLoc: text("继续吗"),
    ShowConfirmButtons: true, ConfirmLoc: text("好"), CancelLoc: text("否"),
  };
  const clip = (HudOption) => ({ __type: "MOD.PlayHudData", HudOption });
  const effect = {
    __type: "MOD.Buff_PlayEffectShowOption",
    EffectShow: { EffectShows: [
      clip({ LocData: text("普通提示") }),
      clip({ UseRandomPool: true, RandomPool: [text("随机一"), text("随机二")], LocData: text("未启用") }),
    ] },
  };
  funcs.unshift({ __type: "MOD.Buff_CheckOption", SuccessList: [popup, effect] });
  const content = JSON.stringify({ Data: { value } });
  const saved = await saveDocument({ modRoot, filePath, previous, content });
  assert.equal(await readFile(filePath, "utf8"), saved);
  const data = JSON.parse(saved);
  const events = [...eventTextFields(data, file).values()];
  assert.equal(events.length, 9);
  const rows = await readEndingWorkbook(book);
  assert.deepEqual(rows[1], ["shared", "你好", "Hello"]);
  assert.equal(rows.length, 11);
  for (const { slot } of events) {
    const result = rows.find((r) => r[0] === slot.TarKey);
    assert.equal(result?.[1], slot.InputText);
    if (slot.InputText === "再见") assert.equal(result[2], "Hello");
  }
  const title = await readEndingWorkbook(join(books, "Localization_Buff_304.xlsx"));
  assert.deepEqual(title[1], [data.Data.value.Name.TarKey, "提示二"]);
  const written = data.Data.value.Events[0].Funcs[0].SuccessList;
  assert.deepEqual(written[1].EffectShow.EffectShows[1].HudOption.LocData, text("未启用"));
});

test("Hidden buttons and unrelated InputText fields stay outside the Buff translation list", () => {
  const before = row([]);
  const after = row([{ __type: "MOD.Buff_ShowConfirmPopup", ContentLoc: text("消息"),
    ShowConfirmButtons: false, CancelLoc: text("取消"), Other: text("内部数据") }]);
  assert.deepEqual(sheetTextChanges("buff", before, after).map((c) => c.current.InputText), ["消息"]);
});

test("An added or edited HUD line can repeat a different event's unbound text", () => {
  const before = row([hud, { ...hud, LocData: text("闪避") }]);
  const after = row([hud, structuredClone(hud), structuredClone(hud)]);
  const edits = sheetTextChanges("buff", before, after);
  assert.deepEqual(edits.map((c) => c.field), [
    "Data.value.Events[0].Funcs[1].LocData",
    "Data.value.Events[0].Funcs[2].LocData",
  ]);
});

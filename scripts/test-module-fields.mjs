import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { moduleDefinitions, planModuleFields, settlementActions } = await import("../.pi/lib/apply-module-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { projectTree, validateProject } = await import("../.pi/lib/native-project.ts");
hooks.deregister();

const config = "Assets/Resources/Config/GameModules";
const mod = "your_mods/Ending test";
const overview = `${mod}/.preview/overview.modpage.html`;
const page = `${mod}/.preview/module.modpage.html`;
const loc = InputText => ({ InputText, TarKey: "", SheetKey: "" });
const form = `${config}/Lantern/ModuleForm.txt`;
const room = `${config}/Lantern/Room/Pier.txt`;
const body = text => ({ Datas: [loc(text)] });
const configForm = { Module: { value: { ModuleKey: "Lantern", IntroduceConfig: { Localization_Name: loc("灯亭"), Localization_Des: loc("两条归路。") },
  Stages: [{ Rooms: [{ DataKey: "Pier", ModuleKey: "Lantern", IsBornRoom: true, ActiveBranchId: 0 }] }] } },
  ModuleRecord: { value: { ModuleKey: "Lantern", EndingConfig: [{ Key: "Dawn", Name: loc("天明"), ClearText: body("灯还亮着。") },
    { Key: "Tide", Name: loc("潮声"), ClearText: body("潮水将灯影带走。") }] } } };
const configRoom = { Room: { value: { __type: "TextRoomConfig,Assembly-CSharp", RoomKey: "Pier", ModuleKey: "Lantern" } },
  Design: { value: { Opts: ["Dawn", "Tide"].map(EndingKey => ({ __type: "GamePlayEvent.ModuleClearOption,Assembly-CSharp", EndingKey, ClearMode: 1, Opts: [] })) } } };

async function put(dir, file, value) {
  const path = join(dir, file);
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, typeof value === "string" ? value : JSON.stringify(value));
}
const block = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);

test("four module fields save through the overview and a duplicate ending rolls back", async t => {
  if (!["win32", "darwin"].includes(process.platform)) return t.skip("Desktop game path fixture");
  const cwd = await mkdtemp(join(tmpdir(), "dp-module-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, mod, "Project_Depersonal");
  await put(root, form, configForm);
  await put(root, room, configRoom);
  const mac = process.platform === "darwin", game = join(cwd, "fixture-game");
  const data = mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data";
  await put(game, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "fixture");
  await put(game, `${data}/Managed/Assembly-CSharp.dll`, "fixture");
  for (const dir of ["Game", "GameModules"]) await mkdir(join(game, data, "StreamingAssets", dir), { recursive: true });
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url), "utf8"));
  await put(cwd, ".gamer-agent.local.json", { gameDir: game });
  await put(cwd, page, '<body><a href="overview.modpage.html">返回</a></body>');
  const bind = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  const field = key => `module/Lantern/${key}`;
  const save = async (id, key, expectedValue, newValue) => {
    const request = { id, sourcePage: "module.modpage.html", changes: [{ field: field(key), expectedValue, newValue }] };
    await put(cwd, overview, `<script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request }).replaceAll("<", "\\u003c")}</script>`);
    await applyFieldPage(cwd, bind, `${overview} ${id}`);
    return block(await readFile(join(cwd, overview), "utf8"));
  };
  const wb = join(root, config, "Localization_Module_Lantern.xlsx");
  const edits = [["name", "灯亭", "雾里的灯亭"], ["description", "两条归路。", "  两条归路。\n灯火照见 <码头>。  "],
    ["ending/Dawn/name", "天明", "晨光"], ["ending/Tide/body/0", "潮水将灯影带走。", "潮水退去。\n灯还在。"]];
  for (const [i, [key, before, after]] of edits.entries()) {
    const result = await save(`edit-${i}`, key, before, after);
    assert.equal(result.result.status, "saved", result.result.message);
    assert.equal(result.saved[field(key)], after);
  }
  const originalRoom = await readFile(join(root, room), "utf8");
  assert.deepEqual(JSON.parse(originalRoom), configRoom);
  const originalForm = await readFile(join(root, form), "utf8");
  const originalBook = await readFile(wb);
  const originalPage = await readFile(join(cwd, page), "utf8");
  const duplicate = await save("duplicate", "ending/Tide/name", "潮声", "晨光");
  assert.equal(duplicate.result.status, "error");
  assert.match(duplicate.result.message, /distinct endings share the collection title/);
  assert.equal(await readFile(join(root, room), "utf8"), originalRoom);
  assert.equal(await readFile(join(root, form), "utf8"), originalForm);
  assert.deepEqual(await readFile(wb), originalBook);
  assert.equal(await readFile(join(cwd, page), "utf8"), originalPage);
  assert.equal((await save("recover", "ending/Tide/name", "潮声", "潮声")).result.status, "saved");
  const actual = JSON.parse(originalForm), end = actual.ModuleRecord.value.EndingConfig;
  assert.deepEqual(end.map(value => value.Key), ["Dawn", "Tide"]);
  const introduction = actual.Module.value.IntroduceConfig;
  const slots = [introduction.Localization_Name, introduction.Localization_Des, end[0].Name, end[1].ClearText.Datas[0]];
  const byKey = new Map((await readEndingWorkbook(wb)).slice(1));
  for (const [i, slot] of slots.entries()) {
    assert.equal(slot.InputText, edits[i][2]);
    assert.equal(byKey.get(slot.TarKey), edits[i][2]);
  }
});

const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("Old Tailor Shop keeps the implicit ending's old identity, both paragraphs and settlement behavior", async t => {
  const source = resolve(import.meta.dirname, "../reference/old_tailor_shop/Project_Depersonal");
  const parent = await mkdtemp(join(tmpdir(), "dp-module-tailor-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  await cp(source, project, { recursive: true });
  const names = await projectTree(parent);
  const paths = new Set(names.filter(entry => !entry.directory).map(entry => entry.path));
  const base = `${config}/OldTailorShop`;
  const formPath = `${base}/ModuleForm.txt`, roomPath = `${base}/Room/TailorShop.txt`;
  const formText = await readFile(join(source, formPath), "utf8"), roomText = await readFile(join(source, roomPath), "utf8");
  const originalForm = parseEs3(formText), originalRoom = parseEs3(roomText);
  const actual = moduleDefinitions(originalForm, "OldTailorShop", settlementActions(originalRoom, roomPath));
  assert.equal(actual.endings.length, 1);
  const [ending] = actual.endings;
  assert.equal(ending.legacy, true);
  assert.equal(ending.key, "旧裁缝铺");
  assert.equal(ending.paragraphs.length, 2);
  const change = { field: ending.titleField, expectedValue: ending.name, newValue: "给旧街留一盏灯" };
  const plan = await planModuleFields(parent, paths, [change]);
  assert.equal(plan.writes.length, 3);
  for (const write of plan.writes) await writeFile(write.file, write.bytes);
  const revisedRoom = parseEs3(await readFile(join(project, roomPath), "utf8"));
  const revisedForm = parseEs3(await readFile(join(project, formPath), "utf8"));
  const [oldAction] = settlementActions(originalRoom, roomPath), [newAction] = settlementActions(revisedRoom, roomPath);
  assert.equal(oldAction.action.EndingKey, "");
  assert.equal(newAction.action.EndingKey, "旧裁缝铺");
  oldAction.action.EndingKey = newAction.action.EndingKey;
  assert.deepEqual(revisedRoom, originalRoom);
  assert.deepEqual(revisedForm.Module, originalForm.Module);
  const record = revisedForm.ModuleRecord.value;
  assert.equal(record.__type, "RecordSignConfig,Assembly-CSharp");
  assert.equal(record.ModuleKey, "OldTailorShop");
  assert.equal(record.EndingConfig[0].Key, "旧裁缝铺");
  assert.equal(record.EndingConfig[0].Name.InputText, change.newValue);
  assert.deepEqual(record.EndingConfig[0].ClearText, oldAction.action.ClearText);
  const final = moduleDefinitions(revisedForm, "OldTailorShop", settlementActions(revisedRoom, roomPath));
  assert.equal(final.endings[0].titleField, ending.titleField);
  assert.equal(final.endings[0].legacy, false);
  assert.deepEqual(final.endings[0].paragraphs, ending.paragraphs);
  const [{ file: workbook, rows }] = plan.workbookChecks;
  assert.deepEqual(await readEndingWorkbook(join(project, workbook)), rows);
  assert.equal(rows[1][1], change.newValue);
  if (assets) {
    const report = await validateProject(parent, await projectTree(parent), undefined, assets, join(dirname(assets), "Managed"));
    assert.deepEqual(report.errors, []);
    assert.equal(report.partial, false, report.warnings.join("\n"));
  }
  assert.equal(await readFile(join(source, formPath), "utf8"), formText);
  assert.equal(await readFile(join(source, roomPath), "utf8"), roomText);
});

test("legacy single descriptions survive registration when the serialized ClearText list is omitted", async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-module-legacy-single-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  await put(project, form, { Module: configForm.Module, ModuleRecord: null });
  const original = structuredClone(configRoom);
  original.Design.value.Opts = [{ ...original.Design.value.Opts[0], EndingKey: "", Localization_Name: loc("天明"),
    Localization_Des: loc("灯还亮着。"), ClearText: {} }];
  await put(project, room, original);
  const plan = await planModuleFields(parent, new Set([form, room]), [{ field: `module/Lantern/ending/${encodeURIComponent("天明")}/name`,
    expectedValue: "天明", newValue: "晨光" }]);
  const result = parseEs3(plan.writes.find(write => write.file === join(project, form)).bytes.toString());
  const [ending] = result.ModuleRecord.value.EndingConfig;
  assert.equal(ending.Key, "天明");
  assert.deepEqual(ending.ClearText, { Datas: [loc("灯还亮着。")] });
});

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
test("Reversal Summon retains the explicit ending key, partner experience and settlement action", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-module-workshop-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const config = "Assets/Resources/Config", module = "GameModules/NIZHUAISHAOHUAN";
  const formPath = `${module}/ModuleForm.txt`, roomPath = `${module}/Room/KONGZHISHI.txt`;
  const partnerPath = "Game/PartnerData/720103.txt";
  const originals = new Map(), paths = new Set();
  for (const relative of [formPath, roomPath, partnerPath]) {
    const raw = await readFile(join(workshop, relative), "utf8");
    originals.set(relative, raw);
    paths.add(`${config}/${relative}`);
    await put(project, `${config}/${relative}`, raw);
  }
  const form = parseEs3(originals.get(formPath)), room = parseEs3(originals.get(roomPath));
  const partner = parseEs3(originals.get(partnerPath)).Data.value;
  const key = "转向结局NE";
  assert.equal(partner.CharacterName.InputText, "九条有希");
  assert.deepEqual(partner.EndingKeys, [{ ModuleKey: "逆转召唤", EndingKey: key }]);
  const actions = settlementActions(room, roomPath);
  assert(actions.some(candidate => candidate.key === key && !candidate.inline));
  const opts = room.Design.value.children[1].children[6].components[1].EventData.Tags.Tags[5].Config.Opts;
  assert.deepEqual(opts[0].Ids, [720102, 720103]);
  assert.equal(opts[3].EndingKey, key);
  const found = moduleDefinitions(form, "NIZHUAISHAOHUAN", actions);
  const ending = found.endings.find(item => item.key === key);
  const change = { field: ending.titleField, expectedValue: ending.name, newValue: "转向之后" };
  const plan = await planModuleFields(parent, paths, [change]);
  assert.equal(plan.writes.length, 2);
  const write = plan.writes.find(value => value.file === join(project, config, formPath));
  const amended = parseEs3(write.bytes.toString());
  const before = form.ModuleRecord.value.EndingConfig.find(row => row.Key === key);
  const after = amended.ModuleRecord.value.EndingConfig.find(row => row.Key === key);
  assert.equal(after.Name.InputText, change.newValue);
  assert.equal(plan.workbookChecks[0].rows[1][0], after.Name.TarKey);
  assert.deepEqual(after.ClearText, before.ClearText);
  before.Name = after.Name;
  assert.deepEqual(amended, form);
  for (const write of plan.writes) await writeFile(write.file, write.bytes);
  assert.equal(await readFile(join(project, config, roomPath), "utf8"), originals.get(roomPath));
  assert.equal(await readFile(join(project, config, partnerPath), "utf8"), originals.get(partnerPath));
  for (const [relative, raw] of originals) assert.equal(await readFile(join(workshop, relative), "utf8"), raw);
});

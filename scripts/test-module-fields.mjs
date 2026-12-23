import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { liveGame } from "./live-game.mjs";
import { saveOnPage } from "./field-page-test-helper.mjs";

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

test("module cover listing and save support an empty cover, valid PNG and native keys, and stale values", async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-module-cover-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "Project_Depersonal"), registry = dirname(config);
  const original = structuredClone(configForm);
  original.Module.value.TaskChains = [{ ChainKey: "Lamp" }];
  original.Module.value.Shop = [{ Key: "Kiosk" }];
  original.Module.value.IntroduceConfig.ModuleCoverReference = { ReferenceType: 1009, Key: null };
  const defaultRegistry = new URL("../reference/default-cover/Config/InternalConfigure.txt", import.meta.url);
  const defaultPng = new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png", import.meta.url);
  const coverFile = "Assets/Resources/Texture/ModuleFrontBg/ModAgentCover.png";
  const configFile = `${registry}/InternalConfigure.txt`;
  const registered = JSON.parse(await readFile(defaultRegistry, "utf8"));
  registered.ResourceReferenceConfigure.value.ModuleCoverResUnitDatas.push({
    Key: "Missing PNG", Path: "Resources/Texture/ModuleFrontBg/Missing", Ext: ".png",
  }, { Key: "Broken PNG", Path: "Resources/Texture/ModuleFrontBg/Broken", Ext: ".png" });
  await put(root, form, original);
  await put(root, room, configRoom);
  await put(root, configFile, registered);
  await put(root, "Assets/Resources/Texture/ModuleFrontBg/Broken.png", "not a PNG");
  await mkdir(dirname(join(root, coverFile)), { recursive: true });
  await cp(defaultPng, join(root, coverFile));
  const native = join(parent, "StreamingAssets");
  await put(native, "InternalConfigure.txt", { ResourceReferenceConfigure: { value: { ModuleCoverResUnitDatas: [
    { Key: "native cover", Path: "ModuleCover/native-cover", Ext: "" },
  ] } } });
  const field = "module/Lantern/cover";
  const list = (...candidates) => JSON.parse(execFileSync(process.execPath, [
    resolve(import.meta.dirname, "../tools/list-module-fields.mjs"), join(root, form), ...candidates,
  ], { encoding: "utf8" }));
  const available = list("ModAgentCover", "Missing PNG", "Broken PNG", "unknown artwork").cover;
  assert.deepEqual(available, {
    field, type: 1009, key: "", current: null,
    options: [{ key: "ModAgentCover", type: 1009, source: "project", sourceType: "project",
      sourcePath: "Assets/Resources/Config/InternalConfigure.txt", previewFile: join(root, coverFile) }],
    unavailable: ["Missing PNG", "Broken PNG", "unknown artwork"],
  });
  const paths = new Set([form, room, configFile, coverFile]);
  const plan = (expectedValue, newValue) => planModuleFields(parent, paths, [{ field, expectedValue, newValue }], native);
  const commit = async request => {
    assert.deepEqual(request.writes.map(write => write.file), [join(root, form)]);
    assert.deepEqual(request.workbookChecks, []);
    await writeFile(request.writes[0].file, request.writes[0].bytes);
  };
  await assert.rejects(plan("", "unknown artwork"), /MODULE_COVER_NOT_FOUND/);
  await assert.rejects(plan("", "Missing PNG"), /MODULE_COVER_NOT_FOUND/);
  await assert.rejects(plan("", "Broken PNG"), /MODULE_COVER_NOT_FOUND/);
  const first = await plan("", "ModAgentCover");
  assert.deepEqual(first.changes, [{ field, after: "ModAgentCover" }]);
  await commit(first);
  assert.deepEqual(list().cover.current, available.options[0]);
  await assert.rejects(plan("", "native cover"), /MODULE_FIELD_CONFLICT.*ModAgentCover/);
  await commit(await plan("ModAgentCover", "native cover"));
  assert.deepEqual(parseEs3(await readFile(join(root, form), "utf8")), {
    ...original, Module: { value: { ...original.Module.value, IntroduceConfig: {
      ...original.Module.value.IntroduceConfig, ModuleCoverReference: { ReferenceType: 1009, Key: "native cover" },
    } } },
  });
  assert.deepEqual(JSON.parse(await readFile(join(root, room), "utf8")), configRoom);
  delete original.Module.value.IntroduceConfig.ModuleCoverReference;
  await put(root, form, original);
  await commit(await plan("", "ModAgentCover"));
  assert.deepEqual(parseEs3(await readFile(join(root, form), "utf8")).Module.value.IntroduceConfig.ModuleCoverReference,
    { ReferenceType: 1009, Key: "ModAgentCover" });
});

test("save text and native cover on the module page and roll back a duplicate ending", async t => {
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
  await put(game, `${data}/StreamingAssets/InternalConfigure.txt`, { ResourceReferenceConfigure: { value: { ModuleCoverResUnitDatas: [
    { Key: "native cover", Path: "ModuleCover/native-cover", Ext: "" },
  ] } } });
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url), "utf8"));
  await put(cwd, ".gamer-agent.local.json", { gameDir: game });
  await put(cwd, page, '<body><a href="overview.modpage.html">返回</a></body>');
  const bind = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  const field = key => `module/Lantern/${key}`;
  const save = async (id, key, expectedValue, newValue) => {
    return saveOnPage(applyFieldPage, cwd, bind, page, id, [{ field: field(key), expectedValue, newValue }]);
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
  assert.deepEqual(block(await readFile(join(cwd, page), "utf8")).saved, block(originalPage).saved);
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
  const liveOnly = await save("installed-only", "cover", "", "native cover");
  assert.equal(liveOnly.result.status, "error");
  assert.deepEqual(await readFile(join(root, form), "utf8"), originalForm);
  const cover = await save("cover", "cover", "", "icon_module_00");
  assert.equal(cover.result.status, "saved", cover.result.message);
  assert.equal(cover.saved[field("cover")], "icon_module_00");
  introduction.ModuleCoverReference = { ReferenceType: 1009, Key: "icon_module_00" };
  assert.deepEqual(parseEs3(await readFile(join(root, form), "utf8")), actual);
  // An existing room error must not hide a new collision or appear in the save receipt.
  actual.Module.value.Stages[0].Rooms.push({ DataKey: "MissingPier", ModuleKey: "Lantern" });
  await put(root, form, actual);
  const prior = await readFile(join(root, form));
  const conflict = await save("duplicate-with-existing-error", "ending/Tide/name", "潮声", "晨光");
  assert.equal(conflict.result.status, "error");
  assert.match(conflict.result.message, /distinct endings share the collection title/);
  assert.doesNotMatch(conflict.result.message, /MissingPier/);
  assert.deepEqual(await readFile(join(root, form)), prior);
  assert.equal(await readFile(join(root, room), "utf8"), originalRoom);
  assert.deepEqual(await readFile(wb), originalBook);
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
    const report = await validateProject(parent, await projectTree(parent), undefined, assets, liveGame(assets).managedDir);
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

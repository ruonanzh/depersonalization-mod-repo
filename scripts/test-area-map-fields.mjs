import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";
import { liveGame } from "./live-game.mjs";
import { saveOnPage } from "./field-page-test-helper.mjs";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { areaMapContext, areaMapPoints, planAreaMapFields } = await import("../.pi/lib/apply-area-map-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

const cfg = "Assets/Resources/Config/GameModules/Harbor";
const workspaceMod = "your_mods/Map test";
const mapPage = `${workspaceMod}/.preview/harbor-map.modpage.html`;
const binding = "map/Harbor/Chart/1002/";
const conditions = [{ __type: "ClueCheck,Assembly-CSharp", ClueKey: "HarborPermit", Type: 0 }];
const destinations = [{ EType: 3, Checks: [], Options: [{ __type: "GamePlayEvent.Transfer.SwitchRoomIndexOption,Assembly-CSharp",
  UseHeroRoom: false, RoomKey: "Pier", Index: 0, CloseOpenRoomTrigger: false }] }];
const room = (key, type, components) => ({ Room: { value: { __type: `${type},Assembly-CSharp`, RoomKey: key, ModuleKey: "Harbor" } },
  Design: { value: { name: "DesignRoot", components } } });
const map = room("Chart", "MapRoomConfig", [{ __type: "MOD_Data_MapNode,Assembly-CSharp", _ES3Ref: "1002", Key: "north",
  NodeName: { InputText: "北码头" }, UseCustomPoint: true, TarUIPos: { x: 10, y: 20, z: 0 },
  DisplayChecks: conditions, TriggerChecks: [], EnterRoomOpt: { RoomKey: "Pier", Target_Role: { IsHero: true } }, OptionsDatas: destinations }]);
const form = { Module: { value: { ModuleKey: "Harbor", Stages: [{ Rooms: ["Chart", "Pier", "Depot"].map((DataKey, i) =>
  ({ DataKey, ModuleKey: "Harbor", IsBornRoom: i === 0, ActiveBranchId: 0 })) }] } },
  ModuleRecord: { value: { ChaptClueConfigs: [{ ClueKey: "HarborPermit" }, { ClueKey: "HarborPass" }] } } };
async function put(dir, file, value) {
  const full = join(dir, file);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, typeof value === "string" ? value : JSON.stringify(value));
}
const readBlock = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);

test("map CLI distinguishes custom UI coordinates from automatic and transfer nodes", async t => {
  const root = await mkdtemp(join(tmpdir(), "dp-map-list-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const mixed = structuredClone(map);
  const nodes = mixed.Design.value.components;
  nodes.push({ ...nodes[0], _ES3Ref: "1003", Key: "auto", UseCustomPoint: false },
    { ...nodes[0], _ES3Ref: "1004", Key: "transfer", __type: "MOD_Data_TransferMapNode,Assembly-CSharp" });
  const file = `${cfg}/Room/Chart.txt`;
  await put(root, file, mixed);
  await put(root, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url), "utf8"));
  await put(root, `${cfg}/ModuleForm.txt`, form);
  const cli = fileURLToPath(new URL("../tools/list-map-fields.mjs", import.meta.url));
  const listed = JSON.parse(execFileSync(process.execPath, [cli, join(root, file)], { cwd: root, encoding: "utf8" }));
  assert.deepEqual(listed.points.map(p => p.key), ["north", "auto"]);
  assert.deepEqual(listed.points[0].coordinates, { x: 10, y: 20, z: 0 });
  assert.equal(listed.points[1].coordinates, undefined);
  assert.ok(!listed.points[1].fields.some(f => /\/[xy]$/.test(f.field)));
  assert.equal(listed.coordinateNote, "Coordinates are custom UI positions (TarUIPos). Saving them does not change scene positions or transfer map records.");
});

test("map route bindings require the hero's direct room transition", () => {
  const invalid = structuredClone(map);
  const route = invalid.Design.value.components[0].EnterRoomOpt;
  route.Target_Role = { TargetNpcKey: "porter" };
  const fields = areaMapPoints(invalid, "Harbor", "Chart").points[0].fields;
  assert.ok(!fields.some(field => field.kind === "target"));
  route.Target_Role = { IsHero: true };
  route.Target_Node = { IsHero: true };
  assert.ok(!areaMapPoints(invalid, "Harbor", "Chart").points[0].fields.some(field => field.kind === "target"));
});

test("save coordinates, visibility, and destination from an area map page", async t => {
  if (!["win32", "darwin"].includes(process.platform)) return t.skip("Desktop game path fixture");
  const cwd = await mkdtemp(join(tmpdir(), "dp-map-fields-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const project = join(cwd, workspaceMod, "Project_Depersonal");
  const filename = `${cfg}/Room/Chart.txt`;
  const registered = structuredClone(form);
  registered.Module.value.TransferMap = { List: [{ MapDataKey: "Chart", NodeList: [
    { NodeKey: "north", Pos: { x: 50, y: 70, z: 0 } },
  ] }] };
  const mixed = structuredClone(map);
  mixed.Design.value.components.push(
    { __type: "Transform", localPosition: { x: -1.5, y: 0.25, z: 0 } },
    { __type: "MOD_Data_TransferMapNode,Assembly-CSharp", _ES3Ref: "1003", Key: "south" },
  );
  await put(project, `${cfg}/ModuleForm.txt`, registered);
  await put(project, filename, mixed);
  for (const key of ["Pier", "Depot"]) await put(project, `${cfg}/Room/${key}.txt`, room(key, "TextRoomConfig", [
    { __type: "MapRoomDesignRoot,Assembly-CSharp", BranchDatas: [0, 1].map(Index => ({ Index, Node: { _ES3Ref: String(Index + 101) } })) },
  ]));
  const game = join(cwd, "fixture-game");
  const mac = process.platform === "darwin";
  const data = mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data";
  await put(game, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "fixture");
  await put(game, `${data}/Managed/Assembly-CSharp.dll`, "fixture");
  for (const dir of ["Game", "GameModules"]) await mkdir(join(game, data, "StreamingAssets", dir), { recursive: true });
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url), "utf8"));
  await put(cwd, ".gamer-agent.local.json", { gameDir: game });
  await put(cwd, mapPage, '<body><a href="overview.modpage.html">返回</a></body>');
  const entries = [{ type: "custom", customType: "mod", data: { modPath: workspaceMod } }];
  async function save(id, key, expectedValue, newValue) {
    return saveOnPage(applyFieldPage, cwd, entries, mapPage, id, [{ field: binding + key, expectedValue, newValue }]);
  }
  const expected = structuredClone(mixed);
  const point = expected.Design.value.components[0];
  let receipt = await save("position", "x", "10", "-91.5");
  assert.equal(receipt.result.status, "saved", receipt.result.message);
  point.TarUIPos.x = -91.5;
  assert.deepEqual(JSON.parse(await readFile(join(project, filename), "utf8")), expected);
  receipt = await save("position-y", "y", "20", "18");
  assert.equal(receipt.result.status, "saved", receipt.result.message);
  point.TarUIPos.y = 18;
  assert.deepEqual(JSON.parse(await readFile(join(project, filename), "utf8")), expected);
  assert.equal(await readFile(join(project, cfg, "ModuleForm.txt"), "utf8"), JSON.stringify(registered));
  receipt = await save("visibility", "DisplayChecks/0", '["HarborPermit",0]', '["HarborPass",1]');
  assert.equal(receipt.result.status, "saved", receipt.result.message);
  Object.assign(point.DisplayChecks[0], { ClueKey: "HarborPass", Type: 1 });
  receipt = await save("destination", "target", '["Pier",0]', '["Depot",1]');
  assert.equal(receipt.result.status, "saved", receipt.result.message);
  point.EnterRoomOpt.RoomKey = "Depot";
  Object.assign(point.OptionsDatas[0].Options[0], { RoomKey: "Depot", Index: 1 });
  const saved = await readFile(join(project, filename), "utf8");
  assert.deepEqual(JSON.parse(saved), expected);
  const savedPage = readBlock(await readFile(join(cwd, mapPage), "utf8"));
  assert.equal(savedPage.saved[binding + "target"], '["Depot",1]');
  const bad = await save("bad-branch", "target", '["Depot",1]', '["Depot",12]');
  assert.equal(bad.result.status, "error");
  assert.equal(await readFile(join(project, filename), "utf8"), saved);
});

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("Reversal Summon harbor gates and west-wing entrances use the project's actual room branches", {
  skip: (!workshop || !assets) && "Set DP_INVESTIGATOR_REFERENCE and DEPERSONALIZATION_STREAMING_ASSETS.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-area-map-workshop-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const config = "Assets/Resources/Config";
  const directory = "NIZHUAISHAOHUAN";
  const form = `GameModules/${directory}/ModuleForm.txt`;
  const room = key => `GameModules/${directory}/Room/${key}.txt`;
  const city = "QIANDIAOSHIDETU";
  const lab = "DONGDAOYANJIUSUODETU";
  const originals = new Map();
  const paths = new Set();
  for (const path of [form, room(city), room(lab), room("MATOU"), room("YANJIUSUOXIOU")]) {
    const raw = await readFile(join(workshop, path), "utf8");
    originals.set(path, raw);
    paths.add(`${config}/${path}`);
    await put(project, `${config}/${path}`, raw);
  }
  const mapped = key => areaMapPoints(parseEs3(originals.get(room(key))), directory, key);
  const cityMap = mapped(city), labMap = mapped(lab);
  assert.equal(cityMap.background.Key, "qianniao_city");
  assert.equal(labMap.background.Key, "DongDaoYJS3");
  const dock = cityMap.points.find(point => point.key === "码头节点");
  const office = labMap.points.find(point => point.key === "西区所长办公室");
  const training = labMap.points.find(point => point.key === "西区606实验室");
  const value = (point, suffix) => point.fields.find(field => field.field.endsWith("/" + suffix));
  assert.equal(value(dock, "target").value, '["码头",null]');
  assert.equal(value(dock, "DisplayChecks/0").value, '["码头",0]');
  assert.equal(value(dock, "DisplayChecks/1").value, '["逆转时空",1]');
  // MapEventHelper.IsReach requires every gate. ClueCheck.Type and RecordCheck.State
  // use 0 for presence, 1 for absence, while UIMapChooseElement evaluates the
  // display and entry lists separately.
  const visible = (clue, record) => dock.displayChecks.every(check => check.__type === "ClueCheck,Assembly-CSharp"
    ? clue === (check.Type === 0) : record === (check.State === 0));
  assert.equal(visible(false, false), false);
  assert.equal(visible(true, false), true);
  assert.equal(visible(true, true), false);
  assert.deepEqual(dock.triggerChecks, []);
  assert.equal(value(office, "DisplayChecks/0").value, '["解锁西区",0]');
  assert.equal(value(training, "DisplayChecks/0").value, '["解锁西区",0]');
  assert.equal(value(office, "target").value, '["研究所西区",3]');
  assert.equal(value(training, "target").value, '["研究所西区",0]');
  const managed = liveGame(assets).managedDir;
  const context = await areaMapContext(join(project, config), directory, labMap.roomKey, managed, paths);
  assert.deepEqual((await context.target("研究所西区")).branches, [0, 1, 2, 3, 4]);
  const edit = (point, field, newValue) => ({ field: value(point, field).field, expectedValue: value(point, field).value, newValue });
  const edits = [edit(dock, "y", "-42"), edit(dock, "DisplayChecks/0", '["码头",1]'),
    edit(office, "target", '["研究所西区",0]'), edit(training, "target", '["研究所西区",3]')];
  const plan = await planAreaMapFields(parent, paths, edits, managed);
  assert.equal(plan.writes.length, 2);
  await assert.rejects(() => planAreaMapFields(parent, paths, [edit(office, "target", '["研究所西区",5]')], managed), /AREA_MAP_TARGET_INVALID/);
  await assert.rejects(() => planAreaMapFields(parent, paths, [edit(dock, "DisplayChecks/0", '["不存在的线索",0]')], managed), /AREA_MAP_CONDITION_INVALID/);
  const rawCity = parseEs3(originals.get(room(city)));
  const rawLab = parseEs3(originals.get(room(lab)));
  const rawPoint = (raw, key, name) => areaMapPoints(raw, directory, key).points.find(point => point.key === name).point;
  const rawDock = rawPoint(rawCity, city, "码头节点");
  rawDock.TarUIPos.y = -42;
  rawDock.DisplayChecks[0].Type = 1;
  rawPoint(rawLab, lab, "西区所长办公室").OptionsDatas[0].Options[0].Index = 0;
  rawPoint(rawLab, lab, "西区606实验室").OptionsDatas[0].Options[0].Index = 3;
  for (const [key, raw] of [[city, rawCity], [lab, rawLab]]) {
    const candidate = plan.writes.find(write => write.file === join(project, config, room(key)));
    assert.deepEqual(parseEs3(candidate.bytes.toString()), raw);
  }
  for (const [path, original] of originals) {
    assert.equal(await readFile(join(workshop, path), "utf8"), original);
    assert.equal(await readFile(join(project, config, path), "utf8"), original);
  }
});

import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { planAreaMapFields } = await import("../.pi/lib/apply-area-map-fields.ts");
const { planModuleFields } = await import("../.pi/lib/apply-module-fields.ts");
const { planPartnerUnlocks } = await import("../.pi/lib/apply-partner-unlocks.ts");
hooks.deregister();

const base = "Assets/Resources/Config";
const story = base + "/GameModules/Port";
const form = story + "/ModuleForm.txt";
const room = story + "/Room/Pier.txt";
const old = "Assembly-CSharp", modern = "Project.Scripts.Runtime";
const clear = "GamePlayEvent.ModuleClearOption,";
const unlock = "GamePlayEvent.UnlockPartnerOption,";

async function fixture(t, assembly) {
  const parent = await mkdtemp(join(tmpdir(), "dp-field-assembly-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const paths = new Set();
  async function put(path, data) {
    paths.add(path);
    const file = join(project, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(data));
  }
  const Module = { __type: "BaseSheetData," + assembly, value: { __type: "ModuleConfig," + assembly,
    ModuleKey: "Port", Stages: [{ Rooms: ["Pier", "Chart"].map(DataKey => ({ ModuleKey: "Port", DataKey })) }] } };
  await put(form, { Module });
  async function edit(plan, path, field, expectedValue, newValue) {
    const { writes } = await plan(parent, paths, [{ field, expectedValue, newValue }]);
    return JSON.parse(writes.find(w => w.file === join(project, path)).bytes);
  }
  return { put, Module, edit };
}

for (const assembly of [modern, old]) {
  test("new map switch follows the map node in " + assembly, async t => {
    const { put, edit } = await fixture(t, assembly);
    const chart = story + "/Room/Chart.txt";
    await put(chart, { Room: { value: { __type: "MapRoomConfig," + old, RoomKey: "Chart" } },
      Design: { value: { components: [{ __type: "MOD_Data_MapNode," + assembly, _ES3Ref: "1002", Key: "north",
        EnterRoomOpt: { RoomKey: "Pier", Target_Role: { IsHero: true } }, OptionsDatas: [] }] } } });
    await put(room, { Room: { value: { RoomKey: "Pier" } }, Design: { value: { components: [
      { __type: "MapRoomDesignRoot," + old, Branchs: [{ _ES3Ref: "10" }] }] } } });
    const data = await edit(planAreaMapFields, chart, "map/Port/Chart/1002/target", '["Pier",null]', '["Pier",0]');
    const point = data.Design.value.components[0];
    assert.equal(point.OptionsDatas[0].Options[0].__type, "GamePlayEvent.Transfer.SwitchRoomIndexOption," + assembly);
    assert.equal(point.__type, "MOD_Data_MapNode," + assembly);
  });

  test("new ending record follows the form in " + assembly, async t => {
    const { put, edit, Module } = await fixture(t, assembly);
    await put(room, { Room: { value: { RoomKey: "Pier" } }, Design: { value: { Opts: [
      { __type: clear + old, EndingKey: "", Localization_Name: { InputText: "Dawn", TarKey: "", SheetKey: "" } }] } } });
    const data = await edit(planModuleFields, form, "module/Port/ending/Dawn/name", "Dawn", "Sunrise");
    assert.equal(data.ModuleRecord.__type, "BaseSheetData," + assembly);
    assert.equal(data.ModuleRecord.value.__type, "RecordSignConfig," + assembly);
    assert.deepEqual(data.Module, Module);
  });

  test("new unlock follows its local siblings or settlement in " + assembly, async t => {
    const { put, edit, Module } = await fixture(t, assembly);
    await put(form, { Module, ModuleRecord: { value: { EndingConfig: [{ Key: "Dawn" }] } } });
    await put(base + "/Game/PartnerData/7.txt", { Data: { value: {
      __type: "PartnerData," + old, PartnerId: 7, EndingKeys: [] } } });
    const opposite = assembly === old ? modern : old;
    for (const Opts of [[], [{ __type: unlock + opposite, Ids: [5] }, { __type: unlock + assembly, Ids: [6] }],
      [{ __type: unlock + " " + assembly, Ids: [6] }]]) {
      const action = { __type: clear + (Opts.length ? opposite : assembly), EndingKey: "Dawn", Opts };
      await put(room, { Room: { value: { RoomKey: "Pier" } }, Design: { value: { Opts: [action] } } });
      const data = await edit(planPartnerUnlocks, room, "partner.7.endings", "[]", '[["Port","Dawn"]]');
      assert.deepEqual(data.Design.value.Opts[0], { ...action, Opts: [...Opts, { __type: unlock + assembly, Ids: [7] }] });
    }
  });
}

test("registering an ending retains the existing empty ModuleRecord wrapper", async t => {
  const { put, edit, Module } = await fixture(t, modern);
  const wrapper = { __type: "BaseSheetData,CustomAssembly", value: null, note: "keep" };
  await put(form, { Module, ModuleRecord: wrapper });
  await put(room, { Room: { value: { RoomKey: "Pier" } }, Design: { value: { Opts: [
    { __type: clear + old, EndingKey: "", Localization_Name: { InputText: "Dawn", TarKey: "", SheetKey: "" } }] } } });
  const data = await edit(planModuleFields, form, "module/Port/ending/Dawn/name", "Dawn", "Sunrise");
  assert.deepEqual({ ...data.ModuleRecord, value: null }, wrapper);
  assert.equal(data.ModuleRecord.value.__type, "RecordSignConfig," + modern);
});

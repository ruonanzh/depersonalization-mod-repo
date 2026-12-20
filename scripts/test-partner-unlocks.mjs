import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { liveGame } from "./live-game.mjs";
import { parseEs3 } from "../.pi/lib/es3.ts";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts"))
      return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { planPartnerUnlocks } = await import("../.pi/lib/apply-partner-unlocks.ts");
hooks.deregister();

const MOD = "your_mods/partner-closure";
const CONFIG = "Assets/Resources/Config";
const PARTNER = CONFIG + "/Game/PartnerData/720103.txt";
const FORM = CONFIG + "/GameModules/PortStory/ModuleForm.txt";
const ROOM = CONFIG + "/GameModules/PortStory/Room/Finish.txt";
const statePath = MOD + "/.preview/overview.modpage.html";
const clear = (EndingKey, Opts = []) => ({ __type: "GamePlayEvent.ModuleClearOption,Assembly-CSharp", EndingKey, Opts });
const unlock = (...Ids) => ({ __type: "GamePlayEvent.UnlockPartnerOption,Assembly-CSharp", Ids });
const first = ["PortStory", "first"];
const second = ["PortStory", "second"];
const record = (value) => ({ Data: { value } });

async function saveFile(root, file, content) {
  const target = join(root, file);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, typeof content === "string" ? content : JSON.stringify(content));
}

const desktopFixtureTest = ["win32", "darwin"].includes(process.platform) ? test : test.skip;
desktopFixtureTest("save partner unlocks as typed fields and update the settlement route atomically", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-partner-unlocks-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, MOD, "Project_Depersonal");
  const game = join(cwd, "fixture-game");
  const mac = process.platform === "darwin";
  const data = mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data";
  await saveFile(game, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "fixture");
  await saveFile(game, `${data}/Managed/Assembly-CSharp.dll`, "fixture");
  await mkdir(join(game, data, "StreamingAssets", "Game"), { recursive: true });
  await mkdir(join(game, data, "StreamingAssets", "GameModules"), { recursive: true });
  await saveFile(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url), "utf8"));
  await saveFile(cwd, ".gamer-agent.local.json", { gameDir: game });
  const partner = { __type: "PartnerData,Assembly-CSharp", PartnerId: 720103, DefaultUnLock: false,
    EndingKeys: [{ ModuleKey: first[0], EndingKey: first[1] }], Strength: 55 };
  await saveFile(root, PARTNER, record(partner));
  await saveFile(root, PARTNER.replace("720103", "720102"), record({ PartnerId: 720102, DefaultUnLock: true }));
  await saveFile(root, FORM, { Module: { value: { ModuleKey: "PortStory", IsPrefabrication: false,
    Stages: [{ Rooms: [{ IsBornRoom: true, ModuleKey: "PortStory", DataKey: "Finish" }] }] } },
    ModuleRecord: { value: { EndingConfig: [{ Key: "first", Name: { InputText: "第一结局" } }, { Key: "second", Name: { InputText: "第二结局" } },
      { Key: "orphan", Name: { InputText: "废弃结局" } }] } } });
  const recruit = { __type: "GamePlayEvent.TeamOption,Assembly-CSharp", IsAdd: true, PartnerId: 720103 };
  const room = { Room: { value: { RoomKey: "Finish" } }, Design: { value: { name: "DesignRoot", children: [
    { Opts: [unlock(720102, 720103), clear("first")] }, { Opts: [clear("second")] }, { Opts: [recruit] },
  ] } } };
  await saveFile(root, ROOM, room);
  await saveFile(root, ROOM.replace("Finish.txt", "Orphan.txt"), { Room: { value: { RoomKey: "Orphan" } },
    Design: { value: { children: [{ Opts: [clear("orphan")] }] } } });
  const bind = [{ type: "custom", customType: "mod", data: { modPath: MOD } }];
  const apply = async (id, field, expectedValue, newValue) => {
    const state = { version: 1, request: { id, changes: [{ field: `partner.720103.${field}`, expectedValue, newValue }] } };
    await saveFile(cwd, statePath, `<script type="application/json" id="pi-field-edits">${JSON.stringify(state)}</script>`);
    await applyFieldPage(cwd, bind, `${statePath} ${id}`);
    const text = await readFile(join(cwd, statePath), "utf8");
    return JSON.parse(text.match(/>([^<]*)</)[1]);
  };
  const readPartner = async () => parseEs3(await readFile(join(root, PARTNER), "utf8")).Data.value;
  const readRoom = async () => parseEs3(await readFile(join(root, ROOM), "utf8"));
  const originalRoom = await readFile(join(root, ROOM), "utf8");
  const on = await apply("default-on", "defaultUnlock", "false", "true");
  assert.equal(on.result.status, "saved", on.result.message);
  assert.deepEqual(await readPartner(), { ...partner, DefaultUnLock: true });
  assert.equal(await readFile(join(root, ROOM), "utf8"), originalRoom);
  const off = await apply("default-off", "defaultUnlock", "true", "false");
  assert.equal(off.result.status, "saved", off.result.message);
  assert.deepEqual(await readPartner(), partner);
  const previous = JSON.stringify([first]);
  const desired = JSON.stringify([second]);
  const swapped = await apply("switch-ending", "endings", previous, desired);
  assert.equal(swapped.result.status, "saved", swapped.result.message);
  assert.equal(swapped.saved["partner.720103.endings"], desired);
  assert.deepEqual(await readPartner(), { ...partner, EndingKeys: [{ ModuleKey: second[0], EndingKey: second[1] }] });
  const updated = await readRoom();
  assert.deepEqual(updated.Design.value.children[0].Opts, [unlock(720102), clear("first")]);
  assert.deepEqual(updated.Design.value.children[1].Opts, [clear("second", [unlock(720103)])]);
  assert.deepEqual(updated.Design.value.children[2].Opts, [recruit]);
  const stableRoom = await readFile(join(root, ROOM), "utf8");
  const orphan = await apply("unreachable-ending", "endings", desired, JSON.stringify([second, ["PortStory", "orphan"]]));
  assert.equal(orphan.result.status, "error");
  const bad = await apply("unknown-ending", "endings", desired, JSON.stringify([["PortStory", "unknown"]]));
  assert.equal(bad.result.status, "error");
  assert.equal(bad.result.id, "unknown-ending");
  assert.equal(bad.request, undefined);
  assert.equal(await readFile(join(root, ROOM), "utf8"), stableRoom);
  assert.deepEqual((await readPartner()).EndingKeys, [{ ModuleKey: second[0], EndingKey: second[1] }]);
  const stale = await apply("stale-ending", "endings", previous, "[]");
  assert.equal(stale.result.status, "error");
  const conditional = structuredClone(updated);
  conditional.Design.value.children[1].Opts[0].Opts = [{ __type: "GamePlayEvent.Check.CheckOption,Assembly-CSharp",
    ConfigChecks: [], ConfigSuccessOpts: [unlock(720103)], ConfigFailOpts: [] }];
  await saveFile(root, ROOM, conditional);
  const nested = await apply("conditional-ending", "endings", desired, "[]");
  assert.equal(nested.result.status, "error");
  assert.deepEqual(await readRoom(), conditional);
  await saveFile(root, ROOM, stableRoom);
  const disarm = await apply("remove-ending", "endings", desired, "[]");
  assert.equal(disarm.result.status, "saved", disarm.result.message);
  assert.deepEqual((await readRoom()).Design.value.children[1].Opts, [clear("second")]);
});

const workshopConfig = process.env.DP_INVESTIGATOR_REFERENCE;
const gameAssets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("Reversal Summon · Kujo Yuki keeps the other partner and the original package intact", {
  skip: (!workshopConfig || !gameAssets) && "Set DP_INVESTIGATOR_REFERENCE and DEPERSONALIZATION_STREAMING_ASSETS.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-partner-workshop-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const root = join(parent, "Project_Depersonal");
  const module = `${CONFIG}/GameModules/NIZHUAISHAOHUAN`;
  const controlRoom = `${module}/Room/KONGZHISHI.txt`;
  const paths = new Set([PARTNER, `${module}/ModuleForm.txt`, controlRoom]);
  const before = new Map();
  for (const path of paths) {
    const original = await readFile(join(workshopConfig, path.slice(CONFIG.length + 1)));
    before.set(path, original);
    const copy = join(root, path);
    await mkdir(dirname(copy), { recursive: true });
    await writeFile(copy, original);
  }
  const partner = parseEs3(before.get(PARTNER).toString());
  assert.equal(partner.Data.value.CharacterName.InputText, "九条有希");
  const ending = ["逆转召唤", "转向结局NE"];
  const expected = JSON.stringify([ending]);
  const managedDir = liveGame(gameAssets).managedDir;
  const readPlan = (plan, file) => parseEs3(plan.writes.find(write => write.file === join(root, file)).bytes.toString());
  const result = await planPartnerUnlocks(parent, paths, [{ field: "partner.720103.defaultUnlock", expectedValue: "false", newValue: "true" }], managedDir);
  assert.equal(result.writes.length, 1);
  partner.Data.value.DefaultUnLock = true;
  assert.deepEqual(readPlan(result, PARTNER), partner);
  const removal = await planPartnerUnlocks(parent, paths, [{ field: "partner.720103.endings", expectedValue: expected, newValue: "[]" }], managedDir);
  assert.equal(removal.writes.length, 2);
  const room = parseEs3(before.get(controlRoom).toString());
  const opts = room.Design.value.children[1].children[6].components[1].EventData.Tags.Tags[5].Config.Opts;
  assert.deepEqual(opts[0].Ids, [720102, 720103]);
  assert.equal(opts[3].EndingKey, ending[1]);
  opts[0].Ids = [720102];
  assert.deepEqual(readPlan(removal, controlRoom), room);
  partner.Data.value.DefaultUnLock = false;
  partner.Data.value.EndingKeys = [];
  assert.deepEqual(readPlan(removal, PARTNER), partner);
  await assert.rejects(() => planPartnerUnlocks(parent, paths, [{ field: "partner.720103.endings", expectedValue: expected,
    newValue: JSON.stringify([[ending[0], "missing-ending"]]) }], managedDir), /PARTNER_ENDING_NOT_OWNED/);
  for (const [path, original] of before) {
    assert.deepEqual(await readFile(join(root, path)), original);
  }
  for (const write of removal.writes) await writeFile(write.file, write.bytes);
  const addition = await planPartnerUnlocks(parent, paths, [{ field: "partner.720103.endings", expectedValue: "[]", newValue: expected }], managedDir);
  partner.Data.value.EndingKeys = [{ ModuleKey: ending[0], EndingKey: ending[1] }];
  assert.deepEqual(readPlan(addition, PARTNER), partner);
  opts[3].Opts = [...(opts[3].Opts ?? []), unlock(720103)];
  assert.deepEqual(readPlan(addition, controlRoom), room);
  for (const [path, original] of before) {
    assert.deepEqual(await readFile(join(workshopConfig, path.slice(CONFIG.length + 1))), original);
  }
});

import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import vm from "node:vm";
import { configRoot } from "../.pi/lib/mod-index.ts";

test("ExtraAnim links to the active animation references in the bound mod, never to same-name prefabs", async t => {
  const root = resolve(import.meta.dirname, "..");
  const require = createRequire(join(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
  const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
  const ext = await jiti.import(join(root, ".pi/extensions/dp-apply-fields.ts"));
  let actions;
  ext.default({ registerCommand(name, opts) { actions = opts.editorActions; } });
  const modRoot = realpathSync.native(mkdtempSync(join(tmpdir(), "dp-extra-uses-")));
  t.after(() => rmSync(modRoot, { recursive: true, force: true }));
  const save = (file, doc) => {
    const path = join(modRoot, configRoot, file);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(doc));
    return path;
  };
  const filePath = save("Game/ExtraAnim/Fire.txt", { Data: { value: { EffectName: "Fire" } } });
  const room = save("GameModules/M/Room/Hall.txt", {
    Room: { value: { RoomKey: "大厅" } },
    Design: { value: { children: [{ name: "壁炉", components: [
      { __type: "RTECustomAnimConfig,Assembly-CSharp", ConfigName: "Fire", PlayAnimName: "燃烧" },
      { __type: "MOD_Data_Node", EventData: { Opts: [
        { __type: "GamePlayEvent.TimeLine.ShowFXToNodeOption", UseFrameEffect: true, EffectName: "Fire",
          PerformanceNodeKey: "窗台", Duartion: 2.5 },
        { UseFrameEffect: false, EffectName: "Fire", FxReference: { ReferenceType: 10001, Key: "Fire" } },
      ] } },
    ] }] } },
  });
  const fx = { __type: "MOD.PlayRoleEffectData", UseFrameEffect: true, EffectName: "Fire", Duration: 1.2,
    PointUseFrameEffect: true, PointEffectName: "Smoke", UseSameFx: false };
  save("Game/MonsterBattleSkill/1.txt", { Data: { value: { EffectList: [
    { EffectShow: { EffectShows: [fx, { ...fx, PlayCenterPoint: true }] } },
    { UseCommonEffect: true, EffectShow: { EffectShows: [fx] } },
  ] } } });
  save("Game/Buff/2.txt", { Data: { value: { UseFxPrefab: { UseFrameEffect: true, EffectName: "Fire" } } } });
  const { rows } = await actions.get_candidates.run({ modRoot, filePath });
  const refs = table => rows.find(r => r.table === table).extraUses;
  assert.equal(refs("ExtraAnim"), undefined);
  assert.equal(refs("Room").length, 2);
  assert.equal(refs("Room")[0].clip, "燃烧");
  assert.equal(refs("Room")[1].title, "窗台");
  assert.equal(refs("Room")[1].duration, 2.5);
  assert.deepEqual(refs("MonsterBattleSkill").map(u => [u.name, u.duration]), [["Fire", 1.2], ["Smoke", 1.2]]);
  assert.equal(refs("Buff")[0].name, "Fire");
  const normal = await actions.get_candidates.run({ modRoot, filePath: room });
  assert.ok(normal.rows.every(r => !r.extraUses));
});

test("The usage list shows only the current effect, then opens its owning file", async () => {
  const file = configRoot + "GameModules/M/Room/Hall.txt";
  const project = { rows: [{ table: "Room", file, name: "大厅", extraUses: [
    { name: "Fire", title: "窗台", duration: 2.5 }, { name: "Smoke", title: "屋顶" },
  ] }] };
  const elements = [], calls = [];
  const document = { createElement(tag) {
    const el = { tag, append() {} };
    elements.push(el);
    return el;
  } };
  const script = readFileSync(new URL("../editors/shared/extra-uses.js", import.meta.url), "utf8");
  vm.runInNewContext(script + '\nextraUses(document.createElement("div"), { EffectName: "Fire" });', {
    project, document, profileSheets: {}, request: async (op, args) => calls.push([op, args.path]),
  });
  const buttons = elements.filter(el => el.tag === "button");
  assert.equal(buttons.length, 1);
  assert.match(buttons[0].textContent, /大厅.*窗台.*2\.5 秒/);
  await buttons[0].onclick();
  assert.deepEqual(calls, [["openFile", file]]);
});

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const skills = new URL("../.pi/skills/", import.meta.url);
const read = name => readFileSync(new URL(name + "/SKILL.md", skills), "utf8").replace(/\r\n/g, "\n");
const topics = [
  "room",
  "scene-template",
  "battle-room",
  "battle",
  "module",
  "item",
  "character",
  "character-battle",
  "role-model",
  "partner",
  "investigator",
  "career",
  "trait",
  "buff",
  "item-process",
  "mythical-item",
  "explore-skill",
  "magic",
  "battle-skill",
  "relation-skill",
  "battle-enhance",
  "battle-random-event",
  "text-room",
  "map",
  "transfer-map",
  "test",
  "quest",
  "shop",
  "achievement",
  "interlude",
  "text-module",
  "registry",
  "speaker",
  "voice",
  "chat-param",
  "term",
  "extra-anim",
];

test("creator routes ES3 changes to the owning skill", () => {
  const creator = read("mod-creator");
  assert.ok(creator.includes("../setup-workspace/SKILL.md"));
  for (const topic of topics) assert.ok(creator.includes("../" + topic + "-design/SKILL.md"), topic);
});

test("ES3 skills link to existing instructions and give usable data queries and checks", () => {
  for (const topic of topics) {
    const name = topic + "-design";
    const body = read(name);
    assert.ok(body.startsWith("---\nname: " + name + "\n"), name);
    assert.match(body, /inspect_game_data\(\{/, name);
    for (const tool of ["check_es3_file", "validate_mod"]) assert.ok(body.includes(tool), name);
    for (const [, link] of body.matchAll(/\]\((\.\.\/[^)\s]+\/SKILL\.md)(?:#[^)]*)?\)/g)) {
      assert.ok(existsSync(new URL(name + "/" + link, skills)), name + " -> " + link);
    }
    for (const [, tool, args] of body.matchAll(/(inspect_game_data|find_game_asset)\((\{[^\n]*?\})\)/g)) {
      const call = JSON.parse(args);
      if (tool === "inspect_game_data") assert.ok(call.action, name);
      else assert.ok(call.roomId || (call.kind && call.keywords?.length) || (call.kind === "room" && call.source === "mod"), name);
    }
  }
});

test("ES3 guidance identifies active branches and usable sample sources", () => {
  for (const [topic, terms] of Object.entries({
    "battle-skill": ["UseCustomIcon", "MonsterSkillIconReference"],
    battle: ["OverrideBattleScenes", "Battlefield.DefaultBattleScene"],
    map: ["RoomCoverRes", "DefaultMapBg"],
    "transfer-map": ["Checks", "Des"],
    "item-process": ["BigSuccessId", "ItemAffixDatas", "产物编号"],
    test: ["YUANHANGZHIGUO2", "BornRoom.Branch"],
    voice: ["YUANHANGZHIGUO2", "Record.txt", "All.txt"],
    "battle-random-event": ["BattleSceneRandomEvent"],
  })) {
    const body = read(topic + "-design");
    for (const term of terms) assert.ok(body.includes(term), topic + ": " + term);
  }
});

test("design examples distinguish starting money, combat triggers and added NPC options", () => {
  const career = read("career-design");
  assert.match(career, /"Career","id":"8".*BaseItems.*"Item","id":"10675"/);
  assert.match(career, /`Coin`.*钱币/);
  assert.match(career, /`BaseGold`.*开局钱币.*保留/);
  assert.match(read("trait-design"), /Type=1.*遭遇.*Type=2.*人格[\s\S]*"Trait","id":"21".*TriggerType=211.*BuffId.*TriggerLimit=1.*NotTriggerCountAdd=false/);
  assert.match(read("buff-design"), /"Buff","id":"125".*RoleExAttr.Type=112[\s\S]*EBuffTrigger=12.*自身/);
  assert.match(read("room-design"), /BindNpc.*TalkToOldLady.*EventData.Tags.Tags.*追加.*保留原有选项/);
});

test("room lookup starts with a bound mod search before reading the target", () => {
  for (const [name, marker] of [["room-design", "先读目标记录"], ["mod-creator", "修改已有模组时，先读当前工程"]]) {
    const skill = read(name);
    const lookup = skill.indexOf('find_game_asset({"kind":"mod","keywords":["博物馆"]})');
    assert.ok(lookup >= 0 && lookup < skill.indexOf(marker), name);
    const list = skill.indexOf('find_game_asset({"kind":"room","source":"mod"})');
    assert.ok(list >= 0 && list < lookup, name);
    assert.match(skill, /不要用 Bash.*并行.*重复遍历目录/);
    assert.match(skill, /多个房间.*file/);
    assert.match(skill, /已知准确路径时直接使用/);
  }
});

test("room skills start with mod-creator and delivery includes both page and file links", () => {
  for (const name of ["room", "scene-template", "battle-room", "text-room", "map", "transfer-map"]) {
    assert.match(read(name + "-design"), /^# .+\n\n先读 \[mod-creator\]\(\.\.\/mod-creator\/SKILL\.md\)/m, name);
  }
  const creator = read("mod-creator");
  assert.match(creator, /^description: .*先读本技能.*搜索或写入文件/m);
  assert.match(creator, /## 5\. 交付[\s\S]*相对链接[\s\S]*最终回复中链接成品小结和每个改动的 ES3 文件/);
});

test("the creator example prints both codemode validation results without repeating checks", async () => {
  const example = [...read("mod-creator").matchAll(/```js\n([\s\S]*?)\n```/g)]
    .find(([, code]) => code.includes("tools.check_es3_file"));
  assert.ok(example, "missing codemode validation example");
  const file = "GameModules/Harbor/Room/Dock.txt";
  const modDir = "your_mods/Harbor";
  const single = 'PASS: Single-file ES3 checks passed.\nMod Page HTML: <a href="../Dock.txt">Dock.txt</a>';
  const whole = "WARN: Missing translation.\nPARTIAL: Some ES3 keys could not be checked.";
  const calls = [], output = [];
  const tools = {
    async check_es3_file(args) { calls.push(structuredClone(args)); return single; },
    async validate_mod(args) { calls.push(structuredClone(args)); return whole; },
  };
  await runInNewContext("(async () => {\n" + example[1] + "\n})()", {
    tools, console: { log: (...args) => output.push(...args) },
  });
  assert.deepEqual(calls, [{ modDir, file }, { modDir }]);
  assert.deepEqual(output, [single, whole]);
});

test("room event examples remove just the requested condition or step from the saved list", async () => {
  const examples = [...read("room-design").matchAll(/```js\n([\s\S]*?)\n```/g)].map((m) => m[1]);
  const other = { CustomWorldKey: "收到回信" };
  const dialogue = { __type: "DialogOption", Dialogs: [{ text: "船到了。".repeat(2000) }] };
  for (const [field, original, expected, target] of [
    ["TagChecks", [{ CustomWorldKey: "看过告示" }, other], [other], "看过告示"],
    ["Opts", [dialogue, { taskList: [{ SubTaskDataNodeKey: "港口来信——离港" }] }, other], [dialogue, other], "港口来信——离港"],
  ]) {
    const example = examples.find((code) => code.includes("tools.edit_mod_room") && code.includes(field));
    assert.ok(example, field);
    const calls = [], output = [];
    const config = { Localization_ButtonName: { InputText: "问船期" }, NeedItems: { Ids: [42] }, [field]: original };
    const tools = {
      async edit_mod_room(params) {
        calls.push(structuredClone(params));
        if (params.operations) {
          config[field] = structuredClone(params.operations[0].value);
          return { text: "PASS: Room saved." };
        }
        return { value: structuredClone(params.path.at(-1) === field ? config[field] : config) };
      },
    };
    const run = () => runInNewContext("(async () => {\n" + example + "\n})()", {
      tools, console: { log: (...args) => output.push(JSON.stringify(args)) },
    });
    await run();
    const [read, write, verify] = calls;
    assert.equal(read.path.at(-1), "Config");
    assert.deepEqual(write, { modDir: read.modDir, file: read.file,
      operations: [{ op: "set", path: [...read.path, field], value: expected }] });
    assert.deepEqual(verify, read);
    assert.equal(calls.length, 3);
    assert.ok(output[0].includes("问船期") && output[0].includes(target));
    assert.ok(!output.at(-1).includes(target));
    assert.ok(!output.join("").includes("船到了。"));
    calls.length = 0;
    await run();
    assert.deepEqual(calls, [read], "do not remove an adjacent entry when the target has changed");
  }
});

test("room lighting follows the active template and compares previews", () => {
  const room = read("room-design");
  assert.ok(room.includes("../scene-template-design/SKILL.md"));
  for (const field of ["BranchSceneKey", "preview_mod_room", "find_game_asset"]) assert.ok(room.includes(field), field);
  const scene = read("scene-template-design");
  assert.match(room, /edit_mod_room\(\{"modDir":.*"file":.*"path":\["Room","value","ArtBranchConfig"\]/);
  for (const skill of [room, scene]) {
    assert.match(skill, /lightCounts.*room.*sceneTemplate.*global.*local/);
    assert.ok(skill.includes('find_game_asset({"kind":"mod","keywords":["博物馆"]})'));
    assert.match(skill, /选择 `table` 为 `Room`/);
    const examples = [...skill.matchAll(/preview_mod_room\((\{.*\})\)/g)];
    assert.ok(examples.length);
    for (const [, json] of examples) {
      const args = JSON.parse(json);
      assert.match(args.file, /^GameModules\/[^/]+\/Room\/[^/]+\.txt$/);
      assert.ok(!("moduleKey" in args || "roomKey" in args));
    }
  }
  for (const field of ["BranchSceneKey", "m_Intensity", "LightIntensity", "PostProcessAutoAdjust", "preview_mod_room"])
    assert.ok(scene.includes(field), field);
});

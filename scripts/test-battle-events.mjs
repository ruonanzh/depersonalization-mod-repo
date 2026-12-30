import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { gameTypeName, newGameType } from "../.pi/lib/editor-types.ts";
import { profileBook } from "../.pi/lib/profile-sheets.ts";

const read = name => readFileSync(new URL("../editors/shared/" + name, import.meta.url), "utf8");
const op = (name, fields = {}) => ({ __type: "BattleSkillEvent." + name + ",Project.Scripts.Runtime", ...fields });
const skill = "Data.value.EffectList[1]";
function api() {
  return runInNewContext(["native-events.js", "event-model.js", "battle-events.js"].map(read).join("\n") +
    "\n({row:battleEventRow,insert:battleInsert,eventModel})", {
    gameTypeName, newGameType, sheetPanel: {}, battleTypes: new Map(),
    eventCatalog: JSON.parse(read("event-catalog.json")),
  });
}

test("A skill condition can hold any number of combat checks, including a single story check", () => {
  const { row, insert } = api();
  const original = { ShowCheck: [] };
  const read = () => row(original, "Data.value", "显示", "ShowCheck").node;
  insert(read().addCheck, op("CheckListOption", { AnyReach: true }));
  insert(read().checks[0].addCheck, op("ConvertToGameBranchCheck", { Check: { __type: "RecordCheck,Assembly-CSharp" } }));
  const child = read().checks[0].checks[0];
  assert.equal(child.path, "Data.value.ShowCheck[0].Checks[0]");
  assert.equal(child.scenario, "check");
  assert.equal(child.removeWithCheck, true);
  assert.equal(original.ShowCheck[0].AnyReach, true);
  const book = profileBook("battle_skill");
  assert.equal(book.field("IsOverrideName").control, "toggle");
  assert.equal(book.field("OverrideNames[].OverrideName.InputText").control, "text");
  const name = book.newEntry("OverrideNames", "", {});
  const slot = row(name, "Data.value.OverrideNames[0]", "改名", "Check").node.addCheck;
  assert.ok(slot.single);
  insert(slot, op("TargetRoleCheck"));
  assert.equal(name.Check.__type, op("TargetRoleCheck").__type);
});

test("Magic branches use the actual condition, keep the other result and embed ordinary story steps", () => {
  const { row, insert, eventModel } = api();
  const magic = { EffectOption: [op("CheckOption", { FailOpts: [op("ClearCurrentActionOption")] })] };
  const root = "Data.value.MagicEffectList[0]";
  const load = () => row(magic, root, "施法");
  const start = structuredClone(magic);
  const branch = load().node.children[0];
  assert.deepEqual(magic, start);
  insert(branch.addCheck, op("SelfHeroCheck"));
  insert(branch.branches[0].addEffect, op("ConvertToGameOption"));
  const target = magic.EffectOption[0];
  assert.equal(target.Check.__type, op("SelfHeroCheck").__type);
  assert.equal(target.Opts[0].Opts.length, 0);
  target.Opts[0].Opts.push({ __type: "GamePlayEvent.DelayOption,Assembly-CSharp", Duration: 2 });
  const graph = eventModel([load()], {}, []);
  assert.ok(graph.nodes.some(n => n.path === root + ".EffectOption[0].Opts[0].Opts[0]"));
  assert.deepEqual(target.FailOpts, start.EffectOption[0].FailOpts);
});

test("Skill 1018 can switch back from story steps to a native combat list", () => {
  const { row, insert, eventModel } = api();
  const nested = { __type: "GamePlayEvent.Battle.ConvertToBattleSkillOption,Assembly-CSharp",
    UseToHero: true, List: [op("BattleResultOption")] };
  const data = { EffectOption: [op("ConvertToGameOption", { Opts: [nested] })] };
  const graph = eventModel([row(data, skill, "触发")], {}, []);
  const list = graph.nodes.find(n => n.raw === nested);
  assert.equal(list.children[0].path, skill + ".EffectOption[0].Opts[0].List[0]");
  insert(list.native.addEffect, op("RandomOption"));
  assert.equal(nested.List[1].RandomList.length, 0);
});

test("Enemy skill 115 routes individual stages by mode and retains the hidden outcomes", () => {
  const { row, insert } = api();
  const route = { Mode: 0, OnFail: [op("DirectDamageOption")], OnExtremeSuccess: [op("DelayOption")] };
  const data = { EffectOption: [op("BatchDiceSequenceOption", { Stages: [{ StageKey: "first", ResultRouting: route }] })] };
  const stages = () => row(data, skill, "检定").node.children[0];
  const first = stages().branches[0];
  assert.equal(first.branches.length, 2);
  assert.equal(first.branches[1].children[0].path, skill + ".EffectOption[0].Stages[0].ResultRouting.OnFail[0]");
  route.Mode = 1;
  assert.equal(stages().branches[0].branches.length, 6);
  const extreme = stages().branches[0].branches.find(b => b.path.endsWith("OnExtremeSuccess"));
  insert(extreme.addEffect, op("CheckOption"));
  assert.equal(route.OnExtremeSuccess.length, 2);
  assert.equal(route.OnFail.length, 1);
  insert(stages().addGroup, { StageKey: "next" });
  assert.equal(stages().branches[1].branches.length, 2);
});

test("The common damage presentation takes priority over custom clips", () => {
  const visible = runInNewContext(read("battle-check-params.js") + "\n" + read("battle-params.js") + "\n" +
    read("buff-params.js") + "\nbuffFieldVisible");
  const common = { UseCommonEffect: true, CommonEffectId: 1, EffectShow: { EffectShows: [] } };
  assert.equal(visible("MOD.DamageData", "EffectShow", common), false);
  assert.equal(visible("MOD.DamageData", "CommonEffectId", common), true);
  common.UseCommonEffect = false;
  assert.equal(visible("MOD.DamageData", "EffectShow", common), true);
  assert.equal(visible("MOD.DamageData", "CommonEffectId", common), false);
  for (const kind of ["battle_skill", "monster_battle_skill", "magic"])
    assert.equal(profileBook(kind).field("CustomDamage.UseCommonEffect").control, "toggle");
});

test("Battle presentations offer stage cues only for a sequence with stages and keep the selected key", () => {
  const { choices, clip } = runInNewContext(read("buff-shows.js") +
    "\n({ choices: battleShowChoices, clip: buffShowClip })");
  const stages = [{ StageKey: "jack_115_normal" }];
  const stage = "MOD.PlayBatchDiceStageData";
  assert.equal(choices()[stage], undefined);
  assert.ok(choices(stages)[stage]);
  assert.equal(clip(stage, s => s, stages).StageKey, "jack_115_normal");
  assert.equal(clip("MOD.PlayScreenEffectData", s => s).FxPathReference.ReferenceType, 10001);
  assert.equal(clip("MOD.SendVisualEffectEvent", s => s).DelayTime, 0);
  assert.equal(clip("MOD.MoveSourceRolePresentationData", s => s).MaxTargetCount, 3);
});

function timelineFixture() {
  const context = { gameTypeName, newGameType, sheetPanel: {}, battleTypes: new Map() };
  runInNewContext(["native-events.js", "buff-shows.js", "battle-events.js"].map(read).join("\n"), context);
  const Stages = ["normal", "difficult", "extreme"].map(StageKey => ({ StageKey }));
  const sound = { __type: "MOD.PlaySoundData,Project.Scripts.Runtime", DelayTime: 1 };
  const cues = Stages.map(({ StageKey }, i) => ({
    __type: "MOD.PlayBatchDiceStageData,Project.Scripts.Runtime", StageKey, DelayTime: [1.8, 2, 2.4][i],
  }));
  const show = { Duration: 4.61, EffectShows: [sound, ...cues] };
  const sequence = op("BatchDiceSequenceOption", {
    Stages, ResolutionMode: 2, Presentation: { AfterDicePresented: { EffectShow: show } },
  });
  const node = () => context.battleEventRow({ EffectOption: [sequence] }, skill, "检定").node.children[0];
  return { ...context, node, sequence, show, sound, cues };
}

test("Skill 115 keeps its timed outcomes when stages are added, renamed, reordered and removed", () => {
  const { node, sequence, show, sound, cues, battleInsert, syncBattleCues } = timelineFixture();
  const before = structuredClone(sequence);
  const group = node().addGroup;
  assert.deepEqual(sequence, before);
  battleInsert(group, {});
  const added = sequence.Stages[3];
  assert.equal(show.EffectShows.length, 5);
  assert.equal(show.EffectShows[4].StageKey, added.StageKey);
  assert.equal(show.EffectShows[4].__type, cues[0].__type);
  sequence.Stages[0].StageKey = "renamed";
  syncBattleCues(sequence, "normal", "renamed");
  assert.equal(cues[0].StageKey, "renamed");
  assert.equal(cues[0].DelayTime, 1.8);
  sequence.Stages.splice(1, 1);
  sequence.Stages.reverse();
  syncBattleCues(sequence);
  assert.deepEqual(show.EffectShows.map(c => c.StageKey), [undefined, "renamed", "extreme", added.StageKey]);
  assert.equal(show.EffectShows[0], sound);
});

test("Choosing a stage already on the timeline swaps the two markers, not the other clips", () => {
  const { show, cues, sound, changeBattleCue } = timelineFixture();
  changeBattleCue(show.EffectShows, cues[0], "difficult");
  assert.deepEqual(cues.map(c => [c.StageKey, c.DelayTime]), [["difficult", 1.8], ["normal", 2], ["extreme", 2.4]]);
  assert.equal(show.EffectShows[0], sound);
});

test("Only the after-roll timeline accepts stage markers, and leaving that mode keeps other effects", () => {
  const { show, sequence, sound, syncBattleCues, battleInsert, node } = timelineFixture();
  sequence.ResolutionMode = 0;
  syncBattleCues(sequence);
  assert.deepEqual(show.EffectShows, [sound]);
  sequence.ResolutionMode = 1;
  battleInsert(node().addGroup, {});
  assert.deepEqual(show.EffectShows, [sound]);
  const before = sequence.Presentation.BeforeBatch = { EffectShow: { EffectShows: [] } };
  sequence.ResolutionMode = 2;
  syncBattleCues(sequence);
  syncBattleCues(sequence);
  assert.deepEqual(show.EffectShows.slice(1).map(c => c.StageKey), sequence.Stages.map(s => s.StageKey));
  assert.deepEqual(before.EffectShow.EffectShows, []);
});

test("Sequential, random, weighted and single-effect slots keep their original ES3 shapes", () => {
  const { row, insert } = api();
  const data = { EffectOption: [] };
  const top = () => row(data, skill, "触发").node;
  for (const type of ["BattleTargetSequenceOption", "RandomOption", "BattleSkillRandom", "SegmentedAvoidableDamageOption", "SummonFireVampireSkillOption"])
    insert(top().addEffect, op(type));
  const [sequence, random, weighted, segments, summon] = top().children;
  assert.equal(sequence.ordered, true);
  assert.equal(sequence.branches.length, 3);
  assert.equal(random.random, true);
  insert(sequence.branches[1].addEffect, op("DiceCheckOption"));
  insert(random.addEffect, op("ListOption"));
  insert(weighted.addGroup, { TarRandomValue: 3 });
  insert(segments.addGroup, {});
  insert(summon.branches[0].addEffect, op("PlayEffectShowOption"));
  insert(top().children[2].branches[0].addEffect, op("TriggerThrowItemEffect"));
  insert(top().children[3].branches[0].addEffect, op("DirectDamageOption"));
  const [a, b, c, d, e] = data.EffectOption;
  assert.equal(a.PerTarget[0].DiffSuccessOptions.length, 0);
  assert.equal(b.RandomList[0].List.length, 0);
  assert.equal(c.ConfigData[0].TarRandomValue, 3);
  assert.equal(c.ConfigData[0].SkillOpts.length, 1);
  assert.equal(d.Segments[0].Options.length, 1);
  assert.equal(e.Opt.__type, op("PlayEffectShowOption").__type);
});

import test from "node:test";
import assert from "node:assert/strict";
import { createCharacterBook } from "../.pi/lib/character-fields.mjs";
import { createItemBook } from "../.pi/lib/item-fields.mjs";
import { profileBook } from "../.pi/lib/profile-sheets.mjs";

const character = createCharacterBook(),
  item = createItemBook();
function explains(book, path, ...patterns) {
  const field = book.field(path);
  assert.ok(field, path);
  for (const pattern of patterns)
    assert.match(field.help, pattern, path + " — " + field.help);
}

test("character and partner explain how the AI selects another action", () => {
  for (const book of [character, profileBook("partner")]) {
    explains(book, "AI.ReserveAfterSelect", /再次|重复/, /关闭/);
    explains(book, "Luck", /消耗|花费/);
  }
});
test("weapon fields distinguish attacks, hits, targets and waiting for hit processing", () => {
  const p = "EquipmentConfigData.";
  explains(item, p + "AttackCount", /回合/);
  explains(item, p + "ContinuousAttackCount", /一次|单次/);
  explains(item, p + "RandomCount", /目标|角色/);
  explains(item, p + "UniteCheckSkill", /相加|加到/);
  explains(item, p + "Damage.IsNotBlock", /等待/, /受击/);
  explains(item, p + "Damage.SuckBloodRatio", /0\.2/, /20%/);
});
test("combat settings explain what the engine combines and when it takes effect", () => {
  for (const id of ["battle_skill", "monster_battle_skill", "magic"]) {
    const book = profileBook(id);
    explains(book, "CustomDamage.SuckBloodRatio", /0\.2/, /20%/);
    explains(book, "NeedDice", /关闭/);
  }
  explains(profileBook("buff"), "Duration", /0/);
  explains(profileBook("career"), "SkillIdsAtLeast[]", /最低|下限/);
  explains(profileBook("trait"), "CanRepeate", /关闭/);
});
test("team checks and investigator appearance explain what the game looks up", () => {
  const skill = profileBook("explore_skill");
  explains(skill, "DisplayChecks[].CheckAllAlly", /一人|一个人/, /全队|队伍/);
  explains(profileBook("investigator"), "FormUGC", /编号/, /头像/);
});
test("art settings distinguish starting frame, playback speed and portrait lookup", () => {
  const role = profileBook("role_model");
  explains(role, "IsRandomNoise", /随机/, /帧/);
  explains(role, "HeadIcons[].MatchParames[]", /对白|对话|剧情/);
  for (const book of [role, profileBook("extra_anim")])
    explains(book, "AnimSpeed", /2/, /倒|反向/);
  explains(
    profileBook("registry"),
    "ResourceMap.1001[].Path",
    /Assets/,
    /扩展名/,
  );
});
test("all voice panels identify the provider and explain their different speed controls", () => {
  for (const [id, prefix] of [
    ["speaker", "Parames."],
    ["voice", "DubbingForm[].SpeakerParams."],
    ["voice_list", "Modules[].DubbingForm[].SpeakerParams."],
  ]) {
    const book = profileBook(id);
    explains(book, prefix + "speed", /讯飞/, /5/);
    explains(book, prefix + "TSpeed", /腾讯/, /0/);
    explains(book, prefix + "EmotionIntensity", /100/);
  }
});
test("map entry, remembered location, shop portraits and rest restrictions are distinct", () => {
  const rooms = profileBook("room");
  explains(rooms, "Nodes[].IsStartNode", /上次|记录/);
  explains(rooms, "Nodes[].IsRoot", /初始地点/);
  explains(profileBook("module"), "IsLock", /列表|选择/);
  explains(profileBook("test"), "Charators[].HP_Extra", /0/);
  explains(profileBook("common_shop"), "IsUseSceneRole", /开启/, /立绘/);
  explains(profileBook("interlude_vacat"), "EnableSeriousCheck", /不能|无法/);
});

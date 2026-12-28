import { npcFirstFrame } from "../tools/room-npc-model.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { roleActions as actions } from "../.pi/lib/role-actions.mjs";
import { profileBook } from "../.pi/lib/profile-sheets.mjs";

test("create original and custom actions with the idle points, detach without sharing coordinates", () => {
  const role = {
    AnimationList: [{ Key: "idle" }],
    PointPosDatas: [{ AnimKeys: ["idle"], HeadPos: { x: 2 } }],
  };
  assert.equal(Object.keys(actions.names).length, 39);
  assert.equal(actions.name("anim_13"), "编号动作 13");
  assert.equal(actions.name("打招呼"), "打招呼");
  for (const key of ["anim_13", "打招呼"]) {
    const clip = profileBook("role_model").newEntry("AnimationList", key, { character: role });
    actions.add(role, key, clip);
  }
  assert.deepEqual(
    role.AnimationList.map((c) => c.Key),
    ["idle", "anim_13", "打招呼"],
  );
  assert.deepEqual(role.PointPosDatas[0].AnimKeys, ["idle", "anim_13", "打招呼"]);
  actions.assign(role, "打招呼", "separate");
  role.PointPosDatas[1].HeadPos.x = 3;
  assert.equal(role.PointPosDatas[0].HeadPos.x, 2);
  assert.deepEqual(role.PointPosDatas[1].AnimKeys, ["打招呼"]);
  actions.assign(role, "打招呼", 0);
  assert.equal(role.PointPosDatas.length, 1);
});

test("MDJX room uses the same 64 pixels per unit and bottom pivot as the appearance editor", async () => {
  const { localRoomSprite, placement } = await import("../tools/room-preview.ts");
  const sprite = localRoomSprite(1018, { image: "sit.png", source: "" }, 17, 49);
  const p = placement({ matrix: [1, 0, 0, 1, 0, 0], size: { x: 0.75, y: 1 } }, sprite);
  assert.deepEqual(p.corners[0], [-8.5 / 64, 49 / 64]);
  assert.deepEqual(p.corners[3], [8.5 / 64, 0]);
});

test("NPC first frame follows the selected action; a missing action keeps the idle preview", () => {
  const clips = ["idle", "sit", "挥手"].map((Key) => ({ Key, SpriteDatas: [{ name: Key }] }));
  assert.equal(npcFirstFrame(clips, "挥手").name, "挥手");
  assert.equal(npcFirstFrame(clips, "sit").name, "sit");
  assert.equal(npcFirstFrame(clips, "未知").name, "idle");
});

test("room stores only the selected key and playback settings, keeps unrelated fields and resets to null", () => {
  const npc = { OverrideModelName: "索拉默-2", InitAnim: null };
  actions.select(npc, "sit");
  assert.deepEqual(npc.InitAnim, {
    SpriteAnimName: "sit",
    AnimSpeed: 1,
    IsLoop: false,
    IsEndToDefault: false,
    UseDefaultAnimInBattle: false,
  });
  Object.assign(npc.InitAnim, { IsLoop: true, IsEndToDefault: true, AnimSpeed: 2, extra: 43 });
  assert.equal(actions.mode(npc.InitAnim), "repeat");
  actions.select(npc, "点头");
  assert.equal(npc.InitAnim.IsEndToDefault, true);
  for (const mode of ["return", "inherit", "repeat"]) {
    actions.playback(npc.InitAnim, mode);
    assert.equal(actions.mode(npc.InitAnim), mode);
    assert.equal(npc.InitAnim.IsLoop, mode === "repeat");
    assert.equal(npc.InitAnim.IsEndToDefault, mode === "return");
    assert.equal(npc.InitAnim.extra, 43);
    assert.equal(npc.InitAnim.AnimSpeed, 2);
  }
  actions.select(npc, "");
  assert.deepEqual(npc, { OverrideModelName: "索拉默-2", InitAnim: null });
});

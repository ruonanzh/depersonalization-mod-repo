import { npcFirstFrame } from "../tools/room-npc-model.ts";
import assert from "node:assert/strict";
import test from "node:test";
import { roleActions as actions } from "../.pi/lib/role-actions.mjs";
import { profileBook } from "../.pi/lib/profile-sheets.ts";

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

test("switching duplicate death entries moves only this action and keeps the first active coordinates", () => {
  const role = { PointPosDatas: [
    { AnimKeys: ["idle", "death"], HeadPos: { x: 0, y: 0.8 } },
    { AnimKeys: ["death"], HeadPos: { x: 0.202, y: 0.166 } },
    { AnimKeys: ["sit"], HeadPos: { x: 1 } },
  ] };
  const copy = structuredClone(role);
  actions.assign(copy, "death", 1);
  assert.deepEqual(copy.PointPosDatas.map(g => g.AnimKeys), [["idle"], ["death"], ["sit"]]);
  assert.equal(copy.PointPosDatas[1].HeadPos.x, 0.202);

  actions.assign(role, "death", "separate");
  assert.deepEqual(role.PointPosDatas.map(g => g.AnimKeys), [["idle"], ["sit"], ["death"]]);
  assert.deepEqual(role.PointPosDatas[2].HeadPos, role.PointPosDatas[0].HeadPos);
  actions.assign(role, "death", -1);
  assert.deepEqual(role.PointPosDatas.map(g => g.AnimKeys), [["idle"], ["sit"]]);
});

test("NPC shadow uses the first action group, then initial idle points, then the model", async () => {
  const { npcShadow } = await import("../tools/room-npc-model.ts");
  const role = {
    ShadowPos: { x: 1, y: 0 }, ShadowSize: { x: 1, y: 1 },
    PointPosDatas: [
      { AnimKeys: ["idle"], Shadow_Pos: { x: 0, y: 0 }, Shadow_Size: { x: 2, y: 1 } },
      { AnimKeys: ["sit"], Shadow_Pos: { x: 0.2, y: 0 }, Shadow_Size: { x: 3, y: 1 } },
      { AnimKeys: ["sit"], Shadow_Pos: { x: 0.3, y: 0 }, Shadow_Size: { x: 4, y: 1 } },
    ],
  };
  assert.deepEqual(npcShadow(role, "sit"), { pos: { x: 0.2, y: 0 }, size: { x: 3, y: 1 } });
  assert.deepEqual(npcShadow(role, "挥手"), { pos: { x: 0, y: 0 }, size: { x: 2, y: 1 } });
  role.PointPosDatas = [];
  assert.deepEqual(npcShadow(role), { pos: role.ShadowPos, size: role.ShadowSize });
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

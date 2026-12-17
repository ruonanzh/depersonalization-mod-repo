import assert from "node:assert/strict";
import test from "node:test";
import { targetPreference } from "../tools/battle-target-preference.ts";

test("target preferences distinguish unset, none, current health and distance", () => {
  assert.equal(targetPreference(null), "未配置");
  assert.equal(targetPreference({}), "未配置");
  assert.deepEqual([0,1,2,3,4].map(Type => targetPreference({Type, Priority:88, Ids:[1]})),
    ["无偏好","当前生命值最高","当前生命值最低","距离最近","距离最远"]);
  assert.match(targetPreference({Type:42}), /未知.*42/);
});

test("item and role preferences retain referenced IDs and identify missing lists", () => {
  const Ids = Object.freeze([17, 4]);
  assert.equal(targetPreference({Type:5, Ids}), "持有任一道具 · ID 17、4");
  assert.equal(targetPreference({Type:6, Ids}), "指定角色 · ID 17、4");
  assert.match(targetPreference({Type:6, Ids:[]}), /未指定/);
});

test("buff targeting includes absent status before least layers, and handles unknown values", () => {
  const buff = BuffType => targetPreference({Type:7, BuffId:102, BuffType});
  assert.equal(buff(0), buff(1));
  assert.match(buff(1), /102.*持有/);
  assert.match(buff(2), /102.*未持有.*层数最少/);
  assert.match(buff(3), /102.*层数最多/);
  assert.match(buff(55), /未知.*55/);
  assert.match(targetPreference({Type:7,BuffId:0}), /未指定/);
});

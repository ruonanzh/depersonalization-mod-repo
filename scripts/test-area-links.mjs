import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import * as index from "../.pi/lib/mod-index.ts";

test("area links follow unsaved nested travel steps, distinguish map hints and defer room previews", async () => {
  const room = { RoomKey: "城区", ModuleKey: "学校" }, rows = [
    { table: "Room", key: "校门", file: "gate.txt", module: "学校", name: "学校大门",
      travel: [{ key: "城区", title: "离开学校" }] },
    { table: "Room", key: "校园", file: "map.txt", module: "学校" },
    { table: "Room", key: "校门", file: "other.txt", module: "其他",
      travel: [{ key: "城区", title: "其他学校" }] },
  ];
  const enter = { __type: "GamePlayEvent.Transfer.EnterRoomOption,Assembly-CSharp",
    RoomKey: "校门", Target_Node: { TargetNodeKey: "离开校门点" } };
  const item = { c: { Key: "门", NodeType: 3, NextMapKey: "校园", EnterRoomOpt: enter,
    OptionsDatas: [{ EType: 3, Options: [{ SuccessOpts: [structuredClone(enter)],
      FailOpts: [{ ...enter, RoomKey: "旧仓库", Target_Node: {} }] }] }] } };
  const elements = [], calls = [];
  const document = { createElement(tag) {
    const el = { tag, append() {}, replaceChildren() {} };
    elements.push(el);
    return el;
  } };
  const ui = readFileSync(new URL("../editors/shared/area-links.js", import.meta.url), "utf8");
  const mount = runInNewContext(ui + "\nmountAreaLinks", {
    document, project: { rows }, doc: { Data: { value: room } }, canApply: true,
    mapTravel: index.mapTravel, projectRows: (_, key) => rows.filter(r => r.module === room.ModuleKey && r.key === key),
    go: (...args) => calls.push(args), query: async (action, args) => { calls.push([action, args.file]); return null; },
  });
  const host = { append() {}, replaceChildren() {} };
  const text = () => elements.map(el => el.textContent).join(" ");
  mount(host, item);
  assert.match(text(), /学校大门/);
  assert.equal(text().split("离开校门点").length, 2);
  assert.match(text(), /旧仓库/);
  assert.match(text(), /提示.*校园/);
  assert.deepEqual(calls, []);
  elements.find(el => el.tag === "button").onclick();
  assert.deepEqual(calls.pop(), ["room", "校门", "gate.txt"]);
  const details = elements.find(el => el.tag === "details");
  details.open = true;
  await details.ontoggle();
  assert.deepEqual(calls.pop(), ["get_story_picture", "gate.txt"]);
  elements.length = 0;
  mount(host);
  assert.match(text(), /离开学校/);
  assert.doesNotMatch(text(), /其他学校/);
  elements.find(el => el.tag === "button").onclick();
  assert.deepEqual(calls.pop(), ["room", "校门", "gate.txt"]);
});

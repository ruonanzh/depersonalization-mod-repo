import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { sceneObjects } from "../tools/scene-objects.mjs";
import * as layout from "../tools/transfer-map-layout.mjs";

test("Agent comparison keeps saved and draft area positions separate and labels every enabled place", () => {
  const source = readFileSync(new URL("../editors/shared/area-compare.js", import.meta.url), "utf8");
  const compare = runInNewContext(source + "\nareaCompareData", {sceneObjects,...layout});
  const ref = {ReferenceType:1020,Key:"school"};
  const place = Key => ({components:[{__type:"MOD_Data_MapNode,Assembly-CSharp", Key, UseCustomPoint:true, TarUIPos:{x:0,y:62}}]});
  const saved = {Room:{value:{MapBgRes:ref}},Design:{value:{children:[
    place("North"), {...place("Off"),active:false}, place("Gate"),
  ]}}};
  const draft = structuredClone(saved);
  draft.Design.value.children[2].components[0].TarUIPos = {x:32,y:-55};
  const before = JSON.stringify([saved,draft]);
  const original = compare(saved,0), edited = compare(draft,0);
  assert.equal(original.pins.length,1);
  assert.equal(original.pins[0].label, "1 North · 2 Gate");
  assert.equal(edited.pins.length,2);
  assert.equal(edited.pins[1].x,352);
  assert.equal(edited.pins[1].y,235);
  assert.equal(before,JSON.stringify([saved,draft]));
});

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { projectDefinition } from "../.pi/lib/project-sheets.mjs";

const source = readFileSync(new URL("../editors/shared/module-tasks.js", import.meta.url), "utf8");
const { moduleTasks, moduleTaskRooms } = vm.runInNewContext(source + "\n({ moduleTasks, moduleTaskRooms })");

test("Guide rooms use the current module directory, even when module and room names are reused", () => {
  const room = { table: "Room", module: "航行", key: "走廊", file: "GameModules/A/Room/ZL.txt" };
  const copy = { ...room, file: "GameModules/B/Room/ZL.txt" };
  assert.deepEqual(moduleTaskRooms([copy, room], "Config/GameModules/A/ModuleForm.txt", "航行"), [room]);
});

test("A new module stays unchanged until the first task is added", () => {
  const model = projectDefinition("module");
  const raw = JSON.stringify({ Module: { __type: "ModuleConfig,Assembly-CSharp", value: { ModuleKey: "远航之国2" } } });
  const file = model.open(raw);
  const mod = file.data.Data.value;
  const tasks = moduleTasks(mod);
  assert.equal(tasks.chains.length, 0);
  assert.equal(file.encode(), raw);
  const chain = tasks.add("微笑死者案");
  const node = tasks.add("调查现场", chain);
  const guide = tasks.addGuide(node, "博物馆");
  assert.equal(mod.Records.TaskChainConfigs[0].Nodes[0].GuideRooms[0], guide);
  assert.equal(chain.ChainKey, "微笑死者案");
  assert.equal(chain.ChainName.InputText, chain.ChainKey);
  assert.equal(node.ChainKey, chain.ChainKey);
  assert.equal(node.NodeName.InputText, node.NodeKey);
  assert.equal(guide.RoomKey, "博物馆");
  assert.equal(guide.Localization_Tip.InputText, "");
  assert.equal(guide.DisplayChecks.length, 0);
  assert.equal(chain.CloseChecks.length, 0);
  const saved = model.open(file.encode()).data.Data.value.Records;
  assert.equal(saved.ModuleKey, mod.ModuleKey);
  assert.deepEqual(saved.TaskChainConfigs, JSON.parse(JSON.stringify(tasks.chains)));
});

test("Stage order and display names do not determine links or event locations", () => {
  const mod = { Records: { ChaptClueConfigs: [{ Name: "线索" }] } };
  const tasks = moduleTasks(mod);
  const chain = tasks.add("档案");
  const start = tasks.add("现场", chain);
  const target = tasks.add("调查", chain);
  const end = tasks.add("结案", chain);
  const other = tasks.add("旁案");
  const same = tasks.add("调查", other);
  same.TargetNodeKeys.push("结案");
  start.TargetNodeKeys.push("调查", "结案");
  target.NodeName.InputText = "检查足迹";
  const guide = tasks.addGuide(target, "博物馆");
  guide.DisplayChecks.push({ __type: "ExistingCheck" });
  chain.Nodes.reverse();
  assert.equal(tasks.path(chain, target, guide), "ModuleRecord.value.TaskChainConfigs[0].Nodes[1].GuideRooms[0]");
  assert.equal(tasks.path(other), "ModuleRecord.value.TaskChainConfigs[1]");
  assert.equal(target.NodeKey, "调查");
  assert.equal(start.TargetNodeKeys[0], "调查");
  tasks.removeNode(chain, end);
  assert.equal(start.TargetNodeKeys.join(), "调查");
  assert.equal(same.TargetNodeKeys.join(), "结案");
  assert.equal(tasks.path(chain, target, guide), "ModuleRecord.value.TaskChainConfigs[0].Nodes[0].GuideRooms[0]");
  assert.equal(guide.DisplayChecks[0].__type, "ExistingCheck");
  assert.equal(mod.Records.ChaptClueConfigs[0].Name, "线索");
});

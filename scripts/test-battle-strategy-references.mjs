import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { battleStrategyReferences } from "../tools/battle-strategy-references.ts";

test("strategy references track only the active branch and applicable target", t => {
  const root = mkdtempSync(join(tmpdir(), "strategy-refs-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const put = (name, value) => {
    const file = join(root,name);
    mkdirSync(dirname(file),{recursive:true});
    writeFileSync(file, JSON.stringify({Data:{value}}));
  };
  const bound = {__type:"MOD.Buff_ChangeAIStrategyOption,Assembly-CSharp",UseSameKey:false, StrategyKey:"A",
    BindingElements:[{CharacterIds:[8],StrategyKey:"A"},{CharacterIds:[7],StrategyKey:"B"}]};
  put("project/Game/Buff/213.txt",[bound, {__type:"MOD.Buff_AICheck", AIKey:"A"}, {StrategyKey:"B"}]);
  put("project/GameModules/Test/Room/1.txt",[{...bound,__type:"GamePlayEvent.Battle.SetAIStrategyKeyOption",UseSameKey:true}]);
  const check = {__type:"BattleSkillEvent.AIStrategyKeyCheck",CharacterId:7,StrategyKeys:["C","B"]};
  put("game/Game/BattleSkill/1004.txt",[check,{...check,CharacterId:8}]);
  const find = keys => battleStrategyReferences(join(root,"project"),join(root,"game"),7,keys);
  assert.deepEqual(find([]),[]);
  const original = battleStrategyReferences(join(root,"game"),join(root,"game")+"/",7,["B"]);
  assert.deepEqual(original.map(r => r.source),["game"]);
  const refs = find(["A","B"]);
  assert.deepEqual(refs.map(r=>[r.key,r.action,r.target,r.source].join("/")).sort(),[
    "A/check/dynamic/project","A/switch/all/project","B/check/character/game","B/switch/character/project"]);
  const match = refs.find(r=>r.target==="character" && r.action==="switch");
  assert.equal(match.file,"Game/Buff/213.txt");
  assert.equal(match.path,"Data.value[0].BindingElements[1].StrategyKey");
});

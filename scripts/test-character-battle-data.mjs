import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { characterBattleData } from "../tools/character-battle-data.ts";

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), "character-battle-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  function save(path, value) {
    const file = join(root, path);
    mkdirSync(dirname(file), {recursive:true});
    writeFileSync(file, JSON.stringify({Data:{value}}));
    return file;
  }
  const npc = data => save("mod/Game/Charator/10.txt", {
    __type:"MOD.CharacterData,Assembly-CSharp", CharacterId:10, CharacterName:{InputText:"刀剑匠"},
    Strength:80, Dexterity:71, Intelligence:11, WillPower:20, Constitution:30, HP_Extra:64, ...data
  });
  return {npc, save, game:join(root,"game")};
}

test("base values ignore stale derived fields and distinguish absent AI from an empty action pool", async t => {
  const {npc}=setup(t);
  const data=await characterBattleData(npc({AI:null,HP:0,Speed:999}));
  assert.equal(data.name,"刀剑匠");
  assert.deepEqual(data.base,{HP:70,MP:3,SV:20,DB:"1D4",Dodge:35,Speed:71});
  assert.equal(data.ai,null);
  const second=await characterBattleData(npc({AI:{CommonActions:[]},HP_Extra:-50,MP_Extra:-20,DB_Extra:"1D8",Speed_Extra:-1,Dodge_Extra:4}));
  assert.deepEqual(second.base,{HP:1,MP:0,SV:20,DB:"1D8",Dodge:39,Speed:70});
  assert.deepEqual(second.ai.common.actions,[]);
  assert.equal((await characterBattleData(npc({Strength:29}))).base.DB,"0");
});

test("resolve skills by table and record ID, keep AI order, duplicate entries and strategy settings", async t => {
  const {npc,save,game}=setup(t);
  for(const [src,table,name] of [["game","Magic","魔法"],["game","BattleSkill","战技"],["game","MonsterBattleSkill","旧"],["mod","MonsterBattleSkill","新"]])
    save(src+"/Game/"+table+"/alt.txt",{Id:9,Name:{InputText:name}});
  save("mod/Game/Buff/12.txt", {Entries:[{__type:"MOD.Buff_ChangeAIStrategyOption,Assembly-CSharp",
    UseSameKey:false,BindingElements:[{StrategyKey:"治疗",CharacterIds:[10]}]}]});
  const action={Id:9,IsMonster:true,PreferData:{Priority:3,Type:0}};
  const data=await characterBattleData(npc({MonsterSkillList:{Ids:[9,88]},CharacterSkillList:{Ids:[9]},Magiclist:{Ids:[9]},
    AI:{FixedOrderAction:true,CommonActions:[action,action,{Id:9}],Strategys:[{Key:"治疗",RandomAction:true,ReserveAfterSelect:true,Actions:[{Id:9,IsMagic:true}]}]}}),game);
  assert.equal(data.skills.length,4);
  assert.deepEqual(data.ai.common.actions.map(a=>a.index), [0,1,2]);
  assert.deepEqual(data.skillOptions.monster.map(a=>a.name), ["新"]);
  assert.equal(data.skills.find(x=>x.id===88).source,"unknown");
  assert.equal(data.skills.find(x=>x.name==="新").source,"project");
  assert.equal(data.ai.common.fixed,true);
  assert.deepEqual(data.ai.common.actions.map(a=>a.name),["新","新","战技"]);
  assert.equal(data.ai.common.actions[0].priority,3);
  const [s]=data.ai.strategies;
  assert.equal(data.ai.common.actions[0].preference,"无偏好");
  assert.equal(s.actions[0].preference,"未配置");
  assert.deepEqual(s.references.map(r=>[r.file,r.target,r.action]),[["Game/Buff/12.txt","character","switch"]]);
  assert.deepEqual([s.key,s.random,s.reserve,s.actions[0].source,s.actions[0].name],["治疗",true,true,"game","魔法"]);
});

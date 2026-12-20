import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { characterBattlePage } from "../tools/character-battle-page.mjs";

function npc(t, AI = null, ids = [20205]) {
  const root = mkdtempSync(join(tmpdir(), "dp-combat-page-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const path = join(root, "Project_Depersonal/Assets/Resources/Config/Game/Charator");
  mkdirSync(path, { recursive: true });
  const file = join(path, "42.txt");
  const value = {
    __type: "MOD.CharacterData,Assembly-CSharp", CharacterId: 42, CharacterName: { InputText: "<刀剑匠>" },
    CharacterType: 1, Strength: 80, Dexterity: 70, Intelligence: 10, WillPower: 20, Constitution: 30,
    Luck: 0, HP_Extra: 64, MP_Extra: 0, DB_Extra: null, Dodge_Extra: 0, Armor: 2, AutoRecoverHp: 0,
    AutoRecoverMp: 0, CanControlInBattle: false, MonsterSkillList: { Ids: ids }, AI,
  };
  writeFileSync(file, JSON.stringify({ Data: { value } }));
  const dir = join(path, "..", "MonsterBattleSkill");
  mkdirSync(dir);
  for (const Id of [9,10,11]) writeFileSync(join(dir,Id+".txt"),JSON.stringify({Data:{value:{Id,Name:{InputText:"<拳"+Id+">"}}}}));
  return file;
}

test("character battle page shows derived values and binds only editable source fields", async t => {
  const record = npc(t);
  const { html, filename } = await characterBattlePage(record, undefined, { rolePage: "role-42.modpage.html" });
  assert.equal(filename, "character-battle-42.modpage.html");
  assert.match(html, /href="role-42.modpage.html"/);
  assert.match(html, /&lt;刀剑匠&gt;/);
  assert.match(html, /1D4/);
  assert.match(html, /默认徒手攻击/);
  assert.match(html, /20205/);
  assert.match(html, /name="characterBattle.42.Speed_Extra"[^>]*value="0"/);
  assert.match(html, /name="characterBattle.42.CharacterType"[^>]*>[\s\S]*?value="1" selected>怪物/);
  assert.equal((html.match(/data-field-binding/g) ?? []).length, 16);
  assert.doesNotMatch(html, /name="characterBattle.42.(?:HP|MP|SV|DB|Speed|Dodge|AI)"|<script|<刀剑匠>/);
  await assert.rejects(characterBattlePage(record, undefined, { entry: "../unsafe.modpage.html" }), /PAGE_PATH_INVALID/);
});

test("edits existing slots without shifting duplicate actions or writing special strategies", async t => {
  const action = {Id:9,Name:"拳",IsMonster:true,IsMagic:false,PreferData:{Priority:8}};
  const {html} = await characterBattlePage(npc(t,{
    FixedOrderAction:true, RandomAction:false, ReserveAfterSelect:false,
    CommonActions:[action,{...action,IsThrowItem:true},action],Strategys:[{Key:"B",Actions:[action]}]
  },[9,10]));
  for(const key of ["skills.monster.1","ai.mode","ai.reserve","ai.0.skill","ai.2.skill","ai.0.priority"])
    assert.ok(html.includes('name="characterBattle.42.'+key+'"'), key);
  assert.doesNotMatch(html,/characterBattle\.42\.(ai\.1\.|ai\.3\.|skills\.monster\.0)|<拳/);
  assert.match(html,/value="fixed" selected/);
  assert.match(html,/value="11"/);
  assert.match(html,/value="monster:10"/);
  assert.doesNotMatch(html,/value="monster:11"/);
});

test("battle strategies and explicit empty common pool remain read-only", async t => {
  const { html } = await characterBattlePage(npc(t, {
    CommonActions: [], Strategys: [{ Key: "<狂暴>", FixedOrderAction: true, Actions: [
      { IsMonster: true, Id: 20205, Name: "<直拳>", PreferData: { Priority: 16 } }
    ] }]
  }));
  assert.match(html, /&lt;狂暴&gt;/);
  assert.match(html, /固定顺序/);
  assert.match(html, /优先级 16/);
  assert.match(html, /未找到切换引用/);
  assert.doesNotMatch(html, /<狂暴>|<直拳>|默认徒手攻击/);
});

test("shows preference on each action and separates checks from phase switches", async t => {
  const a = {Id:9, IsMonster:true, PreferData:{Type:1,Priority:8}};
  const record = npc(t,{CommonActions:[a,{...a,IsItemUsage:true}],Strategys:[
    {Key:"B",Actions:[a]}, {Key:"A",Actions:[]}
  ]},[9,10]);
  const file = join(record,"../../MonsterBattleSkill/9.txt");
  writeFileSync(file, JSON.stringify({Data:{value:{Id:9, Name:{InputText:"拳"}, Events:[
    {__type:"BattleSkillEvent.AIStrategyKeyCheck,Assembly-CSharp", CharacterId:42, StrategyKeys:["B"]},
    {__type:"BattleSkillEvent.ChangeAIStrategyOption,Assembly-CSharp",UseSameKey:false,
      BindingElements:[{CharacterIds:[42],StrategyKey:"B"}]}
  ]}}}));
  const { html } = await characterBattlePage(record);
  assert.equal(html.match(/目标偏好/g)?.length,3);
  const [b,other] = html.split("特殊策略 · ").slice(1);
  assert.match(b,/切换策略/);
  assert.match(b,/检查策略/);
  assert.match(b,/Game\/MonsterBattleSkill\/9.txt/);
  assert.match(b,/Events/);
  assert.doesNotMatch(b,/data-field-binding|未找到切换引用/);
  assert.match(other,/未找到切换引用/);
});

test("battle previews reuse option art and render readable skills, actions and special phases", async () => {
  const { renderBattleSections } = await import("../tools/character-battle-page.mjs");
  const icon="data:image/png;base64,iVBORw0KGgo=";
  const a={kind:"monster",id:9,name:"拳",icon,description:"打击 <目标>",source:"project",index:0};
  const b={kind:"magic",id:9,name:"冰",icon,description:"冰冻",source:"game",index:0};
  const c={...a,id:10,index:1,icon:undefined,description:""};
  const html=renderBattleSections({id:42,skills:[{...a,locked:true},b,c],
    skillOptions:{monster:[a,c],magic:[b]},aiOptions:[a,b],
    ai:{common:{actions:[a,{...a,index:1}]},strategies:[{key:"怒",actions:[b]}]}});
  assert.equal(html.match(/data-battle-key="monster:9"/g)?.length,1);
  assert.equal(html.match(/data-battle-key="magic:9"/g)?.length,1);
  assert.ok(html.includes('data-battle-icon-for="characterBattle.42.ai.0.skill"'));
  assert.ok(html.includes('data-battle-description-for="characterBattle.42.skills.magic.0"'));
  assert.equal(html.split('src="'+icon+'"').length-1,5);
  assert.match(html,/打击 &lt;目标&gt;/);
  assert.match(html,/暂无说明/);
  assert.match(html,/data-battle-empty-for="characterBattle.42.skills.monster.1"/);
  assert.doesNotMatch(html,/<目标>|data-asset-|<script/);
});

test("targets and preferences distinguish common, inactive and special actions", async () => {
  const { renderBattleSections } = await import("../tools/character-battle-page.mjs");
  const a={kind:"monster",id:9,index:0,prefer:1,preference:"当前生命值最高",preferenceApplicable:true,targetLabel:"敌方单体 · <标记>",hasPriority:true,priority:5};
  const b={...a,id:10,index:1,kind:"magic",preferenceApplicable:false,targetLabel:"自身"};
  const html=renderBattleSections({id:42,skills:[{...a,locked:true},b],skillOptions:{magic:[b]},aiOptions:[a,b],
    ai:{common:{fixed:true,actions:[a,b,{...a,prefer:7,index:2}]},strategies:[{key:"怒",actions:[a]}]}});
  assert.match(html,/敌方单体 · &lt;标记&gt;/);
  assert.match(html,/data-battle-target-for="characterBattle.42.skills.magic.1">自身/);
  assert.match(html,/name="characterBattle.42.ai.0.preference"[^>]*>.*value="1" selected/);
  assert.match(html,/不适用.*当前生命值最高/);
  assert.match(html,/data-battle-priority-for="characterBattle.42.ai.mode">当前模式不使用优先级/);
  assert.doesNotMatch(html,/ai.2.preference|<标记>/);
  assert.doesNotMatch(html.split("特殊策略 · ")[1],/data-field-binding/);
});

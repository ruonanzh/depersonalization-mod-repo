import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { applyBattleSkill, configuredBattleSkills, skillCatalog, skillInUse } from "../.pi/lib/character-battle-skills.ts";

test("skill slots respect table, provenance, duplicate references and AI strategies", t => {
  const dir = mkdtempSync(join(tmpdir(), "cb-slots-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  function put(root, table, Id, name, IsCover = false) {
    const path = join(dir, root, "Game", table);
    mkdirSync(path, {recursive:true});
    writeFileSync(join(path, name + ".txt"), JSON.stringify({Data:{value:{__type:table === "MonsterBattleSkill" ? "MOD.BattleSkillTableData,Assembly-CSharp" : undefined, Id, Name:{InputText:name}, IsCover}}}));
  }
  put("game", "Magic", 1, "spell");
  put("game", "BattleSkill", 2, "attack");
  put("game", "MonsterBattleSkill", 3, "old");
  put("mod", "MonsterBattleSkill", 3, "custom");
  put("game", "MonsterBattleSkill", 4, "other");
  put("game", "MonsterBattleSkill", 5, "hidden", true);
  const catalog = skillCatalog(join(dir,"mod"), join(dir,"game"));
  assert.deepEqual(catalog.list("monster").map(x=>x.name).sort(), ["custom","other"]);
  const row = { MonsterSkillList:{Ids:[3,3]}, Magiclist:{Ids:[1]}, CharacterSkillList:{Ids:[2]},
    AI:{CommonActions:[{Id:1,IsMagic:true}],Strategys:[{Actions:[{Id:3,IsMonster:true}]}]} };
  assert.equal(configuredBattleSkills(row,catalog).length,4);
  assert.equal(skillInUse(row,"monster",3),false);
  assert.equal(skillInUse(row,"magic",1),true);
  let writes = 0;
  const npc = {set(array,i,id){writes++; array[i] = Number(id)}};
  const apply = (slot,old,next) => applyBattleSkill(row,npc,"skills."+slot,old,next,catalog);
  apply("monster.1","3","4");
  assert.deepEqual(row.MonsterSkillList.Ids,[3,4]);
  for(const args of [["monster.0","3","4"],["monster.1","4","2"],["monster.1","4","5"],
    ["monster.1","3","4"],["monster.2","4","3"],["monster.1","4","03"],["magic.0","1","2"]])
    assert.throws(()=>apply(...args));
  assert.equal(writes,1);
});

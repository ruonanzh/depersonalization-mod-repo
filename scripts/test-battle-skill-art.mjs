import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { battleSkillArt } from "../tools/battle-skill-art.ts";

test("skill previews use typed references, preserve null-key precedence and clean rich text", async t => {
  const root = mkdtempSync(join(tmpdir(),"battle-art-"));
  t.after(() => rmSync(root,{recursive:true,force:true}));
  const config = join(root,"Assets","Resources","Config");
  mkdirSync(config,{recursive:true});
  const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=";
  writeFileSync(join(config,"../icon.png"),Buffer.from(png,"base64"));
  const row = {Key:"same",Path:"Resources/icon",Ext:".png"};
  writeFileSync(join(config,"InternalConfigure.txt"), JSON.stringify({ResourceReferenceConfigure:{value:{ResourceMap:{1006:[row],1008:[row]}}}}));
  function skill(kind,id,data) {
    const file = join(config,kind+id+".txt");
    writeFileSync(file,JSON.stringify({Data:{value:{Id:id,...data}}}));
    return {kind,id,file,source:"project",name:"example"};
  }
  const ref = {ReferenceType:1006,Key:"same"};
  const custom = {UseCustomIcon:true,BattleSkillIconReference:ref};
  const result = await battleSkillArt([
    skill("monster",1,{MonsterSkillIconReference:ref, Description:{InputText:"<color=#000000>说明</color>"},EffectDesc:{InputText:"效果"}}),
    skill("character",1,custom),
    skill("monster",2,{...custom,MonsterSkillIconReference:{Key:null}}),
    skill("character",2,{...custom,UseCustomIcon:false}),
    skill("magic",1,{SpritePathReference:{ReferenceType:1008,Key:"same"},MagicDesc:{InputText:"魔法"}}),
    skill("magic",2,{SpritePathReference:{ReferenceType:1008,Key:"missing"}}),
  ],config);
  for (const kind of ["magic","monster","character"]) {
    assert.equal(result.get(kind+":1").icon,"data:image/png;base64,"+png);
    assert.equal(result.get(kind+":2").icon,undefined);
  }
  assert.equal(result.get("monster:1").description,"说明\n效果");
  assert.equal(result.get("magic:1").description,"魔法");
});

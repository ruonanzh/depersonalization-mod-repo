import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";
import { saveOnPage } from "./field-page-test-helper.mjs";
import { readEndingWorkbook } from "../.pi/lib/ending-xlsx.ts";
import { parseEs3, quoteEs3String } from "../.pi/lib/es3.ts";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.(?:ts|cjs|mjs)$/.test(specifier))
      return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
});
const { planProfileFields } = await import("../.pi/lib/apply-profile-fields.ts");

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
test("write the first localized description for Reversal Summon's target NPC", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-npc-first-description-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const relative = "Game/Charator/20763.txt";
  const file = `Assets/Resources/Config/${relative}`;
  const project = join(parent, "Project_Depersonal");
  const target = join(project, file);
  const original = await readFile(join(workshop, relative));
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, original);
  const before = parseEs3(original.toString());
  assert.equal(before.Data.value.CharacterDes.InputText, null);
  const field = "npc.20763.description";
  const newValue = "用于射击训练。";
  const changes = [{ field, expectedValue: "", newValue }];
  const paths = new Set([file]);
  const result = await planProfileFields(parent, paths, changes, "npc");
  assert.equal(result.writes.length, 2);
  const next = parseEs3(result.writes[0].bytes.toString());
  before.Data.value.CharacterDes.InputText = newValue;
  assert.deepEqual(next, before, "the NPC name, shared key and all other fields stay the same");
  const key = result.changes[0].localizationKey;
  assert.match(key, /^[a-f0-9]{32}$/u);
  const workbook = result.writes[1];
  await mkdir(dirname(workbook.file), { recursive: true });
  await writeFile(workbook.file, workbook.bytes);
  assert.deepEqual(await readEndingWorkbook(workbook.file), [["Key", "Chinese"], [key, newValue]]);
  assert.deepEqual(await readFile(target), original);
  await writeFile(target, result.writes[0].bytes);
  await assert.rejects(planProfileFields(parent, paths, changes, "npc"), /NPC_FIELD_CONFLICT/);
  assert.deepEqual(await readFile(workbook.file), workbook.bytes);
  assert.deepEqual(await readFile(join(workshop, relative)), original);
});

test("an explicitly keyed NPC edit leaves the other target and its shared translation intact", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-npc-shared-key-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const config = "Assets/Resources/Config";
  const root = join(parent, "Project_Depersonal", config);
  const files = ["Game/Charator/20763.txt", "Game/Charator/20789.txt", "Game/Charator/20769.txt", "GameModules/Localization_CharacterDataKey.xlsx"];
  for (const file of files) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await cp(join(workshop, file), join(root, file));
  }
  const [raw, sibling, atlas, workbook] = await Promise.all(files.map(file => readFile(join(root, file))));
  const [original, other, atlasRecord] = [raw, sibling, atlas].map(bytes => parseEs3(bytes.toString()).Data.value);
  const oldKey = original.CharacterName.TarKey;
  assert.ok(oldKey);
  assert.equal(other.CharacterName.TarKey, oldKey);
  const oldRow = (await readEndingWorkbook(join(root, files[3]))).find(row => row[0] === oldKey);
  assert.equal(oldRow[1], "靶标");
  const edits = [{ field: "npc.20763.name", expectedValue: "靶标", newValue: "训练用靶标" },
    { field: "npc.20769.description", expectedValue: atlasRecord.CharacterDes.InputText, newValue: "在此驻守的实验型军用机器人。" }];
  const paths = new Set(files.map(file => `${config}/${file}`));
  const plan = await planProfileFields(parent, paths, edits, "npc");
  assert.equal(plan.writes.length, 4);
  for (const [index, [file, record, property]] of [[files[0], original, "CharacterName"], [files[2], atlasRecord, "CharacterDes"]].entries()) {
    const write = plan.writes.find(entry => entry.file === join(root, file));
    const saved = parseEs3(write.bytes.toString()).Data.value;
    const slot = saved[property];
    assert.equal(slot.InputText, edits[index].newValue);
    assert.notEqual(slot.TarKey, record[property].TarKey);
    assert.deepEqual(plan.workbookChecks[index].rows, [["Key", "Chinese"], [slot.TarKey, edits[index].newValue]]);
    record[property] = slot;
    assert.deepEqual(saved, record);
    await writeFile(write.file, write.bytes);
  }
  assert.deepEqual(await readFile(join(root, files[1])), sibling);
  assert.deepEqual(await readFile(join(root, files[3])), workbook);
  await assert.rejects(planProfileFields(parent, paths, [edits[0]], "npc"), /NPC_FIELD_CONFLICT/);
});

test("field validation blocks only new findings, including additional occurrences", async () => {
  const { fieldBlockers } = await import("../.pi/lib/dp-field-page.ts");
  const existing = "Game/Charator/900301.txt: unknown";
  const added = "Game/Charator/900301.txt: different finding";
  const crossFile = "Room.txt: unknown EndingKey in ModuleForm.txt";
  assert.deepEqual(fieldBlockers([existing, crossFile], [crossFile, existing]), []);
  assert.deepEqual(fieldBlockers([existing, existing], [existing]), []);
  assert.deepEqual(fieldBlockers([existing], [existing, added, existing]), [added, existing]);
  assert.deepEqual(fieldBlockers([], [added]), [added]);
});

async function configureEmptyGame(cwd) {
  const gameDir = join(cwd,"empty-game");
  const mac = process.platform === "darwin";
  const data = join(gameDir,mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data");
  await mkdir(join(data,"StreamingAssets/Game"),{recursive:true});
  await mkdir(join(data,"Managed"));
  await writeFile(join(data,"Managed/Assembly-CSharp.dll"),"");
  await writeFile(join(gameDir,mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe"),"");
  await cp(new URL("../mod-repo.json",import.meta.url),join(cwd,"mod-repo.json"));
  await writeFile(join(cwd,".gamer-agent.local.json"),JSON.stringify({gameDir}));
}

test("character battle edits preserve unrelated ES3 and reject stale or derived fields", async t => {
  const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
  const cwd = await mkdtemp(join(tmpdir(), "dp-character-battle-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/tailor";
  const root = join(cwd, modDir, "Project_Depersonal");
  const file = join(root, "Assets/Resources/Config/Game/Charator/900301.txt");
  await cp(new URL("../reference/old_tailor_shop/Project_Depersonal/", import.meta.url), root, { recursive: true });
  const page = modDir + "/.preview/battle.modpage.html";
  await mkdir(dirname(join(cwd, page)));
  await writeFile(join(cwd, page), "<body>battle</body>");
  const doc = parseEs3(await readFile(file, "utf8"));
  Object.assign(doc.Data.value, { Strength: 70, DB_Extra: null, CanControlInBattle: false, CharacterType: 0 });
  delete doc.Data.value.Speed_Extra;
  const original = JSON.stringify(doc).replace('"Strength":70', '"extra":9223372036854775807,"Strength":70');
  await writeFile(file, original);
  const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
  let seq = 0;
  const change = (key, expectedValue, newValue) => ({ field: "characterBattle.900301." + key, expectedValue, newValue });
  const save = (...changes) => saveOnPage(applyFieldPage, cwd, entries, page, "battle-" + ++seq, changes);
  const ok = await save(change("Strength","70","75"), change("CanControlInBattle","false","true"),
    change("DB_Extra","","1D4+2"), change("Speed_Extra","0","-3"), change("CharacterType","0","1"));
  assert.equal(ok.result.status, "saved", JSON.stringify(ok.result));
  const saved = await readFile(file, "utf8");
  assert.ok(saved.includes("9223372036854775807"));
  const data = parseEs3(saved).Data.value;
  assert.deepEqual([data.Strength,data.CanControlInBattle,data.DB_Extra,data.Speed_Extra,data.CharacterType], [75,true,"1D4+2",-3,1]);
  for (const invalid of [change("Strength","70","20"), change("CharacterType","1","6"), change("HP","","2"),
    change("DB_Extra","1D4+2","bad"), change("Speed_Extra","-3","3.5"), change("CanControlInBattle","true","yes")]) {
    assert.equal((await save(invalid)).result.status, "error");
    assert.equal(await readFile(file, "utf8"), saved);
  }
  assert.equal((await save(change("DB_Extra","1D4+2","1d8"))).result.status, "saved");
  assert.equal((await save(change("DB_Extra","1d8",""))).result.status, "saved");
  assert.equal(parseEs3(await readFile(file, "utf8")).Data.value.DB_Extra, null);
  const legacy = (await readFile(file, "utf8")).replace("MOD.CharacterData,Assembly-CSharp", "MOD.CharacterData,Project.Scripts.Runtime");
  await writeFile(file, legacy);
  assert.equal((await save(change("DB_Extra","","1D3+-3"))).result.status, "saved");
  const fixture = parseEs3(await readFile(file, "utf8"));
  Object.assign(fixture.Data.value, {
    MonsterSkillList: { Ids: [41,42] },
    AI: { CommonActions: [{Id:41,Name:"A",IsMonster:true,IsMagic:false,IsThrowItem:false,IsItemUsage:false,PreferData:{Priority:9,Type:1,BuffId:37,Ids:[15]}}],
      FixedOrderAction:true,RandomAction:false,ReserveAfterSelect:false,Strategys:[] }
  });
  await writeFile(file, JSON.stringify(fixture));
  const table = join(dirname(file),"../MonsterBattleSkill");
  await mkdir(table, {recursive:true});
  for (const Id of [41,42,43]) await writeFile(join(table,Id+".txt"), JSON.stringify({Data:{value:{
    __type:"MOD.BattleSkillTableData,Assembly-CSharp",Id,Name:{InputText:"skill"+Id},IsCover:false,TargetSelectDatas:[{TargetType:Id===41?3:2} ]}}}));
  await writeFile(join(dirname(file),"900302.txt"), "unreadable");
  const pref = "ai.0.preference";
  assert.equal((await save(change(pref,"1","2"))).result.status,"error"); // all enemies
  for (const args of [["ai.mode","fixed","priority"],["ai.reserve","false","true"],["ai.0.priority","9","15"],
    ["ai.0.skill","monster:41","monster:42"],[pref,"1","4"],[pref,"4","0"],["skills.monster.0","41","43"]]) {
    const res=await save(change(...args));
    assert.equal(res.result.status,"saved",args.join(" ")+JSON.stringify(res.result));
  }
  const updated=parseEs3(await readFile(file,"utf8")).Data.value;
  assert.deepEqual(updated.MonsterSkillList.Ids,[43,42]);
  assert.equal(updated.AI.CommonActions[0].Id,42);
  assert.deepEqual(updated.AI.CommonActions[0].PreferData,{Priority:15,Type:0,BuffId:37,Ids:[15]});
  const stable = await readFile(file,"utf8");
  for (const args of [[pref,"1","2"],[pref,"0","5"],[pref,"0","02"],["ai.1.preference","0","1"]]) {
    assert.equal((await save(change(...args))).result.status,"error");
    assert.equal(await readFile(file,"utf8"), stable);
  }
  assert.equal(updated.AI.FixedOrderAction,false);
  assert.equal(updated.AI.ReserveAfterSelect,true);
  assert.equal((await save(change("skills.monster.1","42","41"))).result.status,"error");
  await configureEmptyGame(cwd);
  assert.equal((await save(change("skills.monster.0","43","458488900"))).result.status,"saved");
  assert.deepEqual(parseEs3(await readFile(file,"utf8")).Data.value.MonsterSkillList.Ids,[458488900,42]);
});

test("the appearance page saves the model default and isolates a private copy from shared users", async t => {
  const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
  const cwd = await mkdtemp(join(tmpdir(), "dp-npc-portrait-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/tailor";
  const pagePath = modDir + "/.preview/index.modpage.html";
  const parent = join(cwd, modDir);
  const root = join(parent, "Project_Depersonal");
  const config = join(root, "Assets/Resources/Config");
  const file = join(config, "Game/Charator/900301.txt");
  const registry = join(config, "InternalConfigure.txt");
  await cp(new URL("../reference/old_tailor_shop/Project_Depersonal/", import.meta.url), root, { recursive: true });
  await mkdir(join(parent, ".preview"));
  const original = parseEs3(await readFile(file, "utf8"));
  const content = JSON.parse(await readFile(registry, "utf8"));
  const icons = ["head-a", "head-b", "missing"].map(Key => ({ Key, Path: "Resources/Texture/HeadIcon/" + Key, Ext: ".png" }));
  content.ResourceReferenceConfigure.value.HeadIconResUnitDatas = icons;
  await writeFile(registry, JSON.stringify(content));
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aHV8AAAAASUVORK5CYII=", "base64");
  for (const icon of icons.slice(0, 2)) {
    const path = join(root, "Assets", icon.Path + icon.Ext);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, png);
  }
  const modelDir = join(config, "Game/RoleModel");
  const shared = join(modelDir, "original.txt");
  await mkdir(modelDir);
  const expression = { Type: 2, IconResference: { ReferenceType: 1001, Key: "head-a" } };
  const model = { ModelName: "Model_NPC_050", HeadIcons: [expression], Speaker: "Test", AnimationList: [] };
  await writeFile(shared, JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp", value: model } }));
  const appearancePath = modDir + "/.preview/role-model-900301.modpage.html";
  const sibling = join(cwd, appearancePath);
  await writeFile(sibling, "<body>role</body>");
  const appearance = async () => JSON.parse((await readFile(sibling, "utf8")).match(/id="pi-field-edits">([^<]+)</)[1]);
  let field = "roleModel.Model_NPC_050.portrait";
  const binding = { type: "custom", customType: "mod", data: { modPath: modDir } };
  let sequence = 0;
  async function apply(expectedValue, newValue, extra = {}) {
    const page = field.startsWith("roleModel.") ? appearancePath : pagePath;
    const otherPage = join(cwd, page === pagePath ? appearancePath : pagePath);
    const before = await readFile(otherPage);
    const receipt = await saveOnPage(applyFieldPage, cwd, [binding], page, "pick-" + ++sequence,
      [{ field, expectedValue, newValue, ...extra }]);
    assert.deepEqual(await readFile(otherPage), before);
    return receipt;
  }
  await t.test("a pending appearance edit blocks a legacy linked save, a finished request does not", async () => {
    async function applyLegacy(id, sourcePage = "role-model-900301.modpage.html") {
      const page = join(cwd, pagePath);
      const request = { id, sourcePage,
        changes: [{ field, expectedValue: "", newValue: "head-a" }] };
      await writeFile(page, `<script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request })}</script>`);
      await applyFieldPage(cwd, [binding], pagePath + " " + id);
      return JSON.parse((await readFile(page, "utf8")).match(/>([^<]*)</)[1]);
    }
    const before = await readFile(shared);
    const legacy = { version: 1, saved: {}, request: { id: "direct" }, result: { id: "older", status: "error" } };
    const writeLegacy = () => writeFile(sibling, `<script type="application/json" id="pi-field-edits">${JSON.stringify(legacy)}</script>`);
    await writeLegacy();
    for (const name of ["../role-model-900301.modpage.html", "index.modpage.html", "INDEX.modpage.html"]) {
      const invalid = await applyLegacy("invalid", name);
      assert.equal(invalid.result.message, "PAGE_PATH_INVALID");
      assert.deepEqual(await readFile(shared), before);
    }
    const pending = await applyLegacy("pending");
    assert.match(pending.result.message, /PAGE_REQUEST_MISMATCH/);
    assert.deepEqual(await appearance(), legacy);
    assert.deepEqual(await readFile(shared), before);
    legacy.result.id = legacy.request.id;
    await writeLegacy();
    const retry = await applyLegacy("retry");
    assert.equal(retry.result.status, "saved", retry.result.message);
    assert.deepEqual(retry.saved, {});
    assert.equal((await appearance()).request, undefined);
    assert.equal((await appearance()).saved[field], "head-a");
    assert.equal(pending.request, undefined);
    assert.equal(pending.result.field, field);
    assert.equal(pending.result.sourcePage, "role-model-900301.modpage.html");
  });
  let current = "head-a";
  for (const key of ["head-b", "head-a"]) {
    const receipt = await apply(current, key);
    assert.equal(receipt.result.status, "saved", receipt.result.message);
    assert.deepEqual(receipt.saved, { [field]: key });
    assert.equal(receipt.result.field, field);
    assert.equal(receipt.result.value, key);
    assert.equal(receipt.result.sourcePage, undefined);
    assert.equal((await appearance()).saved[field], key);
    const savedModel = parseEs3(await readFile(shared, "utf8")).Data.value;
    assert.deepEqual(savedModel.HeadIcons[0], expression);
    assert.equal(savedModel.HeadIcons.length, 2);
    assert.deepEqual(savedModel.HeadIcons[1].IconResference, { ReferenceType: 1001, Key: key });
    assert.equal(savedModel.Speaker, "Test");
    assert.match(await readFile(sibling, "utf8"), new RegExp(key));
    assert.deepEqual(parseEs3(await readFile(file, "utf8")), original);
    current = key;
  }
  const saved = await readFile(shared);
  // A second NPC shares the model. Saving from their appearance page must leave the first NPC alone.
  const other = join(config, "Game/Charator/900302.txt");
  await writeFile(other, (await readFile(file, "utf8")).replace(/("CharacterId"\s*:\s*)900301/, "$1" + "900302"));
  assert.equal(parseEs3(await readFile(other, "utf8")).Data.value.CharacterId, 900302);
  assert.equal((await apply(current, "head-b", { characterId: 999999 })).result.status, "error");
  const isolated = await apply(current, "head-b", { characterId: 900302 });
  assert.equal(isolated.result.status, "saved", isolated.result.message);
  assert.equal(isolated.result.stale, true);
  assert.equal(isolated.result.value, "head-b");
  assert.deepEqual(isolated.saved, { [field]: "head-b" });
  assert.deepEqual((await appearance()).saved, { [field]: "head-b" });
  assert.deepEqual((await appearance()).staleFields, [field]);
  assert.equal(parseEs3(await readFile(other, "utf8")).Data.value.RoleModeName, "NPC_900302");
  assert.deepEqual(await readFile(shared), saved);
  assert.deepEqual(parseEs3(await readFile(file, "utf8")), original);
  assert.equal((await apply(current, "head-b", { characterId: 900302 })).result.status, "error");
  await t.test("a stale portrait stays blocked even if the NPC returns to the same model", async () => {
    field = "npc.900302.model";
    assert.equal((await apply("NPC_900302", "Model_NPC_050")).result.status, "saved");
    field = "roleModel.Model_NPC_050.portrait";
    const rejected = await apply("head-a", "head-b", { characterId: 900302 });
    assert.equal(rejected.result.message, "NPC_FIELD_CONFLICT");
    assert.equal(rejected.request, undefined);
    assert.deepEqual((await appearance()).staleFields, [field]);
    assert.equal(parseEs3(await readFile(other, "utf8")).Data.value.RoleModeName, "Model_NPC_050");
    await assert.rejects(readFile(join(modelDir, "NPC_900302_2.txt")), { code: "ENOENT" });
    field = "npc.900302.model";
    assert.equal((await apply("Model_NPC_050", "NPC_900302")).result.status, "saved");
  });
  await writeFile(sibling, "<body>updated role</body>");
  field = "roleModel.NPC_900302.portrait";
  assert.equal((await apply("head-b", "head-a", { characterId: 900302 })).result.status, "saved");
  await t.test("offline appearance references round-trip without copying resources", async () => {
    await configureEmptyGame(cwd);
    // Local model edits must not even load the game path configuration.
    await rm(join(cwd,"mod-repo.json"));
    const target = { characterId: 900302 };
    assert.equal((await apply("head-a", "yog_head", target)).result.status, "saved");
    assert.equal((await apply("yog_head", "head-a", target)).result.status, "saved");
    field = "npc.900302.model";
    assert.equal((await apply("NPC_900302", "靶场警员")).result.status, "saved");
    assert.equal(parseEs3(await readFile(other, "utf8")).Data.value.RoleModeName, "靶场警员");
    assert.equal((await apply("靶场警员", "NPC_900302")).result.status, "saved");
    await cp(new URL("../mod-repo.json",import.meta.url),join(cwd,"mod-repo.json"));
  });
  field = "roleModel.Model_NPC_050.portrait";
  assert.match((await apply("", "head-b")).result.message, /NPC_FIELD_CONFLICT/);
  for (const key of ["unknown", "missing", "Model_NPC_050"]) {
    assert.match((await apply(current, key)).result.message, /NPC_RESOURCE_NOT_FOUND/);
  }
  assert.deepEqual(await readFile(shared), saved);
  assert.equal(await readFile(registry, "utf8"), JSON.stringify(content));

  field = "npc.900301.portrait";
  assert.equal((await apply("", "head-b")).result.status, "error");
  field = "npc.900301.model";
  assert.equal((await apply("Model_NPC_050", "does-not-exist")).result.status, "error");
  assert.equal((await apply("Model_NPC_050", "../outside", { copyModel: true })).result.status, "error");
  assert.equal((await apply("Model_NPC_050", "NPC_900301", { copyModel: true })).result.status, "error");
  assert.deepEqual(parseEs3(await readFile(file, "utf8")), original);
  assert.equal((await apply("Model_NPC_050", "NPC_900302")).result.status, "saved");
  field = "roleModel.NPC_900302.portrait";
  const cloned = await apply("head-a", "head-b", { characterId: 900301 });
  assert.equal(cloned.result.status, "saved", cloned.result.message);
  assert.equal(cloned.result.stale, true);
  assert.deepEqual(cloned.staleFields, [field]);
  assert.deepEqual(cloned.saved, { [field]: "head-b" });
  const room = join(config, "GameModules/OldTailorShop/Room/TailorShop.txt");
  const roomData = await readFile(room, "utf8");
  assert.doesNotMatch(roomData, /"Key": "Model_NPC_050"/);
  assert.equal(parseEs3(await readFile(file, "utf8")).Data.value.RoleModeName, "NPC_900301");
  field = "roleModel.NPC_900301.portrait";
  await writeFile(sibling, "<body>updated role</body>");
  assert.deepEqual(await readFile(shared), saved);
  const copy = parseEs3(await readFile(join(modelDir, "NPC_900301.txt"), "utf8")).Data.value;
  assert.equal(copy.HeadIcons[1].IconResference.Key, "head-b");
  assert.equal(copy.ModelName, "NPC_900301");
  field = "npc.900301.model";
  // An explicitly different scene override must survive both switches.
  const scene = roomData.replace('"OverrideModelName": null', '"OverrideModelName": "StoryVariant"');
  assert.notEqual(scene, roomData);
  await writeFile(room, scene);
  assert.equal((await apply("NPC_900301", "Model_NPC_050")).result.status, "saved");
  assert.equal((await apply("Model_NPC_050", "NPC_900301", { copyModel: true })).result.status, "error");
  assert.equal((await apply("Model_NPC_050", "NPC_900301")).result.status, "saved");
  assert.equal(await readFile(room, "utf8"), scene);

  await t.test("clear only the default portrait and allow selecting again", async () => {
    assert.equal((await apply("NPC_900301", "")).result.status, "error");
    field = "roleModel.NPC_900301.portrait";
    const scope = { characterId: 900301 };
    assert.equal((await apply("head-b", "")).result.status, "error");
    assert.equal((await apply("head-a", "", scope)).result.status, "error");
    const cleared = await apply("head-b", "", scope);
    assert.equal(cleared.result.status, "saved", cleared.result.message);
    assert.equal(cleared.result.value, "");
    assert.equal((await appearance()).saved[field], "");
    const readHeads = async () => parseEs3(await readFile(join(modelDir, "NPC_900301.txt"), "utf8")).Data.value.HeadIcons;
    assert.deepEqual(await readHeads(), [expression]);
    assert.equal((await apply("", "head-a", scope)).result.status, "saved");
    assert.equal((await readHeads())[1].IconResference.Key, "head-a");
    assert.deepEqual(await readFile(shared), saved);
    assert.equal(await readFile(registry, "utf8"), JSON.stringify(content));
  });

  await t.test("clearing another shared appearance keeps the old document static and preserves the first model", async () => {
    field = "npc.900302.model";
    const second = { ...model, ModelName: "Second", HeadIcons: [{ Type: 0, IconResference: { ReferenceType: 1001, Key: "head-b" } }, expression] };
    const secondRecord = JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp", value: second } });
    await writeFile(join(modelDir, "second.txt"), secondRecord);
    await writeFile(join(config, "Game/Charator/900303.txt"), JSON.stringify({ Data: { __type: "MOD.CharacterData,Assembly-CSharp",
      value: { ...original.Data.value, CharacterId: 900303, RoleModeName: "Second" } } }));
    const switched = await apply("NPC_900302", "Second");
    assert.equal(switched.result.status, "saved", switched.result.message);
    assert.deepEqual(switched.saved, { [field]: "Second", "npc.900301.model": "NPC_900301" });
    field = "roleModel.Second.portrait";
    await writeFile(sibling, "<body>updated role</body>");
    const next = await apply("head-b", "", { characterId: 900302, roleRevision: "61dcabbeb981a913" });
    assert.equal(next.result.status, "saved", next.result.message);
    assert.deepEqual(next.saved, { [field]: "" });
    assert.equal(next.result.stale, true);
    assert.deepEqual((await appearance()).saved, { [field]: "" });
    assert.deepEqual((await appearance()).staleFields, [field]);
    assert.equal(parseEs3(await readFile(other, "utf8")).Data.value.RoleModeName, "NPC_900302_2");
    assert.deepEqual(parseEs3(await readFile(join(modelDir, "NPC_900302_2.txt"), "utf8")).Data.value.HeadIcons, [expression]);
    assert.equal(await readFile(join(modelDir, "second.txt"), "utf8"), secondRecord);
    field = "npc.900302.model";
    assert.equal((await apply("NPC_900302_2", "NPC_900302")).result.status, "saved");
  });

  await t.test("regenerating the page includes all private appearances belonging to this NPC", async () => {
    const { roleModelPage } = await import("../tools/role-model-page.mjs");
    for (const ModelName of ["NPC_900302_3", "NPC_900302_10", "NPC_9003020_3", "NPC_900302_other"]) {
      await writeFile(join(modelDir, ModelName + ".txt"), JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp", value: { ...model, ModelName } } }));
    }
    const { card, html } = await roleModelPage(other, undefined);
    assert.match(card, /value="NPC_900302_3"/);
    assert.match(card, /value="NPC_900302_10"/);
    assert.match(html, /roleModel\.NPC_900302\.portrait/);
    assert.doesNotMatch(html, /roleModel\.NPC_900302_10\.portrait/);
    assert.doesNotMatch(card, /NPC_9003020_3|NPC_900302_other/);
  });
});

test("the local page command commits validated NPC text and receipts without rewriting the rest of the page", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-field-command-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Old Tailor Shop";
  const pagePath = modDir + "/.preview/Old Tailor Shop.modpage.html";
  const parent = join(cwd, modDir);
  const path = relative => join(parent, "Project_Depersonal/Assets/Resources/Config", relative);
  const character = path("Game/Charator/900301.txt");
  const room = path("GameModules/OldTailorShop/Room/TailorShop.txt");
  const page = join(cwd, pagePath);
  const file = new URL("../reference/old_tailor_shop/Project_Depersonal/", import.meta.url);
  await cp(file, join(parent, "Project_Depersonal"), { recursive: true });
  await mkdir(join(parent, ".preview"));
  const original = (await readFile(character, "utf8")).replace('"EditorSheetKey": null', '"EditorSheetKey": null, "UnknownData": {9223372036854775807: {"x": NaN, "id": 9223372036854775806}}');
  await writeFile(character, original);
  const originalRoom = await readFile(room);
  const htmlStart = '<!doctype html>\r\n<title>旧裁缝铺</title>\r\n<script type="application/json" id="pi-field-edits">';
  const htmlEnd = '</script>\r\n<footer>保持原样</footer>\r\n';
  const save = data => writeFile(page, htmlStart + JSON.stringify(data).replaceAll("<", "\\u003c") + htmlEnd);
  const parse = async () => {
    const source = await readFile(page, "utf8");
    assert.ok(source.startsWith(htmlStart) && source.endsWith(htmlEnd));
    return JSON.parse(source.slice(htmlStart.length, -htmlEnd.length));
  };
  const data = parseEs3(original).Data.value;
  const name = { field: "npc.900301.name", expectedValue: data.CharacterName.InputText, newValue: '周“师傅”</script>' };
  const description = { field: "npc.900301.description", expectedValue: data.CharacterDes.InputText, newValue: "" };
  const { default: register } = await import("../.pi/extensions/dp-apply-fields.ts");
  hooks.deregister();
  let handler;
  register({ registerCommand(id, spec) {
    assert.equal(id, "dp-apply-fields");
    handler = spec.handler;
  } });
  const binding = { type: "custom", customType: "mod", data: { modPath: modDir } };
  const run = (id, entries = [binding], path = pagePath) => handler(path + " " + id, {
    cwd, sessionManager: { getEntries: () => entries },
  });

  const request = { id: "first", changes: [name, description] };
  const pending = { version: 1, request };
  await save(pending);
  await assert.rejects(run("first", []), /MOD_DIRECTORY_REQUIRED/);
  await assert.rejects(run("first", [binding], modDir + "/.preview/../Old Tailor Shop.modpage.html"), /PAGE/);
  await assert.rejects(run("wrong-id"), /REQUEST/);
  assert.deepEqual(await parse(), pending);
  assert.equal(await readFile(character, "utf8"), original);

  await run(request.id);
  const saved = await parse();
  assert.equal(saved.request, undefined);
  assert.equal(saved.result.status, "saved");
  assert.equal(saved.result.id, request.id);
  assert.equal(saved.result.overrides[0].value, name.expectedValue);
  assert.deepEqual(saved.saved, { [name.field]: name.newValue, [description.field]: "" });
  const patched = [name, description].reduce((text, change) => text.replace(quoteEs3String(change.expectedValue), quoteEs3String(change.newValue)), original);
  assert.equal(await readFile(character, "utf8"), patched);
  assert.deepEqual(await readFile(room), originalRoom);
  assert.equal((await readFile(page, "utf8")).match(/<\/script>/g).length, 1);
  const workbook = path("GameModules/Localization_NPC_900301.xlsx");
  const key = text => createHash("md5").update(Buffer.from(text, "utf8").toString("base64")).digest("hex");
  assert.deepEqual(await readEndingWorkbook(workbook), [["Key", "Chinese"], [key(name.newValue), name.newValue]]);
  const firstReceipt = await readFile(page);
  await run(request.id);
  assert.deepEqual(await readFile(page), firstReceipt);

  const stale = { id: "stale", changes: [name] };
  await save({ version: 1, saved: saved.saved, request: stale });
  await run(stale.id);
  const rejected = await parse();
  assert.deepEqual(rejected.saved, saved.saved);
  assert.equal(rejected.request, undefined);
  assert.equal(rejected.result.status, "error");
  assert.match(rejected.result.message, /NPC_FIELD_CONFLICT/);
  await run(stale.id);
  assert.deepEqual(await parse(), rejected);
  assert.equal(await readFile(character, "utf8"), patched);

  const request2 = { id: "invalid-project", changes: [{ ...description, expectedValue: "", newValue: " \t " }] };
  await save({ version: 1, saved: saved.saved, request: request2 });
  const validItem = path("Game/Item/906001.txt");
  const itemBytes = await readFile(validItem);
  await writeFile(validItem, '{"Data":{"value":{"broken": "quote"text"}}}');
  await run(request2.id);
  const invalid = await parse();
  assert.equal(invalid.request, undefined);
  assert.equal(invalid.result.status, "saved");
  assert.deepEqual(await readFile(validItem,"utf8"), '{"Data":{"value":{"broken": "quote"text"}}}');

  await writeFile(validItem, itemBytes);
  const opaque = path("Game/Charator/900302.txt");
  await writeFile(opaque, "unrecognized ES3 test bytes");
  await save({ version: 1, saved: saved.saved, request: { id: "partial", changes: [{...description, expectedValue:" \t ",newValue:""}] } });
  await run("partial");
  const partial = await parse();
  assert.equal(partial.result.status, "saved");
  assert.equal(partial.result.id, "partial");
  assert.equal(partial.request, undefined);
  assert.equal(await readFile(character, "utf8"), patched);
  assert.equal(await readFile(opaque,"utf8"), "unrecognized ES3 test bytes");
  await rm(opaque);

  await save({ version: 1, saved: saved.saved, request: { ...request2, id: "retry" } });
  await run("retry");
  assert.equal((await parse()).result.status, "saved");
  assert.equal((await readEndingWorkbook(workbook)).at(-1)[1], " \t ");

  const anotherPath = modDir + "/.preview/Another.modpage.html";
  const concurrentName = { ...name, expectedValue: name.newValue, newValue: "周裁缝" };
  const concurrentDescription = { ...description, expectedValue: " \t ", newValue: "店主" };
  await save({ version: 1, request: { id: "parallel-name", changes: [concurrentName] } });
  const otherSource = htmlStart + JSON.stringify({ version: 1, request: { id: "parallel-desc", changes: [concurrentDescription] } }) + htmlEnd;
  await writeFile(join(cwd, anotherPath), otherSource);
  await Promise.all([run("parallel-name"), run("parallel-desc", [binding], anotherPath)]);
  const final = parseEs3(await readFile(character, "utf8")).Data.value;
  assert.equal(final.CharacterName.InputText, concurrentName.newValue);
  assert.equal(final.CharacterDes.InputText, concurrentDescription.newValue);
  assert.equal((await parse()).result.status, "saved");
  assert.match(await readFile(join(cwd, anotherPath), "utf8"), /"status":"saved"/);
});

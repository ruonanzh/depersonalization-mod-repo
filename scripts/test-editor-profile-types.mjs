import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import test from "node:test";

const hooks = registerHooks({
  resolve(specifier, context, next) {
    if (context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.(?:ts|cjs)$/.test(specifier))
      return next(specifier + ".ts", context);
    return next(specifier, context);
  },
});
const { planProfileFields } = await import("../.pi/lib/apply-profile-fields.ts");
const { planPartnerUnlocks } = await import("../.pi/lib/apply-partner-unlocks.ts");
const { planInvestigatorFields } = await import("../.pi/lib/apply-investigator-fields.ts");
const { applyWrites } = await import("../.pi/lib/copy-room.ts");
hooks.deregister();

async function fixture(t) {
  const parent = await mkdtemp(join(tmpdir(), "dp-profile-types-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const paths = new Set();
  async function put(relative, record) {
    const path = "Assets/Resources/Config/" + relative;
    paths.add(path);
    const file = join(parent, "Project_Depersonal", path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify(record));
    return async () => JSON.parse(await readFile(file, "utf8"));
  }
  return { parent, paths, put };
}
const rename = field => ({ field, expectedValue: "Old", newValue: "New" });

test("mixed NPC saves preserve both assemblies and detect room overrides", async t => {
  const { parent, paths, put } = await fixture(t);
  const records = [];
  for (const [id, assembly] of [[1, "Assembly-CSharp"], [2, "Project.Scripts.Runtime"]]) {
    const value = { __type: "MOD.CharacterData," + assembly, CharacterId: id, CharacterName: { InputText: "Old" } };
    const read = await put("Game/Charator/" + id + ".txt", { Data: { value } });
    records.push({ read, value });
  }
  const room = { __type: "MOD_Data_Npc,Project.Scripts.Runtime", RoleConfigId: 1, Localization_OverrideName: { InputText: "Alias" } };
  const readRoom = await put("GameModules/A/Room/B.txt", room);
  const unfinished = "GameModules/A/Room/Unfinished.txt";
  await put(unfinished, {});
  const path = join(parent, "Project_Depersonal/Assets/Resources/Config", unfinished);
  await writeFile(path, "{");
  const plan = await planProfileFields(parent, paths, [rename("npc.1.name"), rename("npc.2.name")], "npc");
  assert.deepEqual(plan.overrides.map(o => o.value), ["Alias"]);
  assert.equal(await readFile(path, "utf8"), "{");
  await applyWrites(plan.writes);
  for (const { read, value } of records)
    assert.deepEqual((await read()).Data.value, { ...value, CharacterName: { InputText: "New" } });
  assert.deepEqual(await readRoom(), room);
});

test("runtime partner name and unlock edits retain the original type", async t => {
  const { parent, paths, put } = await fixture(t);
  const value = { __type: "PartnerData,Project.Scripts.Runtime", PartnerId: 3, CharacterName: { InputText: "Old" }, DefaultUnLock: false };
  const read = await put("Game/PartnerData/3.txt", { Data: { value } });
  await applyWrites((await planProfileFields(parent, paths, [rename("partner.3.name")], "partner")).writes);
  const unlock = { field: "partner.3.defaultUnlock", expectedValue: "false", newValue: "true" };
  await applyWrites((await planPartnerUnlocks(parent, paths, [unlock])).writes);
  assert.deepEqual((await read()).Data.value, { ...value, CharacterName: { InputText: "New" }, DefaultUnLock: true });
});

test("edit a partner ending in an existing Chinese room without a pinyin table", async t => {
  const { parent, paths, put } = await fixture(t);
  await put("Game/PartnerData/3.txt", { Data: { value: {
    __type: "PartnerData,Project.Scripts.Runtime", PartnerId: 3, DefaultUnLock: false, EndingKeys: []
  } } });
  await put("GameModules/Port/ModuleForm.txt", {
    Module: { value: { ModuleKey: "Port", Stages: [{ Rooms: [{ DataKey: "医生", ModuleKey: "Port" }] }] } },
    ModuleRecord: { value: { EndingConfig: [{ Key: "done" }] } }
  });
  const room = await put("GameModules/Port/Room/YISHENG.txt", {
    Room: { value: { RoomKey: "医生" } },
    Design: { value: { Opts: [{ __type: "GamePlayEvent.ModuleClearOption,Project.Scripts.Runtime", EndingKey: "done", Opts: [] }] } }
  });
  const change = { field: "partner.3.endings", expectedValue: "[]", newValue: JSON.stringify([["Port", "done"]]) };
  await applyWrites((await planPartnerUnlocks(parent, paths, [change])).writes);
  assert.deepEqual((await room()).Design.value.Opts[0].Opts[0].Ids, [3]);
});

test("investigator edits accept runtime tags and reject unverified identities", async t => {
  const { parent, paths, put } = await fixture(t);
  const file = "Game/CharacterCreation/4.txt";
  const value = { __type: "CharacterCreationData,Project.Scripts.Runtime", Index: 4, Name: "Old" };
  const read = await put(file, { Data: { value } });
  const plan = () => planInvestigatorFields(parent, paths, [rename("investigator.4.name")]);
  await applyWrites((await plan()).writes);
  assert.deepEqual((await read()).Data.value, { ...value, Name: "New" });
  for (const invalid of [{ __type: "CharacterCreationData,Other" }, { __type: "Other,Assembly-CSharp" }, { Index: 5 }]) {
    const before = { Data: { value: { ...value, ...invalid } } };
    await put(file, before);
    await assert.rejects(plan(), /INVALID_INVESTIGATOR_RECORD/);
    assert.deepEqual(await read(), before);
  }
});

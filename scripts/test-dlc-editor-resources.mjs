import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

const hooks = registerHooks({ resolve(s, c, next) {
  return next(c.parentURL?.includes("/.pi/") && s.startsWith(".") && !s.endsWith(".ts") ? s + ".ts" : s, c);
} });
const { planItemFields, resolveItemIcon } = await import("../.pi/lib/apply-item-fields.ts");
const { planMagicFields } = await import("../.pi/lib/apply-magic-fields.ts");
const { resolveModuleCover } = await import("../.pi/lib/apply-module-fields.ts");
const { planInvestigatorFields } = await import("../.pi/lib/apply-investigator-fields.ts");
const { planProfileFields } = await import("../.pi/lib/apply-profile-fields.ts");
hooks.deregister();

const config = "Assets/Resources/Config";
const location = "Project_Depersonal/" + config;
const dlc = "DLCUGCProject/Island/" + location;
const bundled = "ExtraUGCProject/3149119351/" + location;
const ref = ReferenceType => ({ ReferenceType, Key: "before" });
const edit = field => ({ field, expectedValue: "before", newValue: "new" });

function fixture(t) {
  const parent = mkdtempSync(join(tmpdir(), "dp-editor-source-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const game = join(parent, "StreamingAssets"), project = join(parent, "Project_Depersonal");
  const paths = new Set();
  function write(path, data) {
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(data));
  }
  function record(table, value, root) {
    const file = "Game/" + table + "/1.txt";
    if (!root) paths.add(config + "/" + file);
    write(join(root ?? join(project, config), file), { Data: { value } });
  }
  function registry(root, ...types) {
    const row = { Key: "new", Path: "Resources/Texture/new", Ext: ".png" };
    const ResourceMap = Object.fromEntries(types.map(type => [type, [row]]));
    write(join(root, "InternalConfigure.txt"), { ResourceReferenceConfigure: { value: { ResourceMap } } });
  }
  return { parent, game, project, paths, record, registry };
}

test("DLC registrations override base, local installs are ignored and broken project PNG still blocks", async t => {
  const { project, game, registry } = fixture(t);
  const icon = () => resolveItemIcon(project, 1004, "new", game);
  registry(join(game, "ExtraUGCProject/Player", location), 1004);
  assert.equal(await icon(), undefined);
  registry(game, 1004);
  registry(join(game, bundled), 1004);
  assert.equal((await icon()).sourceType, "base_game");
  registry(join(game, dlc), 1004, 1009);
  assert.deepEqual(await icon(), { source: "game", previewFile: null, sourceType: "dlc", sourcePath: dlc + "/InternalConfigure.txt" });
  assert.equal((await resolveModuleCover(project, 1009, "new", game)).sourceType, "dlc");
  registry(join(project, config), 1004);
  assert.equal(await icon(), undefined);
});

test("item planner accepts DLC icon and rejects mismatched registration type", async t => {
  const { game, registry } = fixture(t);
  const plan = () => planItemFields(join(import.meta.dirname, "../reference/old_tailor_shop"),
    new Set([config + "/Game/Item/906001.txt"]), [{ ...edit("item.906001.icon"), expectedValue: "icon_item_xiongzhen" }], game);
  registry(join(game, dlc), 1004);
  assert.equal((await plan()).writes.length, 1);
  registry(join(game, dlc), 1008);
  await assert.rejects(plan, /ITEM_ICON_NOT_FOUND.*Use find_game_asset/);
});

test("magic, investigator and partner changes resolve installed resources without PNG files", async t => {
  const { game, parent, registry, record, paths } = fixture(t);
  registry(join(game, dlc), 1001, 1008);
  record("Magic", { __type: "MOD.MagicData,Project.Scripts.Runtime", Id: 1, SpritePathReference: ref(1008) });
  record("PartnerData", { __type: "PartnerData,Assembly-CSharp", PartnerId: 1, HeadCoverIcon: ref(1001) });
  record("CharacterCreation", { __type: "CharacterCreationData,Assembly-CSharp", Index: 1, HeadIconReferenece: ref(1001), RoleModelName: "before" });
  record("RoleModel", { ModelName: "new" }, join(game, dlc));
  assert.equal((await planMagicFields(parent, paths, [edit("magic.1.icon")], game)).writes.length, 1);
  assert.equal((await planInvestigatorFields(parent, paths, [edit("investigator.1.portrait"), edit("investigator.1.model")], game)).writes.length, 1);
  assert.equal((await planProfileFields(parent, paths, [edit("partner.1.portrait")], "partner", game)).writes.length, 1);
});

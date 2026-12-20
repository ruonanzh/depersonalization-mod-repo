import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { saveOnPage } from "./field-page-test-helper.mjs";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { projectTree, validateProject } = await import("../.pi/lib/native-project.ts");
hooks.deregister();

const mod = "your_mods/shop";
const page = mod + "/.preview/title.modpage.html";
const entries = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
const title = { field: "module/OldTailorShop/name", expectedValue: "旧裁缝铺", newValue: "新的铺子" };
const name = { field: "item.906001.name", expectedValue: "银顶针", newValue: "旧顶针" };
const icon = "icon_item_xiongzhen";

function fixture(t, fault) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-save-delta-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const parent = join(cwd, mod);
  const root = join(parent, "Project_Depersonal");
  cpSync(resolve(import.meta.dirname, "../reference/old_tailor_shop/Project_Depersonal"), root, { recursive: true });
  mkdirSync(join(parent, ".preview"));
  writeFileSync(join(cwd, page), "<body></body>");
  const resources = join(root, "Assets/Resources");
  const config = join(resources, "Config");
  const module = join(config, "GameModules/OldTailorShop");
  const form = join(module, "ModuleForm.txt");
  const room = join(module, "Room/TailorShop.txt");
  const item = join(config, "Game/Item/906001.txt");
  const registry = join(config, "InternalConfigure.txt");
  function change(file, before, after) {
    const raw = readFileSync(file, "utf8");
    assert.ok(raw.includes(before), before);
    writeFileSync(file, raw.replace(before, after));
  }
  switch (fault) {
    case "missing room":
    case "foreign room":
    case "wrong folder": {
      const doc = JSON.parse(readFileSync(form, "utf8"));
      const data = doc.Module.value;
      const entry = data.Stages[0].Rooms[0];
      if (fault === "missing room") entry.DataKey = "NoRoom";
      if (fault === "foreign room") entry.ModuleKey = "Outside";
      if (fault === "wrong folder") data.ModuleKey = entry.ModuleKey = "Wrong";
      writeFileSync(form, JSON.stringify(doc));
      break;
    }
    case "unknown ending": change(room, '"EndingKey": ""', '"EndingKey": "NotFound"'); break;
    case "unknown NPC": change(room, '"RoleConfigId": 900301', '"RoleConfigId": 988880'); break;
    case "missing PNG":
    case "escaping PNG": {
      const doc = JSON.parse(readFileSync(registry, "utf8"));
      const path = fault === "missing PNG" ? "Resources/Texture/Item/broken" : "../outside";
      doc.ResourceReferenceConfigure.value.ItemIconResUnitDaras = [{ Key: icon, Path: path, Ext: ".png" }];
      writeFileSync(registry, JSON.stringify(doc));
      break;
    }
    case "unregistered PNG":
      mkdirSync(join(resources, "Texture/Item"), { recursive: true });
      copyFileSync(join(resources, "Texture/SceneTexture/OTS_SewingBasket.png"), join(resources, "Texture/Item", icon + ".png"));
      break;
  }
  async function findings() {
    const gaps = [];
    const { errors, partial } = await validateProject(parent, await projectTree(parent), undefined, undefined, undefined, undefined, gaps);
    return { errors, partial, gaps };
  }
  return { form, item, findings, save: changes => saveOnPage(applyFieldPage, cwd, entries, page, "edit", changes) };
}

for (const [fault, edit, pattern, partial = false] of [
  ["missing room", title, /room reference "NoRoom" has no matching room/],
  ["foreign room", title, /could not verify room reference/, true],
  ["wrong folder", title, /does not match its directory name/],
  ["unknown ending", title, /EndingKey "NotFound" is missing/],
  ["missing PNG", name, /has no PNG file/],
  ["unregistered PNG", name, /is not registered for item icon/],
  ["escaping PNG", name, /leaves the project/, true],
  ["missing PNG", title, /has no PNG file/],
  ["unknown NPC", title, /could not verify character config 988880/, true],
]) {
  test(edit.field + " saves with unchanged " + fault, async t => {
    const { form, item, findings, save } = fixture(t, fault);
    const before = await findings();
    assert.equal(before.partial, partial);
    assert.match((partial ? before.gaps : before.errors).join("\n"), pattern);
    const { result } = await save([edit]);
    assert.equal(result.status, "saved", result.message);
    const record = JSON.parse(readFileSync(edit === title ? form : item, "utf8"));
    const slot = edit === title ? record.Module.value.IntroduceConfig.Localization_Name : record.Data.value.ItemName;
    assert.equal(slot.InputText, edit.newValue);
    assert.deepEqual(await findings(), before);
  });
}

test("preexisting icon errors do not bypass business validation of a replacement", async t => {
  const { item, save } = fixture(t, "missing PNG");
  const original = readFileSync(item);
  const { result } = await save([name, { field: "item.906001.icon", expectedValue: icon, newValue: "missing-icon" }]);
  assert.equal(result.status, "error");
  assert.match(result.message, /ITEM_ICON_NOT_FOUND/);
  assert.deepEqual(readFileSync(item), original);
});

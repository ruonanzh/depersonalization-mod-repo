import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readEndingWorkbook } from "../.pi/lib/ending-xlsx.ts";
import { parseEs3, quoteEs3String } from "../.pi/lib/es3.ts";

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts"))
      return nextResolve(specifier + ".ts", context);
    return nextResolve(specifier, context);
  },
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
  assert.deepEqual(rejected.request, stale);
  assert.equal(rejected.result.status, "error");
  assert.match(rejected.result.message, /NPC_FIELD_CONFLICT/);
  assert.equal(await readFile(character, "utf8"), patched);

  const request2 = { id: "invalid-project", changes: [{ ...description, expectedValue: "", newValue: " \t " }] };
  await save({ version: 1, saved: saved.saved, request: request2 });
  const workbookBytes = await readFile(workbook);
  const validItem = path("Game/Item/906001.txt");
  const itemBytes = await readFile(validItem);
  await writeFile(validItem, '{"Data":{"value":{"broken": "quote"text"}}}');
  await run(request2.id);
  const invalid = await parse();
  assert.deepEqual(invalid.request, request2);
  assert.equal(invalid.result.status, "error");
  assert.match(invalid.result.message, /VALIDATION_FAILED/);
  assert.equal(await readFile(character, "utf8"), patched);
  assert.deepEqual(await readFile(workbook), workbookBytes);

  await writeFile(validItem, itemBytes);
  const opaque = path("Game/Charator/900302.txt");
  await writeFile(opaque, "unrecognized ES3 test bytes");
  await save({ version: 1, saved: saved.saved, request: { ...request2, id: "partial" } });
  await run("partial");
  const partial = await parse();
  assert.equal(partial.result.status, "error");
  assert.match(partial.result.message, /VALIDATION_FAILED.*partial/is);
  assert.equal(partial.request.id, "partial");
  assert.equal(await readFile(character, "utf8"), patched);
  assert.deepEqual(await readFile(workbook), workbookBytes);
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

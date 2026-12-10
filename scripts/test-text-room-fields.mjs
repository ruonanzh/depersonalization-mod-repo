import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { registerHooks } from "node:module";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { visitRecords } = await import("../.pi/lib/native-references.ts");
const { planTextRoomFields, textRoomFields } = await import("../.pi/lib/apply-text-room-fields.ts");
const { profileLocalizationWorkbook } = await import("../.pi/lib/profile-localization-workbook.ts");
hooks.deregister();

const config = "Assets/Resources/Config";
const room = `${config}/GameModules/LostAndFound/Room/LostAndFoundOffice.txt`;
const mod = "your_mods/Text room";
const roomHtml = "room-lost.modpage.html";
const entry = `${mod}/.preview/overview.modpage.html`;
const button = "textroom/LostAndFound/LostAndFoundOffice/Design.value.children[0].children[3].components[1].EventData.Tags.Tags[0].Config.Localization_ButtonName";
const root = resolve(import.meta.dirname, "../reference/lost_and_found/Project_Depersonal");

async function put(dir, file, contents) {
  const full = join(dir, file);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, contents);
}
const block = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);

test("save a bound text-room button from its sibling page and round-trip localization", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-text-room-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  if (!["win32", "darwin"].includes(process.platform)) return t.skip("Desktop game path fixture");
  const parent = join(cwd, mod, "Project_Depersonal");
  for (const path of [room, `${config}/GameModules/LostAndFound/ModuleForm.txt`, `${config}/Game/Charator/888101.txt`, `${config}/Game/Item/888201.txt`])
    await put(parent, path, await readFile(join(root, path)));
  const game = join(cwd, "fixture-game");
  const mac = process.platform === "darwin";
  const data = mac ? "Depersonalization.app/Contents/Resources/Data" : "Depersonalization-Release_Data";
  await put(game, mac ? "Depersonalization.app/Contents/Info.plist" : "Depersonalization-Release.exe", "fixture");
  await put(game, `${data}/Managed/Assembly-CSharp.dll`, "fixture");
  await mkdir(join(game, data, "StreamingAssets", "Game"), { recursive: true });
  await mkdir(join(game, data, "StreamingAssets", "GameModules"), { recursive: true });
  await put(cwd, "mod-repo.json", await readFile(new URL("../mod-repo.json", import.meta.url)));
  await put(cwd, ".gamer-agent.local.json", JSON.stringify({ gameDir: game }));
  const sibling = `${mod}/.preview/${roomHtml}`;
  const raw = await readFile(join(parent, room), "utf8");
  const from = "翻找失物架";
  const to = "  再看一眼 <铜壳怀表> & 线索  ";
  const request = { id: "save-text", sourcePage: roomHtml, changes: [{ field: button, expectedValue: from, newValue: to }] };
  const entries = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  await put(cwd, sibling, '<body><a href="overview.modpage.html">返回</a><p>保留房间布局</p></body>');
  await put(cwd, entry, `<body><a href="${roomHtml}">房间</a><script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request }).replaceAll("<", "\\u003c")}</script></body>`);
  await applyFieldPage(cwd, entries, `${entry} ${request.id}`);
  const overview = block(await readFile(join(cwd, entry), "utf8"));
  assert.equal(overview.result.status, "saved", overview.result.message);
  const roomReceipt = block(await readFile(join(cwd, sibling), "utf8"));
  assert.equal(roomReceipt.saved[button], to);
  const before = parseEs3(raw);
  const after = parseEs3(await readFile(join(parent, room), "utf8"));
  const slot = after.Design.value.children[0].children[3].components[1].EventData.Tags.Tags[0].Config.Localization_ButtonName;
  const original = before.Design.value.children[0].children[3].components[1].EventData.Tags.Tags[0].Config.Localization_ButtonName;
  assert.equal(slot.InputText, to);
  assert.notEqual(slot.TarKey, "");
  const workbook = await readEndingWorkbook(join(parent, config, "GameModules/Localization_TextRoom_LostAndFound.xlsx"));
  assert.deepEqual(workbook, [["Key", "Chinese"], [slot.TarKey, to]]);
  Object.assign(original, slot);
  assert.deepEqual(after, before);
});

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
test("Reversal Summon hotel and underground range keep doors and check results when editing text", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-text-room-workshop-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const modRoot = join(parent, "Project_Depersonal");
  const directory = "GameModules/NIZHUAISHAOHUAN";
  const hotel = "AGEERJIUDIAN";
  const range = "DEXIABACHANG";
  const source = new Map();
  const original = new Map();
  const changes = [];
  const paths = new Set();
  const exactSlots = new Map();
  for (const [name, expectedKey, samples] of [
    [hotel, "阿戈尔酒店", [["button", "前往空轨站", "去空轨站"], ["narration", "这本书是《老人与海》", "你把《老人与海》合上。"]]],
    [range, "地下靶场", [["button", "练习射击", "检查新靶标"], ["dialogue", "诺，这就是新型外骨骼了", "  这是外骨骼。\n来看看。  "],
      ["narration", "她充满热情的眼睛看着你", "她抬起头。"], ["narration", "尝试和靶子较劲中", "射击练习结束。"]]],
  ]) {
    const origin = join(workshop, directory, "Room", `${name}.txt`);
    const path = `${config}/${directory}/Room/${name}.txt`;
    const buf = await readFile(origin);
    source.set(path, { origin, buf });
    await put(modRoot, path, buf);
    paths.add(path);
    const data = parseEs3(buf.toString());
    assert.equal(data.Room.value.RoomKey, expectedKey);
    original.set(name, data);
    const fields = textRoomFields(data, "NIZHUAISHAOHUAN", name);
    for (const [kind, sample, newValue] of samples) {
      const entries = [...fields].filter(([, value]) => value.kind === kind && value.text.startsWith(sample));
      assert.equal(entries.length, 1, sample);
      const [field, value] = entries[0];
      exactSlots.set(field, value.slot);
      changes.push({ field, expectedValue: value.text, newValue });
    }
    if (name === hotel) {
      const board = [...fields].filter(([, value]) => value.text === "看看会议板");
      assert.equal(board.length, 2, "equal labels belong to different conditional buttons");
      let secondBoard;
      visitRecords(data, "", (row, location) => {
        if (row.Localization_ButtonName?.InputText === "看看会议板" && row.TagChecks?.length === 2)
          secondBoard = location.slice(1) + ".Localization_ButtonName";
      });
      const [field, value] = board.find(([, slot]) => slot.location === secondBoard);
      exactSlots.set(field, value.slot);
      changes.push({ field, expectedValue: value.text, newValue: "再看看会议板" });
    }
  }
  const triggers = new Map();
  const checks = [];
  const generated = [];
  for (const [key, data] of original) visitRecords(data, "", (row, location) => {
    if (row.__type === "MOD_Data_Door,Assembly-CSharp" && ["回到驻地", "前往地下靶场"].includes(row.SelfKey))
      triggers.set(key, [row.SelfKey, row.TargetKey]);
    if (row.__type === "GamePlayEvent.DiceCheckOption,Assembly-CSharp") checks.push(row.ConfigResultFuncs);
    if (location.includes(".OptLines[") && row.__type === "GamePlayEvent.ShowNarratorOption,Assembly-CSharp" && row.Localization_Des?.InputText)
      generated.push({ field: `textroom/NIZHUAISHAOHUAN/${key}/${location.slice(1)}.Localization_Des`, expectedValue: row.Localization_Des.InputText, newValue: "不应直接写入" });
  });
  assert.deepEqual(triggers.get(hotel), ["前往地下靶场", "回到驻地"]);
  assert.deepEqual(triggers.get(range), ["回到驻地", "前往地下靶场"]);
  assert.ok(checks.some(branches => branches.SuccessOpts.length > 0 && branches.FailOpts.length > 0));
  assert.ok(generated.length > 0);
  await assert.rejects(() => planTextRoomFields(parent, paths, [generated[0]]), /TEXT_ROOM_FIELD_NOT_FOUND/);
  await assert.rejects(() => planTextRoomFields(parent, paths, [{ ...changes[0], expectedValue: "stale" }]), /TEXT_ROOM_FIELD_CONFLICT/);

  const oldText = exactSlots.get(changes[0].field);
  const oldWorkbook = `${config}/GameModules/TestOrigin.xlsx`;
  await put(modRoot, oldWorkbook, profileLocalizationWorkbook([["Key", "Chinese", "English"],
    [oldText.TarKey, oldText.InputText, "Head to the station"]]));
  paths.add(oldWorkbook);
  const result = await planTextRoomFields(parent, paths, changes);
  assert.equal(result.writes.length, 3);
  const oldTranslation = await readEndingWorkbook(join(modRoot, oldWorkbook));
  assert.deepEqual(oldTranslation[1], [oldText.TarKey, oldText.InputText, "Head to the station"]);
  for (const [name, data] of original) {
    const candidate = result.writes.find(item => item.file.endsWith(`${name}.txt`));
    const decoded = parseEs3(candidate.bytes.toString());
    const fields = textRoomFields(decoded, "NIZHUAISHAOHUAN", name);
    for (const { field, newValue } of changes.filter(change => change.field.includes(`/${name}/`))) {
      assert.equal(fields.get(field).text, newValue);
      assert.notEqual(fields.get(field).slot.TarKey, exactSlots.get(field).TarKey);
      Object.assign(exactSlots.get(field), fields.get(field).slot);
    }
    assert.deepEqual(decoded, data, "paired doors, checks, speakers, and all other actions are byte-equivalent in value");
  }
  const [{ file: workbook, rows }] = result.workbookChecks;
  assert.deepEqual(rows[0], ["Key", "Chinese", "English"]);
  assert.deepEqual(rows[1], [exactSlots.get(changes[0].field).TarKey, changes[0].newValue, "Head to the station"]);
  const workbookDraft = result.writes.find(item => item.file === join(modRoot, workbook));
  await put(modRoot, workbook, workbookDraft.bytes);
  assert.deepEqual(await readEndingWorkbook(join(modRoot, workbook)), rows);
  for (const [path, { buf, origin }] of source) {
    assert.deepEqual(await readFile(origin), buf);
    assert.deepEqual(await readFile(join(modRoot, path)), buf);
  }
});

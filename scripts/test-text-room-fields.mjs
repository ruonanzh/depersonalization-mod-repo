import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import test from "node:test";
import { saveOnPage } from "./field-page-test-helper.mjs";
import { registerHooks } from "node:module";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage, fieldBlockers } = await import("../.pi/lib/dp-field-page.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { es3Document } = await import("../.pi/lib/es3-document.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { inputTextKey } = await import("../.pi/lib/ending-localization.ts");
const { visitRecords } = await import("../.pi/lib/native-references.ts");
const { planTextRoomFields, textRoomFields } = await import("../.pi/lib/apply-text-room-fields.ts");
const { loadTextParserConfig } = await import("../.pi/lib/native-text-parser.ts");
const { profileLocalizationWorkbook } = await import("../.pi/lib/profile-localization-workbook.ts");
const { validateProject, projectTree } = await import("../.pi/lib/native-project.ts");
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

test("finish a legacy room request without mirroring the saved field on the overview", async t => {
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
  assert.deepEqual(overview.saved, {});
  assert.equal(overview.request, undefined);
  assert.equal(overview.result.sourcePage, roomHtml);
  const savedPage = await readFile(join(cwd, sibling), "utf8");
  assert.match(savedPage, /保留房间布局/);
  await applyFieldPage(cwd, entries, `${entry} ${request.id}`);
  assert.equal(await readFile(join(cwd, sibling), "utf8"), savedPage);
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

test("model locations distinguish edits to a component's model from its own dialogue", () => {
  const project = tmpdir();
  const file = "GameModules/Station/Room/Office.txt";
  const field = "Design.value.components[0]";
  const errors = ["opaque diagnostic"];
  const locations = new Map([[errors[0], { code: "NPC_MODEL_MISSING", file, field }]]);
  const component = { RoleConfigId: 738, OverrideModelName: "", ModelRes: { Key: "" }, dialogue: "“你好”" };
  const encode = npc => Buffer.from(JSON.stringify({ Design: { value: { components: [npc] } } }));
  const blockers = (change, prior = errors) => fieldBlockers(prior, errors, project, [{
    file: join(project, file), previous: encode(component), bytes: encode({ ...component, ...change }),
  }], locations);
  assert.deepEqual(blockers({ dialogue: "“再见”" }), []);
  assert.deepEqual(blockers({ dialogue: "“再见”" }, []), errors);
  assert.deepEqual(blockers({ RoleConfigId: 739 }), errors);
  assert.deepEqual(blockers({ OverrideModelName: "missing" }), errors);
  assert.deepEqual(blockers({ ModelRes: { Key: "missing" } }), errors);
  assert.deepEqual(blockers({ Model: { _ES3Ref: "0" } }), errors);
});

test("dialogue saves despite an existing missing NPC model in the same room", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-npc-model-dialogue-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Old Tailor Shop";
  const parent = join(cwd, modDir);
  const project = join(parent, "Project_Depersonal");
  await cp(resolve(import.meta.dirname, "../reference/old_tailor_shop/Project_Depersonal"), project, { recursive: true });
  const room = join(project, config, "GameModules/OldTailorShop/Room/TailorShop.txt");
  for (const file of [room, join(project, config, "Game/Charator/900301.txt")]) {
    await writeFile(file, (await readFile(file, "utf8")).replaceAll("Model_NPC_050", ""));
  }
  const report = async () => validateProject(parent, await projectTree(parent));
  const before = await report();
  assert.equal(before.errors.length, 1);
  assert.match(before.errors[0], /^NPC_MODEL_MISSING:/);
  const fields = textRoomFields(parseEs3(await readFile(room, "utf8")), "OldTailorShop", "TailorShop");
  const [field, slot] = [...fields].find(([, slot]) => slot.kind === "dialogue");
  const page = modDir + "/.preview/room-TailorShop.modpage.html";
  await put(cwd, page, "<body></body>");
  const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
  const saved = await saveOnPage(applyFieldPage, cwd, entries, page, "dialogue", [{
    field, expectedValue: slot.text, newValue: "请再等一等。"
  }]);
  assert.equal(saved.result.status, "saved", saved.result.message);
  assert.equal(textRoomFields(parseEs3(await readFile(room, "utf8")), "OldTailorShop", "TailorShop").get(field).text, "请再等一等。");
  assert.deepEqual((await report()).errors, before.errors);
});

test("an exploration dialogue save separates identical lines and rejects a stale page", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "dp-explore-dialogue-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Old Tailor Shop";
  const parent = join(cwd, modDir, "Project_Depersonal");
  const fixture = resolve(import.meta.dirname, "../reference/old_tailor_shop/Project_Depersonal");
  await cp(fixture, parent, { recursive: true });
  const roomPath = `${config}/GameModules/OldTailorShop/Room/TailorShop.txt`;
  const source = await readFile(join(fixture, roomPath));
  const original = parseEs3(source.toString());
  const fields = textRoomFields(original, "OldTailorShop", "TailorShop");
  const shared = "谢谢你。这屋里剩下的东西，就它还认得我。";
  const [returning, afterReturn] = [...fields].filter(([, slot]) => slot.text === shared);
  assert.equal([...fields.values()].filter(slot => slot.text === shared).length, 2);
  assert.equal(returning[1].kind, "dialogue");
  assert.equal(afterReturn[1].kind, "dialogue");
  assert.match(returning[1].location, /Tags\[1\].*Dialogs\[5\]/);
  assert.match(afterReturn[1].location, /Tags\[2\].*Dialogs\[0\]/);
  assert.equal(returning[1].slot.TarKey, "");
  assert.equal(afterReturn[1].slot.TarKey, "");
  const originalKey = inputTextKey(shared);
  const originalBook = `${config}/GameModules/Localization_Shared.xlsx`;
  const originalBookBytes = profileLocalizationWorkbook([["Key", "Chinese", "English"], [originalKey, shared, "Thank you."]]);
  await put(parent, originalBook, originalBookBytes);

  const page = `${modDir}/.preview/room-TailorShop.modpage.html`;
  await put(cwd, page, '<body><a href="overview.modpage.html">返回</a></body>');
  const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
  const submit = (id, newValue) => saveOnPage(applyFieldPage, cwd, entries, page, id, [{
    field: afterReturn[0], expectedValue: shared, newValue,
  }]);

  const newText = "这枚顶针还认得我。你有空，就回来坐坐。";
  const saved = await submit("after-return", newText);
  assert.equal(saved.result.status, "saved", saved.result.message);
  assert.equal(block(await readFile(join(cwd, page), "utf8")).saved[afterReturn[0]], newText);
  const roomAfter = await readFile(join(parent, roomPath));
  const current = parseEs3(roomAfter.toString());
  const currentFields = textRoomFields(current, "OldTailorShop", "TailorShop");
  const edited = currentFields.get(afterReturn[0]).slot;
  assert.equal(edited.InputText, newText);
  assert.match(edited.TarKey, /^dp_text_room_/);
  assert.notEqual(edited.TarKey, originalKey);
  assert.deepEqual(currentFields.get(returning[0]).slot, returning[1].slot);
  const newBook = `${config}/GameModules/Localization_TextRoom_OldTailorShop.xlsx`;
  assert.deepEqual(await readEndingWorkbook(join(parent, newBook)), [["Key", "Chinese", "English"], [edited.TarKey, newText, "Thank you."]]);
  assert.deepEqual(await readFile(join(parent, originalBook)), originalBookBytes);
  Object.assign(afterReturn[1].slot, edited);
  assert.deepEqual(current, original);

  const newBookBytes = await readFile(join(parent, newBook));
  const rejected = await submit("stale-view", "旧页面的新值");
  assert.equal(rejected.result.status, "error");
  assert.match(rejected.result.message, /TEXT_ROOM_FIELD_CONFLICT/);
  assert.equal(rejected.result.id, "stale-view");
  assert.equal(rejected.request, undefined);
  assert.deepEqual(await readFile(join(parent, roomPath)), roomAfter);
  assert.deepEqual(await readFile(join(parent, newBook)), newBookBytes);
  assert.deepEqual(await readFile(join(parent, originalBook)), originalBookBytes);
  assert.deepEqual(rejected.saved, saved.saved);
});

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const gameAssets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;

test("save Reversal Summon generated room text while keeping Content, List, OptLines and localization in step", {
  skip: (!workshop || !gameAssets) && "Set DP_INVESTIGATOR_REFERENCE and DEPERSONALIZATION_STREAMING_ASSETS.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-generated-room-text-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const module = "NIZHUAISHAOHUAN", room = "YANJIUSUODONGOU";
  const file = `GameModules/${module}/Room/${room}.txt`;
  const projectFile = `${config}/${file}`;
  const source = await readFile(join(workshop, file));
  const parser = await loadTextParserConfig(gameAssets);
  assert.ok(parser);
  await put(project, projectFile, source);
  const paths = new Set([projectFile]);
  const event = (data, stage, child, index) => data.Design.value.children[stage].children[child].components[1].EventData.Tags.Tags[index].Config;
  const coffee = data => event(data, 1, 3, 0).Opts[0];
  const success = data => event(data, 2, 0, 1).Opts[0].ResultData.SuccessOpts[0];
  const corpse = data => event(data, 3, 2, 0).Opts[0];
  const original = parseEs3(source.toString());
  const cases = [
    { option: coffee, index: 0, slot: action => action.Localization_Des, kind: "narration", newValue: "咖啡机沾满黑色粘液。\n你没有碰它。" },
    { option: coffee, index: 1, slot: action => action.Dialogs[0].Data.Localization_DesKey, kind: "dialogue", newValue: "有希小姐，能检查一下这台咖啡机吗？" },
    { option: success, index: 0, slot: action => action.Localization_Des, kind: "narration", newValue: "日志显示保护熔断，备用电源也没能启动。" },
  ];
  const fields = textRoomFields(original, module, room, parser);
  const changes = cases.map(({ option, index, slot, kind, newValue }) => {
    const native = option(original);
    const old = native.List[index].Text;
    const matches = [...fields].filter(([, row]) => row.slot === slot(native.OptLines[index]));
    assert.equal(matches.length, 1, old);
    const [field, row] = matches[0];
    assert.equal(row.kind, kind);
    assert.equal(row.text, old);
    assert.match(field, /\.List\[\d+\]\.Text$/);
    return { field, expectedValue: old, newValue };
  });
  const plan = await planTextRoomFields(parent, paths, changes, parser);
  assert.equal(plan.writes.length, 2);
  const candidate = parseEs3(plan.writes[0].bytes.toString());
  const expected = parseEs3(source.toString());
  const translations = [["Key", "Chinese"]];
  for (const [i, { option, index, slot }] of cases.entries()) {
    const target = option(expected), actual = option(candidate), edit = changes[i];
    const written = slot(actual.OptLines[index]);
    assert.equal(actual.List[index].Text, edit.newValue);
    assert.equal(written.InputText, edit.newValue);
    assert.match(written.TarKey, /^dp_text_room_/);
    target.Content = target.Content.replace(edit.expectedValue, edit.newValue.replaceAll("\n", "\r\n"));
    target.List[index].Text = edit.newValue;
    Object.assign(slot(target.OptLines[index]), written);
    translations.push([written.TarKey, edit.newValue]);
  }
  assert.deepEqual(candidate, expected, "every other source line, action, reward and branch stays intact");
  assert.deepEqual(plan.workbookChecks[0].rows, translations);
  const workbook = plan.workbookChecks[0].file;
  await put(project, workbook, plan.writes[1].bytes);
  assert.deepEqual(await readEndingWorkbook(join(project, workbook)), translations);
  assert.deepEqual(await readFile(join(project, projectFile)), source);
  const [first] = changes;
  await assert.rejects(planTextRoomFields(parent, paths, [{ ...first, newValue: "新旁白\n【主人公获得道具:核电池】" }], parser), /TEXT_ROOM_COMMAND_CHANGED/);
  await assert.rejects(planTextRoomFields(parent, paths, [{ ...first, newValue: "  原生解析会丢失首尾空格  " }], parser), /TEXT_ROOM_COMMAND_CHANGED/);
  await assert.rejects(planTextRoomFields(parent, paths, [first]), /TEXT_ROOM_COMMAND_MISMATCH/);
  const nativeCorpse = corpse(original);
  assert.match(nativeCorpse.Content, /档案室权限卡/);
  assert.match(nativeCorpse.OptLines[0].Localization_Des.InputText, /实验室权限卡/);
  assert(![...fields.values()].some(row => row.slot === nativeCorpse.OptLines[0].Localization_Des));
  const corpseField = `textroom/${module}/${room}/Design.value.children[3].children[2].components[1].EventData.Tags.Tags[0].Config.Opts[0].List[0].Text`;
  await assert.rejects(planTextRoomFields(parent, paths, [{ ...first, field: corpseField }], parser), /TEXT_ROOM_COMMAND_MISMATCH/);
  for (const [record, property] of [[option => option.List[0], "Text"], [option => option.OptLines[0].Localization_Des, "InputText"]]) {
    const raw = source.toString();
    const document = es3Document(raw, true);
    const [start, end] = document.fields.get(record(coffee(document.data))).get(property);
    const bytes = raw.slice(0, start) + document.encode("仍然是旧文字") + raw.slice(end);
    await put(project, projectFile, bytes);
    await assert.rejects(planTextRoomFields(parent, paths, [first], parser), /TEXT_ROOM_COMMAND_MISMATCH/);
    assert.equal(await readFile(join(project, projectFile), "utf8"), bytes);
  }
  await put(project, projectFile, plan.writes[0].bytes);
  await assert.rejects(planTextRoomFields(parent, paths, [first], parser), /TEXT_ROOM_FIELD_CONFLICT/);
  assert.deepEqual(await readFile(join(project, workbook)), plan.writes[1].bytes);
  assert.deepEqual(await readFile(join(workshop, file)), source);
});

test("room labels, direct narration, options and instance names use the room text writer", async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-room-labels-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  for (const { module, stem, path, file, wanted } of [
    {
      module: "OldTailorShop", stem: "TailorShop",
      path: `${config}/GameModules/OldTailorShop/Room/TailorShop.txt`,
      file: new URL("../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config/GameModules/OldTailorShop/Room/TailorShop.txt", import.meta.url),
      wanted: [
        ["room-name", "旧裁缝铺", "街角裁缝铺"],
        ["narration", "铺子里是旧布料和陈年灰尘的味道。窗子只开了一条缝，光落在落灰的缝纫机上。", "窗边的缝纫机落了一层灰。"],
        ["button", "翻找针线篮", "看看针线篮"],
        ["npc-name", "老太太", "裁缝奶奶"],
      ],
    },
    {
      module: "LostAndFound", stem: "LostAndFoundOffice", path: room, file: join(root, room),
      wanted: [["option", "我去找", "我去看看。"]],
    },
  ]) {
    const bytes = await readFile(file);
    await put(project, path, bytes);
    const data = parseEs3(bytes.toString());
    const fields = textRoomFields(data, module, stem);
    const changes = wanted.map(([kind, expectedValue, newValue]) => {
      const matches = [...fields].filter(([, item]) => item.kind === kind && item.text === expectedValue);
      assert.equal(matches.length, 1, `${kind}: ${expectedValue}`);
      return { field: matches[0][0], expectedValue, newValue };
    });
    if (module === "LostAndFound") assert.match(changes[0].field, /\.NOptions\[0\]\.Localization_Description$/);
    const plan = await planTextRoomFields(parent, new Set([path]), changes);
    const output = plan.writes.find(item => item.file === join(project, path));
    const next = parseEs3(output.bytes.toString());
    const saved = textRoomFields(next, module, stem);
    const [{ file: book, rows }] = plan.workbookChecks;
    const bookDraft = plan.writes.find(item => item.file === join(project, book));
    await put(project, book, bookDraft.bytes);
    const expectedRows = [["Key", "Chinese"]];
    for (const { field, newValue } of changes) {
      const { slot } = saved.get(field);
      assert.equal(slot.InputText, newValue);
      assert.match(slot.TarKey, /^dp_text_room_/);
      expectedRows.push([slot.TarKey, newValue]);
      Object.assign(fields.get(field).slot, slot);
    }
    assert.deepEqual(rows, expectedRows);
    assert.deepEqual(await readEndingWorkbook(join(project, book)), expectedRows);
    assert.deepEqual(next, data, "all other branches, NPC references and option actions stay intact");
    assert.deepEqual(await readFile(file), bytes);
  }
});

test("set the first instance name when an exploration NPC has no existing override", async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-first-npc-name-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const module = "OldTailorShop";
  const stem = "TailorShop";
  const path = `${config}/GameModules/${module}/Room/${stem}.txt`;
  const original = await readFile(new URL(`../reference/old_tailor_shop/Project_Depersonal/${path}`, import.meta.url), "utf8");
  for (const override of [undefined, null]) {
    const data = parseEs3(original);
    let npc;
    visitRecords(data, "", row => {
      if (row.__type === "MOD_Data_Npc,Assembly-CSharp" && row.Localization_OverrideName?.InputText === "老太太") npc = row;
    });
    assert.ok(npc);
    npc.Localization_OverrideName = override;
    await put(project, path, JSON.stringify(data));
    const match = [...textRoomFields(data, module, stem)].find(([, value]) => value.kind === "npc-name" && !value.text);
    assert.ok(match);
    const [field] = match;
    const newValue = "裁缝奶奶";
    const plan = await planTextRoomFields(parent, new Set([path]), [{ field, expectedValue: "", newValue }]);
    const next = parseEs3(plan.writes[0].bytes.toString());
    const { slot } = textRoomFields(next, module, stem).get(field);
    assert.equal(slot.InputText, newValue);
    assert.deepEqual(plan.workbookChecks[0].rows, [["Key", "Chinese"], [slot.TarKey, newValue]]);
    npc.Localization_OverrideName = slot;
    assert.deepEqual(next, data);
  }
});

test("East Island map names save without altering point keys, gates, coordinates or routes", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-map-labels-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const module = "NIZHUAISHAOHUAN";
  const stem = "DONGDAOYANJIUSUODETU";
  const name = `GameModules/${module}/Room/${stem}.txt`;
  const path = `${config}/${name}`;
  const source = await readFile(join(workshop, name));
  await put(project, path, source);
  const data = parseEs3(source.toString());
  const fields = textRoomFields(data, module, stem);
  const changes = [["room-name", "东岛研究所", "东岛研究所导览"], ["map-point-name", "东区格纳库", "东区格纳库入口"]]
    .map(([kind, expectedValue, newValue]) => {
      const matches = [...fields].filter(([, item]) => item.kind === kind && item.text === expectedValue);
      assert.equal(matches.length, 1, expectedValue);
      return { field: matches[0][0], expectedValue, newValue };
    });
  const plan = await planTextRoomFields(parent, new Set([path]), changes);
  const [roomDraft, bookDraft] = plan.writes;
  const next = parseEs3(roomDraft.bytes.toString());
  const saved = textRoomFields(next, module, stem);
  const expectedRows = [["Key", "Chinese"]];
  for (const { field, newValue } of changes) {
    const { slot } = saved.get(field);
    assert.equal(slot.InputText, newValue);
    expectedRows.push([slot.TarKey, newValue]);
    Object.assign(fields.get(field).slot, slot);
  }
  assert.deepEqual(next, data);
  const [{ file: book }] = plan.workbookChecks;
  await put(project, book, bookDraft.bytes);
  assert.deepEqual(await readEndingWorkbook(join(project, book)), expectedRows);
  assert.deepEqual(await readFile(join(workshop, name)), source);
});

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
    [hotel, "阿戈尔酒店", [["menu-title", "看看手机", "打开手机菜单"], ["button", "前往空轨站", "去空轨站"],
      ["narration", "这本书是《老人与海》", "你把《老人与海》合上。"]]],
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
      const mobile = data.Design.value.children[1].children[0].components[1];
      const menu = [...fields.values()].find(field => field.kind === "menu-title" && field.slot === mobile.NodeName);
      assert.equal(menu?.text, "看看手机");
      assert.ok(mobile.EventData.Tags.Tags.some(tag => tag.Config.Localization_ButtonName?.InputText === "查阅队友信息"));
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

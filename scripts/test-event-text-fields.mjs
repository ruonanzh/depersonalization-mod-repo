import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { registerHooks } from "node:module";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !/\.(?:ts|cjs)$/u.test(specifier) ? specifier + ".ts" : specifier, context);
} });
const { eventTextFields, planEventTextFields } = await import("../.pi/lib/apply-event-text-fields.ts");
const { planTextRoomFields, textRoomFields } = await import("../.pi/lib/apply-text-room-fields.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
const { loadTextParserConfig } = await import("../.pi/lib/native-text-parser.ts");
hooks.deregister();

const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const streamingAssets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
const config = "Assets/Resources/Config";
const modulePath = "GameModules/NIZHUAISHAOHUAN";
const hotel = `${modulePath}/Room/AGEERJIUDIAN.txt`;
const auditorium = `${modulePath}/Room/FEIQIGONGAN.txt`;
const hall = `${modulePath}/Room/SHENSHE.txt`;
const form = `${modulePath}/ModuleForm.txt`;
const magic = "Game/Magic/720407.txt";
const item = "Game/Item/720887.txt";
const buff = "Game/Buff/20200.txt";
const battleSkill = "Game/MonsterBattleSkill/20515.txt";

function at(row, location) {
  return location.replaceAll(/\[(\d+)\]/gu, ".$1").split(".").reduce((value, part) => value[part], row);
}

test("Reversal Summon special room, opening, shop and embedded event text saves without altering gameplay", {
  skip: !workshop && "Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-event-text-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const project = join(parent, "Project_Depersonal");
  const requested = [
    [hotel, /\.ScenarioTitle$/u, "阿耳戈酒店", "阿耳戈酒店内厅"],
    [hotel, /\.ScenarioDescriptions\[0\]\.Value$/u, /^九步旗下的连锁酒店/u, "大厅里传来脚步声。"],
    [hotel, /\.Localization_ButtonDes$/u, "进入靶场，练习实战技术", "进靶场练习实战。"],
    [hotel, /\.LocalizationKey_Des$/u, "梦会结束", "梦终会结束。"],
    [hotel, /\.Localization_Name$/u, "感谢名单", "特别感谢"],
    [hotel, /\.CoverTitle$/u, "午后的西码头", "薄暮的西码头"],
    [hotel, /\.Title$/u, "133", "检定详情"],
    [hall, /\.LocalizationKey_ShowDes$/u, "你承受了妖刀的诅咒", "妖刀的诅咒留了下来。"],
    [auditorium, /\.Texts\[\d+\]\.Localization_Desc$/u, /^当你打开大门的时候/u, "开门的一瞬，你明白了他早有安排。"],
    [form, /^Module\.value\.IntroduceConfig\.RuleDes$/u, /^【火枪、都市、教团】/u, "这一章适用教团的追查规则。"],
    [form, /^Module\.value\.IntroduceConfig\.ModuleAuthor$/u, /^ChaosKGYR/u, "调查团联合制作"],
    [form, /^Module\.value\.IntroduceConfig\.BeforeStartConfig\..+Localization_DesKey$/u, /^星之钥/u, "向歧路世界出发吧。"],
    [form, /^Module\.value\.Shop\[\d+\]\.TouchRoleOpt.+\.Content\.Localization_Desc$/u, /^神明大人会祝福你/u, "神明会祝你的旅途顺遂。"],
    [form, /^Module\.value\.Shop\[\d+\]\.PriceFailOpt.+\.Localization_Des$/u, /^他们不欢迎白嫖/u, "这次价钱没能谈下来。"],
    [item, /\.Dialogs\[\d+\]\.Data\.Localization_DesKey$/u, /分割线/u, "手中的道具亮了起来。"],
    [magic, /\.LocalizationKey_Des$/u, /^炎之精将在/u, "炎之精下一回合到来。"],
    [buff, /\.ContentLoc$/u, /^由于\[异教守护者\]/u, "异教守护者使该角色无法装备武器。"],
    [battleSkill, /\.HudOption\.LocData$/u, "我老了，但钢铁不会老！", "钢铁永远不会老！"],
  ];
  const raw = new Map();
  const expected = new Map();
  const paths = new Set();
  for (const name of new Set(requested.map(([name]) => name))) {
    const path = `${config}/${name}`;
    const bytes = await readFile(join(workshop, name));
    await mkdir(dirname(join(project, path)), { recursive: true });
    await writeFile(join(project, path), bytes);
    raw.set(name, bytes);
    expected.set(name, parseEs3(bytes.toString()));
    paths.add(path);
  }

  const changes = requested.map(([name, location, start, newValue]) => {
    const row = [...eventTextFields(expected.get(name), name).values()].find(field =>
      location.test(field.location) && (typeof start === "string" ? field.text === start : start.test(field.text)));
    assert.ok(row, `${name}: ${location} ${start}`);
    return { field: row.field, location: row.location, name, expectedValue: row.text, newValue };
  });
  const plan = await planEventTextFields(parent, paths, changes);
  assert.equal(plan.changes.length, changes.length);
  assert.equal(plan.workbookChecks.length, 1);
  const translated = [];
  for (const [name, previous] of expected) {
    const file = join(project, config, name);
    const draft = plan.writes.find(write => write.file === file);
    assert.deepEqual(draft.previous, raw.get(name));
    const updated = parseEs3(draft.bytes.toString());
    for (const field of changes.filter(field => field.name === name)) {
      const slot = at(updated, field.location);
      assert.equal(slot.InputText, field.newValue);
      assert.match(slot.TarKey, /^dp_event_text_/u);
      translated.push([slot.TarKey, field.newValue]);
      Object.assign(at(previous, field.location), slot);
    }
    assert.deepEqual(updated, previous, name);
    assert.deepEqual(await readFile(file), raw.get(name));
  }
  const [workbook] = plan.workbookChecks;
  const workbookWrite = plan.writes.find(write => write.file === join(project, workbook.file));
  await writeFile(workbookWrite.file, workbookWrite.bytes);
  assert.deepEqual((await readEndingWorkbook(workbookWrite.file)).slice(1).map(row => row.slice(0, 2)).sort(), translated.sort());
  const [first] = changes;
  await assert.rejects(planEventTextFields(parent, paths, [{ ...first, expectedValue: "旧句" }]), /TEXT_ROOM_FIELD_CONFLICT/u);
  await assert.rejects(planEventTextFields(parent, paths, [{ ...first, field: `eventtext/${hotel}/Design.value.children[0].children[6].components[1].NodeName` }]), /TEXT_ROOM_FIELD_NOT_FOUND/u);
  await assert.rejects(planEventTextFields(parent, paths, [{ ...first, field: `eventtext/GameModules/../Room/AGEERJIUDIAN.txt/${first.location}` }]), /TEXT_ROOM_FIELDS_INVALID/u);
});

test("only the current native display branch contributes event text bindings", { skip: !workshop }, async () => {
  const itemData = parseEs3(await readFile(join(workshop, item), "utf8"));
  const originalItemFields = [...eventTextFields(itemData, item).values()];
  assert.ok(originalItemFields.some(row => row.location.includes(".ConfigResultFuncs.")));
  assert.ok(!originalItemFields.some(row => row.location.includes(".ResultFuncs.")));
  itemData.Data.value.ConfigData[0].ConfigResultFuncs = null;
  assert.ok([...eventTextFields(itemData, item).values()].some(row => row.location.includes(".ResultFuncs.2[")));

  const moduleData = parseEs3(await readFile(join(workshop, form), "utf8"));
  const bargaining = "Module.value.Shop[1].PriceFailOpt.";
  assert.ok([...eventTextFields(moduleData, form).values()].some(row => row.location.startsWith(bargaining)));
  moduleData.Module.value.Shop[1].OverridePriceConfig = false;
  assert.ok(![...eventTextFields(moduleData, form).values()].some(row => row.location.startsWith(bargaining)));

  const hotelData = parseEs3(await readFile(join(workshop, hotel), "utf8"));
  const fullscreen = "Design.value.children[0].children[8].components[1].EventData.Tags.Tags[0].Config.Opts[1]";
  const action = at(hotelData, fullscreen);
  action.DesKeyList = [{ InputText: "旧版备用正文", TarKey: "" }];
  assert.ok(!eventTextFields(hotelData, hotel).has(`eventtext/${hotel}/${fullscreen}.DesKeyList[0]`));
  action.Texts = [];
  assert.equal(eventTextFields(hotelData, hotel).get(`eventtext/${hotel}/${fullscreen}.DesKeyList[0]`)?.text, "旧版备用正文");
});

test("generated black-screen prose keeps Content, List, OptLines and localization aligned", {
  skip: (!workshop || !streamingAssets) && "Set DP_INVESTIGATOR_REFERENCE and DEPERSONALIZATION_STREAMING_ASSETS.",
}, async t => {
  const parent = await mkdtemp(join(tmpdir(), "dp-event-generated-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const parser = await loadTextParserConfig(streamingAssets);
  assert.ok(parser);
  const data = parseEs3(await readFile(join(workshop, hotel), "utf8"));
  const rows = [...eventTextFields(data, hotel, parser).values()];
  const line = rows.find(field => field.generated?.blackScreen);
  assert.ok(line, "the actual hotel script has an aligned black-screen paragraph");
  const file = `${config}/${hotel}`;
  const project = join(parent, "Project_Depersonal");
  const target = join(project, file);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, await readFile(join(workshop, hotel)));
  const change = { field: line.field, expectedValue: line.text, newValue: "天黑之后，旅人终于找到了旅店。" };
  const plan = await planEventTextFields(parent, new Set([file]), [change], parser);
  const roundTrip = parseEs3(plan.writes[0].bytes.toString());
  const reopened = eventTextFields(roundTrip, hotel, parser).get(line.field);
  assert.equal(reopened?.text, change.newValue);
  assert.equal(reopened?.generated?.record.Text, change.newValue);
  assert.equal(reopened?.generated?.slot.InputText, change.newValue);
  assert.match(reopened?.generated?.option.Content, /天黑之后，旅人终于找到了旅店。/u);
  assert.deepEqual(plan.workbookChecks[0].rows[1].slice(0, 2), [reopened?.generated?.slot.TarKey, change.newValue]);
  await assert.rejects(planEventTextFields(parent, new Set([file]), [{ ...change, newValue: "新旁白\n【主人公获得道具:核电池】" }], parser), /TEXT_ROOM_COMMAND_CHANGED/u);
});

test("Reversal Summon command wrappers edit live generated text and leave the editor's option list alone", {
  skip: (!workshop || !streamingAssets) && "Set DP_INVESTIGATOR_REFERENCE and DEPERSONALIZATION_STREAMING_ASSETS.",
}, async t => {
  const folder = "NIZHUAISHAOHUAN", room = "QIANDIAOJINGSHITING";
  const source = `${modulePath}/Room/${room}.txt`;
  const data = parseEs3(await readFile(join(workshop, source), "utf8"));
  const parent = await mkdtemp(join(tmpdir(), "dp-editor-command-"));
  t.after(() => rm(parent, { recursive: true, force: true }));
  const file = `${config}/${source}`;
  const target = join(parent, "Project_Depersonal", file);
  const parser = await loadTextParserConfig(streamingAssets);
  assert.ok(parser);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, await readFile(join(workshop, source)));

  const location = "Design.value.children[1].children[3].components[1].EventData.Tags.Tags[0].Config.Opts[0]";
  const wrapper = at(data, location);
  const inactiveField = `textroom/${folder}/${room}/${location}.Options.ConfigBaseOpts[0].Dialogs[0].Data.Localization_DesKey`;
  const fields = textRoomFields(data, folder, room, parser);
  assert.equal(wrapper.Options.ConfigBaseOpts[0].Dialogs[0].Data.Localization_DesKey.InputText, "我知道你这个眼神什么意思，我知道的");
  assert.ok(!fields.has(inactiveField));
  assert.ok(![...eventTextFields(data, source, parser).values()].some(field => field.location.startsWith(`${location}.Options.`)));
  await assert.rejects(planTextRoomFields(parent, new Set([file]), [{ field: inactiveField, expectedValue: "我知道你这个眼神什么意思，我知道的", newValue: "只改离线记录" }], parser), /TEXT_ROOM_FIELD_NOT_FOUND/u);

  const liveField = `textroom/${folder}/${room}/${location}.TextParser.List[1].Text`;
  assert.equal(fields.get(liveField)?.text, "我知道你这个眼神什么意思");
  const change = { field: liveField, expectedValue: "我知道你这个眼神什么意思", newValue: "你的眼神，我看懂了。" };
  const plan = await planTextRoomFields(parent, new Set([file]), [change], parser);
  const draft = at(parseEs3(plan.writes[0].bytes.toString()), location);
  assert.deepEqual(draft.Options, wrapper.Options);
  assert.equal(draft.TextParser.List[1].Text, change.newValue);
  assert.equal(draft.TextParser.OptLines[1].Dialogs[0].Data.Localization_DesKey.InputText, change.newValue);
  assert.match(draft.TextParser.Content, /你的眼神，我看懂了。/u);
  assert.equal(plan.workbookChecks[0].rows[1][1], change.newValue);
});

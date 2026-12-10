import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { applyFieldPage } = await import("../.pi/lib/dp-field-page.ts");
const { parseEs3 } = await import("../.pi/lib/es3.ts");
const { readEndingWorkbook } = await import("../.pi/lib/ending-xlsx.ts");
hooks.deregister();

const config = "Assets/Resources/Config";
const mod = "your_mods/Trait Test";
const preview = `${mod}/.preview`;
const overview = `${preview}/overview.modpage.html`;
const trait = "Game/Trait/720003.txt", buff = "Game/Buff/20103.txt";
const traitBook = "GameModules/Localization_Trait_720003.xlsx", buffBook = "GameModules/Localization_Buff_20103.xlsx";
const loc = (InputText, TarKey = "") => ({ InputText, TarKey, SheetKey: "", Characteristic: null });
const binding = (field, expectedValue, newValue) => ({ field, expectedValue, newValue });
const receipt = html => JSON.parse(html.match(/id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/)[1]);
const workshop = process.env.DP_INVESTIGATOR_REFERENCE;
const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;

async function put(root, name, content) {
  const file = join(root, name);
  await mkdir(dirname(file), { recursive: true });
  await writeFile(file, typeof content === "string" || Buffer.isBuffer(content) ? content : JSON.stringify(content, null, 2));
}

for (const authentic of [false, true]) test(authentic ? "Reverse Summon trait and status retain actual effects, help links and monster skill references"
  : "trait and status fields save, localize and reject invalid edits before any write", async t => {
  if (authentic && !workshop) return t.skip("Set DP_INVESTIGATOR_REFERENCE to the workshop Config directory.");
  const cwd = await mkdtemp(join(tmpdir(), "dp-trait-page-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const root = join(cwd, mod, "Project_Depersonal", config);
  const traitExample = { __type: "MOD.TraitData,Assembly-CSharp", Id: 720003, IsCanCreateGet: false,
    Localization_Name: loc("狩猎巨人", "original-trait"), Localization_Des: loc(null), BuffsLink: [105, 102, 140, 125],
    CreateEvent: { Inherent: [{ __type: "MOD.TraitEvent.ActiveBuffOption,Assembly-CSharp", BuffId: 20119 }] } };
  const buffExample = { __type: "MOD.BuffTableData,Assembly-CSharp", Id: 20103, Name: loc("持械架势", "original-buff"), Des: loc("持续减少伤害"),
    Duration: 0, IsDeathClear: true, OverlayType: 0, Events: [{ EBuffTrigger: 1, Funcs: [
      { __type: "MOD.Buff_ChangeAddOrReducePercentOption,Assembly-CSharp", Percent: -0.8 },
    ] }] };
  const originals = new Map();
  if (authentic) {
    const files = [trait, buff, "Game/Buff/20119.txt", "Game/Buff/20120.txt", "Game/Charator/20720.txt",
      ...[20203, 20204, 20205].map(id => `Game/MonsterBattleSkill/${id}.txt`),
      "GameModules/Localization_TraitKey.xlsx", "GameModules/Localization_BuffDataKey.xlsx"];
    for (const file of files) {
      const content = await readFile(join(workshop, file));
      originals.set(file, content);
      await put(root, file, content);
    }
  } else {
    await put(root, trait, { Data: { value: traitExample } });
    // The base game's files can carry the data type in the outer ES3 envelope.
    const { __type, ...value } = buffExample;
    await put(root, buff, { Data: { __type, value } });
  }
  for (const page of ["trait.modpage.html", "buff.modpage.html"])
    await put(cwd, `${preview}/${page}`, '<body><a href="overview.modpage.html">返回总页</a></body>');
  const bind = [{ type: "custom", customType: "mod", data: { modPath: mod } }];
  const read = name => readFile(join(root, name));
  const record = bytes => parseEs3(bytes.toString()).Data.value;
  const originalTrait = record(await read(trait)), originalBuff = record(await read(buff));
  async function save(id, sourcePage, changes) {
    const request = { id, sourcePage, changes };
    await put(cwd, overview, `<script type="application/json" id="pi-field-edits">${JSON.stringify({ version: 1, request }).replaceAll("<", "\\u003c")}</script>`);
    await applyFieldPage(cwd, bind, `${overview} ${id}`);
    return receipt(await readFile(join(cwd, overview), "utf8"));
  }

  const description = "  保留换行、符号 <资料>。\n还有第二句。  ";
  const traitFields = [binding("trait.720003.name", "狩猎巨人", "夜间狩猎"),
    binding("trait.720003.description", originalTrait.Localization_Des.InputText ?? "", description),
    binding("trait.720003.canCreate", "false", "true")];
  const buffFields = [binding("buff.20103.name", "持械架势", "守刀架势"),
    binding("buff.20103.description", originalBuff.Des.InputText, description),
    binding("buff.20103.duration", "0", "2"), binding("buff.20103.deathClear", "true", "false")];
  for (const [id, edits] of [["trait", traitFields], ["buff", buffFields]]) {
    const result = await save(id, `${id}.modpage.html`, edits);
    assert.equal(result.result.status, "saved", result.result.message);
    assert.deepEqual(receipt(await readFile(join(cwd, preview, `${id}.modpage.html`), "utf8")).saved,
      Object.fromEntries(edits.map(({ field, newValue }) => [field, newValue])));
  }
  const actualTraitFile = await read(trait), actualBuffFile = await read(buff), traitSheet = await read(traitBook), buffSheet = await read(buffBook);
  const actualTrait = record(actualTraitFile), actualBuff = record(actualBuffFile);
  assert.deepEqual(actualTrait, { ...originalTrait, Localization_Name: actualTrait.Localization_Name, Localization_Des: actualTrait.Localization_Des, IsCanCreateGet: true });
  assert.deepEqual(actualBuff, { ...originalBuff, Name: actualBuff.Name, Des: actualBuff.Des, Duration: 2, IsDeathClear: false });
  for (const [sheet, name, text, expectedName, oldKey] of [[traitBook, actualTrait.Localization_Name, actualTrait.Localization_Des, "夜间狩猎", originalTrait.Localization_Name.TarKey],
    [buffBook, actualBuff.Name, actualBuff.Des, "守刀架势", originalBuff.Name.TarKey]]) {
    assert.equal(name.InputText, expectedName);
    assert.notEqual(name.TarKey, oldKey);
    assert.equal(text.InputText, description);
    const rows = new Map((await readEndingWorkbook(join(root, sheet))).slice(1));
    assert.equal(rows.get(name.TarKey), expectedName);
    assert.equal(rows.get(text.TarKey), description);
  }
  const bad = await save("fraction", "buff.modpage.html", [binding("buff.20103.name", "守刀架势", "不应写入"), binding("buff.20103.duration", "2", "1.5")]);
  assert.equal(bad.result.status, "error");
  assert.match(bad.result.message, /TRAIT_FIELD_INVALID.*buff\.20103\.duration/);
  const stale = await save("stale", "trait.modpage.html", [binding("trait.720003.canCreate", "false", "true")]);
  assert.match(stale.result.message, /TRAIT_FIELD_CONFLICT/);
  const readOnly = await save("effects", "trait.modpage.html", [binding("trait.720003.buffsLink", "[105,102,140,125]", "[]")]);
  assert.equal(readOnly.result.status, "error");
  for (const [file, bytes] of [[trait, actualTraitFile], [buff, actualBuffFile], [traitBook, traitSheet], [buffBook, buffSheet]])
    assert.deepEqual(await read(file), bytes);

  if (authentic) {
    const cli = fileURLToPath(new URL("../tools/list-trait-fields.mjs", import.meta.url));
    const list = file => JSON.parse(execFileSync(process.execPath, [cli, join(root, file), ...(assets ? ["--game", assets] : [])], { encoding: "utf8" }));
    const traitData = list(trait), buffData = list(buff);
    assert.deepEqual(traitData.detailLinks, [105, 102, 140, 125]);
    assert(traitData.eventReferences.some(ref => ref.id === 20119 && ref.path.includes(".CreateEvent.Inherent[0]")));
    assert(traitData.statuses.some(status => status.id === 20119 && status.name === "游侠骑士"));
    assert(buffData.users.some(ref => ref.table === "Charator" && ref.id === 20720 && ref.kind === "initial"));
    assert(buffData.users.some(ref => ref.table === "MonsterBattleSkill" && ref.id === 20204 && ref.path.endsWith(".EffectOption[0].BuffId")));
    for (const [file, bytes] of originals) {
      assert.deepEqual(await readFile(join(workshop, file)), bytes);
      if (file !== trait && file !== buff) assert.deepEqual(await read(file), bytes);
    }
  }
});

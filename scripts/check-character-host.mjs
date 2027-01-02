// node scripts/check-character-host.mjs [path to pi-desktop with dev dependencies]
// Real EditorHost and files handlers. Replace Electron transport, session roots,
// unrelated hooks and watcher with isolated fixtures. Never edit a player's Mod.
import { createRequire } from "node:module";
import {
  mkdtempSync,
  existsSync,
  readFileSync,
  writeFileSync,
  mkdirSync,
  rmSync,
  renameSync,
  cpSync,
} from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { itemEffectiveId } from "../.pi/lib/item-id.ts";
const repo = path.resolve(import.meta.dirname, "..");
const pi = path.resolve(process.argv[2] ?? path.join(repo, "../pi-desktop"));
const require = createRequire(path.join(pi, "package.json"));
const { build } = require("esbuild"),
  { chromium } = require("playwright-core");
const cwd = mkdtempSync(path.join(tmpdir(), "dp-host-"));
const game = "Project_Depersonal/Assets/Resources/Config/Game/";
const mod = path.join(cwd, "your_mods", "sample");
const filePath = path.join(mod, game, "Charator/900301.txt");
const target = path.join(mod, game, "MonsterBattleSkill/73701.txt");
const load = (p) => readFileSync(p, "utf8");
const shims = {};
async function keptControl(control, change) {
  const handle = await control.elementHandle();
  await handle.evaluate((el) => el.focus());
  await change();
  assert.ok(await handle.evaluate((el) => el.isConnected), String(control));
  await handle.dispose();
}
async function bundle(contents, platform) {
  const out = await build({
    absWorkingDir: pi,
    stdin: { contents, resolveDir: pi, loader: "tsx" },
    platform,
    bundle: true,
    write: false,
    jsx: "automatic",
    alias: {
      "@shared": path.join(pi, "src/shared"),
      "@": path.join(pi, "src/renderer"),
    },
    plugins: [
      {
        name: "fixtures",
        setup(b) {
          b.onResolve({ filter: /.*/ }, (args) =>
            Object.hasOwn(shims, args.path)
              ? { path: args.path, namespace: "fixture" }
              : undefined,
          );
          b.onLoad({ filter: /.*/, namespace: "fixture" }, (args) => ({
            contents: shims[args.path],
          }));
        },
      },
    ],
  });
  return out.outputFiles[0].text;
}
let browser;
try {
  cpSync(path.join(repo, "editors"), path.join(cwd, "editors"), {
    recursive: true,
  });
  cpSync(path.join(repo, "mod-repo.json"), path.join(cwd, "mod-repo.json"));
  mkdirSync(path.dirname(filePath), { recursive: true });
  mkdirSync(path.dirname(target), { recursive: true });
  const original = load(
    path.join(repo, "reference/old_tailor_shop", game, "Charator/900301.txt"),
  ).replace(/("MonsterSkillList":\s*\{[^}]*"Ids":\s*)\[\]/, "$1[73701]");
  assert.match(original, /73701/);
  writeFileSync(filePath, original);
  const item = {
    ItemId: 99,
    IconPathReference: { ReferenceType: 1004, Key: "lamp" },
    UniqueKey: "盐灯💡",
    ItemName: { InputText: "盐灯" },
  };
  const modulePath = path.join(mod, game, "../GameModules/A/ModuleForm.txt");
  mkdirSync(path.dirname(modulePath), { recursive: true });
  writeFileSync(
    modulePath,
    JSON.stringify({
      ModuleRecord: {
        value: { ChaptClueConfigs: [{ ClueKey: "Salt" }, { ClueKey: "Fog" }] },
      },
    }),
  );
  const itemPath = path.join(mod, game, "Item", "not-the-id.txt");
  const png =
    "Project_Depersonal/Assets/Resources/Texture/SceneTexture/OTS_SewingBasket.png";
  cpSync(
    path.join(repo, "reference/old_tailor_shop", png),
    path.join(mod, png),
  );
  async function replaceLocal(page, f, panel, file, type) {
    const local = panel.locator("[data-local-png]");
    assert.equal(await local.count(), 1, "local PNG picker");
    const before = load(file),
      count = await page.evaluate(() => window.sent?.length ?? 0);
    const buffer = readFileSync(path.join(mod, png));
    let expected = buffer;
    const frame = type === 1018 || type === 1023;
    assert.equal(await local.locator(".png-edit").count(), 0);
    await local
      .locator("input[type=file]")
      .setInputFiles({ name: "new.png", mimeType: "image/png", buffer });
    if (frame) await local.locator("img").waitFor();
    else {
      const result = local.getByAltText("处理后");
      await result.waitFor({ timeout: 6000 });
      if (type === 1004) {
        const width = local.getByLabel("图片宽度");
        assert.equal(await width.inputValue(), "25");
        assert.ok(await width.isDisabled());
        assert.ok(await local.getByLabel(/像素化处理/).isChecked());
        assert.equal(await result.evaluate((img) => img.naturalWidth), 25);
        await local.getByLabel(/使用推荐尺寸/).uncheck();
        assert.equal(await width.inputValue(), String(buffer.readUInt32BE(16)));
        await local.getByLabel(/使用推荐尺寸/).check();
        assert.equal(await width.inputValue(), "25");
        await local.getByLabel(/使用推荐尺寸/).uncheck();
        await width.fill("17");
        assert.ok(await local.locator(".png-warning").isVisible());
        await local.getByLabel("图片高度").fill("11");
        assert.ok(await local.getByText("确认换图并保存").isDisabled());
        await local.getByText("预览效果").click();
        await local
          .locator("button:enabled")
          .filter({ hasText: "确认换图并保存" })
          .waitFor();
        expected = Buffer.from(
          (await result.getAttribute("src")).split(",")[1],
          "base64",
        );
        assert.deepEqual(
          [expected.readUInt32BE(16), expected.readUInt32BE(20)],
          [17, 11],
        );
      } else {
        await local.getByText("恢复原图").click();
        assert.equal(await local.getByLabel(/像素化处理/).isChecked(), false);
      }
    }
    assert.ok(
      await local.evaluate((el) => el.scrollWidth <= el.clientWidth + 1),
    );
    await local
      .locator("img")
      .first()
      .evaluate((el) => el.decode());
    assert.equal(load(file), before);
    await local.getByText("确认换图并保存", { exact: true }).click();
    await f
      .locator("#status")
      .filter({ hasText: /已换图/ })
      .waitFor({ timeout: 5000 })
      .catch(async (e) => {
        throw Error(
          (await f.locator("#status").innerText()) +
            (await local.innerText()) +
            e,
        );
      });
    const after = load(file);
    assert.equal(await page.evaluate(() => window.sent?.length ?? 0), count);
    const key = after.match(/PNG_[a-f0-9]+/)?.[0];
    assert.ok(key);
    assert.ok(
      load(path.join(mod, game, "../InternalConfigure.txt")).includes(key),
    );
    assert.deepEqual(
      readFileSync(
        path.join(
          mod,
          "Project_Depersonal/Assets/Resources/Texture/ModAssets",
          String(type),
          key + ".png",
        ),
      ),
      expected,
    );
    return { key, old: JSON.parse(before), saved: JSON.parse(after) };
  }
  async function batch(page, f, file, role) {
    const clip = f.locator("#clip"),
      registry = path.join(mod, game, "../InternalConfigure.txt");
    await clip.locator('[data-frame="0"]').click();
    await clip.getByText("更换帧图片", { exact: true }).click();
    const frames = clip.getByLabel("可选帧图片");
    const frameCount = await frames.evaluate(
      (_, kind) => index.options(kind).length,
      role ? "frame" : "effectFrame",
    );
    assert.ok(frameCount > 60);
    if (role) {
      // The same image is used by both idle and walk.
      assert.equal(await frames.locator("option").count(), 1);
      assert.equal(await frames.inputValue(), "索托斯箱子3");
      await clip.getByLabel("搜索帧图片").fill("行走");
      assert.equal(await frames.locator("option").textContent(), "行走 · 第 1 帧");
      await clip.getByLabel("搜索帧图片").clear();
      await clip.getByText("搜索全游戏", { exact: true }).click();
      assert.equal(await frames.locator('option:not([value=""])').count(), 0);
      await clip.getByLabel("搜索帧图片").fill("索托斯箱子3");
      assert.equal(await frames.inputValue(), "索托斯箱子3");
      await clip.getByText("返回当前人物", { exact: true }).click();
      assert.equal(await frames.inputValue(), "索托斯箱子3");
    } else assert.equal(await frames.locator("option").count(), frameCount);
    const result = await replaceLocal(
      page,
      f,
      clip.locator("#clipPick"),
      file,
      role ? 1018 : 1023,
    );
    const frame =
      result.old.Data.value.AnimationList[0][
        role ? "SpriteDatas" : "ExtraAnims"
      ][0];
    frame.AnimSprite.Key = result.key;
    if (!role)
      Object.assign(frame, {
        IsInternal: false,
        UseAtals: false,
        ResLoadPath: null,
        SpriteName: null,
      });
    assert.deepEqual(result.saved, result.old);
    assert.equal(await clip.locator("#clipAdjust").count(), 1);
    if (role) {
      const beforeAdjust = load(file);
      await clip.locator("#clipAdjust").click();
      const dialog = clip.locator("#frameAdjust");
      const pixels = () => dialog.locator("canvas").evaluate(c => c.toDataURL());
      const initial = await pixels();
      const scale = dialog.getByLabel("人物大小");
      await scale.fill("75");
      const small = await pixels();
      assert.notEqual(small, initial);
      await dialog.getByLabel("显示待机姿势").uncheck();
      assert.equal(await pixels(), small, "reference never becomes part of the PNG");
      await dialog.getByText("重置", {exact:true}).click();
      assert.equal(await pixels(), initial);
      // The fixture fills the canvas at 100%. Its requested offset fits at 75%.
      const canvas = dialog.locator("canvas");
      const ground = dialog.getByLabel("自动贴地");
      await ground.uncheck();
      await canvas.press("ArrowRight");
      await canvas.press("ArrowUp");
      assert.equal(await pixels(), initial);
      assert.ok(await dialog.getByText("确认调整并保存").isDisabled());
      await scale.fill("75");
      const movedFirst = await pixels();
      await dialog.getByText("重置", {exact:true}).click();
      await scale.fill("75");
      await ground.uncheck();
      await canvas.press("ArrowRight");
      await canvas.press("ArrowUp");
      assert.notEqual(await pixels(), small);
      assert.ok((await pixels()) === movedFirst, "moving then scaling must match scaling then moving");
      await ground.check();
      await canvas.press("ArrowUp");
      await ground.uncheck();
      await scale.fill("100");
      await scale.fill("75");
      assert.ok((await pixels()) === movedFirst, "grounding and clipping must preserve manual offsets");
      await dialog.getByText("取消", {exact:true}).click();
      assert.equal(load(file), beforeAdjust);
      await clip.locator("#clipAdjust").click();
      await scale.fill("75");
      await dialog.getByText("确认调整并保存").click();
      await dialog.waitFor({state:"detached",timeout:5000});
      const expected = JSON.parse(beforeAdjust), actual = JSON.parse(load(file));
      const ref = row => row.Data.value.AnimationList[0].SpriteDatas[0].AnimSprite;
      assert.notEqual(ref(expected).Key, ref(actual).Key);
      ref(expected).Key = ref(actual).Key;
      assert.deepEqual(actual, expected);
      assert.deepEqual(readFileSync(path.join(mod, "Project_Depersonal/Assets/Resources/Texture/ModAssets/1018",
        ref(actual).Key + ".png")), Buffer.from(small.split(",")[1], "base64"));
    }
    const before = load(file),
      assets = load(registry);
    const open = clip.getByText("批量导入", { exact: true });
    assert.equal(await open.count(), 1, "animation batch import");
    await open.click();
    await clip.locator("#clipPick").getByText("取消", { exact: true }).click();
    assert.equal(load(file), before);
    await open.click();
    const input = clip.locator("input[type=file]");
    const buffer = readFileSync(path.join(mod, png));
    const image = (name) => ({ name, mimeType: "image/png", buffer });
    const apply = clip.getByText("导入并保存", { exact: true });
    await input.setInputFiles([
      image("10.png"),
      { ...image("2.png"), buffer: Buffer.from("bad") },
    ]);
    await apply.click();
    await clip
      .getByText(/导入失败|无法读取/)
      .first()
      .waitFor({ timeout: 4000 });
    assert.equal(load(file), before);
    assert.equal(load(registry), assets);
    await input.setInputFiles([image("10.png"), image("2.png")]);
    await clip.getByLabel("导入方式").selectOption(role ? "append" : "replace");
    await clip.getByLabel("每帧秒数", { exact: true }).fill("0.12");
    await clip.locator("#clipPick img").nth(1).waitFor({ timeout: 3000 });
    assert.ok(
      await clip.locator("#clipPick img").evaluateAll(async (imgs) => {
        await Promise.all(imgs.map((i) => i.decode()));
        return imgs.every((i) => i.naturalWidth > 0);
      }),
    );
    assert.deepEqual(
      await clip
        .locator("#clipPick img")
        .evaluateAll((imgs) => imgs.map((i) => i.alt)),
      ["2.png", "10.png"],
    );
    await apply.click();
    await f
      .locator("#status")
      .filter({ hasText: /已导入/ })
      .waitFor({ timeout: 5000 })
      .catch(async (e) => {
        throw Error(
          (await f.locator("#status").innerText()) +
            (await clip.locator("#clipPick").innerText()) +
            e,
        );
      });
    const saved = JSON.parse(load(file)).Data.value,
      old = JSON.parse(before).Data.value;
    const rows = saved.AnimationList[0][role ? "SpriteDatas" : "ExtraAnims"];
    assert.equal(rows.length, role ? 3 : 2);
    assert.deepEqual(saved.AnimationList.slice(1), old.AnimationList.slice(1));
    assert.deepEqual(saved.PointPosDatas, old.PointPosDatas);
    if (role) assert.deepEqual(rows[0], old.AnimationList[0].SpriteDatas[0]);
    for (const row of rows.slice(-2)) {
      assert.equal(row.ShowCount, 1.2);
      assert.equal(row.AnimSprite.ReferenceType, role ? 1018 : 1023);
      assert.ok(load(registry).includes(row.AnimSprite.Key));
      assert.deepEqual(
        readFileSync(
          path.join(
            mod,
            "Project_Depersonal/Assets/Resources/Texture/ModAssets",
            String(row.AnimSprite.ReferenceType),
            row.AnimSprite.Key + ".png",
          ),
        ),
        buffer,
      );
    }
    assert.equal(await clip.locator("[data-frame]").count(), rows.length);
    const ask = clip.getByText(role ? "AI 生成动画" : "AI 生成或替换", { exact: true });
    assert.equal(await ask.count(), 1, "animation AI controls");
    const sent = () => page.evaluate(() => window.sent ?? []);
    let count = (await sent()).length;
    await page.evaluate(() => {
      window.piBridge.selectImage = async () => "D:/帧.png";
    });
    const panel = clip.locator("#clipPick");
    await clip.locator('[data-frame="1"]').click();
    await ask.click();
    const notice = panel.getByText(/试验性.*不稳定/);
    assert.ok(await notice.isVisible(), "warn before sending an AI animation request");
    const submit = panel.getByText("发送到聊天", { exact: true });
    await submit.click();
    if (role) {
      await panel.getByText(/已发送/).waitFor();
      assert.equal((await sent()).at(-1), "使用 2d-animation-design。请为当前模组 Game/RoleModel/42.txt 中的「" + saved.ModelName + "」制作「待机」（动作键 idle）动画。");
      count++;
      await f.locator("#roleStartAsk").click();
      const start = f.locator("#roleStartPrompt");
      await start.getByText("发送到聊天",{exact:true}).click();
      await start.getByText(/已发送/).waitFor();
      assert.equal((await sent()).at(-1), "使用 animation-art-design。请为当前模组 Game/RoleModel/42.txt 中的「" + saved.ModelName + "」设计起始帧。");
      count++;
    }
    assert.equal((await sent()).length, count);
    const original = load(file);
    for (const frame of [true, false]) {
      for (const replace of [false, true]) {
        if (!frame && role) await f.locator(".role-list [data-clip='1']").click();
        await ask.click();
        await panel
          .getByLabel("操作范围")
          .selectOption(frame ? "frame" : "all");
        await panel
          .getByLabel("操作方式")
          .selectOption(replace ? "replace" : "generate");
        assert.equal(await notice.isVisible(), !replace);
        const effect = !frame && !role && !replace;
        const kind = panel.getByLabel("画面类型");
        assert.equal(await kind.isVisible(), effect);
        if (effect) {
          assert.equal(await kind.inputValue(), "由 AI 判断");
          assert.equal(await panel.getByLabel("图片宽度").inputValue(), String(buffer.readUInt32BE(16)));
          assert.equal(await panel.getByLabel("图片高度").inputValue(), String(buffer.readUInt32BE(20)));
          assert.equal(await panel.getByLabel("帧数").inputValue(), "2");
          assert.equal(await panel.getByLabel("每帧时长").inputValue(), "0.12");
          await kind.selectOption("透明特效");
          await kind.selectOption("完整背景");
          assert.equal(await clip.locator("#clipLoop").isChecked(), true);
          await panel.getByLabel("图片宽度").fill("320");
          await panel.getByLabel("图片高度").fill("180");
          await panel.getByLabel("帧数").fill("24");
          await panel.getByLabel("每帧时长").fill("0.08");
        }
        if (replace && frame)
          await panel.getByText("选择图片", { exact: true }).click();
        else
          await panel
            .getByLabel(replace ? "素材来源" : "动画描述")
            .fill(replace ? "D:/序列/" : "蓝光");
        await submit.click();
        await panel.getByText(/已发送/).waitFor();
        const messages = await sent();
        assert.equal(messages.length, ++count);
        const text = messages.at(-1);
        assert.ok(
          text.includes(
            role ? "Game/RoleModel/42.txt" : "Game/ExtraAnim/A.txt",
          ),
        );
        assert.ok(text.includes(role ? saved.ModelName : saved.EffectName));
        assert.ok(text.includes(role ? (frame ? "idle" : "walk") : "循环"));
        if (effect) {
          assert.match(text, /extra-animation-art-design/);
          assert.match(text, /「循环」（第1段）/);
          assert.match(text, /画面类型：完整背景\n播放方式：循环播放\n图片尺寸：320 × 180\n帧数：24\n每帧时长：0\.08 秒\n\n我的要求：蓝光$/);
          continue;
        }
        if (!frame && role && !replace) {
          assert.equal(text, "使用 2d-animation-design。请为当前模组 Game/RoleModel/42.txt 中的「" + saved.ModelName + "」制作「行走」（动作键 walk）动画。\n\n我的要求：蓝光");
          continue;
        }
        assert.ok(text.includes(!frame && role ? "第2段" : "第1段"));
        assert.ok(text.includes(frame ? "第2帧" : "整段动画"));
        assert.ok(
          text.includes(replace ? (frame ? "D:/帧.png" : "D:/序列/") : "蓝光"),
        );
        assert.ok(text.startsWith(role ? "使用 2d-animation-design。" : "使用 extra-animation-art-design。"));
        if (replace) assert.doesNotMatch(text, /等我确认|确认后再应用/);
        if (frame) {
          assert.match(text, /请只.*第2帧，保留其他帧和播放设置/);
        } else assert.match(text, /保留其他动作和定位点/);
      }
    }
    assert.equal(load(file), original);
    await clip.getByLabel("循环播放").click();
    await ask.click();
    await panel.getByText("保存并继续").click();
    assert.equal((await sent()).length, count);
    await panel.getByLabel("动画描述").fill("重试测试");
    await page.evaluate(() => (window.offline = true));
    await submit.click();
    await panel.getByText(/发送失败/).waitFor();
    assert.equal(await panel.getByLabel("动画描述").inputValue(), "重试测试");
    await page.evaluate(() => (window.offline = false));
    await submit.click();
    await panel.getByText(/已发送/).waitFor();
    assert.equal((await sent()).length, count + 2);
    if (!role) assert.match((await sent()).at(-1), /画面类型：由 AI 判断\n播放方式：只播放一次/);
  }
  const iconRow = {
    Path: "Resources/Texture/SceneTexture/OTS_SewingBasket",
    Ext: ".png",
  };
  writeFileSync(
    path.join(mod, game, "../InternalConfigure.txt"),
    JSON.stringify({
      ResourceReferenceConfigure: {
        value: {
          ResourceMap: {
            1021: [{ Key: "basket", ...iconRow }],
            1004: [
              { Key: "lamp", ...iconRow },
              { Key: "icon_item_xiongzhen", ...iconRow },
              { Key: "missing", Path: "../unsafe", Ext: ".png" },
            ],
          },
        },
      },
    }),
  );
  mkdirSync(path.dirname(itemPath), { recursive: true });
  writeFileSync(itemPath, JSON.stringify({ Data: { value: item } }));
  writeFileSync(
    target,
    JSON.stringify({
      Data: { value: { Id: 73701, Name: { InputText: "测试战技" } } },
    }),
  );
  Object.assign(shims, {
    "../path-authorization":
      'import path from "node:path"; export function assertPathAllowed(p){if(!path.resolve(p).startsWith(' +
      JSON.stringify(cwd + path.sep) +
      '))throw Error("scope")}',
    "../editor-mod-root":
      "export function requireEditorModRoot(){throw Error()}",
    "../session-reader":
      "export const getSessionEntries=()=>[],resolveSessionPath=()=>null",
    "../file-suggestions":
      "export class FileSuggestionRequestError extends Error{};export const IGNORED_NAMES=new Set(),fileSuggestionService={}",
  });
  const backend = await bundle(
    'export * from "./src/main/editor-tools";export * from "./src/agent-host/editor-change";export * from "./src/agent-host/handlers/files";',
    "node",
  );
  const file = path.join(cwd, "backend.cjs");
  writeFileSync(file, backend);
  const extension = await require("jiti")
    .createJiti(import.meta.url, { fsCache: false })
    .import(path.join(repo, ".pi/extensions/dp-apply-fields.ts"));
  const tools = require(file),
    files = tools.createFileHandlers({});
  const commands = new Map();
  const ext = path.join(cwd, ".pi/extensions/dp-apply-fields.ts");
  mkdirSync(path.dirname(ext), { recursive: true });
  writeFileSync(ext, "");
  extension.default({
    registerCommand(name, command) {
      commands.set(name, {
        ...command,
        sourceInfo: { scope: "project", path: ext },
      });
    },
  });
  const inner = {
    sessionManager: {
      getEntries: () => [
        { type: "custom", customType: "mod", data: { modPath: mod } },
      ],
    },
    extensionRunner: {
      createCommandContext: () => ({}),
      getCommand: (name) => commands.get(name),
    },
    sendCustomMessage: async () => {},
  };
  const editor = tools
    .loadEditorTools(cwd, filePath)
    .find((t) => t.id === "character");
  assert.ok(editor, "not discovered");
  assert.ok(tools.findEditorTool(cwd, editor.key, filePath));
  assert.equal(tools.findEditorTool(cwd, editor.key, target), undefined);
  const silver = path.join(mod, game, "Item/906001.txt");
  const silverRaw = load(
    path.join(repo, "reference/old_tailor_shop", game, "Item/906001.txt"),
  );
  writeFileSync(silver, silverRaw);
  const itemEditor = tools
    .loadEditorTools(cwd, silver)
    .find((t) => t.id === "item");
  assert.ok(itemEditor, "item editor not discovered");
  assert.equal(tools.findEditorTool(cwd, itemEditor.key, filePath), undefined);
  Object.assign(shims, {
    "@/i18n": "export const useI18n=()=>({t:k=>k,language:'zh'})",
    "@/hooks/useTheme": "export const useTheme=()=>({isDark:false})",
    "@/lib/theme-font": "export const resolveThemeFontFamily=()=>''",
    "@/lib/file-watch-client":
      "export function watchFile(p,o){window.externalChange=o.onChange;return ()=>{}}",
    "@/lib/api-client":
      "export async function call(k,p){let r=await window.rpc(k,p);if(r.failure)throw Object.assign(new Error(r.failure),{code:r.code});return r.result}",
    "@/lib/agent-client":
      "export async function sendAgentCommand(id,command){if(command.action==='get_candidates'&&window.failIndex)throw Error('offline');if(command.action==='get_image'){(window.previews??=[]).push({reference:command.params});await window.waitForImage?.(command.params);return {result:{data:window.fixturePng,encoding:'base64',mime:'image/png'}}}if(command.type==='apply_editor_change'){const r=await window.rpc('agent.command',command);if(r.failure)throw Object.assign(new Error(r.failure),{code:r.code});return r.result}throw Error('unexpected command')}",
    "@/hooks/useSendPromptToOwner":
      "export const useSendPromptToOwner=()=>async text=>{(window.sent??=[]).push(text);return {ok:!window.offline,code:'OFFLINE'}}",
  });
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const errors = [];
  async function checkSceneHelp(panel) {
    const missing = await panel.evaluate((p) =>
      Array.from(p.querySelectorAll("input:not([type=file]),textarea,select"))
        .filter(
          (c) =>
            !c.closest(".art") &&
            !document
              .getElementById(c.getAttribute("aria-describedby"))
              ?.textContent.trim(),
        )
        .map(
          (c) =>
            c.getAttribute("aria-label") ||
            c.parentElement.textContent.slice(0, 20),
        ),
    );
    assert.deepEqual(missing, []);
  }
  async function openEditor(editor, filePath, failIndex = false) {
    const ui = await bundle(
      'import {createRoot} from "react-dom/client";import {EditorHost} from "./src/renderer/components/EditorHost";window.piBridge={createEditorFrame:async()=>"/editor/index.html",releaseEditorFrame:async()=>{}};createRoot(document.body).render(<EditorHost {...' +
        JSON.stringify({ editor, cwd, filePath }) +
        "} onDirty={d=>window.dirty=d} onOpenFile={async p=>{if(window.dirty){window.cancelled=p;return false}window.opened=p;return true}}/>);",
      "browser",
    );
    const page = await browser.newPage();
    if (editor.id === "extra_anim") await page.addInitScript(() => {
      const second = new Promise(resolve => { window.releaseExtra = resolve; });
      window.waitForImage = ref => JSON.parse(ref).sprite === "01 1" ? second : undefined;
    });
    await page.addInitScript(
      (data) => (window.fixturePng = data),
      readFileSync(path.join(mod, png)).toString("base64"),
    );
    page.setDefaultTimeout(4000);
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.error(e.message);
    });
    await page.exposeFunction("rpc", async (k, p) => {
      if (k === "agent.command" && p.action === "room_scene") {
        page.sceneReads = (page.sceneReads || 0) + 1;
        await page.holdScene;
      }
      if (k === "sessions.boundToPath")
        return { result: { sessionId: "fixture" } };
      try {
        if (k === "agent.command")
          return {
            result: await tools.executeEditorChange(
              inner,
              cwd,
              tools.parseEditorChange(p),
            ),
          };
        return { result: await files[k.split(".")[1]](p) };
      } catch (e) {
        return { failure: e.message, code: e.code };
      }
    });
    await page.route("http://localhost/**", (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === "/")
        return route.fulfill({
          contentType: "text/html",
          body: "<style>html,body{height:100%;margin:0}</style><body></body>",
        });
      const asset = tools.resolveEditorAssetPath(
        editor.dir,
        url.pathname.slice(8),
      );
      if (!asset) return route.abort();
      return route.fulfill({
        path: asset,
        headers: {
          "Content-Security-Policy": tools.EDITOR_CSP.replaceAll(
            "app:",
            "http://localhost",
          ),
        },
      });
    });
    await page.goto("http://localhost/");
    await page.evaluate((value) => (window.failIndex = value), failIndex);
    await page.addScriptTag({ content: ui });
    return page;
  }
  {
    const root = path.join(mod, game, "../GameModules/Park/Room");
    mkdirSync(root, { recursive: true });
    const square = path.join(root, "Square.txt");
    const tag = { Localization_ButtonName: { InputText: "调查游客" }, Localization_ButtonDes: { InputText: null },
      ActionCostLimit: { ActionCost: 1, LimitCount: 1, NoCostChecks: [] }, TagChecks: [], Opts: [] };
    const original = JSON.stringify({
      Room: { value: { __type: "MeshRoomConfig,Assembly-CSharp", RoomKey: "Square", ModuleKey: "Park", Position: { x: 1, y: 2 } } },
      Design: { value: { components: [{ __type: "MOD_Data_Node,Assembly-CSharp", Key: "search",
        EventData: { Search: { SearchTags: [tag] } } }] } },
    });
    writeFileSync(square, original);
    const tool = tools.loadEditorTools(cwd, square).find(t => t.id === "room");
    const page = await openEditor(tool, square), f = page.frameLocator("iframe");
    await f.locator(".special-room .search-pick").click();
    await f.getByText("按钮与消耗", { exact: true }).click();
    await keptControl(f.getByLabel("每次消耗", { exact: true }), async () => {
      const value = f.getByLabel("每次消耗", { exact: true });
      await value.fill("3");
      await value.blur();
    });
    await f.locator("#save").click();
    await f.locator("#status").filter({hasText:"已保存"}).waitFor();
    assert.equal(load(square), original.replace('"ActionCost":1', '"ActionCost":3'));
    await f.getByText("添加搜索选项", {exact:true}).click();
    await f.getByLabel("新选项名称").fill("查看告示");
    await f.getByRole("button", {name:"添加",exact:true}).click();
    await f.locator(".search-pick").filter({hasText:"查看告示"}).waitFor();
    await f.locator(".special-room [data-act='append:0']").first().click();
    await f.locator("[data-act='make:wait']").click();
    await f.locator("[data-act=accept]").click();
    await f.locator("#code").click();
    const saved = JSON.parse(await f.locator("#source").inputValue());
    assert.equal(saved.Design.value.components[0].EventData.Search.SearchTags[1].Opts.length, 1);
    await page.close();
    const booth = path.join(root, "Booth.txt");
    const trigger = (State, InputText) => ({
      Type:3, ConfigChecks:[{__type:"RecordCheck,Assembly-CSharp",Type:1,WorldKey:"投币成功",State}],
      ConfigFuncs:[{ __type:"GamePlayEvent.ShowNarratorOption,Assembly-CSharp", Localization_Des:{InputText} }],
    });
    const bound = { _ES3Ref:"32556999010000011", Key:"转盘", EventData:{Triggers:[trigger(1,"请投币"),trigger(0,"可以拨号")]} };
    const source = JSON.stringify({
      Room:{value:{__type:"VisualRoomConfig,Assembly-CSharp",RoomKey:"Booth",ModuleKey:"Park",CameraSize:3}},
      Design:{value:{components:[{__type:"SceneObjectBindComponent,Assembly-CSharp",NodeList:[bound,bound],SceneList:[]}],
        children:[{components:[{...bound,__type:"MOD_Data_Node,Assembly-CSharp"}]}]}},
    });
    writeFileSync(booth,source);
    const visual = await openEditor(tool,booth);
    const viewer = visual.frameLocator("iframe");
    const dials = viewer.locator(".visual-room nav button");
    await dials.nth(1).click();
    assert.equal(await viewer.locator('.special-tree button[data-group="hot"]').count(),1);
    await viewer.locator(".visual-variant").filter({hasText:"已投币"}).click();
    await viewer.locator("#flow").filter({hasText:"可以拨号"}).waitFor();
    assert.equal(await viewer.locator("#save").isDisabled(),true);
    await viewer.locator("#flow [data-act^='params:']").first().click();
    await viewer.locator("#pop textarea").first().fill("请拨号");
    await viewer.locator("#pop [data-act=accept]").click();
    await dials.first().click();
    await viewer.locator("#flow").filter({hasText:"请拨号"}).waitFor();
    await viewer.locator("#code").click();
    const {components,children} = JSON.parse(await viewer.locator("#source").inputValue()).Design.value;
    for (const copy of components[0].NodeList) assert.deepEqual(copy.EventData, children[0].components[0].EventData);
    assert.equal(components[0].NodeList[0].EventData.Triggers[1].ConfigFuncs[0].Localization_Des.InputText,"请拨号");
    assert.equal(load(booth),source);
    await viewer.locator("#save").click();
    await viewer.locator("#status").filter({hasText:"已保存"}).waitFor({timeout:10000});
    const stored = JSON.parse(load(booth)).Design.value;
    const event = stored.children[0].components[0].EventData;
    assert.ok(event.Triggers[1].ConfigFuncs[0].Localization_Des.TarKey);
    for (const copy of stored.components[0].NodeList) assert.deepEqual(copy.EventData, event);
    await visual.close();
    const reopened = await openEditor(tool,booth), boothFrame = reopened.frameLocator("iframe");
    await boothFrame.locator(".visual-variant").filter({hasText:"已投币"}).click();
    await boothFrame.locator("#flow").filter({hasText:"请拨号"}).waitFor();
    assert.equal(await boothFrame.locator('.special-tree button[data-group="hot"]').count(),1);
    await reopened.close();
  }
  {
    async function stays(page, control, change) {
      const node = await control.elementHandle(),
        reads = page.sceneReads;
      await change();
      assert.equal(
        await node.evaluate((n) => n.isConnected),
        true,
        "editing must keep the field mounted",
      );
      assert.ok(reads > 0, "test must observe the initial scene load");
      assert.equal(page.sceneReads, reads, "local edit requested room_scene");
    }
    const base = path.join(repo, "reference/old_tailor_shop", game);
    const template = path.join(mod, game, "SceneTemplate/TailorWorkroom.txt"),
      room = path.join(
        mod,
        game,
        "../GameModules/OldTailorShop/Room/TailorShop.txt",
      );
    cpSync(path.join(base, "SceneTemplate/TailorWorkroom.txt"), template);
    cpSync(
      path.join(base, "../GameModules/OldTailorShop/Room/TailorShop.txt"),
      room,
    );
    const tool = tools.loadEditorTools(cwd, room).find((t) => t.id === "room");
    // A changed action may still show the same sprite. The inspector must refresh anyway.
    const outfit = path.join(mod, game, "RoleModel/Local.txt");
    mkdirSync(path.dirname(outfit), { recursive: true });
    const appearance = {
      __type: "RoleModelData,Project.Scripts.Runtime",
      ModelName: "裁缝外观", DefaultName: "idle",
      AnimationList: [{ Key:"idle", IsLoop:true, SpriteDatas:[] }],
    };
    const writeAppearance = () => writeFileSync(outfit, JSON.stringify({Data:{value:appearance}}));
    writeAppearance();
    const linkPage = await openEditor(tool, room);
    const linked = linkPage.frameLocator("iframe"), inspect = linked.locator(".inspector");
    await linked.locator('.tree button[data-group="人物"]').filter({hasText:"老太太"}).first().click();
    await inspect.locator("summary").filter({ hasText: "人物与外观" }).click();
    const look = inspect.getByLabel("人物外观", {exact:true});
    await look.focus();
    await look.selectOption("裁缝外观");
    await linked.locator(".add:enabled").waitFor();
    await inspect.locator("summary").filter({ hasText: "初始动作" }).click();
    await inspect.getByText("编辑外观 ↗", {exact:true}).waitFor();
    appearance.AnimationList.push({Key:"挥手", IsLoop:false, SpriteDatas:[]});
    writeAppearance();
    await inspect.getByText("刷新动作",{exact:true}).click();
    const initial = inspect.getByLabel("初始动作", {exact:true});
    await initial.selectOption("挥手");
    await inspect.getByText(/此动作还没有图片/).waitFor();
    await checkSceneHelp(inspect);
    const playback = inspect.getByLabel("播放方式", {exact:true});
    for (const key of ["return","inherit","repeat","return"])
      await stays(linkPage, playback, () => playback.selectOption(key));
    await inspect.getByLabel("战斗时沿用此动作").check();
    // No editor reopen required when the appearance gains frames.
    appearance.AnimationList[1].SpriteDatas = ["one","two"].map(Key => ({
      AnimSprite:{ReferenceType:1018,Key},ShowCount:2,
    }));
    await playback.selectOption("inherit");
    // Hold the second frame past the first frame's duration on a cold preview.
    await linkPage.evaluate(() => {
      const pending = new Promise(resolve => { window.releaseFrame = resolve; });
      window.waitForImage = ref => JSON.parse(ref).key === "two" ? pending : undefined;
    });
    appearance.AnimationList[0].SpriteDatas = [appearance.AnimationList[1].SpriteDatas[0]];
    writeAppearance();
    await inspect.getByText("刷新动作",{exact:true}).click();
    const scenePixels = () => linked.locator(".stage canvas").evaluate(canvas =>
      new Promise(resolve => requestAnimationFrame(() => resolve(canvas.toDataURL()))));
    const stopped = await scenePixels();
    await inspect.getByText("预览初始动作",{exact:true}).click();
    const frames = inspect.locator(".npc-playback > div");
    await frames.first().locator("img").waitFor();
    await linkPage.waitForTimeout(300);
    assert.ok(await frames.first().locator("img").isVisible(), "keep the last picture while the next frame loads");
    const localFrame = await scenePixels();
    assert.ok(localFrame !== stopped, "draw local NPC frames on the main canvas");
    // The same PNG cropped from a game atlas has a different origin.
    await inspect.evaluate(() => {
      HTMLImageElement.prototype.geometry = {
        ppu: 64, rectWidth: 80, rectHeight: 90, pivotX: 0.5, pivotY: 0, offsetX: 8, offsetY: 32,
      };
    });
    await linkPage.evaluate(() => window.releaseFrame());
    await frames.last().locator("img").waitFor();
    const cropped = await scenePixels();
    assert.ok(cropped !== stopped && cropped !== localFrame, "draw game frames at their original pivot on the main canvas");
    await inspect.evaluate(() => { delete HTMLImageElement.prototype.geometry; });
    await inspect.getByText("停止预览",{exact:true}).click();
    assert.ok(await scenePixels() === stopped, "stopping restores the original scene");
    await playback.selectOption("return");
    const readsBeforeReturn = linkPage.sceneReads;
    await inspect.getByText("预览初始动作",{exact:true}).click();
    await inspect.locator(".npc-playback .default-pose:not([hidden]) img").waitFor();
    assert.equal(linkPage.sceneReads, readsBeforeReturn, "returning to the default pose uses the current scene");
    await inspect.getByText("停止预览",{exact:true}).click();
    assert.equal(await scenePixels() === stopped, true);
    await playback.selectOption("repeat");
    // Click before the asynchronous canvas refresh completes, in both directions.
    for (const [key, count] of [["idle", 1], ["挥手", 2]]) {
      const started = await initial.evaluate((select, key) => {
        const panel = select.closest(".inspector");
        select.value = key;
        select.dispatchEvent(new Event("change", { bubbles: true }));
        [...panel.querySelectorAll("button")].find(b => b.textContent === "预览初始动作").click();
        return panel.querySelector(".npc-playback").childElementCount;
      }, key);
      assert.equal(started, count, "preview starts with the selected action");
      await linked.locator(".add:enabled").waitFor();
      assert.equal(await inspect.locator(".npc-playback > div").count(), count);
      await inspect.getByText("停止预览", {exact:true}).click();
    }
    await playback.selectOption("return");
    // While one pose is loading, switch again and start editing the room.
    const held = Promise.withResolvers();
    linkPage.holdScene = held.promise;
    const beforePoses = linkPage.sceneReads;
    for (const key of ["idle", "挥手", "idle", "挥手"])
      await initial.selectOption(key);
    await linked.locator(".settings").click();
    const travelField = inspect.getByLabel("允许从这里快速旅行", { exact: true });
    await travelField.focus();
    held.resolve();
    await linked.locator(".add:enabled").waitFor({ timeout: 10000 });
    assert.deepEqual({
      focused: await inspect.evaluate(el => el.contains(document.activeElement)),
      roomSettings: await travelField.isVisible(),
      coalesced: linkPage.sceneReads - beforePoses <= 2,
    }, { focused: true, roomSettings: true, coalesced: true });
    await linked.locator("#code").click();
    const source = await linked.locator("#source").inputValue();
    assert.match(source, /"SpriteAnimName"\s*:\s*"挥手"/);
    assert.match(source, /"IsEndToDefault"\s*:\s*true/);
    assert.match(source, /"UseDefaultAnimInBattle"\s*:\s*true/);
    assert.equal(source.match(/"AnimationList"/g)?.length, load(room).match(/"AnimationList"/g)?.length);
    // Saving remounts the canvas before the old request can finish.
    await linked.locator("#form").click();
    await linked.locator('.tree button[data-group="人物"]').filter({hasText:"老太太"}).first().click();
    await inspect.locator("summary").filter({ hasText: "初始动作" }).click();
    const saving = Promise.withResolvers();
    linkPage.holdScene = saving.promise;
    await initial.selectOption("idle");
    await linked.locator(".settings").click();
    const oldCanvas = await linked.locator(".stage canvas").elementHandle();
    await linked.locator("#save").click();
    await oldCanvas.waitForElementState("hidden");
    saving.resolve();
    await linked.locator(".add:enabled").waitFor({ timeout: 10000 });
    assert.ok(await travelField.isVisible(), "save must preserve the current room settings");
    await linkPage.close();
    cpSync(path.join(base, "../GameModules/OldTailorShop/Room/TailorShop.txt"), room);
    const page = await openEditor(tool, room),
      f = page.frameLocator("iframe");
    const before = load(template),
      panel = f.locator(".inspector");
    await f.getByRole("button", { name: "房间设置", exact: true }).click();
    await f.locator(".add:enabled").waitFor({ timeout: 10000 });
    const roomLight = f.getByLabel("灯光预览",{exact:true});
    await roomLight.selectOption("on");
    const linkedLight = f.locator('.tree details').filter({
      has: f.locator('summary button[data-group="灯光"]').filter({hasText:"贴图灯"})
    });
    assert.ok(await linkedLight.last().getByText(/多边形灯/).count());
    await roomLight.selectOption("raw");
    assert.equal(!!(await page.evaluate(()=>window.dirty)),false);
    await panel.locator("summary").filter({ hasText: "背景音乐" }).click();
    const music = panel.getByLabel("背景音乐", { exact: true });
    await music.waitFor();
    const travel = panel.getByLabel("允许从这里快速旅行", { exact: true });
    assert.equal(await travel.count(), 1);
    await checkSceneHelp(panel);
    const was = await travel.isChecked();
    await stays(page, travel, () => travel.setChecked(!was));
    const roomReads = page.sceneReads;
    for (const [action,value] of [["撤销",was],["重做",!was]]) {
      await f.getByRole("button",{name:action,exact:true}).click();
      assert.equal(await travel.isChecked(),value);
      assert.equal(page.sceneReads,roomReads);
    }
    await stays(page, travel, () => travel.setChecked(was));
    await music.focus();
    const total = await music.evaluate(() => index.options("music").length);
    assert.ok(total > 120);
    assert.equal(await music.locator("option").count(), total);
    assert.match(await music.innerText(), /游戏本体 · A Peaceful Time/);
    await panel.locator("summary").filter({ hasText: "战斗房" }).click();
    await panel.getByLabel("默认战斗房", { exact: true }).focus();
    assert.match(
      await panel.getByLabel("默认战斗房", { exact: true }).innerText(),
      /古宅_亚弗戈蒙/,
    );
    assert.doesNotMatch(await panel.innerText(), /（只读）/);
    const search = panel.getByLabel("搜索背景音乐");
    await stays(page, music, () => music.selectOption({ index: 1 }));
    await search.fill("游戏本体");
    assert.ok((await music.locator("option").count()) > 120);
    await search.fill("");
    assert.equal(await music.locator("option").count(), total);
    const filter=f.getByLabel("按类型筛选",{exact:true});
    assert.equal(await filter.count(),1);
    await filter.selectOption("人物");
    assert.ok(await f.locator('.tree button[data-group="人物"]').count());
    assert.equal(await f.locator('.tree button[data-group="交互点"]').count(),0);
    await filter.selectOption("");
    await f.locator(".tree summary").filter({ hasText: /当前房间 ·/ }).waitFor();
    await f.locator(".tree summary").filter({ hasText: /场景模板 ·/ }).click();
    await f
      .locator(".tree button")
      .filter({ hasText: "BasketWithThread" })
      .first()
      .click({ timeout: 12000 });
    await panel.getByText(/编辑场景模板/).waitFor();
    assert.equal(await panel.getByLabel("副本名称").count(), 0);
    assert.equal(
      await panel.getByLabel("水平位置", { exact: true }).count(),
      0,
    );
    const originalRoom = load(room);
    const interaction = async (name) => {
      await panel.getByLabel("互动名称", { exact: true }).fill(name);
      await panel.getByLabel("互动后显示的文字").fill(name + "的结果");
      await panel
        .getByRole("button", { name: "创建互动", exact: true })
        .click();
      await panel.locator(".caption-pane > summary").click({ timeout: 6000 });
      assert.equal(
        await panel.getByLabel("互动提示名称", { exact: true }).inputValue(),
        name,
      );
    };
    assert.equal(
      await panel
        .getByRole("button", { name: "添加互动", exact: true })
        .count(),
      1,
    );
    await panel.getByText("添加互动", { exact: true }).click();
    await interaction("观察针线篮");
    assert.equal(await panel.getByLabel("关联人物").inputValue(), "");
    await f
      .locator(".tree button")
      .filter({ hasText: "BasketWithThread" })
      .first()
      .click();
    await panel.getByText(/附近的互动 · 观察针线篮/).waitFor({ timeout: 3000 });
    const lady = f
      .locator('.tree button[data-group="人物"]')
      .filter({ hasText: "老太太" })
      .first();
    await lady.click();
    await panel.locator("summary").filter({ hasText: "人物与外观" }).click();
    assert.equal(
      await f
        .locator(".tree button")
        .filter({ hasText: /Sprite_Render|Sprite_Shadow/ })
        .count(),
      0,
    );
    await checkSceneHelp(panel);
    const hide = panel.getByLabel("出现时隐藏");
    await stays(page, hide, () => hide.check());
    await stays(page, hide, () => hide.uncheck());
    const dir = panel.getByLabel("人物朝向");
    await stays(page, dir, async () =>
      dir.selectOption((await dir.inputValue()) === "1" ? "0" : "1"),
    );
    const person = panel.getByLabel("人物", { exact: true });
    await person.focus();
    const originalPerson = await person.evaluate((s) => s.options[0].text);
    await stays(page, person, () => person.selectOption({ index: 1 }));
    await person.selectOption({ label: originalPerson });
    await panel.locator("summary").filter({ hasText: "相关物件" }).click();
    await panel.getByText(/已绑定的互动 · 与老太太说话/).waitFor({ timeout: 3000 });
    await panel.getByText("添加互动", { exact: true }).click();
    await interaction("询问来历");
    assert.equal(await panel.getByLabel("关联人物").inputValue(), "OldLady");
    await lady.click();
    await panel.locator("summary").filter({ hasText: "相关物件" }).click();
    await panel.getByText(/已绑定的互动 · 询问来历/).click();
    await panel.locator(".caption-pane > summary").click();
    await panel.getByLabel("互动提示名称", { exact: true }).waitFor();
    await f.getByRole("button", { name: "添加", exact: true }).click();
    await panel.getByRole("button", { name: "互动", exact: true }).click();
    await interaction("环顾四周");
    await f.locator(".add").click();
    await panel.getByRole("button", { name: "出生点", exact: true }).click();
    await panel.getByLabel("出生点名称").fill("后门入口");
    await panel.getByRole("button", { name: "创建出生点" }).click();
    await panel.getByText("后门入口", { exact: true }).first().waitFor();
    for (const kind of ["区域事件", "房间出口"]) {
      await f.getByRole("button", { name: "添加", exact: true }).click();
      await panel.getByRole("button", { name: kind, exact: true }).click();
      await panel.getByLabel("互动名称", { exact: true }).fill(kind);
      if (kind === "区域事件") {
        await panel.getByLabel("互动后显示的文字").fill("附近有脚印");
      } else {
        await panel
          .getByLabel("前往房间", { exact: true })
          .selectOption("TailorShop", { timeout: 4000 });
        await panel.getByLabel("到达位置（可选）").fill("SpawnPoint");
      }
      await panel
        .getByRole("button", { name: "创建" + kind, exact: true })
        .click();
      if (kind === "房间出口") await panel.locator(".caption-pane > summary").click();
      await panel
        .getByLabel(kind === "区域事件" ? "触发距离" : "互动提示名称", {
          exact: true,
        })
        .waitFor({ timeout: 6000 });
    }
    await f.locator("#save").click();
    await f
      .locator("#status")
      .filter({ hasText: "已保存" })
      .waitFor({ timeout: 10000 });
    assert.equal(load(template), before);
    const savedRoom = JSON.parse(load(room));
    const created = savedRoom.Design.value.children.find(
      (n) => n.name === "0",
    ).children;
    assert.equal(created.length, 6);
    for (const [i, n] of created.entries()) {
      const unit = n.components.find((c) =>
        c.__type.startsWith("MOD_Data_Node,"),
      );
      assert.equal(unit.BindNpc, i === 1 ? "OldLady" : null);
      assert.ok(savedRoom.Room.value.NodeKeys.includes(unit.Key));
      if (i === 3) {
        assert.equal(unit.IsBornNode, true);
        assert.deepEqual(unit.EventData.Tags.Tags, []);
        continue;
      }
      if (i === 4) {
        const trigger = unit.EventData.Triggers[0];
        assert.equal(trigger.Type, 8);
        assert.equal(
          trigger.ConfigFuncs[0].Localization_Des.InputText,
          "附近有脚印",
        );
        continue;
      }
      assert.equal(unit.InteractiveTip._ES3Ref, n.children[0]._ES3Ref);
      if (i === 5) {
        const exit = unit.EventData.Tags.Tags[0].Config.Opts[0];
        assert.equal(exit.RoomKey, "TailorShop");
        assert.equal(exit.Target_Node.TargetNodeKey, "SpawnPoint");
        continue;
      }
      assert.equal(
        unit.EventData.Tags.Tags[0].Config.Opts[0].Localization_Des.InputText,
        unit.NodeName.InputText + "的结果",
      );
    }
    assert.equal(
      new Set(savedRoom.Room.value.NodeKeys).size,
      savedRoom.Room.value.NodeKeys.length,
    );
    assert.equal(created[1].components[0].localPosition.x, 1);
    await f
      .locator(".tree button")
      .filter({ hasText: "BasketWithThread" })
      .first()
      .click();
    await panel.getByText(/编辑场景模板/).click();
    await page.waitForFunction(() =>
      window.opened?.endsWith("TailorWorkroom.txt"),
    );
    await page.close();
    writeFileSync(room, originalRoom);
    // A post-process foreground covers the basket. Only the tree should select it.
    const trMask = {__type:"Transform",localPosition:{x:0,y:0,z:0},
      localScale:{x:1,y:1,z:1},localRotation:{x:0,y:0,z:0,w:1}};
    const picture = (name,ref,group) => ({name,_ES3Ref:ref,components:[trMask,
      {__type:"UnityEngine.SpriteRenderer",sortingLayerName:group,size:{x:1,y:1}},
      {Config:{SpriteTexture:{ReferenceType:1021,Key:"basket"}}}]});
    const masked = path.join(path.dirname(room),"mask-test.txt");
    writeFileSync(masked,JSON.stringify({
      Room:{value:{__type:"ExploreRoomConfig,Assembly-CSharp",RoomKey:"mask-test",ModuleKey:"OldTailorShop"}},
      Design:{value:{name:"DesignRoot",components:[trMask],children:[
        {name:"开关",components:[trMask,{__type:"MOD_Data_Node,Assembly-CSharp",Key:"开关",
          EventData:{},Trans_Nodes:[{_ES3Ref:"43",name:"旧名称"}]}]},
        {name:"灯架",_ES3Ref:"43",components:[trMask]},
      ]}},
      Art:{value:{name:"root",components:[trMask,{__type:"PostProcessAutoAdjust,Assembly-CSharp",Lists:[{_ES3Ref:"42"}]}],
        children:[picture("篮子","41","Chara"),picture("mask","42","Front")]}}
    }));
    const maskPage = await openEditor(tool,masked);
    const mf = maskPage.frameLocator("iframe");
    const cover = mf.locator(".stage canvas[data-loaded='2']");
    await cover.waitFor({timeout:10000});
    await cover.click();
    assert.equal(await mf.locator('.tree button[aria-pressed="true"]').innerText(),"篮子");
    await mf.getByLabel("展开所有层级").click();
    await mf.locator(".tree button").filter({hasText:"mask"}).click();
    assert.equal(await mf.locator(".inspector h3").first().innerText(),"mask");
    await mf.locator(".tree button").filter({hasText:"开关"}).click();
    await mf.locator(".inspector summary").filter({hasText:"相关物件"}).click();
    await mf.getByText(/关联物件 · 灯架/).click();
    assert.equal(await mf.locator('.tree button[aria-pressed="true"]').innerText(),"灯架");
    await mf.getByText(/引用这里的节点 · 开关/).click();
    assert.equal(await mf.locator('.tree button[aria-pressed="true"]').innerText(),"开关");
    assert.ok(await mf.locator("#save").isDisabled());
    await maskPage.close();
    const extra = path.join(mod, game, "ExtraAnim/flash.txt");
    mkdirSync(path.dirname(extra), { recursive: true });
    const extraSource = JSON.stringify({ Data: { value: {
      __type: "CustomSpriteConfigData,Assembly-CSharp", EffectName: "烛光", DefaultPlayAnim: "常亮",
      AnimSpeed: 1, AnimationList: ["常亮", "熄灭"].map(AnimName => ({
        AnimName, IsLoop: true, ExtraAnims: ["one", "two"].map(Key => ({
          AnimSprite: { ReferenceType: 1023, Key }, ShowCount: 2,
        })),
      })),
    } } });
    writeFileSync(extra, extraSource);
    let art, ui, ins;
    const openTemplate = async () => {
      art = await openEditor(tool, template);
      ui = art.frameLocator("iframe");
      ins = ui.locator(".inspector");
      await ui.locator(".foot").getByLabel("灯光").waitFor({ timeout: 10000 });
    };
    const add = async (kind = "图片装饰") => {
      await ui.getByRole("button", { name: "添加", exact: true }).click();
      await ins.getByRole("button", { name: kind, exact: true }).click();
    };
    await openTemplate();
    await add("贴图动画");
    const chooseAnim = ins.getByLabel("贴图动画", { exact: true });
    assert.ok(await chooseAnim.locator('option[value="Fire_09"]').count());
    assert.ok(await chooseAnim.locator('option[value="回家大路"]').count());
    await chooseAnim.selectOption("烛光");
    await ins.getByRole("button", { name: "添加贴图动画" }).click();
    const clipSelect = ins.getByLabel("播放动画段", { exact: true });
    await clipSelect.waitFor({ timeout: 9000 });
    assert.equal(await clipSelect.inputValue(), "");
    await checkSceneHelp(ins);
    assert.equal(await ins.getByText("更换图片", {exact:true}).count(), 0);
    const previewReads = art.sceneReads;
    await clipSelect.selectOption("熄灭");
    await ins.getByRole("button", { name: "播放预览" }).click();
    await ins.getByText(/第 2 帧/).waitFor();
    await ins.getByRole("button", { name: "停止预览" }).click();
    assert.equal(previewReads, art.sceneReads);
    assert.equal(load(extra), extraSource);
    assert.equal(load(template), before);
    await ui.locator("#save").click();
    await ui.locator("#status").filter({hasText:"已保存"}).waitFor({timeout:12000});
    const findAnim = () => JSON.parse(load(template)).SceneTemplate.value.children
      .find(x=>x.name==="ArtRoot").children.find(x=>x.name==="烛光");
    assert.equal(findAnim().components.find(c=>c.ConfigName==="烛光").PlayAnimName, "熄灭");
    await ins.getByRole("button", { name: "编辑贴图动画" }).click();
    await art.waitForFunction(() => !!window.opened);
    assert.equal(path.resolve(await art.evaluate(()=>window.opened)), path.resolve(extra));
    await ins.getByRole("button", { name: "删除贴图动画" }).click();
    await ins.getByText("确认删除这个对象").click();
    await ui.locator("#save:enabled").waitFor({ timeout: 8000 });
    await ui.locator("#save").click();
    await ui.locator("#status").filter({hasText:"已保存"}).waitFor({timeout:12000});
    assert.equal(findAnim(), undefined);
    assert.equal(load(extra), extraSource);
    await art.close();
    writeFileSync(template, before);
    await openTemplate();
    const lighting = ui.getByLabel("灯光预览", {exact:true});
    for (const mode of ["on","off","compare","original","raw"]) {
      await lighting.selectOption(mode);
      assert.equal(await ui.getByLabel("光影对比分界").isVisible(),["compare","original"].includes(mode));
    }
    assert.equal(!!(await art.evaluate(() => window.dirty)), false);
    await lighting.selectOption("on");
    await ui.getByLabel("展开所有层级").click();
    const lamps = ui.locator('.tree button[data-group="灯光"]');
    const parentLamp = lamps.filter({hasText:"贴图灯"}).locator("..").locator("input");
    await parentLamp.uncheck();
    await lamps.filter({hasText:"点光源"}).click();
    const brightness = ins.getByLabel("亮度",{exact:true});
    const oldBrightness = await brightness.inputValue(), reads = art.sceneReads;
    await brightness.fill("0.32");
    await brightness.press("Enter");
    for (const [action,value] of [["撤销",oldBrightness],["重做","0.32"],["撤销",oldBrightness]]) {
      await ui.getByRole("button",{name:action,exact:true}).click();
      await ui.locator(".inspector:not([inert])").waitFor();
      assert.equal(await brightness.inputValue(),value);
      assert.equal(await parentLamp.isChecked(),false,"undo must retain preview-only switches");
      assert.equal(art.sceneReads,reads,"light history must not reload the scene");
    }
    // Keep the cookie light and its child off. The fixture needs no installed textures.
    const lampCount = n => ui.getByText(new RegExp(n + " / 5 盏灯生效")).first().waitFor({timeout:8000});
    await lampCount(2);
    await brightness.fill("0");
    await brightness.press("Enter");
    await lampCount(1);
    await ui.getByRole("button",{name:"撤销",exact:true}).click();
    await lampCount(2);
    const lampSwitch = ins.getByLabel("启用灯光物件",{exact:true});
    for (const active of [false,true]) {
      await lampSwitch.setChecked(active);
      await lampCount(active ? 2 : 1);
      assert.equal(await brightness.inputValue(),oldBrightness);
      assert.equal(await lampSwitch.isChecked(),active);
    }
    await parentLamp.check();
    await lighting.selectOption("raw");
    await lamps.filter({hasText:"备用全局光"}).click();
    assert.equal(await lampSwitch.count(),0);
    assert.equal(await ins.getByLabel("照亮半径").count(),0);
    await ins.getByText("关闭光影效果，或没有其他全局光生效时，用它照亮整个场景。", {exact:true}).waitFor();
    await ui.getByRole("button", { name: "场景设置", exact: true }).click();
    assert.equal(
      await ins.getByText("使用此模板的房间", { exact: true }).count(),
      1,
    );
    assert.doesNotMatch(
      await ui.locator("body").innerText(),
      /共用布景|公用布景/,
    );
    await ui
      .locator(".tree button")
      .filter({ hasText: "BasketWithThread" })
      .first()
      .click();
    assert.equal(await ui.getByLabel("辅助框", { exact: true }).count(), 0);
    assert.equal(await ins.getByText(/辅助框|设为触发器/).count(), 0);
    await checkSceneHelp(ins);
    await ins.getByRole("button",{name:"添加子图片"}).click();
    assert.match(await ins.getByLabel("放置位置").locator("option:checked").innerText(),/BasketWithThread/);
    await ins.getByRole("button",{name:"返回物件"}).click();
    const x = ins.getByLabel("水平位置", { exact: true });
    const original = await x.inputValue();
    for (const v of ["1.7", original])
      await stays(art, x, async () => {
        await x.fill(v);
        await x.press("Enter");
      });
    await lighting.selectOption("on");
    await ui.getByLabel("展开所有层级").click();
    await parentLamp.uncheck();
    for (const [group, name] of [
      ["禁行区域", "新边界"],
      ["灯光", "新灯"],
    ]) {
      await add(group);
      await ins.getByLabel("对象名称").fill(name);
      await ins
        .getByRole("button", { name: "添加" + group, exact: true })
        .click();
      await ins.getByText(name, { exact: true }).first().waitFor();
      if (group === "禁行区域") {
        assert.equal(await parentLamp.isChecked(),false,"adding a boundary must retain the lamp trial");
        await ui.getByLabel("展开所有层级").click();
        await parentLamp.check();
      }
      if (group === "灯光") {
        await lighting.selectOption("on");
        await ins.getByLabel("外圈角度").fill("145");
        await ins.getByLabel("外圈角度").press("Enter");
        await ins.getByText("照亮哪些图层", {exact:true}).click();
        await ins.getByLabel("照亮前景").uncheck();
        await lighting.selectOption("raw");
      }
      await ins.getByRole("button", { name: "复制" + group }).click();
      await ins
        .getByText(name + " 副本", { exact: true })
        .first()
        .waitFor();
      await ins.getByRole("button", { name: "删除" + group }).click();
      await ins.getByText("确认删除这个对象").click();
      await ui
        .locator(".tree button")
        .filter({ hasText: new RegExp("^(点光源 · )?" + name + "$") })
        .waitFor();
    }
    await add();
    const localArt = ins
      .getByLabel("布景图片", { exact: true })
      .locator('option[value="basket"]');
    assert.equal(await localArt.innerText(), "当前 Mod · basket");
    await ins.getByLabel("对象名称").fill("新装饰");
    await ins.getByText("AI 生成图片", { exact: true }).click();
    await ins.getByLabel("绘图要求").fill("红色线团");
    await ins.getByText("生成图片", { exact: true }).click();
    assert.equal(await art.evaluate(() => window.sent?.length ?? 0), 0);
    await ins
      .getByLabel("本地 PNG", { exact: true })
      .setInputFiles(path.join(mod, png));
    await ins.getByText("确认添加", { exact: true }).click();
    await ins.getByText("新图片尚未保存").waitFor({ timeout: 9000 });
    assert.equal(load(template), before);
    await ui.locator("#save").click();
    await ui
      .locator("#status")
      .filter({ hasText: "已保存" })
      .waitFor({ timeout: 12000 });
    const children = JSON.parse(load(template)).SceneTemplate.value.children;
    const basket = (nodes) =>
      nodes
        .find((n) => n.name === "ArtRoot")
        .children.find((n) => n.name === "BasketWithThread");
    assert.ok(
      basket(children).components.some((c) =>
        c.__type.startsWith("UnityEngine.BoxCollider,"),
      ),
    );
    assert.deepEqual(
      basket(children),
      basket(JSON.parse(before).SceneTemplate.value.children),
    );
    for (const [parent, name] of [
      ["PathFindRoot", "新边界"],
      ["LightRoot", "新灯"],
      ["ArtRoot", "新装饰"],
    ]) {
      const rows = children
        .find((n) => n.name === parent)
        .children.filter((n) => n.name.startsWith(name));
      assert.deepEqual(
        rows.map((n) => n.name),
        [name],
      );
      if (parent === "LightRoot") {
        const [,light,custom] = rows[0].components;
        assert.equal(light.m_PointLightOuterAngle,145);
        assert.equal(custom.Config.OuterSpotAngle,145);
        assert.deepEqual(light.m_ApplyToSortingLayers,[0,1679819639,-311234991]);
      }
      if (parent === "ArtRoot") {
        const parts = rows[0].components;
        assert.equal(parts[1].sortingLayerName, "Chara");
        assert.equal(parts[2].Config.SortName, "Chara");
      }
    }
    await ui.locator(".foot").getByLabel("灯光").waitFor();
    await add();
    await ins.getByLabel("对象名称").fill("新摆设");
    await ins.getByText("AI 生成图片", { exact: true }).click();
    await ins.getByLabel("绘图要求").fill("红色线团");
    await ins.getByText("生成图片", { exact: true }).click();
    await art.waitForFunction(() => window.sent?.length === 1);
    const msg = await art.evaluate(() => window.sent[0]);
    for (const str of [
      "TailorWorkroom.txt",
      "新摆设",
      "红色线团",
      "996494714501326819",
    ])
      assert.ok(msg.includes(str));
    assert.match(msg, /放置位置：场景模板，父物件编号 996494714501326819，场景坐标/);
    assert.match(msg, /。\n\n我的要求：红色线团$/);
    const shelf = ui.locator(".library");
    await shelf.getByRole("button",{name:"展开素材库"}).click();
    await shelf.getByText("最近使用").click({timeout: 5000});
    const disk = load(template);
    await shelf.locator("input[type=file]").setInputFiles(["Blue", "Red"].map(name=>({
      name:name+".png", mimeType:"image/png",buffer:readFileSync(path.join(mod,png)),
    })));
    const tile = (name)=>shelf.locator(".tile[draggable=true]").filter({hasText:name});
    await tile("Blue").waitFor({timeout:10000});
    assert.equal(load(template),disk);
    await shelf.getByText("最近使用").click();
    assert.equal(await shelf.locator(".tile").count(),0);
    await shelf.getByText("我的素材").click();
    await tile("Blue").dragTo(ui.locator(".stage canvas"));
    await ins.getByText("Blue",{exact:true}).first().waitFor({timeout:10000});
    await shelf.locator(".put").click();
    await ins.getByText("Blue 2",{exact:true}).first().waitFor({timeout:10000});
    await tile("Red").click();
    await shelf.locator(".swap").click();
    await ins.locator('select[aria-label="布景图片"] option:checked')
      .filter({hasText:"Red_"}).waitFor({state:"attached",timeout:10000});
    await shelf.getByText("最近使用").click();
    assert.deepEqual(await shelf.locator(".tile div").allTextContents(),["Red","Blue"]);
    assert.equal(load(template),disk);
    await ui.locator("#save").click();
    await ui.locator("#status").filter({hasText:"已保存"}).waitFor({timeout:12000});
    const items=JSON.parse(load(template)).SceneTemplate.value.children.find(n=>n.name==="ArtRoot").children;
    for(const [id,key] of [["Blue","Blue_"],["Blue 2","Red_"]])
      assert.ok(items.find(n=>n.name===id).components[2].Config.SpriteTexture.Key.startsWith(key));
    const keyFor = id => items.find(n=>n.name===id).components[2].Config.SpriteTexture.Key;
    const layout = [
      {name:"背景",key:keyFor("Blue"),width:416,height:352,x:0,y:0},
      {name:"药柜",key:keyFor("Blue 2"),width:41,height:40,x:30,y:20},
    ];
    writeFileSync(path.join(mod,".scene-layouts.json"),JSON.stringify([layout]));
    const beforeGroup=load(template);
    await shelf.getByText("整套场景",{exact:true}).click({timeout:5000});
    const replaceScene = shelf.getByLabel("替换原有场景");
    assert.equal(await replaceScene.isChecked({timeout:4000}),false);
    await replaceScene.check();
    const putSet = shelf.getByText("按原图摆放",{exact:true});
    await putSet.click({timeout:5000});
    const transparent = ui.locator(".tree button").filter({hasText:"透明 · Blue 2"});
    await transparent.waitFor({timeout:10000});
    assert.equal(load(template),beforeGroup);
    await transparent.click();
    const opacity = ins.getByLabel("不透明度",{exact:true});
    assert.equal(await opacity.inputValue(),"0");
    await opacity.fill("1");
    await opacity.press("Enter");
    await transparent.waitFor({state:"detached"});
    const undoScene = ui.getByRole("button",{name:"撤销",exact:true});
    await undoScene.click();
    await transparent.waitFor();
    await undoScene.click();
    await transparent.waitFor({state:"detached"});
    assert.equal(await ui.locator(".tree").getByText("药柜",{exact:true}).count(),0);
    await replaceScene.uncheck();
    await putSet.click({timeout:5000});
    await shelf.getByText(/已摆放/).waitFor({timeout:10000});
    assert.equal(load(template),beforeGroup);
    await ui.locator("#save").click();
    await ui.locator("#status").filter({hasText:"已保存"}).waitFor({timeout:12000});
    const updated=JSON.parse(load(template)).SceneTemplate.value.children.find(n=>n.name==="ArtRoot").children;
    assert.deepEqual(updated.slice(0,-1),items);
    const group=updated.at(-1), [bg,cabinet]=group.children;
    assert.equal(bg.components[1].sortingLayerName,"BG");
    assert.equal(cabinet.components[2].Config.SpriteTexture.Key,layout[1].key);
    assert.equal(cabinet.components[0].parent._ES3Ref,group.transformID);
    assert.deepEqual(cabinet.components[0].localPosition,{x:-157.5/64,y:116/64,z:0});
    assert.equal(cabinet.components[1].sortingOrder,0);
    assert.equal(cabinet.components[1].spriteSortPoint,1);
    assert.deepEqual(cabinet.components[2].Config.SpritePivot,{x:.5,y:0});
    const savedSet=load(template);
    const probe=ui.getByRole("button",{name:"人物遮挡预览",exact:true});
    await ui.locator(".tree").getByText("药柜",{exact:true}).first().click({timeout:5000});
    await ins.getByLabel("显示层级",{exact:true}).waitFor();
    await probe.click({timeout:4000});
    const stage=ui.locator(".stage canvas");
    const box=await stage.boundingBox();
    const footX=box.x+box.width/2, footY=box.y+box.height/2;
    await art.mouse.move(footX,footY);
    await art.mouse.down();
    await art.mouse.move(footX+50,footY,{steps:4});
    await art.mouse.up();
    await stage.click({position:{x:20,y:20}});
    assert.equal(await probe.getAttribute("aria-pressed"),"true");
    assert.equal(await ins.locator("h3").filter({hasText:"药柜"}).count(),0,
      "preview must pass ordinary canvas clicks to scene selection");
    assert.ok(await stage.evaluate(async canvas=>{
      await new Promise(requestAnimationFrame);
      const r=devicePixelRatio;
      const pixels=canvas.getContext("2d").getImageData(canvas.width/2+40*r,canvas.height/2-10*r,20*r,20*r).data;
      return pixels.some((v,i)=>i%4===0 && v===117 && pixels[i+1]===255 && pixels[i+2]===239);
    }),"the foot ring must stay at the drag destination after selecting another object");
    await probe.click();
    assert.equal(load(template),savedSet);
    await ui.locator(".tree").getByText("药柜",{exact:true}).first().click({timeout:5000});
    const channel=ins.getByLabel("显示层级",{exact:true});
    await channel.selectOption("Front",{timeout:5000});
    const orderInput=ins.getByLabel("前后顺序",{exact:true});
    await orderInput.fill("7");await orderInput.press("Enter");
    await ins.locator("summary").filter({hasText:"地面阴影"}).click({timeout:5000});
    await ins.getByRole("button",{name:"添加地面阴影"}).click({timeout:6000});
    await ins.locator("h3").filter({hasText:"地面阴影"}).waitFor({timeout:10000});
    assert.equal(await ins.getByText("添加地面阴影",{exact:true}).count(),0,
      "a shadow must not offer to add another shadow");
    const cabinetRow=ui.locator(".tree button").filter({hasText:"药柜"}).first();
    const shadowRow=ui.locator(".tree button").filter({hasText:"地面阴影"});
    const cabinetGroup=cabinetRow.locator("xpath=ancestor::details[1]");
    await cabinetGroup.getByText("地面阴影",{exact:true}).waitFor({timeout:4000});
    const byName=ui.getByLabel("搜索场景中的对象");
    await byName.fill("地面阴影");
    assert.ok(await cabinetRow.isVisible());
    await byName.fill("");
    await ui.getByRole("button",{name:"收起所有层级"}).click();
    assert.equal(await shadowRow.isVisible(),false);
    await ui.getByRole("button",{name:"展开所有层级"}).click();
    await shadowRow.click();
    assert.equal(load(template),savedSet);
    await ui.locator("#save").click();
    await ui.locator("#status").filter({hasText:"已保存"}).waitFor({timeout:12000});
    const furniture=JSON.parse(load(template)).SceneTemplate.value.children.find(n=>n.name==="ArtRoot").children.at(-1).children[1];
    assert.equal(furniture.components[1].sortingLayerName,"Front");
    assert.equal(furniture.components[2].Config.SortName,"Front");
    assert.equal(furniture.components[1].sortingOrder,7);
    assert.equal(furniture.components[2].Config.SortOrder,7);
    const shadow=furniture.children[0];
    assert.equal(shadow.components[0].parent._ES3Ref,furniture.transformID);
    assert.equal(shadow.components[1].sortingLayerName,"BG");
    assert.equal(shadow.components[1].color.a,.4);
    assert.ok(load(path.join(mod,game,"../InternalConfigure.txt")).includes(shadow.components[2].Config.SpriteTexture.Key));
    await ui.getByRole("button",{name:"新建分组"}).click();
    await ui.getByLabel("分组名称").fill("药房");
    await ui.getByRole("button",{name:"创建分组"}).click();
    const folder=ui.locator(".tree").getByText("药房",{exact:true});
    await folder.waitFor({timeout:6000});
    await shelf.getByRole("button",{name:"收起",exact:true}).click();
    await shelf.getByRole("button",{name:"展开素材库"}).waitFor();
    await folder.evaluate(e=>e.scrollIntoView({block:"center"}));
    await cabinetRow.dragTo(folder);
    await folder.locator("xpath=ancestor::summary[1]/..").getByText("药柜",{exact:true}).waitFor({timeout:6000});
    await ui.locator("#save").click();
    await ui.locator("#status").filter({hasText:"已保存"}).waitFor({timeout:12000});
    const roomArt=JSON.parse(load(template)).SceneTemplate.value.children.find(n=>n.name==="ArtRoot");
    const pharmacy=roomArt.children.find(n=>n.name==="药房");
    assert.equal(pharmacy.children[0].components[0].parent._ES3Ref,pharmacy.transformID);
    assert.deepEqual(pharmacy.children[0].children,[shadow]);
    await art.close();
    const tr = {
      __type: "Transform",
      localPosition: { x: 0, y: 0, z: 0 },
      localScale: { x: 1, y: 1, z: 1 },
      localRotation: { x: 0, y: 0, z: 0, w: 1 },
    };
    const slot = { ...tr, _ES3Ref: "62" };
    writeFileSync(
      room,
      JSON.stringify({
        Room: {
          value: {
            __type: "BattleRoomConfig,Assembly-CSharp",
            RoomKey: "TailorShop",
            ModuleKey: "OldTailorShop",
            CameraSize: 3,
          },
        },
        BattleLight: {value:{name:"LightRoot",components:[tr],children:[{
          name:"战场灯", components:[tr,{__type:"UnityEngine.Rendering.Universal.Light2D,Unity",
            m_LightType:4,m_Color:{r:1,g:1,b:1,a:1},m_Intensity:1,m_ApplyToSortingLayers:[0]}]
        }]}},
        Design: {
          value: {
            name: "root",
            components: [
              tr,
              {
                __type: "BattleRoomNodeData,Assembly-CSharp",
                HeroPosDatas: [{ Type: 1, PosNodes: [slot] }],
              },
            ],
            children: [{ name: "队伍", components: [tr], children:[{ name: "pos", components: [slot] }] }],
          },
        },
      }),
    );
    const battle = await openEditor(tool, room),
      bf = battle.frameLocator("iframe");
    await bf
      .locator(".tree button")
      .filter({ hasText: "我方 1 号位" })
      .click({ timeout: 9000 });
    assert.ok(await bf.locator(".tree summary").filter({hasText:"队伍"}).isVisible());
    await bf.getByLabel("灯光预览",{exact:true}).selectOption("on");
    await bf.getByLabel("试灯 · 战场灯").uncheck();
    assert.equal(!!(await battle.evaluate(()=>window.dirty)),false);
    const bx = bf.getByLabel("水平位置", { exact: true });
    await stays(battle, bx, async () => {
      await bx.fill("2");
      await bx.press("Enter");
    });
    const battleReads = battle.sceneReads;
    for (const [action,value] of [["撤销","0"],["重做","2"]]) {
      await bf.getByRole("button",{name:action,exact:true}).click();
      assert.equal(await bx.inputValue(), value);
      assert.equal(battle.sceneReads,battleReads);
      assert.equal(await bf.getByLabel("试灯 · 战场灯").isChecked(),false);
    }
    await bf.locator("#code").click();
    assert.equal(
      JSON.parse(await bf.locator("#source").inputValue()).Design.value
        .components[1].HeroPosDatas[0].PosNodes[0].localPosition.x,
      2,
    );
    await battle.close();
    writeFileSync(room, originalRoom);
  }
  async function checkPicture(page, f, usage, key) {
    const button = f.locator(
      usage === "模组封面"
        ? '[data-art-toggle="IntroduceConfig.ModuleCoverReference.Key"]'
        : usage === "伙伴头像"
          ? '[data-art-toggle="HeadCoverIcon.Key"]'
          : "[data-art-toggle]",
    );
    await f.locator("#profile").waitFor({ state: "attached" });
    assert.equal(await button.count(), 1, usage);
    await button.evaluate((b) => {
      b.closest("details")?.setAttribute("open", "");
    });
    await button.click();
    const art = button.locator("..").locator("..");
    assert.equal(await art.locator("[data-local-png]").count(), 1, usage);
    await art.getByLabel("生成提示词").fill("夜景");
    await art.getByText("生成图片", { exact: true }).click();
    await page.waitForFunction(() => window.sent?.length === 1);
    assert.match(
      await page.evaluate(() => window.sent[0]),
      new RegExp("编号 " + key + "，字段 .+）生成" + usage + "候选图"),
    );
    await button.click();
  }
  async function checkStatic(
    page,
    f,
    path,
    usage,
    actual = "Data.value." + path,
  ) {
    const toggle = f.locator('[data-art-toggle="' + path + '"]');
    await toggle.waitFor({ state: "attached", timeout: 4000 });
    await toggle.evaluate((el) => {
      for (let p = el; p; p = p.parentElement)
        if (p.tagName === "DETAILS") p.open = true;
    });
    await toggle.click();
    const box = toggle.locator("..").locator("..");
    assert.equal(
      await box.locator("[data-local-png]").count(),
      path.endsWith(".Key") ? 1 : 0,
      path,
    );
    const n = await page.evaluate(() => window.sent?.length ?? 0);
    assert.equal(await box.locator("[data-art-send=replace]").count(), 0);
    const description = box.getByLabel("生成提示词");
    assert.equal(await description.inputValue(), "");
    const example = await description.getAttribute("placeholder");
    assert.ok(example && !example.includes("顶针"), usage);
    assert.equal(await box.locator("[data-art-send]").innerText(), "生成图片");
    assert.equal(await box.locator("[data-art-mode], [aria-label=玩家参考图路径]").count(), 0);
    await description.fill("清晨");
    await box.locator("[data-art-send=generate]").click();
    await page.waitForFunction(
      (count) => window.sent?.length === count + 1,
      n,
      { timeout: 4000 },
    );
    const text = await page.evaluate(() => window.sent.at(-1));
    assert.match(text, /使用 [a-z-]+-art-design（type=[a-z-]+）/);
    assert.match(text, /(?:候选图|预览图)。\n\n我的要求：清晨$/);
    assert.doesNotMatch(text, /原引用|图 2|游戏风格图|确认后|只更新/);
    assert.ok(
      text.includes("，字段 " + actual + "）") && text.includes(usage),
      text,
    );
    await toggle.click();
  }
  const imageRef = (ReferenceType) => ({ ReferenceType, Key: "same" });
  async function assertAutomaticReferences(frame) {
    await frame.locator("#refresh").waitFor({ state: "attached" });
    assert.equal(
      await frame.locator("#add-local, #lookup, #stem, #retry").count(),
      0,
    );
    assert.equal(
      await frame.locator("[data-link]:not([data-path])").count(),
      0,
    );
  }
  for (const [id, table, field, row] of [
    [
      "trait",
      "Trait",
      "Localization_Name.InputText",
      {
        __type: "MOD.TraitData,Assembly-CSharp",
        Id: 42,
        Localization_Name: { InputText: "旧名" },
        CreateEvent: { Inherent: [], Triggers: [] },
      },
    ],
    [
      "item_process",
      "ItemProcess",
      "ProcessDes.InputText",
      {
        __type: "MOD.ItemProcessData,Assembly-CSharp",
        Id: 42,
        ProcessDes: { InputText: "旧名" },
        ItemProcessSchemes: [],
      },
    ],
    [
      "mythical_item",
      "MythicalItem",
      "Localization_Name.InputText",
      {
        __type: "MOD.MythicalItemData,Assembly-CSharp",
        Index: 42,
        Localization_Name: { InputText: "旧名" },
        IconReference: imageRef(1005),
        ProjectionIconReference: imageRef(1005),
        TriggerEven: { Opts: [] },
      },
    ],
    [
      "explore_skill",
      "ExploreInitiativeSkill",
      "Name.InputText",
      {
        __type: "MOD.ExploreInitiativeSkillData,Assembly-CSharp",
        Id: 42,
        Name: { InputText: "旧名" },
        Sprite: imageRef(1014),
        DisplayChecks: [],
        Opts: [],
      },
    ],
    [
      "magic",
      "Magic",
      "Name.InputText",
      {
        __type: "MOD.MagicData,Assembly-CSharp",
        Id: 42,
        Name: { InputText: "旧名" },
        EffectShow: { Duration: 1, EffectShows: [] },
        MagicEffectList: [],
        Costs: [],
      },
    ],
    [
      "battle_skill",
      "BattleSkill",
      "Name.InputText",
      {
        __type: "MOD.BattleSkillTableData,Assembly-CSharp",
        Id: 42,
        Name: { InputText: "旧名" },
        EffectList: [],
        BattleSkillIconReference: imageRef(1006),
        CustomSkillElementIconReference: imageRef(1006),
        MonsterSkillIconReference: imageRef(1007),
      },
    ],
    [
      "monster_battle_skill",
      "MonsterBattleSkill",
      "Name.InputText",
      {
        __type: "MOD.BattleSkillTableData,Assembly-CSharp",
        Id: 42,
        Name: { InputText: "旧名" },
        EffectList: [],
        BattleSkillIconReference: imageRef(1006),
        CustomSkillElementIconReference: imageRef(1006),
        MonsterSkillIconReference: imageRef(1007),
      },
    ],
    [
      "buff",
      "Buff",
      "Name.InputText",
      {
        __type: "MOD.BuffTableData,Assembly-CSharp",
        Id: 42,
        Name: { InputText: "旧名" },
        IconPathReference: imageRef(1007),
        Duration: 3,
        Events: [],
      },
    ],
    [
      "partner",
      "PartnerData",
      "CharacterName.InputText",
      {
        __type: "PartnerData,Assembly-CSharp",
        PartnerId: 42,
        HeadCoverIcon: { ReferenceType: 1001, Key: "same" },
        CharacterIconReference: { ReferenceType: 1001, Key: "same" },
        CharacterId: 0,
        CharacterName: { InputText: "旧名", TarKey: "old42" },
        DefaultUnLock: false,
        ExItems: [],
      },
    ],
    [
      "career",
      "Career",
      "Name.InputText",
      {
        __type: "MOD.CareerData,Assembly-CSharp",
        Id: 42,
        Name: { InputText: "旧名" },
        BaseItems: [906001],
        FocusSkillCheckData1: { CheckData: { Checks: [] } },
        FocusSkillEffectData1: { BaseOpts: [], AdvanceOpts: [{
          __type:"MOD.Career_RoleAttrChange,Assembly-CSharp",
          Datas:[{ __type:"UnknownAttribute,Assembly-CSharp", unknown:7 }],
        }] },
      },
    ],
    [
      "investigator",
      "CharacterCreation",
      "Name",
      {
        __type: "CharacterCreationData,Assembly-CSharp",
        Index: 42,
        Name: "旧名",
        RoleModelName: "hero",
      },
    ],
    [
      "role_model",
      "RoleModel",
      "Speaker",
      {
        __type: "RoleModelData,Assembly-CSharp",
        ModelName: "hero",
        HeadIcons: [
          { Type: 0, IconResference: imageRef(1001) },
          { Type: 1, IconResference: imageRef(1001) },
        ],
        Speaker: "旧名",
        AnimationList: [
          { Key: "idle", SpriteDatas: [], IsLoop: true },
          {
            Key: "walk",
            SpriteDatas: [
              {
                AnimSprite: { ReferenceType: 1018, Key: "索托斯箱子3" },
                ShowCount: 2,
              },
            ],
          },
        ],
        HeadPos: { x: 0, y: 1 },
        BasePos: { x: 0, y: 0 },
        CenterPos: { x: 0, y: 0.5 },
        PointPosDatas: [
          {
            AnimKeys: ["idle", "walk"],
            HeadPos: { x: 0, y: 0.9, z: 3 },
            CenterPos: { x: 0, y: 0.4, z: 0 },
            BasePos: { x: 0, y: 0, z: 0 },
            Col_Center: { x: 0, y: 0.4 },
            Col_Size: { x: 0.5, y: 0.8 },
            Shadow_Pos: { x: 0, y: 0 },
            Shadow_Size: { x: 1, y: 1 },
          },
        ],
        DefaultName: "walk",
      },
    ],
  ]) {
    const file = path.join(mod, game, table, "42.txt");
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({ Data: { value: { ...row, opaque: "保留" } } }),
    );
    const tool = tools.loadEditorTools(cwd, file).find((t) => t.id === id);
    assert.ok(tool, id + " not discovered");
    const page = await openEditor(tool, file),
      f = page.frameLocator("iframe");
    const input = f
      .locator('[data-path="' + field + '"]')
      .locator("input,textarea")
      .first();
    const icons = {
      mythical_item: [
        ["IconReference.Key", "条目图标"],

      ],
      explore_skill: [["Sprite.Key", "探索技能图标"]],
      buff: [["IconPathReference.Key", "状态图标"]],
      role_model: [["HeadIcons[1].IconResference.Key", "表情头像"]],
    };
    const roleTab = name => f.locator(".role-tabs").getByText(name, {exact:true}).click();
    if (id === "role_model") await roleTab("头像与表情");
    for (const [p, u] of icons[id] ?? []) await checkStatic(page, f, p, u);
    if (id === "mythical_item") {
      const toggle = f.locator('[data-art-toggle="ProjectionIconReference.Key"]');
      await toggle.click();
      const box = toggle.locator("..").locator("..");
      assert.equal(await box.locator("[data-art-send],textarea").count(), 0);
      assert.equal(await box.locator("[data-local-png]").count(), 1);
      await box.getByText("从主图生成投影", { exact: true }).click();
      const canvas = box.locator("canvas[aria-label=投影预览]");
      await canvas.waitFor();
      assert.deepEqual(await canvas.evaluate((c) => {
        const ctx = c.getContext("2d");
        const alpha = (x,y) => ctx.getImageData(x,y,1,1).data[3];
        return [c.width,c.height,alpha(70,27),alpha(110,27),alpha(155,27),alpha(165,0)];
      }), [166,54,0,124,255,0]);
      const bounds = await canvas.boundingBox();
      const x = bounds.x + bounds.width * 0.8, y = bounds.y + bounds.height / 2;
      const before = await canvas.evaluate(c => c.toDataURL());
      await page.mouse.move(x,y);
      await page.mouse.down();
      await page.mouse.move(x - bounds.width / 10, y);
      await page.mouse.up();
      assert.notEqual(await canvas.evaluate(c => c.toDataURL()), before);
      await box.getByText("恢复位置", { exact: true }).click();
      assert.equal(await canvas.evaluate(c => c.toDataURL()), before);
      await box.getByText("取消生成", { exact: true }).click();
      assert.equal(await canvas.count(), 0);
      await toggle.click();
    }
    if (["battle_skill", "monster_battle_skill"].includes(id)) {
      await checkStatic(page, f, "BattleSkillIconReference.Key", "战技图标");
      await checkStatic(
        page,
        f,
        "CustomSkillElementIconReference.Key",
        "行动图标",
      );
      if (id === "monster_battle_skill")
        await checkStatic(page, f, "MonsterSkillIconReference.Key", "敌方图标");
    }
    if (["partner", "investigator", "magic"].includes(id))
      await checkPicture(
        page,
        f,
        { partner: "伙伴头像", investigator: "调查员头像", magic: "法术图标" }[
          id
        ],
        "42",
      );
    if (id === "partner") {
      const toggle = f.locator(
        '[data-art-toggle="CharacterIconReference.Key"]',
      );
      await toggle.evaluate((el) => {
        for (let p = el; p; p = p.parentElement)
          if (p.tagName === "DETAILS") p.open = true;
      });
      await toggle.click();
      const pic = toggle.locator("..").locator("..");
      assert.equal(await pic.locator("textarea").inputValue(), "");
      await pic.getByLabel("生成提示词").fill("蓝色背景");
      await pic.locator("[data-art-send=generate]").click();
      await page.waitForFunction(() => window.sent.length === 2);
      assert.match(
        await page.evaluate(() => window.sent[1]),
        /字段 Data\.value\.CharacterIconReference\.Key）生成人物资料头像候选图。\n\n我的要求：蓝色背景/,
      );
    }
    if (id === "role_model") await roleTab("基础信息");
    await input.fill("新名" + id);
    const fieldAt = (key) => f.locator('[data-path="' + key + '"]').first();
    const addRow = (key) =>
      fieldAt(key).getByText("＋ 添加", { exact: true }).first().click();
    if (id === "buff") {
      await f
        .getByRole("button", { name: "属性与触发事件", exact: true })
        .click();
      await addRow("Events");
      await fieldAt("Events").locator("select").first().selectOption("11");
      const card = f.locator(".buff-flow").first();
      const openFields = (name) => card.getByText(name, { exact: true }).click();
      const addNative = async (kind, name) => {
        await card.locator('[data-act^="buff' + kind + ':"]').first().click();
        await card.locator("#typeQuery").fill(name);
        await card.locator(".dselect").getByText(name, { exact: true }).first().click();
      };
      await addNative("Check", "比较战斗回合");
      await addNative("Effect", "增减物品");
      await openFields("编辑效果");
      await addRow("Events[].Funcs[].ItemIds");
      await fieldAt("Events[].Funcs[].ItemIds")
        .locator("select")
        .first()
        .selectOption("906001");
      await addNative("Effect", "播放演出序列");
      const form = card.locator("#pop[open]");
      await form.locator("summary").filter({ hasText: "演出内容" }).first().click();
      await form.locator('[data-key="clip"] button').click();
      const action = form.getByLabel("人物动作", { exact: true });
      assert.ok(await action.evaluate((a) =>
        Array.from(a.list.options).some((o) => o.value === "walk" && o.label === "行走")));
      await action.fill("walk");
      await form.getByLabel("开始时间（秒）").fill("0.25");
      await form.locator('[data-act="accept"]').click();
    }
    const choose = async (key, value) =>
      fieldAt(key).locator("select").first().selectOption(value);
    if (id === "career") {
      await f
        .getByRole("button", { name: "第 1 栏 · 解锁与专注", exact: true })
        .click();
      const add = async (path, kind, name) => {
        const card = fieldAt(path).locator("details[data-event-root]").first();
        if (!(await card.evaluate(el => el.open))) await card.locator("summary").first().click();
        await card.locator('[data-act^="buff' + kind + ':"]').first().click();
        await card.locator("#typeQuery").fill(name);
        await card.locator(".dselect").getByText(name, { exact: true }).first().click();
        if (name === "增减或抽取物品") {
          const list = card.locator('#pop details').filter({ hasText: "物品列表" }).first();
          await list.locator("summary").first().click();
          await list.locator("button").last().click();
          await list.locator("select").first().selectOption("906001");
        }
        await card.locator('[data-act="accept"]').click();
      };
      const root = "FocusSkillEffectData1.BaseOpts";
      await add(root, "Effect", "按条件分支");
      await add(root, "Check", "检查是否战斗中");
      await add(root, "Effect", "增减或抽取物品");
      await add("FocusSkillCheckData1.CheckData.Checks", "Check", "比较成长记录");
      const card = fieldAt("FocusSkillEffectData1.AdvanceOpts").locator("details[data-event-root]").first();
      await card.locator("summary").first().click();
      await card.getByText("编辑效果", {exact:true}).first().click();
      const params = card.locator("#pop[open]");
      await params.locator("details").filter({hasText:"数值调整"}).first().evaluate(el => el.open = true);
      await params.locator(".pitem").first().waitFor();
      assert.doesNotMatch(await params.innerText(), /横向|纵向/);
      assert.match(await params.innerText(), /保留原值/);
      await card.locator('[data-act="accept"]').click();
    }
    if (id === "trait" || id === "explore_skill") {
      const trait = id === "trait";
      const card = fieldAt(trait ? "CreateEvent.Inherent" : "DisplayChecks").locator("details[data-event-root]").first();
      await card.locator("summary").first().click();
      const pickEntry = async title => {
        await card.locator("#typeQuery").fill(title);
        await card.locator(".dselect").getByText(title, { exact: true }).first().click();
      };
      const add = card.locator(trait ? '[data-act^="buffEffect:"]' : '[data-act^="buffCheck:"]').first();
      await add.click();
      await pickEntry(trait ? "获得状态" : "角色携带状态");
      await card.locator('[data-act="accept"]').click();
      await add.click();
      await pickEntry(trait ? "执行剧情步骤" : "检查剧情条件");
      if (trait) {
        await card.locator('[data-act^="words:"]').first().click();
        await card.locator("#pop textarea").first().fill("继续调查。");
      } else await pickEntry("任务链进度");
      await card.locator('[data-act="accept"]').click();
    }
    if (id === "mythical_item") await addRow("TriggerEven.Opts");
    if (id === "item_process") {
      await addRow("ItemProcessSchemes");
      await addRow("ItemProcessSchemes[].ItemCosta");
      await choose("ItemProcessSchemes[].ItemCosta", "906001");
    }
    if (["battle_skill", "magic", "monster_battle_skill"].includes(id)) {
      const path = id === "magic" ? "MagicEffectList" : "EffectList";
      await f.getByRole("button", { name: "触发效果", exact: true }).click();
      await addRow(path);
      await choose(path, "5");
      const card = fieldAt(path).locator("details[data-event-root]").first();
      await card.locator("summary").first().click();
      const addNative = async (kind, title) => {
        await card.locator('[data-act^="buff' + kind + ':"]').first().click();
        await card.locator("#typeQuery").fill(title);
        await card.locator(".dselect").getByText(title, { exact: true }).first().click();
      };
      const accept = () => card.locator('[data-act="accept"]').click();
      await addNative("Check", "是否带有状态");
      await accept();
      await addNative("Effect", "改变状态");
      await card.locator('[data-key="BuffId"] select').selectOption("2");
      await accept();
      await addNative("Effect", "执行剧情步骤");
      await accept();
      await card.locator('[data-act^="words:"]').first().click();
      await card.locator("#pop textarea").first().fill("继续调查。");
      await accept();
    }
    if (id === "magic") {
      await f.getByRole("button", { name: "施法演出", exact: true }).click();
      await fieldAt("EffectShow").getByText("编辑法术演出", { exact: true }).click();
      const form = f.locator("#pop[open]");
      await form.locator('[data-key="clip"] select').selectOption("MOD.PlaySoundData");
      await form.locator('[data-key="clip"] button').click();
      await form.getByLabel("开始时间（秒）").fill("0.25");
      await form.locator('[data-act="accept"]').click();
    }
    if (id === "role_model") {
      await roleTab("动作制作");
      assert.match(await f.locator(".role-start-tools small").textContent(), /行走/);
      assert.equal(await f.locator(".role-start .thumbnail").count(), 1);
      await f.locator(".role-list").getByText("待机", {exact:true}).click();
      const frameImage = f.locator('#group-2 select[aria-label="帧图片"]').first();
      assert.equal(await frameImage.inputValue(), "索托斯箱子3");
      assert.equal(await frameImage.locator("option").count(), 1, "only render the current frame until editing");
      await f.getByText("动作与帧的详细字段", {exact:true}).click();
      await frameImage.focus();
      assert.equal(await frameImage.locator("option").count(), 1, "focus keeps the current character's frames");
      const other = await frameImage.evaluate(() => index.options("frame").find(([k]) => k !== "索托斯箱子3")[0]);
      const picker = frameImage.locator("..");
      const search = picker.locator('input[type="search"]');
      await search.fill(other);
      assert.equal(await frameImage.locator('option:not([value=""])').count(), 0);
      await picker.getByText("搜索全游戏", {exact:true}).click();
      await frameImage.selectOption(other);
      assert.equal(await frameImage.inputValue(), other);
      await picker.getByText("恢复原值", {exact:true}).click();
      assert.equal(await frameImage.inputValue(), "索托斯箱子3");
      await addRow("AnimationList[].SpriteDatas");
      const list = fieldAt("AnimationList[].SpriteDatas");
      assert.equal(await list.locator("select").first().locator('option:not([value=""])').count(), 1);
      await list.locator('input[type="search"]').first().fill("索托斯箱子3");
      await list.locator("select").first().selectOption("索托斯箱子3");
      await list.locator(".thumbnail img").first().waitFor();
      const clip = f.locator("#clip");
      await clip
        .locator("[data-frame]")
        .first()
        .scrollIntoViewIfNeeded({ timeout: 4000 });
      await clip.locator("[data-frame] img").first().waitFor({ timeout: 4000 });
      await f.locator(".role-list").getByText("行走",{exact:true}).click();
      await clip.getByText("逐帧编辑",{exact:true}).click();
      assert.equal(await clip.getByLabel("当前帧秒数").inputValue(), "0.2");
      await f.locator(".role-list").getByText("待机",{exact:true}).click();
      assert.equal(await clip.locator("[data-handle]").count(),0);
      await f.getByText("调整定位点",{exact:true}).click();
      await clip.getByLabel("显示碰撞框").check();
      const basePin = await clip.locator("[data-handle=BasePos]").boundingBox();
      const shadePin = await clip
        .locator("[data-handle=Shadow_Pos]")
        .boundingBox();
      assert.ok(shadePin.x < basePin.x, "separate overlapping handles");
      await clip.locator("[data-handle=Col_Size]").waitFor({ timeout: 3000 });
      const point = clip.locator("[data-handle=HeadPos]");
      await point.scrollIntoViewIfNeeded();
      const p = await point.boundingBox();
      await page.mouse.move(p.x + p.width / 2, p.y + p.height / 2);
      await page.mouse.down();
      await page.mouse.move(p.x + p.width / 2 + 24, p.y + p.height / 2 + 8, {
        steps: 4,
      });
      await keptControl(clip.locator("svg"), () => page.mouse.up());
      await f.locator("#code").click();
      const updated = JSON.parse(await f.locator("#source").inputValue()).Data
        .value;
      assert.ok(updated.PointPosDatas[0].HeadPos.x > 0);
      assert.equal(updated.PointPosDatas[0].HeadPos.z, 3);
      assert.equal(updated.HeadPos.x, 0);
      await f.locator("#form").click();
    }
    if (id === "partner") {
      const toggle = fieldAt("DefaultUnLock").locator("input");
      await toggle.check();
      await toggle.uncheck();
    }
    await input.press("Tab");
    await f.getByRole("button", { name: "保存", exact: true }).first().click();
    await page.waitForFunction(() => window.dirty === false);
    const saved = JSON.parse(load(file)).Data.value;
    assert.equal(
      field.split(".").reduce((v, k) => v[k], saved),
      "新名" + id,
    );
    assert.equal(saved.opaque, "保留");
    if (id === "career") {
      const branch = saved.FocusSkillEffectData1.BaseOpts[0];
      assert.match(branch.Checks[0].__type, /InSceneCheck/);
      assert.deepEqual(branch.SuccessOpts[0].ItemIds, [906001]);
      assert.equal(saved.FocusSkillCheckData1.CheckData.Checks[0].ValueType, 1);
      assert.deepEqual(saved.FocusSkillEffectData1.AdvanceOpts[0].Datas,
        [{ __type:"UnknownAttribute,Assembly-CSharp", unknown:7 }]);
    }
    if (id === "item_process")
      assert.deepEqual(saved.ItemProcessSchemes[0].ItemCosta, [
        { ItemId: 906001, Count: 1 },
      ]);
    if (id === "trait") {
      assert.match(saved.CreateEvent.Inherent[0].__type, /ActiveBuffOption/);
      assert.match(JSON.stringify(saved.CreateEvent.Inherent[1].Opts), /继续调查。/);
    }
    if (id === "explore_skill") {
      assert.match(saved.DisplayChecks[0].__type, /Initiative_BuffCheck/);
      assert.match(saved.DisplayChecks[1].Check.__type, /TaskChainCheck/);
    }
    if (id === "mythical_item")
      assert.match(saved.TriggerEven.Opts[0].__type, /AddExtraOption/);
    if (["battle_skill", "magic", "monster_battle_skill"].includes(id)) {
      const effect = (saved.EffectList ?? saved.MagicEffectList)[0];
      assert.equal(effect.Trigger, 5);
      assert.equal(effect.EffectOption[0].BuffId, 2);
      assert.match(JSON.stringify(effect.EffectOption[1].Opts), /继续调查。/);
      assert.match(effect.EffectChecks[0].__type, /BattleSkillEvent.BuffCheck/);
    }
    if (id === "buff") {
      assert.deepEqual(saved.Events[0].Funcs[0].ItemIds, [906001]);
      assert.equal(saved.Events[0].Checks[0].Value, 1);
      const clip = saved.Events[0].Funcs[1].EffectShow.EffectShows[0];
      assert.equal(clip.SpriteAnimName, "walk");
      assert.equal(clip.DelayTime, 0.25);
    }
    if (id === "magic")
      assert.equal(saved.EffectShow.EffectShows[0].DelayTime, 0.25);
    if (id === "partner") assert.equal(saved.DefaultUnLock, false);
    if (id === "role_model") assert.ok(saved.PointPosDatas[0].HeadPos.x > 0);
    if (id === "role_model")
      assert.deepEqual(saved.AnimationList[0].SpriteDatas[0].AnimSprite, {
        ReferenceType: 1018,
        Key: "索托斯箱子3",
      });
    if (id === "role_model") {
      await batch(page, f, file, true);
      assert.match(await f.locator(".role-start-tools small").textContent(), /待机/);
      await f.getByText("＋ 添加动作", {exact:true}).click();
      await f.locator(".role-add select").selectOption("");
      await f.getByLabel("自定义动作名称").fill("挥手");
      await f.getByText("确认添加", {exact:true}).click();
      await f.locator('.role-list [aria-pressed=true]').filter({hasText:"挥手"}).waitFor();
      await roleTab("动作设置");
      const walk = f.getByLabel("行走动作");
      await keptControl(walk, () => walk.selectOption("walk"));
      await keptControl(walk, () => walk.selectOption("挥手"));
      await roleTab("特殊表现");
      const create = f.locator('[data-role-event="CreateOpts"]');
      await create.locator('[data-act^="append:"]').first().click();
      await create.locator("#typeQuery").fill("播放人物逐帧动画");
      await create.locator(".dselect").getByText("播放人物逐帧动画", { exact: true }).click();
      await create.getByLabel("播放动作", { exact: true }).selectOption("挥手");
      await create.locator('[data-act="accept"]').click();
      await roleTab("位置与外观");
      await f.locator(".role-scale input").first().fill("1.25");
      await f.locator(".role-scale input").first().press("Tab");
      await f.locator("#save").click();
      await page.waitForFunction(() => window.dirty === false);
      const v = JSON.parse(load(file)).Data.value;
      assert.deepEqual(v.MoveStates.map(m => m.Anim), ["挥手"]);
      assert.equal(v.CreateOpts[0].SpriteAnimName, "挥手");
      assert.equal(v.CreateOpts[0].Target_Role.IsUseTriggerElement, true);
      assert.deepEqual(v.ModelScale, {x:1.25,y:1,z:1});
      assert.ok(v.PointPosDatas[0].AnimKeys.includes("挥手"));
      await roleTab("动作制作");
      await f.locator(".role-list").getByText("挥手", {exact:true}).click();
      await f.locator("#clipAsk").click();
      await f.locator("#clipPick").getByText("发送到聊天", {exact:true}).click();
      await f.locator("#clipPick").getByText(/已发送/).waitFor();
      assert.match(await page.evaluate(() => window.sent.at(-1)), /Game\/RoleModel\/42\.txt.*「挥手」（动作键 挥手）/);
      const spine = path.join(mod, game, table, "Spine.txt");
      writeFileSync(spine, JSON.stringify({ Data: { value: { ...row, ModelName:"Spine", AnimType:1 } } }));
      const skeletal = await openEditor(tool, spine);
      const s = skeletal.frameLocator("iframe");
      await s.locator(".role-tabs").getByText("动作制作", {exact:true}).click();
      assert.match(await s.locator(".role-work").innerText(), /骨骼动画/);
      assert.equal(await s.locator("#roleStartAsk, #clipAsk, .role-add").count(), 0);
      await skeletal.close();
    }
    console.log("PASS", id, "form and save");
    if (field.includes("."))
      assert.match(
        saved[field.split(".")[0]].TarKey,
        new RegExp(
          "^dp_" +
            ([
              "mythical_item",
              "battle_skill",
              "monster_battle_skill",
              "explore_skill",
            ].includes(id)
              ? "catalog_text"
              : id === "item_process"
                ? "item"
                : id) +
            "_",
        ),
      );
    await f
      .getByText(/八项清单/)
      .first()
      .click();
    await f.locator(".sources").first().waitFor();
    await page.close();
  }
  assert.equal(
    commands.get("dp-apply-fields").editorActions.read_document?.mode,
    "read",
  );
  {
    const file = path.join(path.dirname(modulePath), "Room/Scene.txt");
    mkdirSync(path.dirname(file), { recursive: true });
    const transform = {
      __type: "Transform",
      localPosition: { x: 0, y: 0, z: 0 },
      localScale: { x: 1, y: 1, z: 1 },
      localRotation: { x: 0, y: 0, z: 0, w: 1 },
    };
    const source = JSON.stringify({
      Room: {
        value: {
          __type: "ExploreRoomConfig,Assembly-CSharp",
          RoomKey: "Scene",
          ModuleKey: "A",
          Auido: {
            DefaultAudio: { AudioReference: { ReferenceType: 1, Key: "investigate_lvl2_loop" }, Volume: 1 },
            AudioTriggers: [{
              ConfigChecks: [{ __type: "RoomBranchCheck,Assembly-CSharp", RoomKey: "Scene", BranchIndex: 1, IsExit: true }],
              Audio: { AudioReference: { ReferenceType: 1, Key: "Down to the Fields" }, Volume: 1, FadeTime: 1 },
            }],
          },
          Battlefield: {
            DefaultBattleScene: "古宅",
            OverrideBattleScenes: [{
              ConfigChecks: [{ __type: "RoomBranchCheck,Assembly-CSharp", RoomKey: "Scene", BranchIndex: 0, IsExit: true }],
              OverrideBattleScene: "教堂",
            }],
          },
          ArtBranchConfig: [
            { BranchId: 0 },
            { BranchId: 1, BranchSceneKey: "Missing" },
          ],
        },
      },
      Design: {
        value: {
          name: "root",
          components: [transform],
          children: [
            {
              name: "篮子",
              components: [
                transform,
                { __type: "UnityEngine.SpriteRenderer", size: { x: 1, y: 1 } },
                {
                  Config: {
                    SpriteTexture: { ReferenceType: 1021, Key: "basket" },
                  },
                },
              ],
            },
          ],
        },
      },
    });
    writeFileSync(file, source);
    const tool = tools.loadEditorTools(cwd, file).find((t) => t.id === "room");
    const page = await openEditor(tool, file),
      f = page.frameLocator("iframe");
    const canvas = f.locator("canvas[data-loaded='1']");
    await canvas.waitFor({ timeout: 8000 });
    const settings = f.locator(".inspector");
    await settings.locator("summary").filter({ hasText: "背景音乐" }).click();
    await settings.locator("summary").filter({ hasText: "战斗房" }).click();
    assert.match(await settings.getByLabel("满足条件时的音乐 1", { exact: true }).innerText(), /Down to the Fields/);
    const rules = settings.locator(".room-conditions");
    await rules.nth(0).getByText(/分支 1/).first().waitFor();
    await rules.nth(1).getByText(/分支 0/).first().waitFor();
    await settings.getByLabel("音乐音量 1", { exact: true }).fill("0.4");
    await settings.getByLabel("音乐音量 1", { exact: true }).press("Enter");
    await checkSceneHelp(settings);
    await f.getByRole("button", { name: "放大", exact: true }).click();
    await f.getByText("125%", { exact: true }).waitFor();
    await f.getByText("适应窗口", { exact: true }).click();
    await f.getByText("100%", { exact: true }).waitFor();
    await canvas.click();
    await f
      .locator("button[aria-pressed=true]")
      .filter({ hasText: "篮子" })
      .waitFor();
    const horizontal = f.getByLabel("水平位置", { exact: true });
    await horizontal.fill("1.5");
    assert.equal(await page.evaluate(() => window.dirty), true);
    await horizontal.press("Control+s");
    await f.locator("#status").filter({ hasText: "已保存" }).waitFor();
    const roomSettings = JSON.parse(load(file)).Room.value;
    assert.equal(roomSettings.Auido.DefaultAudio.Volume, 1);
    assert.equal(roomSettings.Auido.AudioTriggers[0].Audio.Volume, 0.4);
    assert.deepEqual(roomSettings.Battlefield, JSON.parse(source).Room.value.Battlefield);
    assert.equal(
      JSON.parse(load(file)).Design.value.children[0].components[0]
        .localPosition.x,
      1.5,
    );
    await horizontal.waitFor();
    assert.ok(await f.locator("#refresh").isVisible());
    await f.locator("#refresh").click();
    await horizontal.waitFor();
    await horizontal.fill("2.5");
    await horizontal.press("Enter");
    await f.getByRole("button", { name: "撤销", exact: true }).click();
    await f.getByRole("button", { name: "重做", exact: true }).click();
    await f.locator("#code").click();
    assert.equal(
      JSON.parse(await f.locator("#source").inputValue()).Design.value
        .children[0].components[0].localPosition.x,
      2.5,
    );
    await f.locator("#form").click();
    await f.locator("#save").click();
    await f.locator("#status").filter({ hasText: "已保存" }).waitFor();
    assert.equal(
      JSON.parse(load(file)).Design.value.children[0].components[0]
        .localPosition.x,
      2.5,
    );
    await canvas.waitFor();
    await f.getByRole("button", { name: "篮子", exact: true }).click();
    await f.getByLabel("水平位置", { exact: true }).fill("0");
    await f.getByLabel("水平位置", { exact: true }).press("Enter");
    await f.locator(".settings").click();
    await settings.locator("summary").filter({ hasText: "背景音乐" }).click();
    await settings.getByLabel("音乐音量 1", { exact: true }).fill("1");
    await settings.getByLabel("音乐音量 1", { exact: true }).press("Enter");
    await f.locator("#save").click();
    await f.locator("#status").filter({ hasText: "已保存" }).waitFor();
    await canvas.waitFor();
    await f.locator(".switches summary").click();
    const toggle = f.getByLabel("房间物件");
    await toggle.uncheck();
    await toggle.check();
    await f.locator(".switches summary").click();
    const readsBeforeSwitch = page.sceneReads;
    const branch = f.getByLabel("场景分支");
    await branch.selectOption("1");
    await branch.selectOption("0");
    await branch.selectOption("1");
    await f.getByText(/找不到场景模板/).waitFor({timeout:10000});
    assert.equal(await branch.inputValue(),"1");
    assert.ok(page.sceneReads - readsBeforeSwitch <= 2,"only the latest queued branch should load");
    await f.getByLabel("场景分支").selectOption("0");
    await canvas.waitFor();
    await f.locator("#code").click();
    assert.equal(await f.locator("#source").inputValue(), source);
    assert.equal(await page.evaluate(() => window.dirty), false);
    assert.equal(load(file), source);
    await page.close();

    const folder = path.join(mod, game, "SceneTemplate");
    mkdirSync(folder, { recursive: true });
    const template = JSON.stringify({
      Data: { value: { TemplateName: "Missing" } },
      SceneTemplate: {
        value: { name: "root", components: [transform], children: [] },
      },
    });
    writeFileSync(path.join(folder, "Missing.txt"), template);
    const copy = await openEditor(tool, file);
    const frame = copy.frameLocator("iframe");
    await frame.getByLabel("场景分支").selectOption("1");
    await frame.getByRole("button", { name: /编辑场景模板/ }).click();
    await copy.waitForFunction(() => window.opened?.endsWith("Missing.txt"));
    await frame.locator("summary").filter({ hasText: "复制模板" }).click();
    await frame.getByLabel("副本名称").fill("Independent");
    await frame.getByText("复制并切换当前分支", { exact: true }).click();
    await frame
      .locator("#status")
      .filter({ hasText: /已创建|复制失败/ })
      .waitFor();
    assert.equal(
      JSON.parse(load(file)).Room.value.ArtBranchConfig[1].BranchSceneKey,
      "Independent",
    );
    assert.equal(
      JSON.parse(load(path.join(folder, "Independent.txt"))).Data.value
        .TemplateName,
      "Independent",
    );
    assert.equal(load(path.join(folder, "Missing.txt")), template);
    await copy.close();
    {
      const scene = JSON.parse(source);
      const desk = scene.Design.value.children[0];
      desk._ES3Ref = "11";
      const component = desk.components[2];
      component.__type = "CustomSpriteRenderEditor,Assembly-CSharp";
      component._ES3Ref = "9007199254740997";
      component.Config.IsCustomPivot = false;
      component.Config.SpritePivot = { x: 0.5, y: 0 };
      const other = structuredClone(desk);
      other.name = "另一只篮子";
      other._ES3Ref = "12";
      other.components[2]._ES3Ref = "22";
      other.components[0].localPosition.x = 2;
      scene.Design.value.children.push(other);
      scene.Design.value.children.push({
        name: "翻找", _ES3Ref: "14",
        components: [transform, {
          __type: "MOD_Data_Node,Assembly-CSharp",
          EventData: { Tags: { Tags: [{ Tag: 14, Config: {
            __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp",
            IsCloseEnter: false, TagChecks: [], Opts: [],
            Button_IconTip: { ReferenceType: 1016, Key: "optionPanel_chatMark" },
          } }] } },
        }],
      });
      const original = JSON.stringify(scene);
      writeFileSync(file, original);
      const test = await openEditor(tool, file),
        ui = test.frameLocator("iframe");
      await ui.getByRole("button",{name:"展开所有层级"}).click({timeout:10000});
      await ui.locator('.tree button[data-group="交互点"]').filter({ hasText: "翻找" }).click({ timeout: 10000 });
      const inspector = ui.locator(".inspector");
      const tip = inspector.getByText("选项提示图标 · optionPanel_chatMark", {
        exact: true,
      });
      await tip.click({ timeout: 5000 });
      await tip.locator("..").getByLabel("生成提示词").fill("线团");
      await tip.locator("..").locator("[data-art-send]").click();
      await test.waitForFunction(() => window.sent?.length === 1);
      assert.match(
        await test.evaluate(() => window.sent[0]),
        /icon-art-design（type=option-tip）.*components\[1\]\.EventData\.Tags\.Tags\[0\]\.Config\.Button_IconTip.Key.*选项提示图标候选图。\n\n我的要求：线团/,
      );
      await tip.click();
      await ui.locator(".tree button").filter({ hasText: /^篮子/ }).click();
      const upload = inspector.getByLabel("本地 PNG", { exact: true });
      await upload.waitFor({ state: "attached", timeout: 3500 });
      assert.equal(await upload.isVisible(), false);
      const registry = path.join(mod, game, "../InternalConfigure.txt"),
        before = load(registry);
      const buffer = readFileSync(path.join(mod, png));
      await upload.setInputFiles({
        name: "basket.png",
        mimeType: "image/png",
        buffer,
      });
      assert.equal(await inspector.getByLabel(/使用推荐尺寸/).count(), 0);
      assert.equal(await inspector.getByLabel(/像素化处理/).isChecked(), false);
      await inspector.getByLabel("图片宽度").fill("54");
      await inspector.getByText("预览效果").click();
      await inspector.getByAltText("处理后").evaluate((img) => img.decode());
      await inspector
        .locator("button:enabled")
        .filter({ hasText: "确认替换" })
        .waitFor();
      assert.equal(
        await inspector
          .getByAltText("处理后")
          .evaluate((img) => img.naturalWidth),
        54,
      );
      await inspector.getByText("恢复原图").click();
      await inspector.getByText("确认替换", { exact: true }).click();
      await inspector.getByText("新图片尚未保存").waitFor();
      assert.equal(load(file), original);
      assert.equal(load(registry), before);
      await ui.getByRole("button", { name: "撤销", exact: true }).click();
      await upload.waitFor({ state: "attached" });
      assert.equal(await test.evaluate(() => window.dirty), false);
      await ui.getByRole("button", { name: "重做", exact: true }).click();
      await inspector.getByText("新图片尚未保存").waitFor();
      await inspector.getByLabel("自定义图片锚点").check();
      await inspector.getByLabel("锚点水平位置").fill("0.3");
      await inspector.getByLabel("锚点水平位置").press("Enter");
      await upload.waitFor({ state: "attached" });
      await ui.locator("#save").click();
      await ui
        .locator("#status")
        .filter({ hasText: "已保存" })
        .waitFor({ timeout: 10000 });
      const saved = JSON.parse(load(file)),
        key =
          saved.Design.value.children[0].components[2].Config.SpriteTexture.Key;
      assert.match(key, /^PNG_[a-f0-9]{16}$/);
      component.Config.SpriteTexture.Key = key;
      component.Config.IsCustomPivot = true;
      component.Config.SpritePivot.x = 0.3;
      // The new origin moves by the pivot delta, keeping the picture in place.
      desk.components[0].localPosition.x = (0.3 - 0.5) * buffer.readUInt32BE(16) / 64;
      desk.components[0].localPosition.y = -0.5 * buffer.readUInt32BE(20) / 64;
      desk.components[1].spriteSortPoint = 1;
      assert.deepEqual(saved, scene);
      assert.ok(load(registry).includes(key));
      assert.deepEqual(
        readFileSync(
          path.join(mod, game, "../../Texture/ModAssets/1021", key + ".png"),
        ),
        buffer,
      );
      await ui.locator('canvas[data-loaded="2"]').waitFor();
      await test.close();
    }
    const overlap = JSON.parse(source);
    const box = {
      __type: "UnityEngine.BoxCollider",
      isTrigger: false,
      enabled: true,
      center: { x: 0, y: 0, z: 0 },
      size: { x: 1, y: 1, z: 1 },
    };
    overlap.Design.value.children.push({
      name: "BasketEvent",
      components: [
        transform,
        {
          __type: "MOD_Data_Node,Assembly-CSharp",
          NodeName: { InputText: "翻找针线篮" },
          InteractivePosDatas: [
            { IsWorld: false, Pos: { x: 0.25, y: 0, z: 0 } },
          ],
          EventData: {
            Tags: { Tags: [{ Tag: 14, Config: {
              __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp",
              IsCloseEnter: false, TagChecks: [], Opts: [],
            } }] },
            Triggers: [{ Type: 8, Distance: 2, IsContinued: false, ConfigChecks: [], ConfigFuncs: [] }],
          },
        },
        box,
      ],
    });
    overlap.Design.value.children[0].components.push(
      structuredClone(box),
      structuredClone(box),
    );
    writeFileSync(file, JSON.stringify(overlap));
    const testPage = await openEditor(tool, file),
      work = testPage.frameLocator("iframe");
    const stage = work.locator("canvas[data-loaded='1']");
    await stage.waitFor({ timeout: 8000 });
    const option = (name) =>
      work.locator(".foot").getByLabel(name, { exact: true });
    const layers = work.locator(".switches summary");
    await layers.click();
    await option("互动范围").check();
    await layers.click();
    await work.getByRole("button", { name: "适应窗口", exact: true }).click();
    // Click a painted detection boundary, then the event marker over the same image.
    const outline = await stage.evaluate(async (canvas) => {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const { width, height } = canvas;
      const pixels = canvas
        .getContext("2d")
        .getImageData(0, 0, width, height).data;
      for (let i = 0; i < pixels.length; i += 4) {
        if (
          pixels[i] === 112 &&
          pixels[i + 1] === 196 &&
          pixels[i + 2] === 255
        ) {
          return {
            x: ((i / 4) % width) / devicePixelRatio,
            y: Math.floor(i / 4 / width) / devicePixelRatio,
          };
        }
      }
    });
    assert.ok(outline);
    await stage.click({ position: outline });
    await work.locator(".inspector").getByLabel("水平尺寸").waitFor();
    await layers.click();
    await option("互动与事件").check();
    await layers.click();
    assert.equal(await option("辅助框").count(), 0);
    // The marker is above the canvas centre to leave room for the status bar.
    const size = await stage.boundingBox();
    await stage.click({
      position: { x: size.width / 2, y: size.height / 2 - 10 },
    });
    const panel = work.locator(".inspector");
    await panel.locator(".caption-pane > summary").click();
    assert.equal(
      await panel.getByLabel("互动提示名称", { exact: true }).inputValue(),
      "翻找针线篮",
    );
    assert.doesNotMatch(await panel.innerText(), /阻挡通行|只触发事件/);
    await panel.locator(".inline-range > summary").click();
    await panel.getByLabel("水平尺寸").waitFor();
    await panel.getByLabel("水平尺寸").fill("2");
    await panel.getByLabel("水平尺寸").press("Enter");
    await panel.getByLabel("水平尺寸").waitFor();
    await work.locator("#save").click();
    await work.locator("#status").filter({ hasText: "已保存" }).waitFor();
    const savedScene = JSON.parse(load(file));
    overlap.Design.value.children[1].components[2].size.x = 2;
    assert.deepEqual(savedScene, overlap);
    await layers.click();
    await option("互动时的玩家站立位置").check();
    await layers.click();
    await work
      .locator(".tree button")
      .filter({ hasText: "翻找针线篮" })
      .first()
      .click();
    await panel.locator(".station-wrap > summary").click();
    await panel.locator(".inline-position > summary").click();
    assert.equal(await panel.locator("h3").first().innerText(), "翻找针线篮");
    const spot = panel.getByLabel("站位水平偏移", { exact: true });
    await spot.fill("0.4");
    await spot.press("Enter");
    await panel.getByLabel("当前互动", { exact: true }).selectOption("1");
    await panel.getByLabel("触发时机").selectOption("4");
    await panel.getByLabel("触发距离").waitFor();
    await checkSceneHelp(panel);
    assert.match(await panel.innerText(), /路线|路程/);
    await work.locator("#save").click();
    await work.locator("#status").filter({ hasText: "已保存" }).waitFor();
    const target = overlap.Design.value.children[1].components[1];
    target.InteractivePosDatas[0].Pos.x = 0.4;
    target.EventData.Triggers[0].Type = 4;
    assert.deepEqual(JSON.parse(load(file)), overlap);
    await layers.click();
    await option("互动范围").uncheck();
    await option("互动范围").check();
    await testPage.close();
    const example = JSON.parse(source);
    const actor = {
      __type: "MOD_Data_Npc,Assembly-CSharp",
      RoleKey: "向导",
      Key: "向导",
      RoleConfigId: 42,
      ModelRes: { ReferenceType: 10002, Key: "hero" },
      OverrideModelName: "hero",
      Localization_OverrideName: { InputText: "向导" },
      NodeName: { InputText: "打招呼" },
      EventData: {
        Tags: { Tags: [{ Tag: 14, Config: {
          __type: "GamePlayTag.TouchTriggerConfig,Assembly-CSharp",
          IsCloseEnter: false,
          TagChecks: [{
            __type: "RecordCheck,Assembly-CSharp",
            Type: 1,
            State: 3,
            WorldKey: "夜晚",
            Value: 1,
          }],
          Opts: [
          {
            __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp",
            Localization_Des: { InputText: "天黑了" },
          },
          {
            __type: "GamePlayEvent.Record.SaveRecordOption,Assembly-CSharp",
            RecordType: 1,
            Result: 1,
            WorldKey: "夜晚",
            Value: 3,
          },
          {
            __type: "GamePlayEvent.Drop.AddItemOption,Assembly-CSharp",
            Id: 906001,
            Ids: [],
          },
          { __type: "GamePlayEvent.DelayOption,Assembly-CSharp", Duration: 1 },
          { __type: "Untouched,Assembly-CSharp", Opaque: "unchanged" },
          ],
        } }] },
      },
    };
    example.Design.value.children = [
      { name: "角色", components: [transform, actor], children: [] },
    ];
    writeFileSync(file, JSON.stringify(example));
    const story = await openEditor(tool, file),
      ui = story.frameLocator("iframe");
    story.setDefaultTimeout(9000);
    await ui
      .locator(".tree button")
      .filter({ hasText: "向导" })
      .first()
      .click();
    assert.equal(
      await ui
        .locator(".inspector input")
        .evaluateAll((nodes) => nodes.filter((n) => n.value === "向导").length),
      1,
    );
    const event = ui.locator(".group-events");
    await event.getByText("天黑了", { exact: true }).waitFor();
    const params = title => event.locator(".nodebar").filter({ hasText: title }).locator('[data-act^="params:"]').click();
    const input = key => event.locator('#pop .prow[data-key="' + key + '"] input');
    const cancel = () => event.locator('#pop [data-act="close"]').first().click();
    await params("写入记录");
    assert.equal(await input("Value").inputValue(), "3");
    await cancel();
    await params("等待");
    assert.equal(await input("Duration").inputValue(), "1");
    await cancel();
    await params("获得");
    await event.locator('#pop [data-link="item"]').first().waitFor();
    await cancel();
    await event.locator('[data-act^="checkedit:"]').click();
    await input("Value").fill("1.25");
    await event.locator('#pop [data-act="accept"]').click();
    // Add dialogue inside a check. Keep the failure branch and other steps intact.
    await event.locator('[data-act="zoom"]').click();
    await event.locator('.roomflow > .plusrow [data-act^="append:"]').click();
    await event.locator("#typeQuery").fill("条件判断");
    await event.locator('[data-act="make:check"]').click();
    await event.getByRole("button", { name: "不满足", exact: true }).click();
    await event.locator('.walk [data-act^="words:"]').click();
    await event.locator("#lineText").fill("请等天亮再出发。");
    await event.locator("#lineTime").fill("1.5");
    await event.locator('#pop [data-act="accept"]').click();
    const spoken = event.locator(".spoken");
    assert.equal(await spoken.innerText(), "请等天亮再出发。");
    await event.locator('[data-act="collapse"]').click();
    assert.equal(await spoken.count(), 0);
    await event.locator('[data-act="unfold"]').click();
    await spoken.click();
    assert.equal(await event.locator("#lineTime").inputValue(), "1.5");
    await cancel();
    await event.locator('[data-act="zoom"]').click();
    await ui.locator(".inspector summary").filter({ hasText: "人物与外观" }).click();
    await ui.getByText("使用人物默认外观", { exact: true }).click();
    await event.getByText("天黑了", { exact: true }).waitFor();
    await ui.locator("#code").click();
    const result = JSON.parse(await ui.locator("#source").inputValue()).Design
      .value.children[0].components[1];
    assert.equal(result.ModelRes.Key, null);
    assert.equal(result.OverrideModelName, null);
    const savedConfig = result.EventData.Tags.Tags[0].Config;
    assert.equal(savedConfig.TagChecks[0].Value, 1.25);
    assert.deepEqual(savedConfig.Opts.slice(0,-1),actor.EventData.Tags.Tags[0].Config.Opts);
    const check = savedConfig.Opts.at(-1);
    assert.deepEqual(check.ConfigSuccessOpts, []);
    const line = check.ConfigFailOpts[0].Dialogs[0].Data;
    assert.equal(line.Localization_DesKey.InputText, "请等天亮再出发。");
    assert.equal(line.Time, 1.5);
    await story.close();
    rmSync(file);
  }
  const wrapProject = (type, value) => ({
    __type: type + ",Assembly-CSharp",
    value,
  });
  const voiceRow = {
    ModuleName: "序章",
    DubbingForm: Array.from({ length: 12 }, (_, i) => ({
      RoleName: "角色" + i,
      Speaker: "侦探",
      Content: "台词" + i,
    })),
  };
  const locProject = { InputText: "旧标题", TarKey: "" };
  const mapFolder = path.join(mod, game, "../GameModules/B/Room");
  mkdirSync(mapFolder, { recursive: true });
  const mapRoom = (i, type) => ({
    __type: type + ",Assembly-CSharp", ModuleKey: "B", RoomKey: ["房间0", "旧街", "港口"][i],
  });
  for (const [i, type] of [[1, "MapRoomConfig"], [2, "TransferMapConfig"]]) {
    writeFileSync(path.join(mapFolder, "R" + i + ".txt"), JSON.stringify({
      Room: wrapProject("BaseRoomConfig", mapRoom(i, type)),
    }));
  }
  for (const [id, relative, root, field, value] of [
    [
      "speaker",
      "Game/Speaker/A.txt",
      {
        Data: wrapProject("SpeakerConfigData", {
          RoleName: "侦探",
          TestStr: "旧",
        }),
      },
      "TestStr",
      "新试读",
    ],
    [
      "extra_anim",
      "Game/ExtraAnim/A.txt",
      {
        Data: wrapProject("CustomSpriteConfigData", {
          EffectName: "A",
          AnimSpeed: 1,
          AnimationList: [
            {
              AnimName: "循环",
              IsLoop: true,
              ExtraAnims: ["01 0", "01 1"].map((SpriteName, i) => ({
                SpriteName,
                ResLoadPath: "Effect/FX/2D_PFX/FX/Electric/01/Sprites/01",
                IsInternal: true,
                UseAtals: true,
                AnimSprite: { ReferenceType: 1023, Key: null },
                ShowCount: i ? 1 : 0.83,
                extra: i,
              })),
            },
          ],
          DefaultPlayAnim: "循环",
        }),
      },
      "EffectName",
      "新动画",
    ],
    [
      "voice",
      "Voice/Chinese/AISpeaker/A/Record.txt",
      { Data: wrapProject("VoiceDubbingForm", voiceRow) },
      "DubbingForm[].Content",
      "新台词",
    ],
    [
      "voice_list",
      "Voice/Chinese/Config/All.txt",
      {
        VoiceDubbingForm: wrapProject(
          "System.Collections.Generic.List`1[[VoiceDubbingForm,Assembly-CSharp]]",
          [{ ...voiceRow, padding: "大".repeat(1450000) }],
        ),
      },
      "Modules[].DubbingForm[].Content",
      "新配音",
    ],
    [
      "module",
      "GameModules/B/ModuleForm.txt",
      {
        Module: wrapProject("ModuleConfig", {
          ModuleKey: "B",
          IsTransferMapOn: false,
          TransferMap: {
            List: [
              { MapDataKey: "港口", IsRoot: true, NodeList: [
                { NodeKey: "dock", Name: { InputText: "码头" }, NodeReference: imageRef(1012) },
              ] },
              { MapDataKey: "旧街", ParentMapKey: "港口" },
              { MapDataKey: "缺失地图", NodeList: [] },
            ],
          },
          IntroduceConfig: { Localization_Name: locProject },
          Shop: [
            {
              ShopKey: "商店",
              RoleImgReference: { ReferenceType: 1019, Key: "same" },
              ShopMoney: 300,
              ShopItemData: [{ ItemId: 906001, Price: 30, Count: 2 }],
            },
            {
              ShopKey: "分店",
              RoleImgReference: { ReferenceType: 1019, Key: "same" },
              ShopItemData: [],
            },
          ],
        }),
        ModuleRecord: { value: {} },
      },
      "IntroduceConfig.Localization_Name.InputText",
      "新模组",
    ],
    ...["TextRoomConfig", "MapRoomConfig", "TransferMapConfig"].map((t, i) => [
      "room",
      "GameModules/B/Room/R" + i + ".txt",
      {
        Room: wrapProject("BaseRoomConfig", {
          ...mapRoom(i, t),
          ...(i === 0
            ? {
                ResTrigger: {
                  DefaultRoomCover: imageRef(1013),
                  DefaultIcon: imageRef(1012),
                  TriggerDatas: [{ RoomCoverRes: imageRef(1002) }],
                },
              }
            : i === 1
              ? { MapBgTrigger: { DefaultMapBg: imageRef(1020) } }
              : {}),
          Localization_RoomName: locProject,
        }),
        ...(i === 2 && { Art: { value: {
          name: "ArtRoot", _ES3Ref: "81000", active: false, children: [],
          components: [{ __type: "Transform", _ES3Ref: "81001", goID: "81000",
            localPosition: { x: 0, y: 0, z: 0 }, localScale: { x: 1, y: 1, z: 1 },
            localRotation: { x: 0, y: 0, z: 0, w: 1 } }],
        } } }),
        Design: {
          value: {
            components: [
              i
                ? {
                    __type:
                      (i === 1
                        ? "MOD_Data_MapNode"
                        : "MOD_Data_TransferMapNode") + ",Assembly-CSharp",
                    Key: "dock",
                    NodeReference: imageRef(1012),
                    UseCustomPoint: true,
                    TarUIPos: { x: 2, y: 1 },
                    NodeName: locProject,
                  }
                : {
                    __type: "GamePlayEvent.ShowNarratorOption,Assembly-CSharp",
                    Localization_Des: locProject,
                  },
              ...(i === 2 ? [{
                __type: "MapRoomDesignRoot,Assembly-CSharp",
                BranchDatas: [{ Index: 0, Checks: [] }, { Index: 3, Checks: [] }],
              }] : []),
            ],
          },
        },
      },
      i ? "Nodes[].NodeName.InputText" : "Lines[].slot.InputText",
      "新地点" + i,
    ]),
    [
      "test",
      "TestConfig.txt",
      {
        Data: wrapProject("RTE_TestConfig", {
          BornRoom: { RoomKey: "房间0", Branch: 0 },
        }),
      },
      "BornRoom.Branch",
      "17",
    ],
    [
      "registry",
      "InternalConfigure.txt",
      {
        ResourceReferenceConfigure: wrapProject("ResourceReferenceConfigure", {
          ResourceMap: {
            1: [{ Key: "音效", Path: "Resources/A", Ext: ".mp3" }],
          },
        }),
      },
      "ResourceMap.1[].Key",
      "新资源",
    ],
  ]) {
    const file = path.join(mod, game, "..", relative);
    mkdirSync(path.dirname(file), { recursive: true });
    const backup = existsSync(file) ? readFileSync(file) : null;
    writeFileSync(file, JSON.stringify({ ...root, untouched: "不变" }));
    const tool = tools.loadEditorTools(cwd, file).find((t) => t.id === id);
    assert.ok(tool, relative);
    const page = await openEditor(tool, file),
      f = page.frameLocator("iframe");
    if (id === "extra_anim") {
      const clip = f.locator("#clip");
      await clip
        .locator("[data-frame] img")
        .first()
        .waitFor({ timeout: 4000 })
        .catch(async (e) => {
          throw Error((await f.locator("body").innerText()).slice(0, 430) + e);
        });
      const time = clip.getByLabel("当前帧秒数");
      assert.equal(await time.inputValue(), "0.083");
      assert.equal(await f.locator("#extraStudio").count(), 1, "ExtraAnim workspace");
      assert.equal(await f.locator('[data-path="AnimationList[].ExtraAnims[].AnimSprite.Key"]').count(), 0);
      await clip.locator("#clipPlay").click();
      await page.waitForTimeout(140);
      assert.equal(await clip.locator('[data-frame="0"]').getAttribute("aria-pressed"), "true");
      await page.evaluate(() => window.releaseExtra());
      await clip.locator('[data-frame="1"][aria-pressed=true]').waitFor();
      await clip.locator("#clipPlay").click();
      await clip.locator('[data-frame="0"]').click();
      await clip.locator("#clipAsk").click();
      const ask = clip.locator("#clipPick");
      assert.equal(await ask.getByLabel("每帧时长").inputValue(), "", "Keep mixed holds");
      await ask.getByText("取消", {exact:true}).click();
      const side = f.locator("#extraStudio aside");
      const use = side.locator("#extraDefault");
      await side.getByText("添加动画段", { exact: true }).click();
      await side.getByLabel("动画段名称").fill("闪光");
      await side.getByText("确认添加", { exact: true }).click();
      assert.equal(await clip.locator("[data-frame]").count(), 0);
      await clip.locator("#clipAdd").click();
      await clip.getByLabel("图片分类").selectOption("1013");
      await clip.getByLabel("搜索帧图片").fill("特效-眼睛-1");
      await clip.getByText("插入图片", { exact: true }).click();
      assert.deepEqual(await clip.evaluate(() => doc.Data.value.AnimationList[1].ExtraAnims[0].AnimSprite),
        { ReferenceType: 1013, Key: "特效-眼睛-1" });
      await use.selectOption("闪光");
      await side.getByText("改名", { exact: true }).click();
      await side.getByLabel("动画段名称").fill("闪光结束");
      await side.getByText("确认改名", { exact: true }).click();
      assert.equal(await use.inputValue(), "闪光结束");
      await use.selectOption("循环");
      await side.getByText("删除", { exact: true }).click();
      await side.getByText("确认删除", { exact: true }).click();
      assert.equal(await clip.locator("[data-frame]").count(), 2);
      const reference = clip.getByLabel("参考帧", {exact:true});
      await reference.selectOption("1");
      await clip.locator("#clipAdjust").click();
      const adjust = clip.locator("#frameAdjust");
      await adjust.waitFor();
      assert.equal(await adjust.locator("#frameGround").count(), 0);
      assert.ok(await adjust.getByLabel("显示参考帧").isChecked());
      await adjust.getByText("取消", {exact:true}).click();
      await clip.getByText("更换帧图片", {exact:true}).click();
      await clip.getByLabel("图片分类").selectOption("1013");
      await clip.getByLabel("搜索帧图片").fill("特效-眼睛-1");
      assert.equal(await clip.getByLabel("可选帧图片").inputValue(), "特效-眼睛-1");
      await clip.getByLabel("图片分类").selectOption("1021");
      await clip.getByLabel("搜索帧图片").fill("church_materialroom_bloodpool_1");
      assert.equal(await clip.getByLabel("可选帧图片").inputValue(), "church_materialroom_bloodpool_1");
      await clip.locator("#clipPick").getByText("取消", {exact:true}).click();
      await clip.getByRole("button", { name: "播放", exact: true }).click();
      await clip
        .locator('[data-frame="1"][aria-pressed=true]')
        .waitFor({ timeout: 4000 });
      await clip.getByRole("button", { name: "暂停", exact: true }).click();
      await clip.locator('[data-frame="0"]').click();
      await time.fill("-1");
      await time.press("Tab");
      assert.equal(await time.inputValue(), "0.083");
      await time.fill("0.125");
      await keptControl(time, () => time.press("Tab"));
      const loop = clip.locator("#clipLoop");
      await keptControl(loop, () => loop.click());
      await keptControl(loop, () => loop.click());
      assert.equal(await time.inputValue(), "0.125");
      await clip.getByText("复制帧", { exact: true }).click();
      assert.equal(await clip.locator("[data-frame]").count(), 3);
      await clip.getByText("删除帧", { exact: true }).click();
      await clip.locator('[data-frame="0"]').click();
      await clip.getByText("后移", { exact: true }).click();
      await clip.getByText("添加帧", { exact: true }).click();
      await clip.getByText("插入图片", { exact: true }).click();
      assert.equal(await clip.locator("[data-frame]").count(), 3);
      await clip.getByText("更换帧图片", { exact: true }).click();
      await clip.getByText("使用这张图片", { exact: true }).click();
      await clip.getByText("删除帧", { exact: true }).click();
      const rate = clip.getByLabel("全部动作倍速");
      await rate.fill("2");
      await keptControl(rate, () => rate.press("Tab"));
      assert.equal(await time.inputValue(), "0.0625");
      await rate.fill("1");
      await rate.press("Tab");
    }
    if (id === "room") {
      if (relative.endsWith("R0.txt")) {
        await checkStatic(
          page,
          f,
          "ResTrigger.DefaultRoomCover.Key",
          "房间背景",
          "Room.value.ResTrigger.DefaultRoomCover.Key",
        );
        await checkStatic(
          page,
          f,
          "ResTrigger.TriggerDatas[0].RoomCoverRes.Key",
          "条件背景",
          "Room.value.ResTrigger.TriggerDatas[0].RoomCoverRes.Key",
        );
        await checkStatic(
          page,
          f,
          "ResTrigger.DefaultIcon.Key",
          "地点图标",
          "Room.value.ResTrigger.DefaultIcon.Key",
        );
      } else if (relative.endsWith("R1.txt")) {
        await f.getByRole("button", { name: "编辑地图底图", exact: true }).click();
        await checkStatic(
          page,
          f,
          "MapBgTrigger.DefaultMapBg.Key",
          "地图背景",
          "Room.value.MapBgTrigger.DefaultMapBg.Key",
        );
        await f.getByRole("button", { name: "返回地点编辑", exact: true }).click();
        assert.equal(await f.locator('[data-art-toggle="Nodes[0].NodeReference.Key"]').count(), 0);
      } else {
        await checkStatic(
          page,
          f,
          "Nodes[0].NodeReference.Key",
          "地点图标",
          "Design.value.components[0].NodeReference.Key",
        );
        const node = f.locator(
          '[data-art-toggle="Nodes[0].NodeReference.Key"]',
        );
        await node.click();
        const swap = await replaceLocal(
          page,
          f,
          node.locator("../.."),
          file,
          1012,
        );
        swap.old.Design.value.components[0].NodeReference.Key = swap.key;
        assert.deepEqual(swap.saved, swap.old);
        const maps = JSON.parse(load(path.join(mapFolder, "../ModuleForm.txt"))).Module.value.TransferMap.List;
        assert.equal(maps[0].NodeList[0].NodeReference.Key, swap.key);
        assert.equal(maps[0].NodeList[0].Name.InputText, "码头");
      }
    }
    if (id.startsWith("voice")) {
      await f.getByText("下一页", { exact: true }).click();
      assert.equal(await f.getByLabel("台词", { exact: true }).count(), 2);
      await f.locator("[data-link=speaker]").first().waitFor();
    }
    if (id === "registry") {
      const select = f.getByLabel("资源分类", { exact: true });
      await select.selectOption("1023");
      await f.getByText("添加第一条登记", { exact: true }).click();
      await f
        .locator('[data-path="ResourceMap.1023[].Key"] input')
        .fill("动画帧");
      await select.selectOption("1");
    }
    if (id === "test") {
      const link = f.locator("[data-link=room]").first();
      await link.click();
      await page.waitForFunction(() => window.opened?.endsWith("R0.txt"));
      const branch = f.getByLabel("起始分支", { exact: true });
      await branch.fill("2.5");
      await branch.press("Tab");
      assert.equal(await branch.inputValue(), "0");
    }
    const input = f
      .locator('[data-path="' + field + '"]')
      .locator("input,textarea")
      .first();
    if (id === "module") {
      const travel = f.locator('[data-path="IsTransferMapOn"]');
      await travel.waitFor();
      assert.match(await travel.innerText(), /启用地图快速旅行功能/);
      assert.match(await travel.innerText(), /传送地点/);
      const maps = f.locator('[data-path="TransferMap"]');
      assert.equal(await maps.locator("input, select, textarea, [data-art-toggle], [data-local-png]").count(), 0);
      await maps.evaluate((el) => el.closest("details")?.setAttribute("open", ""));
      const preview = await maps.innerText();
      for (const label of ["根地图", "港口", "码头", "旧街", "上级地图", "缺失地图"])
        assert.ok(preview.includes(label), label);
      assert.equal(await maps.locator(".thumbnail").count(), 1);
      assert.equal(await maps.locator("button").count(), 1, "No links for a missing or non-transfer room");
      await maps.locator("button").click();
      await page.waitForFunction(() => window.opened?.endsWith("R2.txt"));
      await checkPicture(page, f, "模组封面", "B");
      await f.getByRole("button", { name: "模组商店", exact: true }).click();
      const pictures = f.locator(
        '[data-path="Shop[].RoleImgReference.Key"] > .art',
      );
      assert.equal(await pictures.count(), 2);
      const first = pictures.first(),
        second = pictures.last();
      for (const pic of [first, second]) {
        await pic.evaluate((el) => {
          for (let p = el; p; p = p.parentElement)
            if (p.tagName === "DETAILS") p.open = true;
        });
        await pic.locator("[data-art-toggle]").click();
        assert.equal(await pic.locator("textarea").inputValue(), "");
        await pic.locator("textarea").fill(pic === first ? "清晨" : "傍晚");
      }
      await input.fill("临时模组名");
      await input.press("Tab");
      await second.locator("[data-art-send=generate]").click();
      await second.getByText("保存并发送", { exact: true }).click();
      await page.waitForFunction(() => window.sent.length === 2);
      assert.match(
        await page.evaluate(() => window.sent[1]),
        /临时模组名.*字段 Module\.value\.Shop\[1\]\.RoleImgReference\.Key，商店 分店）生成店主立绘候选图。\n\n我的要求：傍晚/,
      );
      assert.equal(await first.locator("output").innerText(), "");
      assert.equal(await first.locator("textarea").inputValue(), "清晨");
      const swap = await replaceLocal(page, f, second, file, 1019);
      swap.old.Module.value.Shop[1].RoleImgReference.Key = swap.key;
      assert.deepEqual(swap.saved, swap.old);
      await f
        .locator('[data-path="Shop[].ShopItemData[].Count"] input')
        .fill("7");
      await f.locator("nav.jump").getByText("任务链", { exact: true }).click();
      const tasks = f.locator("#module-tasks");
      await tasks.getByLabel("新任务链名称").fill("调查线索");
      await tasks.getByText("添加任务链", { exact: true }).click();
      await tasks.getByLabel("新阶段名称").fill("进门");
      await tasks.getByText("添加阶段", { exact: true }).click();
      await tasks.getByLabel("终点阶段").check();
      await tasks.getByText("添加引导", { exact: true }).click();
      await tasks.getByLabel("引导提示").fill("先询问店主");
      assert.equal(await tasks.locator('[data-act^="newcheck:"]:visible').count(), 2);
    }
    await input.fill(value);
    await input.press("Tab");
    await f.locator("#code").click();
    await f.locator("#form").click();
    await f.locator("#save").click();
    await page
      .waitForFunction(() => window.dirty === false)
      .catch(async (e) => {
        throw Error((await f.locator("#status").innerText()) + e);
      });
    const saved = load(file);
    if (id === "extra_anim") {
      const frames = JSON.parse(saved).Data.value.AnimationList[0].ExtraAnims;
      assert.deepEqual(
        frames.map((x) => [x.extra, x.ShowCount, x.SpriteName]),
        [
          [1, 1, "01 1"],
          [0, 1.25, "01 0"],
        ],
      );
    }
    if (id === "extra_anim") await batch(page, f, file, false);
    if (id === "registry")
      assert.equal(
        JSON.parse(saved).ResourceReferenceConfigure.value.ResourceMap[1023][0]
          .Key,
        "动画帧",
      );
    if (id === "voice_list") {
      await input.fill("冲突草稿");
      writeFileSync(file, saved + " ");
      await f.locator("#save").click();
      await f
        .locator("#status")
        .getByText(/草稿已保留/)
        .waitFor();
      assert.equal(load(file), saved + " ");
    }
    assert.ok(saved.includes(value) && saved.includes("不变"), relative);
    if (relative.endsWith("R1.txt")) {
      assert.deepEqual(JSON.parse(saved).Design.value.components[0].NodeReference, root.Design.value.components[0].NodeReference);
      const maps = JSON.parse(load(path.join(mapFolder, "../ModuleForm.txt"))).Module.value.TransferMap.List;
      assert.equal(maps[0].NodeList[0].NodeReference.Key, "same");
      assert.equal(maps[0].NodeList[0].Name.InputText, "码头");
    }
    if (relative.endsWith("R2.txt")) {
      const maps = JSON.parse(load(path.join(mapFolder, "../ModuleForm.txt"))).Module.value.TransferMap.List;
      const node = JSON.parse(saved).Design.value.components[0];
      assert.deepEqual(maps[0].NodeList[0].Name, node.NodeName);
      assert.deepEqual(maps[0].NodeList[0].NodeReference, node.NodeReference);
    }
    if (id === "module") {
      assert.deepEqual(JSON.parse(saved).Module.value.TransferMap, root.Module.value.TransferMap);
      const task = JSON.parse(saved).ModuleRecord.value.TaskChainConfigs[0];
      assert.equal(task.ChainKey, "调查线索");
      assert.equal(task.Nodes[0].IsEndpoint, true);
      assert.equal(task.Nodes[0].GuideRooms[0].Localization_Tip.InputText, "先询问店主");
      assert.match(task.Nodes[0].GuideRooms[0].Localization_Tip.TarKey, /^dp_quest_/);
      assert.equal(
        JSON.parse(saved).Module.value.Shop[0].ShopItemData[0].Count,
        7,
      );
    }
    if (id === "module" || id === "room")
      assert.ok(saved.includes(id === "room" ? "dp_text_room_" : "dp_module_"));
    if (id.startsWith("voice"))
      assert.equal(
        (id === "voice"
          ? JSON.parse(saved).Data.value
          : JSON.parse(saved).VoiceDubbingForm.value[0]
        ).DubbingForm[10].Content,
        value,
      );
    await f
      .getByText(/八项清单/)
      .first()
      .click();
    await f.locator(".sources").first().waitFor();
    if (relative.endsWith("R2.txt")) {
      await f.locator("nav.tabs button").first().click();
      const place = f.locator('[data-place="dock"]');
      await place.waitFor();
      assert.equal(await place.innerText(), value);
      await f.getByRole("button", { name: "地图设置", exact: true }).click();
      await place.click();
      assert.equal(await input.inputValue(), value);
      await f.getByRole("button", { name: "编辑地图底图", exact: true }).click();
      await f.locator("main").evaluate(main => main.openStoryTarget({
        path: "Design.value.components[1].BranchDatas[1].Checks[0]",
      }));
      await f.locator('details[open][data-event-root$="BranchDatas[1].Checks"]').waitFor();
      assert.equal(await f.getByLabel("场景分支").inputValue(), "3");
      await place.click();
      const shelf = f.locator(".library");
      const panel = f.locator(".inspector");
      const upload = async name => {
        await shelf.locator('input[type=file]').setInputFiles({
          name: name + ".png", mimeType: "image/png", buffer: readFileSync(path.join(mod, png)),
        });
        await shelf.locator(".tile").filter({ hasText: name }).click({ timeout: 10000 });
      };
      await shelf.getByText("展开素材库").click();
      await upload("PortIcon");
      await shelf.locator(".swap").click();
      await f.locator("#save").click();
      await f.locator("#status").filter({ hasText: "已保存" }).waitFor({ timeout: 12000 });
      const icon = JSON.parse(load(file)).Design.value.components[0].NodeReference;
      assert.equal(icon.ReferenceType, 1012);
      assert.match(icon.Key, /^PortIcon_/);
      const registration = () => JSON.parse(load(path.join(mapFolder, "../ModuleForm.txt"))).Module.value.TransferMap;
      assert.deepEqual(registration().List[0].NodeList[0].NodeReference, icon);
      const registered = registration();
      await place.waitFor();
      await f.getByText("编辑地图底图", { exact: true }).click();
      await f.getByText("添加图层", { exact: true }).click();
      await panel.getByText("AI 生成图片", { exact: true }).click();
      await panel.getByLabel("图层名称").fill("码头底图");
      await panel.getByLabel("绘图要求").fill("日落");
      await panel.getByText("生成图片", { exact: true }).click();
      await page.waitForFunction(() => window.sent?.at(-1)?.includes("新增地图图层"));
      assert.match(await page.evaluate(() => window.sent.at(-1)), /type=map.*码头底图.*81000.*尺寸 \d+x\d+。\n\n我的要求：日落$/);
      assert.equal(await shelf.getByLabel("素材用途").inputValue(), "1020");
      await upload("HarborLayer");
      await shelf.locator(".put").click();
      await panel.getByText("复制图层").waitFor({ timeout: 10000 });
      await f.locator("#save").click();
      await f.locator("#status").filter({ hasText: "已保存" }).waitFor({ timeout: 12000 });
      const layer = JSON.parse(load(file)).Art.value.children[0];
      assert.equal(layer.components[2].Config.SpriteTexture.ReferenceType, 1020);
      assert.match(layer.components[2].Config.SpriteTexture.Key, /^HarborLayer_/);
      await panel.getByText("复制图层").waitFor({ timeout: 10000 });
      await panel.getByText("AI 生成图片", { exact: true }).click();
      await panel.getByLabel("生成提示词").fill("加一座桥");
      await panel.locator("[data-art-send]").click();
      await page.waitForFunction(() => window.sent.at(-1).includes("加一座桥"));
      assert.match(await page.evaluate(() => window.sent.at(-1)), /type=map.*Art\.value\.children\[0\]\.components\[2\].*尺寸 \d+x\d+.*\n\n我的要求：加一座桥$/);
      assert.deepEqual(registration(), registered);
      await panel.getByText("复制图层").click();
      const layers = f.locator(".tree .obj");
      await layers.nth(1).waitFor({ timeout: 10000 });
      const copy = layers.filter({ hasText: "副本" });
      await copy.click();
      assert.match(await layers.first().innerText(), /副本/, "Frontmost map layer comes first");
      await panel.getByText("下移一层").click();
      await panel.getByText("上移一层").and(panel.locator("button:enabled")).waitFor({ timeout: 10000 });
      assert.match(await layers.last().innerText(), /副本/);
      await panel.getByText("上移一层").click();
      await panel.getByText("下移一层").and(panel.locator("button:enabled")).waitFor({ timeout: 10000 });
      assert.match(await layers.first().innerText(), /副本/);
    }
    await page.close();
    if (backup) writeFileSync(file, backup);
    console.log("PASS", relative);
  }
  for (const [id, table, type, row] of [
    [
      "relation_skill",
      "RelationSkill",
      "MOD.RelationSkillData",
      {
        Id: 17,
        Name: { InputText: "试探" },
        RelationSprite: { ReferenceType: 1010, Key: "npcActionIcon_steal" },
      },
    ],
    [
      "achievement",
      "Achievement",
      "MOD.AchievementData",
      { AchievementId: 17, Config: { AchievementName: { InputText: "霜夜" } } },
    ],
  ]) {
    const file = path.join(mod, game, table, "17.txt");
    mkdirSync(path.dirname(file), { recursive: true });
    const original = JSON.stringify({
      Data: {
        __type: "BaseSheetData,Assembly-CSharp",
        value: { __type: type + ",Assembly-CSharp", ...row },
      },
    });
    writeFileSync(file, original);
    const tool = tools.loadEditorTools(cwd, file).find((t) => t.id === id);
    assert.ok(tool, id);
    const page = await openEditor(tool, file),
      f = page.frameLocator("iframe");
    if (id === "relation_skill") {
      await checkStatic(page, f, "RelationSprite.Key", "关系技能图标");
      assert.match(await page.evaluate(() => window.sent[0]), /type=relation-skill.*RelationSprite.Key/);
    } else {
      await f
        .getByText("预览成就图标", { exact: true })
        .click({ timeout: 6000 });
      await f.getByLabel("生成提示词").fill("雨夜");
      await f.locator("[data-art-send]").click();
      await page.waitForFunction(() => window.sent?.length === 1);
      assert.match(
        await page.evaluate(() => window.sent[0]),
        /type=achievement.*霜夜.*成就图标预览图。\n\n我的要求：雨夜/,
      );
    }
    assert.equal(load(file), original);
    await page.close();
    console.log("PASS", id);
  }
  for (const [id, table, title, field, type, row] of [
    [
      "common_shop",
      "CommonShop",
      "通用商店",
      "ShopMoney",
      "RTECommonShopConfig",
      {
        ShopKey: "A",
        ShopMoney: 25,
        ShopItemData: [{ ItemId: 906001, Price: 20, Count: 3 }],
        RoleImgReference: { ReferenceType: 1019, Key: "shop" },
      },
    ],
    [
      "chat_param",
      "ChatParam",
      "对话参数",
      "StaticOpenings",
      "ChatParamData",
      {
        Key: "chat",
        StaticOpenings: "你好",
        AppKey: "hidden-fixture",
        EnableStream: false,
        Temperature: 0.7,
      },
    ],
    [
      "term",
      "TermData",
      "通用术语",
      "Name.InputText",
      "TermData",
      { Id: 201, Name: { InputText: "旧名" } },
    ],
    [
      "term",
      "TermData",
      "武器术语",
      "Name.InputText",
      "WeaponTermData",
      { Id: 202, Name: { InputText: "旧名" }, WeaponType: 1 },
    ],
    [
      "term",
      "TermData",
      "特质术语",
      "Name.InputText",
      "TraitTermData",
      { Id: 203, Name: { InputText: "旧名" }, TraitType: 2 },
    ],
    [
      "term",
      "TermData",
      "物品关键词",
      "Name.InputText",
      "ItemKeyWord",
      { Id: 204, Name: { InputText: "旧名" }, ItemAttr: 1 },
    ],
    [
      "battle_enhance",
      "BattleEnhance",
      "战斗强化",
      "BaseDesc.InputText",
      "MOD.BattleEnhanceData",
      { Id: 205, BaseDesc: { InputText: "旧" }, BaseOpts: [] },
    ],
    [
      "battle_random_event",
      "BattleRandomEvent",
      "战斗随机事件",
      "Desc.InputText",
      "MOD.BattleRandomEventData",
      {
        Id: 206,
        Name: { InputText: "战斗" },
        DisposableInBattle: true,
        CheckList: [{
          __type: "MOD.BattleRandomEvent_SelfValueCheck,Project.Scripts.Runtime",
          ValueCheckList: [{
            CheckType: 3, Attribute: 1, Skill: 0, ExtraAttr: 0, BuffId: 2,
            CheckBuffLayer: true, StateType: 0, CompareType: 4, CompareValue: 7,
            CompareWithMaxValue: true, MaxValueRatio: 0.5,
          }],
        }],
        EventEffects: [],
      },
    ],
    [
      "interlude_study",
      "InterludeStudy",
      "幕间学习",
      "TitleTxt.InputText",
      "MOD.InterludeStudyConfig",
      {
        VacatId: 207,
        TitleTxt: { InputText: "旧" },
        SkillDatas: [{ UseLuck: false, Skill: 101 }],
        discounts: [],
        SucOpt: [],
      },
    ],
    [
      "interlude_vacat",
      "InterludeVacat",
      "幕间休整",
      "TitleTxt.InputText",
      "MOD.InterludeVacationConfig",
      { VacatId: 208, TitleTxt: { InputText: "旧" }, Checks: [], Opts: [] },
    ],
    [
      "text_module",
      "TextModule",
      "文字幕间",
      "Config.All[].Segments[].NarratorData.Localization_Des.InputText",
      "MOD.InterludeData",
      {
        ModuleKey: "A",
        InterludeCoverPath: "UI/Textures/Icon/Interlude/YYSW/yysw_fengmian",
        Config: {
          All: [
            {
              ChooseKey: "01",
              Segments: [
                {
                  SpriteReference: imageRef(1003),
                  NarratorData: { Localization_Des: { InputText: "旧" } },
                },
              ],
              InterludeOptions: [
                {
                  Opts: [
                    {
                      __type:
                        "InterludeEvent.JumpToTarChooseOption,Assembly-CSharp",
                      TarKey: "01",
                    },
                    {
                      __type:
                        "InterludeEvent.SetInterludeTxtBg,Assembly-CSharp",
                      SpritePath: "UI/Textures/Icon/Interlude/YYSW/yysw_senlin",
                    },
                    {
                      __type:
                        "InterludeEvent.ShowCenterDialogOption,Assembly-CSharp",
                      Localization_Dialog: {
                        SpriteReference: null,
                        SpritePath: null,
                      },
                    },
                  ],
                },
              ],
            },
            { ChooseKey: "02", Segments: [], InterludeOptions: [] },
          ],
        },
      },
    ],
  ]) {
    const file = path.join(
      mod,
      game,
      table,
      String(row.Id ?? row.VacatId ?? "A") + ".txt",
    );
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(
      file,
      JSON.stringify({
        Data: {
          __type: "BaseSheetData,Assembly-CSharp",
          value: { __type: type + ",Assembly-CSharp", ...row, opaque: "保留" },
        },
      }),
    );
    const tool = tools.loadEditorTools(cwd, file).find((t) => t.id === id);
    assert.ok(tool, id);
    const page = await openEditor(tool, file),
      f = page.frameLocator("iframe");
    const at = (p) => f.locator('[data-path="' + p + '"]').first();
    const input = at(field).locator("input,textarea").first(),
      value = id === "common_shop" ? "321" : "新" + title;
    if (id === "battle_random_event") {
      assert.match(await at("Desc").innerText(), /玩家.*影响/);
      await f.getByText("设置事件描述", { exact: true }).click();
    }
    await input.waitFor();
    assert.ok((await f.locator("#profile").innerText()).includes(title));
    if (id === "chat_param")
      assert.ok(
        !(await f.locator("main").innerText()).includes("hidden-fixture"),
      );
    if (id === "text_module") {
      await checkStatic(page, f, "InterludeCoverPath", "幕间封面");
      await checkStatic(
        page,
        f,
        "Config.All[0].InterludeOptions[0].Opts[1].SpritePath",
        "幕间背景",
      );
      await checkStatic(
        page,
        f,
        "Config.All[0].InterludeOptions[0].Opts[2].Localization_Dialog.SpriteReference.Key",
        "对白特写",
      );
    }
    if (id === "text_module")
      await checkStatic(
        page,
        f,
        "Config.All[0].Segments[0].SpriteReference.Key",
        "幕间特写",
      );
    if (id === "text_module") {
      const toggle = f
        .locator('[data-art-toggle$="Localization_Dialog.SpriteReference.Key"]')
        .first();
      await toggle.click();
      const swap = await replaceLocal(
        page,
        f,
        toggle.locator("../.."),
        file,
        1003,
      );
      swap.old.Data.value.Config.All[0].InterludeOptions[0].Opts[2].Localization_Dialog.SpriteReference =
        { ReferenceType: 1003, Key: swap.key };
      assert.deepEqual(swap.saved, swap.old);
    }
    if (id === "common_shop") {
      await checkStatic(page, f, "RoleImgReference.Key", "店主立绘");
      await f.locator("[data-link=item]").first().waitFor();
      await f.locator(".thumbnail img").first().waitFor();
    }
    if (id === "term" && type !== "TermData")
      await at(
        type === "ItemKeyWord"
          ? "ItemAttr"
          : type === "TraitTermData"
            ? "TraitType"
            : "WeaponType",
      )
        .locator("select")
        .selectOption("2");
    if (id === "text_module") {
      await f.getByLabel("目标段落", { exact: true }).selectOption("02");
      await f.getByRole("button", { name: "前往目标段落" }).click();
      assert.equal(
        await f.getByLabel("段落编号", { exact: true }).inputValue(),
        "02",
      );
      await f.getByText("上一页", { exact: true }).click();
      assert.equal(
        await f.getByLabel("段落编号", { exact: true }).inputValue(),
        "01",
      );
    }
    if (id === "battle_random_event") {
      const condition = key => at("CheckList[].ValueCheckList[]." + key);
      const kind = condition("CheckType").locator("select");
      assert.ok(await condition("StateType").isVisible());
      assert.ok(await condition("CompareValue").isHidden());
      await kind.selectOption("0");
      assert.ok(await condition("StateType").isHidden());
      assert.ok(await condition("Attribute").isVisible());
      assert.ok(await condition("CompareValue").isVisible());
      await kind.selectOption("3");
      assert.ok(await condition("BuffId").isVisible());
      const effects = at("EventEffects");
      await effects
        .locator("select")
        .first()
        .selectOption("MOD.BattleRandomEvent_ItemChangeOption");
      await effects.getByText("＋ 添加", { exact: true }).first().click();
      await at("EventEffects[].ItemId")
        .locator("select")
        .selectOption("906001");
      const toggle = at("EventEffects[].UseRandomPool").locator("input");
      await keptControl(toggle, () => toggle.check());
      assert.ok(await at("EventEffects[].ItemId").isVisible());
      await at("EventEffects[].ItemPool").getByText("＋ 添加", { exact: true }).first().click();
      await at("EventEffects[].ItemPool").locator("select").first().selectOption("906001");
      assert.ok(await at("EventEffects[].ItemId").isHidden());
      await keptControl(toggle, () => toggle.uncheck());
      assert.ok(await at("EventEffects[].ItemId").isVisible());
      assert.equal(
        await at("EventEffects[].ItemId").locator("select").inputValue(),
        "906001",
      );
    }
    if (id === "battle_enhance")
      await at("BaseOpts").getByText("＋ 添加", { exact: true }).click();
    if (id === "interlude_vacat") {
      await at("Checks").getByText("＋ 添加", { exact: true }).click();
      await at("Checks[].CheckValue").locator("input").fill("30");
    }
    await input.fill(value);
    await input.press("Tab");
    await f.locator("#code").click();
    await f.locator("#form").click();
    await f.locator("#save").click();
    await page
      .waitForFunction(() => window.dirty === false)
      .catch(async (e) => {
        throw Error((await f.locator("#status").innerText()) + e);
      });
    const saved = JSON.parse(load(file)).Data.value;
    assert.equal(saved.opaque, "保留");
    assert.ok(JSON.stringify(saved).includes(value));
    if (id === "chat_param") assert.equal(saved.AppKey, row.AppKey);
    if (field.endsWith("InputText"))
      assert.match(JSON.stringify(saved), /dp_catalog_text_/);
    if (id === "text_module")
      assert.equal(
        saved.Config.All[0].InterludeOptions[0].Opts[0].TarKey,
        "02",
      );
    if (id === "battle_random_event") {
      assert.equal(saved.EventEffects[0].ItemId, 906001);
      assert.deepEqual(saved.EventEffects[0].ItemPool, [906001]);
      assert.deepEqual(saved.CheckList, row.CheckList);
    }
    if (id === "battle_enhance") assert.equal(saved.BaseOpts[0].TargetType, 1);
    if (id === "interlude_vacat") assert.equal(saved.Checks[0].CheckValue, 30);
    await f
      .getByText(/八项清单/)
      .first()
      .click();
    await f.locator(".sources").first().waitFor();
    await page.close();
    console.log("PASS", type);
  }
  const unavailable = await openEditor(itemEditor, silver, true);
  const view = unavailable.frameLocator("iframe");
  await view.locator("#coverage").filter({ hasText: "暂时无法读取" }).waitFor();
  await view
    .locator('[data-path="Price"] input')
    .first()
    .waitFor({ state: "attached" });
  await assertAutomaticReferences(view);
  await unavailable.evaluate(() => (window.failIndex = false));
  await view.locator("#refresh").click();
  await view.locator("#coverage").filter({ hasText: "条记录" }).waitFor();
  await unavailable.close();
  const items = await openEditor(itemEditor, silver);
  const frame = items.frameLocator("iframe"),
    at = (key) => frame.locator('[data-path="' + key + '"]');
  const press = (name) =>
    frame.getByRole("button", { name, exact: true }).first().click();
  const price = at("Price").locator("input");
  await frame
    .getByText(/有效编号.*906001/)
    .first()
    .waitFor();
  assert.equal(await frame.locator("#refresh").innerText(), "刷新可选内容");
  const originalCoverage = await frame.locator("#coverage").innerText();
  assert.match(originalCoverage, /当前 Mod/);
  await items.evaluate(() => (window.failIndex = true));
  await frame.locator("#refresh").click();
  await frame
    .locator("#status")
    .filter({ hasText: "可选内容刷新失败" })
    .waitFor();
  assert.equal(await frame.locator("#coverage").innerText(), originalCoverage);
  await items.evaluate(() => (window.failIndex = false));
  await frame.locator("#refresh").click();
  await frame
    .locator("#status")
    .filter({ hasText: "可选内容已刷新" })
    .waitFor();
  async function simpleForm(frame) {
    assert.equal(await frame.locator("main pre, main code").count(), 0);
    assert.doesNotMatch(
      await frame.locator("main").innerText(),
      /Both|待核|Data\.value|ItemAttrValue|RoleConfigId|UniqueKey|ReferenceType|ES3|Assembly-CSharp/,
    );
    for (const label of await frame.locator(".chapter .tag").allTextContents())
      assert.ok(
        ["游戏本体 + Mod", "当前 Mod", "游戏本体", "只读"].includes(label),
        label,
      );
  }
  async function previewIn(field) {
    await field.locator(".thumbnail").first().scrollIntoViewIfNeeded();
    const img = field.locator("img").first();
    await img.waitFor();
    await img.evaluate((el) => el.decode());
    assert.ok(await img.evaluate((el) => el.naturalWidth > 0));
    const aligned = await field.evaluate((el) => {
      const box = (selector) =>
        el.querySelector(selector).getBoundingClientRect();
      const art = box(".thumbnail"),
        title = box(".field strong"),
        picker = box(".picker");
      return (
        art.right <= title.left &&
        Math.abs(art.top - title.top) < 12 &&
        (picker.top >= art.bottom - 1 || picker.left >= title.right)
      );
    });
    assert.ok(
      aligned,
      "preview should sit beside its title without overlapping the picker",
    );
  }
  await simpleForm(frame);
  await previewIn(at("IconPathReference.Key"));
  assert.deepEqual(await items.evaluate(() => window.previews ?? []), []);
  const iconSelect = at("IconPathReference.Key").locator("select[data-field]");
  await keptControl(price, () =>
    keptControl(iconSelect, () => iconSelect.selectOption("icon_item_yusan")),
  );
  assert.ok(await iconSelect.evaluate((el) => el === document.activeElement));
  await previewIn(at("IconPathReference.Key"));
  assert.deepEqual(
    await items.evaluate(() => JSON.parse(window.previews[0].reference)),
    { type: 1004, key: "icon_item_yusan" },
  );
  await at("IconPathReference.Key")
    .getByText("恢复原值", { exact: true })
    .click();
  await at("IconPathReference.Key")
    .locator("select[data-field]")
    .selectOption("missing");
  await at("IconPathReference.Key")
    .getByText(/暂无预览/)
    .first()
    .waitFor();
  await at("IconPathReference.Key")
    .getByText("恢复原值", { exact: true })
    .click();
  const prompt = frame.getByLabel("生成提示词", { exact: true });
  await press("生成或替换图片");
  assert.match(await prompt.getAttribute("placeholder"), /银顶针/);
  assert.equal(await prompt.inputValue(), "");
  await prompt.fill("银色顶针，透明背景");
  await items.evaluate(() => {
    window.offline = true;
  });
  await press("生成图片");
  await frame
    .getByText(/发送失败/)
    .first()
    .waitFor();
  assert.equal(await prompt.inputValue(), "银色顶针，透明背景");
  await items.evaluate(() => (window.offline = false));
  await press("生成图片");
  await frame
    .getByText(/已发送/)
    .first()
    .waitFor();
  assert.equal(await frame.locator("[data-art-send=replace]").count(), 0);
  await items.waitForFunction(() => window.sent.length === 2);
  const sent = await items.evaluate(() => window.sent);
  assert.match(
    sent[1],
    /item-art-design（type=item）.*906001.txt.*银顶针.*Data\.value\.IconPathReference\.Key.*生成物品图标候选图。\n\n我的要求：银色顶针，透明背景/,
  );
  assert.equal(load(silver), silverRaw);
  assert.equal(await items.evaluate(() => !!window.dirty), false);
  await price.fill("31");
  await price.press("Enter");
  await price.fill("31.9");
  await price.press("Tab");
  assert.equal(await price.inputValue(), "31");
  await at("ItemName.InputText").locator("input").fill("新银顶针");
  await press("生成图片");
  await frame.getByRole("button", { name: "保存并发送" }).waitFor();
  assert.equal((await items.evaluate(() => window.sent)).length, 2);
  await frame
    .getByRole("button", { name: "取消", exact: true })
    .first()
    .click();
  assert.equal(load(silver), silverRaw);
  await press("拆解与关联");
  const ids = at("Disassemble.Items.Ids");
  await ids.getByText("＋ 添加", { exact: true }).click();
  const search = ids.locator('input[type="search"]');
  await search.fill("盐灯");
  await search.press("Enter");
  await ids.getByText("删除", { exact: true }).click();
  await ids.getByText("撤销删除", { exact: true }).click();
  await press("保存");
  await items.waitForFunction(() => window.dirty === false);
  const savedItem = load(silver);
  const translated = JSON.parse(savedItem).Data.value.ItemName.TarKey;
  assert.match(translated, /^dp_item_/);
  assert.equal(
    savedItem,
    silverRaw
      .replace('"Price": 0', '"Price": 31')
      .replace("银顶针", "新银顶针")
      .replace('"TarKey": ""', '"TarKey": "' + translated + '"')
      .replace('"Ids": []', '"Ids": [' + itemEffectiveId(item) + "]"),
  );
  await ids.locator('[data-link="item"]').click();
  await items.waitForFunction(() => window.opened);
  assert.equal(
    path.resolve(await items.evaluate(() => window.opened)),
    itemPath,
  );
  await press("源码");
  const code = frame.getByLabel("ES3 源码");
  assert.equal(
    (await code.inputValue()).replaceAll("\r\n", "\n"),
    savedItem.replaceAll("\r\n", "\n"),
  );
  await code.fill(savedItem.replace('"Price": 31', '"Price": 1.1'));
  await press("保存");
  assert.match(await frame.locator("#status").innerText(), /Price/);
  assert.equal(load(silver), savedItem);
  await code.fill(savedItem);
  await press("可视化");
  await items.setViewportSize({ width: 390, height: 840 });
  await price.waitFor();
  assert.ok(
    await frame.locator("body").evaluate((b) => b.scrollWidth <= b.clientWidth),
  );
  await price.fill("45");
  writeFileSync(silver, silverRaw);
  await press("保存");
  await frame
    .getByText(/磁盘.*修改/)
    .first()
    .waitFor();
  assert.equal(await price.inputValue(), "45");
  assert.equal(load(silver), silverRaw);
  await press("重新读取");
  await press("放弃草稿并读取");
  await items.waitForFunction(() => !window.dirty);
  await at("ItemName.InputText").locator("input").fill("图片测试");
  if (!(await prompt.isVisible())) await press("生成或替换图片");
  await prompt.fill("一枚顶针");
  await press("生成图片");
  writeFileSync(silver, silverRaw.replace('"Price": 0', '"Price": 2'));
  await press("保存并发送");
  await frame
    .getByText(/磁盘.*修改/)
    .first()
    .waitFor();
  assert.equal((await items.evaluate(() => window.sent)).length, 2);
  assert.equal(await prompt.inputValue(), "一枚顶针");
  writeFileSync(silver, silverRaw);
  await press("生成图片");
  await press("保存并发送");
  await items.waitForFunction(() => window.sent.length === 3);
  assert.equal(
    JSON.parse(load(silver)).Data.value.ItemName.InputText,
    "图片测试",
  );
  assert.match(
    await items.evaluate(() => window.sent.at(-1)),
    /图片测试.*\n\n我的要求：一枚顶针/,
  );
  if (!(await prompt.isVisible())) await press("生成或替换图片");
  const icon = at("IconPathReference.Key");
  const swap = await replaceLocal(items, frame, icon, silver, 1004);
  swap.old.Data.value.IconPathReference.Key = swap.key;
  assert.deepEqual(swap.saved, swap.old);
  await previewIn(icon);
  assert.ok(
    (
      await icon.locator(".art-figure [data-image]").getAttribute("data-image")
    ).endsWith(swap.key + ".png"),
  );
  await items.close();
  console.log(
    "PASS item editor, ES3, effective IDs, candidate navigation, conflict",
  );
  const page = await openEditor(editor, filePath);
  const f = page.frameLocator("iframe"),
    strength = f.getByLabel("力量", { exact: true });
  const click = (name) =>
    f.getByRole("button", { name, exact: true }).first().click();
  await click("属性与资源");
  await assertAutomaticReferences(f);
  await simpleForm(f);
  const enemy = f.locator('[data-path="MonsterSkillList.Ids[]"]').first();
  const enemyInput = enemy.getByLabel("敌方战技", { exact: true });
  await enemy.locator("select").selectOption("1");
  await enemy.locator(".thumbnail").scrollIntoViewIfNeeded();
  await enemy.locator("img").waitFor();
  assert.equal(
    JSON.parse(await enemy.locator(".thumbnail").getAttribute("data-preview"))
      .id,
    1,
  );
  await enemyInput.fill("999999999");
  assert.equal(await enemy.locator("img").count(), 0);
  await enemyInput.fill("2");
  await enemyInput.press("Enter");
  await enemy.locator("img").waitFor();
  assert.equal(
    JSON.parse(await enemy.locator(".thumbnail").getAttribute("data-preview"))
      .id,
    2,
  );
  await enemy.locator("select").selectOption("73701");
  assert.equal(await enemy.locator("img").count(), 0);
  for (const label of ["人物外观", "敌方战技"]) {
    const heading = f
      .locator(".field.reference strong")
      .filter({ hasText: label })
      .first();
    assert.equal(
      await heading.evaluate((el) => el.nextElementSibling.textContent),
      "游戏本体 + Mod",
      label,
    );
  }
  assert.equal(await f.locator(".chapter [data-path] > .tag").count(), 0);
  assert.match(
    await f.locator('[data-path="UseNamePool"]').innerText(),
    /随机.*关闭/,
  );
  assert.equal(
    await f.getByRole("button", { name: "生成或替换图片" }).count(),
    1,
  );
  await click("生成或替换图片");
  assert.equal(await f.locator("[data-local-png]").count(), 1);
  assert.match(
    await f.getByLabel("生成提示词").getAttribute("placeholder"),
    /头像|短发|微笑/,
  );
  await f.getByLabel("生成提示词").fill("戴帽子");
  await click("生成图片");
  await page.waitForFunction(() => window.sent.length === 1);
  assert.match(
    await page.evaluate(() => window.sent[0]),
    /character-art-design（type=npc-icon）.*人物，编号 .*CharacterIconReference.Key.*生成人物头像候选图。\n\n我的要求：戴帽子$/,
  );
  await click("生成或替换图片");
  await click("预览人物立绘");
  await f.getByLabel("立绘要求").fill("女仆全身");
  await click("生成图片");
  await page.waitForFunction(() => window.sent.length === 2);
  assert.match(
    await page.evaluate(() => window.sent[1]),
    /character-art-design（type=npc）.*生成人物立绘预览图。\n\n我的要求：女仆全身/,
  );
  await click("预览人物立绘");
  assert.equal(load(filePath), original);
  assert.equal(await strength.inputValue(), "25");
  await strength.fill("1.2");
  await strength.press("Tab");
  assert.equal(await strength.inputValue(), "25");
  await strength.fill("38");
  await click("保存");
  await page.waitForFunction(() => window.dirty === false);
  assert.equal(
    load(filePath),
    original.replace('"Strength": 25', '"Strength": 38'),
  );
  await click("源码");
  const src = f.getByLabel("ES3 源码");
  await src.fill("{");
  await click("保存");
  assert.equal(load(filePath).includes('"Strength": 38'), true);
  await src.fill(original);
  await click("保存");
  await page.waitForFunction(() => window.dirty === false);
  assert.equal(load(filePath), original);
  await click("可视化");
  const itemOption = f.locator(
    'select[aria-label="基础武器"] option[value="' +
      itemEffectiveId(item) +
      '"]',
  );
  await f
    .locator('select[aria-label="基础武器"]')
    .waitFor({ state: "attached" });
  assert.equal(await itemOption.count(), 1);
  assert.match(await itemOption.textContent(), /盐灯/);
  await click("背包与装备");
  await f.locator('[data-path="BaseWeapon"]').scrollIntoViewIfNeeded();
  await previewIn(f.locator('[data-path="BaseWeapon"]'));
  const builtIn = f.locator('[data-path="BaseWeapon"]');
  assert.equal(await builtIn.locator("[data-link]").count(), 0);
  assert.match(await builtIn.locator(".origin").innerText(), /游戏本体/);
  assert.doesNotMatch(await builtIn.locator(".origin").innerText(), /只读/);
  assert.ok(
    await page.evaluate(() =>
      window.previews.some((cmd) => {
        const ref = JSON.parse(cmd.reference);
        return ref.source === "base" && ref.table === "Item" && ref.id === 100;
      }),
    ),
  );
  await f
    .getByLabel("基础武器", { exact: true })
    .selectOption(String(itemEffectiveId(item)));
  await previewIn(f.locator('[data-path="BaseWeapon"]'));
  assert.equal(
    await f.locator('[data-path="BaseWeapon"] [data-art-send]').count(),
    0,
  );
  await click("刷新可选内容");
  await click("保存");
  await page.waitForFunction(() => !window.dirty);
  assert.equal(
    load(filePath),
    original.replace(
      '"BaseWeapon": 100',
      '"BaseWeapon": ' + itemEffectiveId(item),
    ),
  );
  const weaponLink = f.locator('[data-path="BaseWeapon"] [data-link="item"]');
  await page.evaluate(() => (window.failIndex = true));
  await weaponLink.click();
  await page.waitForFunction(() => window.opened);
  await page.evaluate(() => (window.failIndex = false));
  assert.equal(
    path.resolve(await page.evaluate(() => window.opened)),
    itemPath,
  );
  await page.evaluate(() => {
    window.opened = undefined;
  });
  const renamed = path.join(path.dirname(itemPath), "new-name.txt");
  renameSync(itemPath, renamed);
  await weaponLink.click();
  await f.getByText(/目标路径已变更/).waitFor();
  assert.equal(await page.evaluate(() => window.opened), undefined);
  await weaponLink.click();
  await page.waitForFunction(() => window.opened);
  assert.equal(path.resolve(await page.evaluate(() => window.opened)), renamed);
  await page.evaluate(() => {
    window.opened = undefined;
  });
  await f.getByLabel("基础武器", { exact: true }).selectOption("100");
  await click("保存");
  await page.waitForFunction(() => !window.dirty);
  writeFileSync(
    path.join(path.dirname(target), "special.txt"),
    JSON.stringify({
      Data: { value: { Id: 73702, Name: { InputText: "守灯" } } },
    }),
  );
  await click("刷新可选内容");
  await f.getByText(/可选内容已刷新/).waitFor();
  await f.locator("main:not([inert])").waitFor();
  assert.equal(
    await f
      .locator('select[aria-label="选择敌方战技"] option[value="73702"]')
      .count(),
    1,
  );
  writeFileSync(target, '{"Data":{"value":{"Id":7}}}');
  await f.locator('[data-link="skill"]').first().click();
  await f.getByText(/当前 Mod 没有对应记录/).waitFor();
  assert.equal(await page.evaluate(() => window.opened), undefined);
  writeFileSync(target, '{"Data":{"value":{"Id":73701}}}');
  await click("刷新可选内容");
  await f.getByText(/可选内容已刷新/).waitFor();
  await f.locator('[data-link="skill"]').first().click();
  await page.waitForFunction(() => window.opened);
  assert.equal(path.resolve(await page.evaluate(() => window.opened)), target);
  await click("属性与资源");
  await strength.fill("50");
  await f.locator('[data-link="skill"]').first().click();
  await page.waitForFunction(() => window.cancelled);
  assert.equal(await strength.inputValue(), "50");
  assert.equal(load(filePath), original);
  await f.locator("main:not([inert])").waitFor();
  const other = original.replace('"Strength": 25', '"Strength": 99');
  writeFileSync(filePath, other);
  await click("保存");
  await f
    .getByText(/磁盘.*修改/)
    .first()
    .waitFor();
  assert.equal(load(filePath), other);
  assert.equal(await strength.inputValue(), "50");
  await click("重新读取");
  await click("放弃草稿并读取");
  await f
    .locator('input[aria-label="力量"][value="99"]')
    .waitFor({ state: "attached" });
  // Hold the index response until an external edit has arrived.
  await page.evaluate(() => {
    const rpc = window.rpc;
    window.rpc = async (k, p) => {
      if (p.action === "get_candidates") {
        window.rpc = rpc;
        await new Promise((resolve) => (window.finishIndex = resolve));
      }
      return rpc(k, p);
    };
  });
  await click("刷新可选内容");
  await page.waitForFunction(() => !!window.finishIndex);
  writeFileSync(filePath, original);
  await page.evaluate(() => window.externalChange());
  await page.evaluate(() => window.finishIndex());
  await f
    .locator('input[aria-label="力量"][value="25"]')
    .waitFor({ state: "attached" });
  const field = (key) => f.locator('[data-path="' + key + '"]');
  const op = (key, name, i = 0) =>
    field(key).getByRole("button", { name, exact: true }).nth(i).click();
  const add = (key) => op(key, "＋ 添加");
  await click("线索与格式");
  const clue = field("BattleClueOption");
  await clue.getByLabel("新增战斗线索").selectOption("Salt");
  await field("BattleClueOption.SetMultiple").locator("input").check();
  await add("BattleClueOption.data");
  await field("BattleClueOption.data").locator("select").selectOption("Fog");
  await op("BattleClueOption", "移除战斗线索");
  await op("BattleClueOption", "撤销移除");
  assert.equal(
    await field("BattleClueOption.data").locator("select").inputValue(),
    "Fog",
  );
  await click("背包与装备");
  const filter = field("BaseWeapon").locator("input[type=search]");
  await filter.fill("missing-0000");
  await filter.press("Enter");
  await filter.press("Escape");
  assert.equal(await field("BaseWeapon").locator("select").inputValue(), "100");
  await filter.fill("盐灯");
  await filter.press("Enter");
  assert.equal(
    await field("BaseWeapon").locator("select").inputValue(),
    String(itemEffectiveId(item)),
  );
  await keptControl(filter, () => op("BaseWeapon", "恢复原值"));
  assert.equal(await field("BaseWeapon").locator("select").inputValue(), "100");
  await click("资料与外观");
  await add("CharacterNamePool");
  const names = field("CharacterNamePool[].InputText").locator("input");
  await names.first().fill("阿青");
  await add("CharacterNamePool");
  assert.equal(await names.nth(1).inputValue(), "");
  await names.nth(1).fill("阿蓝");
  await op("CharacterNamePool", "下移");
  assert.equal(await names.first().inputValue(), "阿蓝");
  await op("CharacterNamePool", "删除");
  await op("CharacterNamePool", "撤销删除");
  await click("技能与状态");
  await add("SkillSets");
  await field("SkillSets").locator("select").selectOption("101");
  const score = field("SkillSets[].Value").locator("input");
  await score.fill("45");
  await score.press("Enter");
  await score.fill("45x");
  assert.equal(await score.getAttribute("aria-invalid"), "true");
  await score.press("Escape");
  assert.equal(await score.inputValue(), "45");
  await click("战斗与 AI");
  const modeField = field("AI.FixedOrderAction");
  assert.match(await modeField.innerText(), /权重.*随机/);
  const modeSelect = modeField.locator("select");
  const previousMode = await modeSelect.inputValue();
  await modeSelect.evaluate((el) => {
    el.scrollIntoView({ block: "center" });
    el.focus();
  });
  const top = await modeSelect.evaluate(() => window.scrollY);
  assert.ok(top > 0);
  for (const mode of ["random", "fixed", previousMode]) {
    await keptControl(modeSelect, () => modeSelect.selectOption(mode));
    assert.ok(await modeSelect.evaluate((el) => document.activeElement === el));
    assert.equal(await modeSelect.evaluate(() => window.scrollY), top);
  }
  await add("AI.CommonActions");
  await field("AI.CommonActions")
    .locator('input[type="search"]')
    .first()
    .fill("73701");
  await field("AI.CommonActions")
    .locator("select")
    .first()
    .selectOption("skill:73701");
  const actionId = field("AI.CommonActions[].Id");
  await actionId.locator("input[type=search]").fill("73701");
  await actionId.locator("input[type=search]").press("Escape");
  assert.equal(await actionId.locator("select").inputValue(), "skill:73701");
  const preference = field("AI.CommonActions[].PreferData.Type").locator(
    "select",
  );
  await keptControl(preference, () => preference.selectOption("5"));
  await op("AI.CommonActions[].PreferData.Type", "恢复原值");
  assert.equal(
    await field("AI.CommonActions[].PreferData.Type")
      .locator("select")
      .inputValue(),
    "0",
  );
  await field("AI.CommonActions[].PreferData.Type")
    .locator("select")
    .selectOption("5");
  await add("AI.CommonActions[].PreferData.Ids");
  await field("AI.CommonActions[].PreferData.Ids")
    .locator("select")
    .selectOption(String(itemEffectiveId(item)));
  await click("保存");
  await page.waitForFunction(() => !window.dirty);
  const edited = JSON.parse(load(filePath)).Data.value;
  assert.deepEqual(edited.BattleClueOption.data, [{ ClueKey: "Fog" }]);
  assert.equal(edited.BattleClueOption.SetMultiple, true);
  assert.deepEqual(
    edited.CharacterNamePool.map((x) => x.InputText),
    ["阿蓝", "阿青"],
  );
  assert.deepEqual(edited.SkillSets, [{ Id: 101, Value: 45 }]);
  const action = edited.AI.CommonActions[0];
  assert.equal(action.Id, 73701);
  assert.equal(action.IsMonster, true);
  assert.deepEqual(action.PreferData.Ids, [itemEffectiveId(item)]);
  assert.match(
    await field("AI.CommonActions[].PreferData.Ids")
      .locator(".entry > .row")
      .innerText(),
    /盐灯.*2070119820/,
  );
  await click("源码");
  const goodSource = await src.inputValue();
  await src.fill(goodSource.replace('"Value": 45', '"Value": 1.2'));
  await click("保存");
  assert.match(await f.locator("#status").innerText(), /SkillSets\[0\]\.Value/);
  assert.equal(load(filePath), goodSource);
  await src.fill(goodSource);
  await click("可视化");
  await op("AI.CommonActions", "删除");
  await add("AI.CommonActions");
  await op("AI.CommonActions", "取消添加");
  assert.equal(await field("AI.CommonActions[]").count(), 0);
  await op("AI.CommonActions", "撤销删除");
  assert.equal(await field("AI.CommonActions[]").count(), 1);
  await click("技能与状态");
  await op("MonsterSkillList.Ids", "删除");
  await click("战斗与 AI");
  await add("AI.CommonActions");
  assert.match(
    await field("AI.CommonActions").innerText(),
    /请先在「技能与状态」/,
  );
  await op("AI.CommonActions", "取消添加");
  await op("MonsterSkillList.Ids", "撤销删除");
  assert.equal(await actionId.locator("select").inputValue(), "skill:73701");
  await page.setViewportSize({ width: 390, height: 840 });
  assert.equal(
    await f.locator("body").evaluate((b) => b.scrollWidth <= b.clientWidth),
    true,
  );
  await click("资料与外观");
  await field("CharacterName.InputText").locator("input").fill("灯塔守卫");
  await click("生成或替换图片");
  await click("生成图片");
  await click("保存并发送");
  await page.waitForFunction(() => window.sent.length === 3);
  assert.match(await page.evaluate(() => window.sent.at(-1)), /灯塔守卫/);
  assert.equal(
    JSON.parse(load(filePath)).Data.value.CharacterName.InputText,
    "灯塔守卫",
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS discovery, real EditorHost, ES3 form, source, save, navigation, conflict",
  );
} finally {
  await browser?.close();
  rmSync(cwd, { recursive: true, force: true });
}

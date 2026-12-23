// node scripts/check-character-host.mjs [path to pi-desktop with dev dependencies]
// Real EditorHost and files handlers. Replace Electron transport, session roots,
// unrelated hooks and watcher with isolated fixtures. Never edit a player's Mod.
import { createRequire } from "node:module";
import {
  mkdtempSync,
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
  cpSync(
    path.join(repo, "editors/character"),
    path.join(cwd, "editors/character"),
    { recursive: true },
  );
  mkdirSync(path.dirname(filePath), { recursive: true });
  mkdirSync(path.dirname(target), { recursive: true });
  const original = load(
    path.join(repo, "reference/old_tailor_shop", game, "Charator/900301.txt"),
  ).replace(/("MonsterSkillList":\s*\{[^}]*"Ids":\s*)\[\]/, "$1[73701]");
  assert.match(original, /73701/);
  writeFileSync(filePath, original);
  const item = {
    ItemId: 99,
    UniqueKey: "盐灯💡",
    ItemName: { InputText: "盐灯" },
  };
  const itemPath = path.join(mod, game, "Item", "not-the-id.txt");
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
    'export * from "./src/main/editor-tools";export * from "./src/agent-host/handlers/files";',
    "node",
  );
  const file = path.join(cwd, "backend.cjs");
  writeFileSync(file, backend);
  const tools = require(file),
    files = tools.createFileHandlers({});
  const editor = tools
    .loadEditorTools(cwd, filePath)
    .find((t) => t.id === "character");
  assert.ok(editor, "not discovered");
  assert.ok(tools.findEditorTool(cwd, editor.key, filePath));
  assert.equal(tools.findEditorTool(cwd, editor.key, target), undefined);
  Object.assign(shims, {
    "@/i18n": "export const useI18n=()=>({t:k=>k,language:'zh'})",
    "@/hooks/useTheme": "export const useTheme=()=>({isDark:false})",
    "@/lib/theme-font": "export const resolveThemeFontFamily=()=>''",
    "@/lib/file-watch-client":
      "export function watchFile(p,o){window.externalChange=o.onChange;return ()=>{}}",
    "@/lib/api-client":
      "export async function call(k,p){let r=await window.rpc(k,p);if(r.failure)throw Object.assign(new Error(r.failure),{code:r.code});return r.result}",
    "@/lib/agent-client": "export function sendAgentCommand(){}",
    "@/hooks/useSendPromptToOwner":
      "export const useSendPromptToOwner=()=>()=>{}",
  });
  const ui = await bundle(
    'import {createRoot} from "react-dom/client";import {EditorHost} from "./src/renderer/components/EditorHost";window.piBridge={createEditorFrame:async()=>"/editor/index.html",releaseEditorFrame:async()=>{}};createRoot(document.body).render(<EditorHost {...' +
      JSON.stringify({ editor, cwd, filePath }) +
      "} onDirty={d=>window.dirty=d} onOpenFile={async p=>{if(window.dirty){window.cancelled=p;return false}window.opened=p;return true}}/>);",
    "browser",
  );
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(4000);
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e.message);
    console.error(e.message);
  });
  await page.exposeFunction("rpc", async (k, p) => {
    try {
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
  await page.addScriptTag({ content: ui });
  const f = page.frameLocator("iframe"),
    strength = f.getByLabel("力量", { exact: true });
  const click = (name) =>
    f.getByRole("button", { name, exact: true }).first().click();
  await click("属性与资源");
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
  await f
    .getByLabel("基础武器", { exact: true })
    .selectOption(String(itemEffectiveId(item)));
  await click("刷新当前 Mod 候选");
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
  await weaponLink.click();
  await page.waitForFunction(() => window.opened);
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
  await click("刷新当前 Mod 候选");
  await f.getByText(/候选已刷新/).waitFor();
  await f.locator("main:not([inert])").waitFor();
  assert.equal(
    await f
      .locator('select[aria-label="选择敌方战技"] option[value="73702"]')
      .count(),
    1,
  );
  writeFileSync(target, '{"Data":{"value":{"Id":7}}}');
  await f.locator('[data-link="skill"]').first().click();
  await f.getByText(/未能打开当前 Mod/).waitFor();
  assert.equal(await page.evaluate(() => window.opened), undefined);
  await click("关闭");
  writeFileSync(target, '{"Data":{"value":{"Id":73701}}}');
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
  writeFileSync(filePath, original);
  await page.evaluate(() => window.externalChange());
  await f
    .locator('input[aria-label="力量"][value="25"]')
    .waitFor({ state: "attached" });
  await page.setViewportSize({ width: 390, height: 840 });
  assert.equal(
    await f.locator("body").evaluate((b) => b.scrollWidth <= b.clientWidth),
    true,
  );
  assert.deepEqual(errors, []);
  console.log(
    "PASS discovery, real EditorHost, ES3 form, source, save, navigation, conflict",
  );
} finally {
  await browser?.close();
  rmSync(cwd, { recursive: true, force: true });
}

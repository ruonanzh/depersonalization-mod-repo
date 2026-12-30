import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const manifest = JSON.parse(read("editors/depersonalization_mod_page/.editor.tool.json"));
assert.equal(manifest.apiVersion, 1);
assert.equal(manifest.id, "depersonalization_mod_page");
assert.equal(manifest.entry, "index.html");
assert.equal(manifest.mode, "edit");
assert.equal(manifest.readScope, "mod");
const designPath = "your_mods/Museum/.preview/index.modpage.html";
assert.equal(manifest.applyCommand, undefined);
assert.deepEqual(manifest.match, ["your_mods/*/.preview/*.modpage.html"]);

const editor = read("editors/depersonalization_mod_page/editor.js");
const translations = read("editors/depersonalization_mod_page/editor-i18n.js");

const prompt = read(".pi/prompts/page-annotated.md");
assert.ok(prompt.includes("${1:-not supplied}"));

const index = read("editors/depersonalization_mod_page/index.html");
for (const text of ["刷新", "发送给 Agent", "批注", "替换"]) {
  assert.ok(index.includes(text), `editor index contains Chinese control: ${text}`);
}
for (const text of ["条批注", "正在发送…", "已重新载入", "选中文字后可以标批注"]) {
  assert.ok(translations.includes(text), `editor keeps the Simplified Chinese status: ${text}`);
}
assert.ok(index.indexOf('src="editor-i18n.js"') < index.indexOf('src="editor.js"'));

const bindings = [...index.matchAll(/data-text="(\w+)"/g)].map(([, text]) => ({
  dataset: { text },
  closest: () => null,
}));
const bodyContent = { dataset: { text: "pageOwnedKey" }, closest: () => true, textContent: "Original body" };
const marks = [];
const controls = [];
const elements = new Map();
const callbacks = new Map();
const outgoing = [];
const documentElement = { lang: "zh-CN", style: { setProperty() {} } };
const host = runInNewContext(`${translations}\n${editor}\n({ say, renderCount, comments, locales, messages, modPngPath, loadPreviewImage })`, {
  document: {
    documentElement,
    body: { dataset: {} },
    title: "mod 页面",
    getElementById(id) {
      if (!elements.has(id)) {
        const listeners = new Map();
        elements.set(id, {
          listeners,
          addEventListener: (event, callback) => listeners.set(event, callback),
          replaceChildren() {},
          append() {},
          querySelectorAll: (selector) => selector === "mark[data-comment]" ? marks : controls,
        });
      }
      return elements.get(id);
    },
    querySelectorAll: () => [...bindings, bodyContent],
    addEventListener() {},
  },
  DOMParser: class {
    parseFromString() {
      return {
        querySelector: () => null,
        querySelectorAll: () => [],
        head: { querySelectorAll: () => [] },
        body: { childNodes: [], querySelectorAll: () => [] },
      };
    }
  },
  window: {
    parent: { postMessage: (message) => outgoing.push(message) },
    addEventListener: (event, callback) => callbacks.set(event, callback),
  },
});

assert.deepEqual([...host.locales].sort(), ["en-US", "zh-CN", "zh-TW"]);
for (const [key, row] of Object.entries(host.messages)) {
  assert.equal(row.length, 3, `all locales translate ${key}`);
  assert.ok(row.every((text) => typeof text === "string" && text.length), `translations have text for ${key}`);
}
const message = (data) => callbacks.get("message")({ data });
const get = (id) => elements.get(id);
message({ type: "editor:init", writable: false });
assert.equal(documentElement.lang, "zh-CN", "legacy host opens in Simplified Chinese");
assert.equal(get("save").title, "这个文件在 mod 之外，不能写入。");

message({ type: "editor:theme", language: "en-US" });
assert.equal(documentElement.lang, "en-US");
assert.equal(get("state").textContent, "Loading page…");
assert.equal(bindings.find((element) => element.dataset.text === "save").textContent, "Send to Agent");
assert.equal(get("save").title, "This file is outside the mod and cannot be edited.");
assert.equal(outgoing.length, 1, "presentation updates do not re-read the page");

host.comments.push({ id: "c1", kind: "delete" });
marks.push({ dataset: { comment: "c1" }, title: "Delete" });
host.renderCount();
assert.equal(get("count").textContent, "1 annotation");
host.comments.push({ id: "c2", kind: "comment", text: "未送出的 draft" });
marks.push({ dataset: { comment: "c2" }, title: "未送出的 draft" });
host.say("selected", { kind: "comment", text: "未送出的 draft" });
assert.equal(get("state").textContent, "Comment: 未送出的 draft");
message({ type: "editor:theme", language: "zh-TW" });
assert.equal(documentElement.lang, "zh-TW");
assert.equal(get("state").textContent, "註解：未送出的 draft");
assert.equal(get("count").textContent, "2 則註解");
assert.equal(marks[0].title, "刪除");
assert.equal(marks[1].title, "未送出的 draft");
assert.equal(bodyContent.textContent, "Original body");

message({ type: "editor:error", requestId: outgoing[0].requestId, code: "TOO_LARGE" });
assert.equal(get("state").textContent, "頁面檔案太大，無法開啟。");
message({ type: "editor:theme" });
assert.equal(documentElement.lang, "zh-TW", "theme updates from legacy hosts omit language");
message({ type: "editor:theme", language: "zh-CN" });
assert.equal(get("state").textContent, "页面文件太大，无法打开。");
assert.equal(get("count").textContent, "2 条批注");
assert.equal(outgoing.length, 1);

const promptForm = get("prompt");
const promptText = get("promptText");
promptForm.hidden = false;
promptForm.contains = (target) => target === promptText;
promptText.value = "Uncommitted draft";
const focusout = promptForm.listeners.get("focusout");
focusout({ relatedTarget: null });
message({ type: "editor:theme", language: "en-US" });
assert.equal(promptForm.hidden, false, "focus leaving the iframe for Settings preserves the open prompt");
assert.equal(promptText.value, "Uncommitted draft");
focusout({ relatedTarget: {} });
assert.equal(promptForm.hidden, true, "focus moving outside the prompt within the editor still closes it");

marks.length = 0;
const feedback = { type: "textarea", value: "", getAttribute: () => "art-feedback" };
controls.push(feedback);
message({ type: "editor:init", writable: true, file: { path: designPath } });
message({
  type: "editor:fileContent",
  requestId: outgoing.at(-1).requestId,
  data: '<html><body><textarea name="art-feedback"></textarea></body></html>',
  revision: "r1",
});
const follow = href => get("page").listeners.get("click")({
  target: { closest: () => ({ getAttribute: () => href }) }, preventDefault() {},
});
const config = "Project_Depersonal/Assets/Resources/Config/Game/SceneTemplate/博物馆1.txt";
const template = config.replace(".txt", "_txt");
const example = read(".pi/skills/mod-page/SKILL.md").match(/<a href="([^"]+\.txt)">([^<]+)<\/a>/);
assert.ok(example, "the delivery example needs a clickable HTML link to the ES3 file");
for (const [href, path] of [
  [example[1], "Project_Depersonal/Assets/Resources/Config/GameModules/Harbor/Room/Dock.txt"],
  ["summary.modpage.html", ".preview/summary.modpage.html"],
  ["../" + config, config],
  ["../" + encodeURI(template), template],
]) {
  follow(href);
  assert.equal(outgoing.at(-1).type, "editor:openFile");
  assert.equal(outgoing.at(-1).path, path);
}
const countBefore = outgoing.length;
for (const href of ["../../" + config, "https://example.org/test.modpage.html", "../private.txt",
  "../../" + template, "../" + template.replace("SceneTemplate", "Item"), "../" + template + ".bak"]) follow(href);
assert.equal(outgoing.length, countBefore);
assert.equal(host.modPngPath("placeholder.png"), ".preview/placeholder.png");
assert.equal(host.modPngPath("../preview.png"), "preview.png");
assert.equal(host.modPngPath("../Textures/Items/watch.png"), "Textures/Items/watch.png");
assert.equal(host.modPngPath("assets/detail%20one.PNG"), ".preview/assets/detail one.PNG");
for (const invalid of ["../../outside.png", "%2e%2e/escape.png", "a%2fb.png", "bad%.png", "https://host/x.png", "/x.png", "x.jpg"]) {
  assert.equal(host.modPngPath(invalid), null, invalid);
}
const image = () => ({
  getAttribute: () => "placeholder.png", removeAttribute() {}, addEventListener() {}, isConnected: true,
});
const reads = new Map();
const first = image();
const stale = image();
const before = outgoing.length;
const loads = [host.loadPreviewImage(first, reads), host.loadPreviewImage(stale, reads)];
stale.isConnected = false;
assert.equal(outgoing.length, before + 1);
message({ type: "editor:fileContent", requestId: outgoing.at(-1).requestId, encoding: "base64", data: "YWJj" });
await Promise.all(loads);
assert.equal(first.src, "data:image/png;base64,YWJj");
assert.equal(stale.src, undefined);
feedback.value = "Keep the dark outline.";
const handoff = get("save").listeners.get("click")();
const save = outgoing.at(-1);
assert.equal(save.type, "editor:save");
assert.equal(save.baseRevision, "r1");
const block = save.data.match(/<script[^>]*id="pi-page-feedback"[^>]*>([\s\S]*?)<\/script>/);
assert.equal(JSON.parse(block[1]).controls["art-feedback"], feedback.value);
message({ type: "editor:saved", requestId: save.requestId, revision: "r2" });
await new Promise((resolve) => setImmediate(resolve));
const promptRequest = outgoing.at(-1);
assert.equal(promptRequest.type, "editor:sendPrompt");
assert.equal(promptRequest.text, `/page-annotated ${JSON.stringify(designPath)}`);
message({ type: "editor:sent", requestId: promptRequest.requestId });
await handoff;
console.log("PASS: mod-page editor, path-specific feedback, inline art, and localized UI contract");

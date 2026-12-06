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
assert.equal(manifest.readScope, "siblings");
assert.deepEqual(manifest.match, ["your_mods/*/.preview/*.modpage.html"]);

const editor = read("editors/depersonalization_mod_page/editor.js");
const translations = read("editors/depersonalization_mod_page/editor-i18n.js");
assert.ok(editor.includes('pagePath = typeof data.file?.path === "string"'));
assert.ok(editor.includes("`/page-annotated ${JSON.stringify(pagePath)}`"));

const prompt = read(".pi/prompts/page-annotated.md");
assert.ok(prompt.includes("${1:-not supplied}"));
assert.ok(prompt.includes("只有一个候选页面"));
assert.ok(prompt.includes("方案、模组内容或说明"));

const pageSkill = read(".pi/skills/mod-page/SKILL.md");
assert.ok(pageSkill.includes("data:image/png;base64"));
assert.ok(pageSkill.includes("对白"));
assert.ok(pageSkill.includes("没有可写的绑定目录时，用聊天文字"));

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
const elements = new Map();
const callbacks = new Map();
const outgoing = [];
const documentElement = { lang: "zh-CN", style: { setProperty() {} } };
const host = runInNewContext(`${translations}\n${editor}\n({ say, renderCount, comments, locales, messages, readBlock, withBlock, siblingName,
  beginReplacement(quote) { pending = { kind: "replace", quote, occurrence: 0 }; } })`, {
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
          querySelectorAll: () => marks,
        });
      }
      return elements.get(id);
    },
    querySelectorAll: () => [...bindings, bodyContent],
    addEventListener() {},
    createTreeWalker: () => ({ nextNode: () => null }),
  },
  window: {
    parent: { postMessage: (message) => outgoing.push(message) },
    addEventListener: (event, callback) => callbacks.set(event, callback),
    getSelection: () => null,
  },
  NodeFilter: { SHOW_TEXT: 4 },
  DOMParser: class {
    parseFromString() {
      return { querySelector: () => null, querySelectorAll: () => [], head: { querySelectorAll: () => [] }, body: { childNodes: [] } };
    }
  },
});

assert.deepEqual([...host.locales].sort(), ["en-US", "zh-CN", "zh-TW"]);
const originalPage = "<html><body>第一句对白</body></html>";
const note = { id: "n1", text: "台词中保留 </script> 这几个字符" };
const savedPage = host.withBlock(originalPage, [note], { room: "码头" });
assert.equal(host.readBlock(savedPage).comments[0]?.text, note.text);
const revisedPage = host.withBlock(savedPage, [], { room: "仓库" });
assert.equal(host.readBlock(revisedPage).controls.room, "仓库");
assert.equal(host.readBlock(revisedPage).comments.length, 0);
assert.equal((revisedPage.match(/id="pi-page-feedback"/g) ?? []).length, 1);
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
host.comments.length = 0;
message({ type: "editor:init", writable: true, file: { path: "your_mods/harbor/.preview/ending.modpage.html" } });
const choice = { getAttribute: () => "ending", value: "船离港" };
const exact = "  等等……\n「</script> &」  ";
const dialogue = { getAttribute: () => "scene.dock.3.line", value: exact };
get("page").querySelectorAll = (selector) => selector.includes("input[name]") ? [choice, dialogue] : [];
host.beginReplacement("原来的旁白");
promptText.value = exact;
promptText.listeners.get("keydown")({ key: "Enter" });
assert.equal(host.comments.length, 0, "Enter inserts a newline in a replacement");
get("promptAdd").listeners.get("click")();
const send = get("save").listeners.get("click");
const firstTry = send();
const written = outgoing.at(-1);
assert.equal(written.type, "editor:save");
assert.equal(host.readBlock(written.data).controls["scene.dock.3.line"], exact);
assert.equal(host.readBlock(written.data).comments[0].text, exact);
message({ type: "editor:saved", revision: 1, requestId: written.requestId });
await new Promise(setImmediate);
const busy = outgoing.at(-1);
assert.equal(busy.type, "editor:sendPrompt");
message({ type: "editor:error", code: "AGENT_BUSY", requestId: busy.requestId });
await firstTry;
const countBeforeRetry = outgoing.length;
const retry = send();
assert.equal(outgoing.length, countBeforeRetry + 1, "retry a saved choice when the session becomes available");
const resent = outgoing.at(-1);
assert.equal(resent.type, "editor:sendPrompt");
assert.equal(resent.text, busy.text);
message({type: "editor:sent", requestId: resent.requestId});
await retry;

// Exercise two distinct sibling documents, a reverse link, and the host's
// single writable file. No room body may replace the overview on save.
assert.equal(host.siblingName("./room-%E7%A0%81%E5%A4%B4.modpage.html"), "room-码头.modpage.html");
for (const href of ["../room.modpage.html", "a%2fb.modpage.html", "x%5cy.modpage.html", "https://x.modpage.html", "#x", "notes.txt"]) {
  assert.equal(host.siblingName(href), "");
}
const panel = get("page");
panel.replaceChildren = () => {};
panel.querySelectorAll = () => [];
const go = (href) => panel.listeners.get("click")({
  target: { closest: () => ({ getAttribute: () => href }) }, preventDefault() {},
});
const respond = async (data, revision) => {
  const read = outgoing.at(-1);
  assert.equal(read.type, "editor:readFile");
  message({ type: "editor:fileContent", requestId: read.requestId, data, revision });
  await new Promise(setImmediate);
};
message({ type: "editor:init", writable: true, file: { path: "your_mods/dock/.preview/home.modpage.html" } });
await respond("overview content", "home-v1");
go("room-one.modpage.html");
assert.equal(outgoing.at(-1).path, "room-one.modpage.html");
await respond("first room body", "room1-v1");
go("room-two.modpage.html");
assert.equal(outgoing.at(-1).path, "room-two.modpage.html");
await respond("second room body", "room2-v1");
go("room-one.modpage.html");
assert.equal(outgoing.at(-1).path, "room-one.modpage.html");
await respond("first room body", "room1-v1");
go("room-two.modpage.html");
await respond("second room body", "room2-v1");
panel.querySelectorAll = (s) => s.includes("input[name]") ? [dialogue] : [];
const beforeGo = outgoing.length;
go("room-one.modpage.html");
assert.equal(outgoing.length, beforeGo, "keep unsent edits in the active room");
const stale = send();
await respond("externally edited room", "room2-v2");
await stale;
assert.equal(outgoing.at(-1).type, "editor:readFile", "a stale room does not submit feedback");
get("reload").listeners.get("click")();
await respond("overview content", "home-v1");
await respond("externally edited room", "room2-v2");
dialogue.value = "Room two update";
const submitRoom = send();
await respond("externally edited room", "room2-v2");
const envelope = outgoing.at(-1);
assert.equal(envelope.type, "editor:save");
assert.equal(envelope.baseRevision, "home-v1");
assert.ok(envelope.data.startsWith("overview content"));
assert.equal(host.readBlock(envelope.data).sourcePage, "room-two.modpage.html");
assert.equal(host.readBlock(envelope.data).controls["scene.dock.3.line"], "Room two update");
message({ type: "editor:saved", revision: "home-v2", requestId: envelope.requestId });
await new Promise(setImmediate);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await submitRoom;
go("home.modpage.html");
assert.equal(outgoing.at(-1).path, undefined);
await respond("updated overview content", "home-v3");
console.log("PASS: mod-page editor, path-specific feedback, inline art, and localized UI contract");

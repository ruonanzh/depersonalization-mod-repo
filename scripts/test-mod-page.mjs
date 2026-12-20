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
assert.equal(manifest.readScope, "mod");
assert.equal(manifest.applyCommand, "dp-apply-fields");
assert.deepEqual(manifest.match, ["your_mods/*/.preview/*.modpage.html"]);

const editor = read("editors/depersonalization_mod_page/editor.js");
const translations = read("editors/depersonalization_mod_page/editor-i18n.js");
const mapProjection = read("editors/depersonalization_mod_page/map-projection.js");
const fieldControls = read("editors/depersonalization_mod_page/field-controls.js");
assert.ok(editor.includes('pagePath = typeof data.file?.path === "string"'));
assert.ok(editor.includes("`/page-annotated ${JSON.stringify(pagePath)}`"));

const prompt = read(".pi/prompts/page-annotated.md");
assert.ok(prompt.includes("${1:-not supplied}"));
const steps = prompt.split(/\r?\n/).filter(line => /^\d+\. /.test(line));
assert.equal(steps.length, 3);
assert.match(steps[0], /pi-page-feedback.*无法唯一定位.*sourcePage/);
assert.match(steps[1], /控件原值和提交值.*对应的 SKILL.*修改前先打开并读取/);
assert.match(steps[2], /核对成功后清理已处理的反馈/);
assert.match(read(".pi/skills/mod-creator/SKILL.md"), /共享键若还供未修改的文本使用.*模组专用键/);

const pageSkill = read(".pi/skills/mod-page/SKILL.md");
assert.ok(pageSkill.includes("data:image/png;base64"));
for (const file of ["placeholder.png", "assets/detail.png", "../preview.png", "../Textures/Items/watch.png"])
  assert.ok(pageSkill.includes('src="' + file + '"'));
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
assert.ok(index.indexOf('id="page-feedback-note"') > index.indexOf('</article>'), 'the shared note follows generated page content');

const bindings = [...index.matchAll(/data-text="(\w+)"/g)].map(([, text]) => ({
  dataset: { text },
  closest: () => null,
}));
const bodyContent = { dataset: { text: "pageOwnedKey" }, closest: () => true, textContent: "Original body" };
const marks = [];
const elements = new Map();
const callbacks = new Map();
const outgoing = [];
const dirtyEvents = [];
const previewUrls = new Map();
let parsedImages = [];
const documentElement = { lang: "zh-CN", style: { setProperty() {} } };
const host = runInNewContext(`${translations}\n${mapProjection}\n${fieldControls}\n${editor}\n({ say, renderCount, comments, locales, messages, readControls, readBlock, readFieldEdits, withBlock, siblingName,
  syncFieldValues, modPngPath, setAssetPreview, renderPage,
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
          value: "",
          addEventListener: (event, callback) => listeners.set(event, callback),
          querySelectorAll: () => marks,
        });
      }
      return elements.get(id);
    },
    querySelectorAll: () => [...bindings, bodyContent],
    createElement: (tag) => {
      const listeners = new Map();
      const attributes = new Map();
      return { tag, listeners, type: tag, value: "", dataset: {}, children: [], following: [],
        closest: () => null,
        append(...nodes) { this.children.push(...nodes); },
        after(...nodes) { this.following.push(...nodes); },
        setAttribute: (name, value) => attributes.set(name, value),
        getAttribute: (name) => attributes.get(name) ?? null, addEventListener: (event, callback) => listeners.set(event, callback) };
    },
    addEventListener() {},
    createTreeWalker: () => ({ nextNode: () => null }),
  },
  window: {
    parent: { postMessage(message) {
      if (message.type === "editor:dirty") dirtyEvents.push(message.dirty);
      else outgoing.push(message);
    } },
    addEventListener: (event, callback) => callbacks.set(event, callback),
    getSelection: () => null,
  },
  NodeFilter: { SHOW_TEXT: 4 },
  atob,
  Blob,
  URL: {
    createObjectURL(blob) {
      const url = `blob:preview-${previewUrls.size}`;
      previewUrls.set(url, blob);
      return url;
    },
    revokeObjectURL: (url) => previewUrls.delete(url),
  },
  crypto: { randomUUID: () => "117549fa-759b-4fd9-83fd-f36c110f7df7" },
  DOMParser: class {
    parseFromString() {
      return { querySelector: () => null, querySelectorAll: () => [], head: { querySelectorAll: () => [] }, body: { childNodes: parsedImages, querySelectorAll: selector => selector === "img[src]" ? parsedImages : [] } };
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
let activePath;
const message = (data) => {
  if (data.type === "editor:init") activePath = data.file?.path;
  callbacks.get("message")({ data });
};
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
assert.equal(documentElement.lang, "zh-TW", "theme updates from legacy hosts have no language field");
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

// The desktop host activates the linked file. The editor reads only its bound HTML.
assert.equal(host.siblingName("./room-%E7%A0%81%E5%A4%B4.modpage.html"), "room-码头.modpage.html");
for (const href of ["../room.modpage.html", "a%2fb.modpage.html", "x%5cy.modpage.html", "https://x.modpage.html", "#x", "notes.txt"]) {
  assert.equal(host.siblingName(href), "");
}
const panel = get("page");
panel.replaceChildren = () => {};
panel.append = () => {};
panel.querySelectorAll = () => [];
const go = (href) => {
  let prevented = false;
  panel.listeners.get("click")({
    target: { closest: selector => selector === "a[href]" ? { getAttribute: () => href } : null },
    preventDefault() { prevented = true; },
  });
  assert.equal(prevented, !href.startsWith("#"), "only in-page anchors may navigate the iframe: " + href);
};
const respond = async (data, revision) => {
  const read = outgoing.at(-1);
  assert.equal(read.type, "editor:readFile");
  assert.equal(read.path, undefined, "HTML reads are for the current host file");
  message({ type: "editor:fileContent", requestId: read.requestId, data, revision });
  await new Promise(setImmediate);
};
const activateLinked = async (data, revision) => {
  const open = outgoing.at(-1);
  assert.equal(open.type, "editor:openFile");
  assert.ok(open.requestId);
  const path = activePath.replace(/\.preview[\\/][^\\/]+$/, () => open.path);
  message({ type: "editor:opened", requestId: open.requestId, path });
  await new Promise(setImmediate);
  assert.equal(outgoing.at(-1), open, "the old document does not load the destination");
  message({ type: "editor:init", writable: true, file: { path } });
  await respond(data, revision);
};
message({ type: "editor:init", writable: true, file: { path: "your_mods/dock/.preview/home.modpage.html" } });
await respond("overview content", "home-v1");
assert.equal(dirtyEvents.at(-1), false);
const beforeAnchor = outgoing.length;
go("#characters");
assert.equal(outgoing.length, beforeAnchor);
host.beginReplacement("Original quote");
promptForm.hidden = false;
promptText.value = "Unsubmitted replacement";
promptText.listeners.get("input")();
assert.equal(dirtyEvents.at(-1), true, "typing an annotation protects it before commit");
focusout({ relatedTarget: { closest: selector => selector === "a[href]" } });
go("room-one.modpage.html");
assert.equal(outgoing.at(-1).type, "editor:openFile");
message({ type: "editor:error", requestId: outgoing.at(-1).requestId, code: "CANCELLED" });
assert.equal(promptForm.hidden, false);
assert.equal(promptText.value, "Unsubmitted replacement");
get("promptCancel").listeners.get("click")();
assert.equal(dirtyEvents.at(-1), false);
go("room-one.modpage.html");
assert.equal(outgoing.at(-1).type, "editor:openFile", "route design document links through the desktop file host");
assert.equal(outgoing.at(-1).path, ".preview/room-one.modpage.html");
await activateLinked("first room body", "room1-v1");
const candidate = `asset-candidate-${"a".repeat(64)}.png`;
for (const [src, expected] of [
  ["placeholder.png", ".preview/placeholder.png"], ["assets/detail.png", ".preview/assets/detail.png"],
  ["../preview.png", "preview.png"], ["../Textures/Items/watch.png", "Textures/Items/watch.png"],
  ["./a/../../icons/%E8%A1%A8%20A.PNG", "icons/表 A.PNG"],
]) assert.equal(host.modPngPath(src), expected);
for (const bad of ["../../outside.png", "../a/../../watch.png", "//server/x.png", "/root.png",
  "C:/file.png", "https://example.org/i.png", "%2e%2e/out.png", "dir%2Fout.png", "dir%5Cout.png",
  "a\\b.png", "%00.png", "foo.png/..", "foo.svg", "bad%zz.png", "foo.png?x.png", "x:foo.png",
  "..%20/secret.png", "a.png#b.png", "a//b.png"]) assert.equal(host.modPngPath(bad), null, bad);
const imageDialog = get("asset-preview");
const previewImage = get("asset-preview-image");
previewImage.removeAttribute = (name) => delete previewImage[name];
imageDialog.showModal = () => { imageDialog.open = true; };
imageDialog.close = () => {
  imageDialog.open = false;
  imageDialog.listeners.get("close")();
};
const beforeImage = outgoing.length;
for (const path of [`../${candidate}`, `https://example.com/${candidate}`, "other.png", "../room.modpage.html",
  "a%2Fb.modpage.html", "%2E%2E%5Croom.modpage.html", "https://example.org/home.modpage.html", "notes.txt"]) go(path);
assert.equal(outgoing.length, beforeImage, "only same-directory candidate links use the read bridge");
go(`./${candidate}`);
assert.equal(outgoing.at(-1).type, "editor:readFile");
assert.equal(outgoing.at(-1).path, ".preview/" + candidate);
const png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII=";
message({ type: "editor:fileContent", requestId: outgoing.at(-1).requestId, data: png, encoding: "base64", mime: "image/png" });
await new Promise(setImmediate);
assert.equal(imageDialog.open, true);
assert.deepEqual(Buffer.from(await previewUrls.get(previewImage.src).arrayBuffer()), Buffer.from(png, "base64"));
get("asset-preview-close").listeners.get("click")();
assert.equal(imageDialog.open, false);
assert.equal(previewUrls.size, 0);
const frameId = "25acc483-25ca-4814-8446-533b27b111c3";
for (const file of ["asset-generated-ID.raw.png", "asset-generated-ID.png", "asset-expanded-ID.hires.png",
  "asset-expanded-ID.png", "asset-grounded-ID.png", "asset-video-ID.png"]) {
  const path = file.replace("ID", frameId);
  const before = outgoing.length;
  for (const bad of ["../" + path, path + ".js", file, "other/" + path]) go(bad);
  assert.equal(outgoing.length, before);
  go(path);
  assert.equal(outgoing.at(-1).type, "editor:readFile");
  assert.equal(outgoing.at(-1).path, ".preview/" + path);
  message({ type: "editor:fileContent", requestId: outgoing.at(-1).requestId, data: png, encoding: "base64", mime: "image/png" });
  await new Promise(setImmediate);
  assert.equal(imageDialog.open, true);
  get("asset-preview-close").listeners.get("click")();
}
go(candidate);
message({ type: "editor:error", requestId: outgoing.at(-1).requestId, code: "READ_FAILED" });
await new Promise(setImmediate);
assert.equal(imageDialog.open, false, "a missing image leaves the room open");
assert.ok(host.messages.assetPreviewFailed.includes(get("state").textContent));
{
  const img = () => ({ isConnected: true, setAttribute(k, v) { this[k] = v; }, removeAttribute(k) { delete this[k]; } });
  const createPreview = src => Object.assign(img(), {
    src, getAttribute(k) { return this[k]; }, matches() { return false; }, replaceWith(text) { this.failure = text; },
  });
  const file = createPreview("placeholder.png"), inline = createPreview("data:image/png;base64," + png);
  const outside = createPreview("../../Other/secret.png");
  const before = outgoing.length;
  const wrapped = createPreview("data:image/PNG;base64,YQ\n==");
  parsedImages = [file, inline, wrapped, outside];
  host.renderPage("images");
  assert.equal(outgoing.length, before + 1);
  assert.equal(outgoing.at(-1).path, ".preview/placeholder.png");
  assert.equal(file.src, undefined);
  assert.ok(outside.failure.includes("secret.png"));
  assert.equal(wrapped.src, "data:image/PNG;base64,YQ\n==");
  assert.equal(inline.src, "data:image/png;base64," + png);
  file.isConnected = false;
  const stale = outgoing.at(-1);
  parsedImages = [createPreview("placeholder.png")];
  host.renderPage("refreshed");
  assert.equal(outgoing.length, before + 2);
  message({ type: "editor:fileContent", requestId: outgoing.at(-1).requestId, data: png, encoding: "base64", mime: "image/png" });
  message({ type: "editor:fileContent", requestId: stale.requestId, data: "YQ==", encoding: "base64", mime: "image/png" });
  await new Promise(setImmediate);
  assert.equal(parsedImages[0].src, inline.src);
  assert.equal(file.src, undefined);
  parsedImages = [];
  const a = img(), b = img();
  const start = outgoing.length;
  const first = host.setAssetPreview(a, "../Textures/Items/watch.png");
  const duplicate = host.setAssetPreview(b, "../Textures/Items/./watch.png");
  assert.equal(outgoing.length, start + 1);
  assert.equal(outgoing.at(-1).path, "Textures/Items/watch.png");
  await host.setAssetPreview(a, "data:image/png;base64,YQ==");
  message({ type: "editor:fileContent", requestId: outgoing.at(-1).requestId, data: png, encoding: "base64", mime: "image/png" });
  await Promise.all([first, duplicate]);
  assert.equal(a.src, "data:image/png;base64,YQ==", "late reads cannot overwrite a new field selection");
  assert.equal(b.src, "data:image/png;base64," + png);
  await host.setAssetPreview(b, "../../outside.png");
  assert.equal(b.src, undefined);
  assert.equal(outgoing.length, start + 1);
  const missing = host.setAssetPreview(a, "missing.png");
  message({ type: "editor:error", requestId: outgoing.at(-1).requestId, code: "READ_FAILED" });
  await missing;
  assert.equal(a.src, undefined);
}
go("room-two.modpage.html");
assert.equal(outgoing.at(-1).path, ".preview/room-two.modpage.html");
await activateLinked("second room body", "room2-v1");
go("room-one.modpage.html");
assert.equal(outgoing.at(-1).path, ".preview/room-one.modpage.html");
await activateLinked("first room body", "room1-v1");
go("room-two.modpage.html");
panel.querySelectorAll = (s) => s.includes("input[name]") ? [dialogue] : [];
await activateLinked("second room body", "room2-v1");
const input = field => panel.listeners.get("input")({ target: field });
dialogue.value = "Room two draft";
input(dialogue);
assert.equal(dirtyEvents.at(-1), true);
for (const code of ["CANCELLED", "SCOPE_DENIED"]) {
  const beforeGo = outgoing.length;
  const status = get("state").textContent;
  go("room-one.modpage.html");
  const open = outgoing.at(-1);
  assert.equal(open.type, "editor:openFile", "the host handles the dirty prompt");
  assert.equal(open.path, ".preview/room-one.modpage.html");
  message({ type: "editor:error", requestId: open.requestId, code });
  await new Promise(setImmediate);
  assert.equal(outgoing.length, beforeGo + 1, "failed navigation does not read or save anything");
  assert.equal(dialogue.value, "Room two draft");
  assert.equal(dirtyEvents.at(-1), true);
  if (code === "CANCELLED") assert.equal(get("state").textContent, status);
  else assert.ok(host.messages.readDenied.includes(get("state").textContent));
}
message({ type: "editor:fileChanged" });
await respond("externally edited room", "room2-v2");
assert.equal(dialogue.value, "Room two draft", "a file notification must not erase the unsaved draft");
assert.equal(dirtyEvents.at(-1), true);
const stale = send();
const staleWrite = outgoing.at(-1);
assert.equal(staleWrite.type, "editor:save");
assert.equal(staleWrite.baseRevision, "room2-v1");
message({ type: "editor:error", requestId: staleWrite.requestId, code: "CONFLICT" });
await stale;
assert.equal(outgoing.at(-1), staleWrite, "a stale room does not submit feedback");
assert.equal(dirtyEvents.at(-1), true);
get("reload").listeners.get("click")();
await respond("externally edited room", "room2-v2");
dialogue.value = "Room two update";
input(dialogue);
const submitRoom = send();
const envelope = outgoing.at(-1);
assert.equal(envelope.type, "editor:save");
assert.equal(envelope.baseRevision, "room2-v2");
assert.ok(envelope.data.startsWith("externally edited room"));
assert.doesNotMatch(envelope.data, /"sourcePage"/);
assert.equal(host.readBlock(envelope.data).controls["scene.dock.3.line"], "Room two update");
message({ type: "editor:saved", revision: "room2-v3", requestId: envelope.requestId });
await new Promise(setImmediate);
assert.equal(outgoing.at(-1).text, '/page-annotated "your_mods/dock/.preview/room-two.modpage.html"');
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await submitRoom;
assert.equal(dirtyEvents.at(-1), false);
go("home.modpage.html");
assert.equal(outgoing.at(-1).path, ".preview/home.modpage.html");
await activateLinked("updated overview content", "home-v3");

const directField = "npc.900301.name";
const prefill = "老太太\r\n";
const makeField = (field, value, expectedValue, binding = "") => ({
  value, type: "textarea",
  getAttribute: (name) => ({ name: field, "data-field-binding": binding, "data-expected-value": expectedValue })[name] ?? null,
  after(button) { this.button = button; },
});

const newTextFields = [
  "catalogtext/BattleSkill/20206/name", "catalogtext/MonsterBattleSkill/20203/effectDescription",
  "catalogtext/ExploreInitiativeSkill/720901/description", "catalogtext/MythicalItem/420/name",
  "career.720002.focus1Condition", "trait.720003.createDescription", "quest/Workshop/category/list/name",
  "map/Workshop/City/3432041578618857656/description", "item.720941.equipConfirm", "item.720851.useDescription.0",
  "item.720839.throwDescription", "eventtext/GameModules/Workshop/ModuleForm.txt/Module.value.IntroduceConfig.RuleDes",
  "eventtext/GameModules/Workshop/Room/City.txt/Design.value.children[0].Localization_Des",
  "eventtext/Game/Magic/720407.txt/Data.value.MagicEffectList[0].LocalizationKey_Des",
];
const newTextControls = newTextFields.map(field => makeField(field, '"旧正文"'));
panel.querySelectorAll = () => [];
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond("overview content", "home-localized-v1");
go("localized-fields.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") ? newTextControls : [];
await activateLinked("localized sections", "section-localized-v1");
for (const [i, control] of newTextControls.entries()) assert.equal(control.button?.textContent, "Check and save", newTextFields[i]);
const mapDescription = newTextControls[newTextFields.indexOf("map/Workshop/City/3432041578618857656/description")];
mapDescription.value = '  "新地图说明"\n尾行 ';
const saveMapDescription = mapDescription.button.listeners.get("click")();
const mapDescriptionWrite = outgoing.at(-1);
assert.equal(mapDescriptionWrite.baseRevision, "section-localized-v1");
assert.ok(mapDescriptionWrite.data.startsWith("localized sections"));
assert.doesNotMatch(mapDescriptionWrite.data, /"sourcePage"/);
const mapDescriptionRequest = JSON.parse(/<script[^>]*id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/.exec(mapDescriptionWrite.data)[1]).request;
assert.deepEqual(mapDescriptionRequest.changes, [{
  field: "map/Workshop/City/3432041578618857656/description", expectedValue: '"旧正文"', newValue: mapDescription.value,
}]);
message({ type: "editor:saved", revision: "section-localized-v2", requestId: mapDescriptionWrite.requestId });
await new Promise(setImmediate);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await saveMapDescription;

const nameField = makeField(directField, "老太太\n", prefill);
const descriptionField = makeField("npc.900301.description", "Original description", undefined, "true");
const portraitField = { ...makeField("investigator.420.portrait", "portrait-a"), type: "select-one" };
const partnerPortrait = { ...makeField("partner.720103.portrait", "portrait-a"), type: "select-one" };
const coverField = "module/OldShop/cover";
const cover = { ...makeField(coverField, "cover-a"), type: "select-one" };
const pngA = "data:image/png;base64,YQ==";
const pngB = "data:image/png;base64,Yg==";
const coverChoices = [{ value: "cover-a", dataset: { assetPreview: pngA } }, { value: "cover-b", dataset: { assetPreview: pngB } }];
const imageAttributes = new Map([["src", pngA]]);
const coverImage = {
  dataset: { assetField: coverField },
  setAttribute: (key, value) => imageAttributes.set(key, value),
  removeAttribute: key => imageAttributes.delete(key),
};
const defaultUnlock = { ...makeField("partner.720103.defaultUnlock", "false"), type: "select-one" };
const endingsField = "partner.720103.endings";
const endingOne = JSON.stringify(["港口", "初见"]);
const endingTwo = JSON.stringify(["港口", "归来"]);
const endings = {
  ...makeField(endingsField), type: "select-multiple",
  options: [{ value: endingOne, selected: true }, { value: endingTwo, selected: false }],
  get selectedOptions() { return this.options.filter(option => option.selected); },
};
const generatedSingleEnding = {
  ...makeField("partner.900001.endings"), multiple: false,
  get type() { return this.multiple ? "select-multiple" : "select-one"; },
  options: [{ value: endingOne, selected: true, defaultSelected: false }],
  get selectedOptions() { return this.options.filter(option => option.selected); },
};
for (const slot of ["skills.monster.0", "ai.0.skill"]) {
  const field = "characterBattle.20738." + slot;
  const select = {
    ...makeField(field, "11"), type: "select-one",
    options: ["11","12","13"].map(value => ({value,dataset:{battleRef:"monster:"+value}})),
    get selectedOptions() { return this.options.filter(o=>o.value===this.value); },
  };
  const icon = { ...coverImage, dataset:{battleIconFor:field} };
  const empty = {dataset:{battleEmptyFor:field}};
  const description = {dataset:{battleDescriptionFor:field}};
  const target = {dataset:{battleTargetFor:field}};
  const mode = makeField("characterBattle.20738.ai.mode", "random");
  mode.type = "select-one";
  const pref = {...makeField("characterBattle.20738.ai.0.preference","1"),type:"select-one",
    name:"characterBattle.20738.ai.0.preference",options:[{value:"1",textContent:"最高"},{value:"2",textContent:"最低"}]};
  const box = {querySelector:()=>pref};
  const note = {firstElementChild:{},lastElementChild:{}};
  const row = {dataset:{battlePreferFor:field},querySelector:()=>box,lastElementChild:note};
  const hint = {dataset:{battlePriorityFor:"characterBattle.20738.ai.mode"}};
  const nodes = {
    "[data-battle-key]": [pngA, pngB, "javascript:alert()"].map((battleIcon,i)=>({
      dataset:{battleKey:"monster:"+(11+i), battleIcon, battleTarget:"目标"+i, battleApplicable:String(i !== 2), battleDescription:"<b>"+i+"</b>"},
    })),
    "img[data-battle-icon-for]":[icon], "[data-battle-empty-for]":[empty],
    "[data-battle-prefer-for]":slot==="ai.0.skill"?[row]:[], "[data-battle-description-for]":[description], "[data-battle-target-for]":[target], "[data-battle-priority-for]":[hint],
  };
  panel.querySelectorAll = selector => selector.includes("input[name]") ? [select,mode,pref] : nodes[selector] ?? [];
  message({ type:"editor:init", writable:true, file:{path:"your_mods/Old Shop/.preview/battle.modpage.html"} });
  await respond(originalPage,"battle-choice");
  assert.equal(target.textContent,"目标0");
  assert.equal(hint.textContent,"当前模式不使用优先级");
  mode.value="priority";
  panel.listeners.get("change")({target:mode});
  assert.equal(hint.textContent,"优先级生效");
  assert.equal(description.textContent,"<b>0</b>");
  select.value="13";
  panel.listeners.get("change")({target:select});
  assert.equal(imageAttributes.has("src"),false);
  assert.equal(empty.hidden,false);
  if (slot==="ai.0.skill") {
    assert.equal(box.hidden,true);
    assert.equal(box.disabled,true);
    assert.match(note.firstElementChild.textContent,/不适用/);
    pref.value="2";
    panel.listeners.get("change")({target:pref});
    assert.equal(box.hidden,false);
    assert.equal(box.disabled,true);
  }
  select.value="11";
  panel.listeners.get("change")({target:select});
  assert.equal(imageAttributes.get("src"),pngA);
  if (slot==="ai.0.skill") {
    assert.equal(box.disabled,false);
    assert.equal(pref.value,"2");
    pref.value="1";
  }
  host.syncFieldValues({saved:{[field]:"12"}});
  assert.equal(imageAttributes.get("src"),pngB);
  assert.equal(target.textContent,"目标1");
  assert.equal(description.textContent,"<b>1</b>");
  assert.equal(empty.hidden,true);
}
const testControls = [nameField, descriptionField, portraitField, partnerPortrait, defaultUnlock, endings, generatedSingleEnding, cover];
panel.querySelectorAll = (selector) => {
  if (selector.includes("input[name]")) return testControls;
  if (selector === "img[data-asset-field]") return [coverImage];
  if (selector === "template[data-asset-options]") return [{ dataset: { assetOptions: coverField }, content: { querySelectorAll: () => coverChoices } }];
  return [];
};
cover.options = coverChoices;
message({ type: "editor:init", writable: true, canApply: true, file: { path: "D:\\dev\\your_mods\\Old Shop\\.preview\\home.modpage.html" } });
const annotatedOverview = host.withBlock(originalPage, [note], { demo: "old feedback" });
await respond(annotatedOverview, "home-npc-v1");
assert.equal(nameField.button?.textContent, "Check and save", "the field is saved with its own button");
assert.equal(descriptionField.button?.textContent, "Check and save");
assert.equal(portraitField.button?.textContent, "Check and save", "the investigator portrait selection has its own save button");
assert.equal(partnerPortrait.button?.textContent, "Check and save", "the partner portrait selection has its own save button");
assert.equal(cover.button?.textContent, "Check and save", "the module cover selector receives a save button");
host.syncFieldValues({ saved: { [coverField]: "cover-b" } });
assert.equal(cover.value, "cover-b");
assert.equal(imageAttributes.get("src"), pngB, "the image follows the saved cover");
testControls.pop();
message({ type: "editor:init", writable: true, canApply: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond(annotatedOverview, "home-npc-v1");
host.syncFieldValues({ saved: { [coverField]: "cover-a" } });
assert.equal(imageAttributes.get("src"), pngA, "the read-only overview image follows the same saved field");
host.syncFieldValues({ saved: { [coverField]: "unknown" } });
assert.equal(imageAttributes.has("src"), false, "a failed preview must not keep an older picture");
assert.equal(defaultUnlock.button?.textContent, "Check and save");
assert.equal(endings.button?.textContent, "Check and save");
assert.equal(generatedSingleEnding.button?.textContent, "Check and save");
assert.equal(generatedSingleEnding.multiple, true);
assert.deepEqual(generatedSingleEnding.selectedOptions, [], "do not carry over the browser's automatic single selection");
const dirty = field => field.button.getAttribute("data-field-dirty");
assert.equal(dirtyEvents.at(-1), false, "existing annotations and feedback do not dirty a new tab");
assert.equal(dirty(nameField), "false");
const originalName = nameField.value;
nameField.value = exact;
input(nameField);
assert.equal(dirty(nameField), "true");
assert.equal(dirtyEvents.at(-1), true);
nameField.value = originalName;
input(nameField);
assert.equal(dirty(nameField), "false");
assert.equal(dirtyEvents.at(-1), false, "reverting the only edit clears the dirty hint");
nameField.value = exact;
input(nameField);
descriptionField.value = "Local unsent draft";
input(descriptionField);
const saveField = nameField.button.listeners.get("click");
const applyField = saveField();
const fieldWrite = outgoing.at(-1);
assert.equal(fieldWrite.type, "editor:save");
assert.equal(fieldWrite.baseRevision, "home-npc-v1");
go("role-model-900301.modpage.html");
assert.equal(outgoing.at(-1), fieldWrite, "an in-flight write finishes before navigation");
assert.deepEqual(JSON.parse(JSON.stringify(host.readBlock(fieldWrite.data).comments)), [note]);
const fieldBlock = (html) => JSON.parse(/<script[^>]*id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/.exec(html)[1]);
const fieldRequest = fieldBlock(fieldWrite.data).request;
assert.equal(fieldRequest.sourcePage, undefined);
assert.deepEqual(fieldRequest.changes, [{ field: directField, expectedValue: prefill, newValue: exact }]);
message({ type: "editor:saved", revision: "home-npc-v2", requestId: fieldWrite.requestId });
await new Promise(setImmediate);
assert.equal(outgoing.at(-1).type, "editor:apply");
assert.equal(outgoing.at(-1).changeId, fieldRequest.id);
message({ type: "editor:error", code: "AGENT_BUSY", requestId: outgoing.at(-1).requestId });
await applyField;
assert.match(get("state").textContent, /AGENT_BUSY/);
assert.equal(dirty(nameField), "true");
assert.equal(dirtyEvents.at(-1), true, "a failed save keeps the draft protected");
const beforeFieldRetry = outgoing.length;
const fieldRetry = saveField();
assert.equal(outgoing.length, beforeFieldRetry + 1, "transport retry reuses the persisted request");
assert.equal(outgoing.at(-1).type, "editor:apply");
assert.equal(outgoing.at(-1).changeId, fieldRequest.id);
message({ type: "editor:applied", requestId: outgoing.at(-1).requestId });
await fieldRetry;
assert.equal(outgoing.at(-1).type, "editor:readFile", "check the persisted receipt after the command returns");
const receiptRead = outgoing.at(-1);
go("role-model-900301.modpage.html");
assert.equal(outgoing.at(-1), receiptRead, "an applied command still needs its receipt");
assert.match(get("state").textContent, /pending/i, "the command response is not a saved receipt");
const receiptHtml = fieldWrite.data.replace(/(<script[^>]*id="pi-field-edits"[^>]*>)[\s\S]*?(<\/script>)/, (_, open, close) =>
  `${open}${JSON.stringify({ version: 1, saved: { [directField]: exact }, result: { id: fieldRequest.id, status: "saved" } }).replace(/</g, "\\u003c")}${close}`);
await respond(receiptHtml, "home-npc-v3");
assert.equal(get("state").textContent, "Field saved.");
assert.equal(nameField.value, exact);
assert.equal(dirty(nameField), "false");
assert.equal(descriptionField.value, "Local unsent draft", "a receipt does not discard another field's draft");
assert.equal(dirty(descriptionField), "true");
assert.equal(dirtyEvents.at(-1), true, "the description is still unsaved");
const saveDescription = descriptionField.button.listeners.get("click")();
const descriptionWrite = outgoing.at(-1);
assert.equal(descriptionWrite.type, "editor:save");
assert.equal(descriptionWrite.baseRevision, "home-npc-v3");
const descriptionRequest = fieldBlock(descriptionWrite.data).request;
assert.deepEqual(descriptionRequest.changes, [
  { field: "npc.900301.description", expectedValue: "Original description", newValue: "Local unsent draft" },
]);
message({ type: "editor:saved", revision: "description-posted", requestId: descriptionWrite.requestId });
await new Promise(setImmediate);
assert.equal(outgoing.at(-1).type, "editor:apply");
message({ type: "editor:applied", requestId: outgoing.at(-1).requestId });
await saveDescription;
const descriptionReceipt = {
  version: 1, saved: { [directField]: exact, "npc.900301.description": descriptionField.value },
  result: { id: descriptionRequest.id, status: "saved" },
};
await respond(descriptionWrite.data.replace(/(<script[^>]*id="pi-field-edits"[^>]*>)[\s\S]*?(<\/script>)/,
  (_, open, close) => open + JSON.stringify(descriptionReceipt).replace(/</g, "\\u003c") + close), "description-saved");
assert.equal(dirty(descriptionField), "false");
assert.equal(dirtyEvents.at(-1), false, "the last verified field receipt clears the dirty hint");
nameField.value = "stale HTML";
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond(receiptHtml, "home-npc-v3");
assert.equal(nameField.value, exact, "reopening uses the verified saved value instead of the static HTML");
const nextValue = "Another edit";
nameField.value = nextValue;
input(nameField);
const conflictSave = nameField.button.listeners.get("click")();
const conflictWrite = outgoing.at(-1);
assert.equal(fieldBlock(conflictWrite.data).request.changes[0].expectedValue, exact);
message({ type: "editor:saved", revision: "home-npc-v4", requestId: conflictWrite.requestId });
await new Promise(setImmediate);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await conflictSave;
const failed = fieldBlock(conflictWrite.data);
failed.result = { id: failed.request.id, status: "error", message: "NPC_FIELD_CONFLICT" };
const failedHtml = conflictWrite.data.replace(/(<script[^>]*id="pi-field-edits"[^>]*>)[\s\S]*?(<\/script>)/, (_, open, close) =>
  `${open}${JSON.stringify(failed).replace(/</g, "\\u003c")}${close}`);
message({ type: "editor:fileChanged" });
await respond(failedHtml, "home-npc-v5");
assert.match(get("state").textContent, /out of date.*unchanged/i);
assert.equal(nameField.value, nextValue, "an engineering conflict preserves the typed draft");
assert.equal(dirty(nameField), "true");
assert.equal(dirtyEvents.at(-1), true);
assert.equal(fieldBlock(failedHtml).saved[directField], exact);
get("reload").listeners.get("click")();
await respond(failedHtml, "home-npc-v5");
assert.equal(nameField.value, exact, "refresh discards a failed change even with an old request in the document");
assert.equal(dirty(nameField), "false");
assert.equal(dirtyEvents.at(-1), false);
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond(receiptHtml, "home-unlocks-v1");
endings.options[0].selected = false;
endings.options[1].selected = true;
const saveEndings = endings.button.listeners.get("click")();
const endingsWrite = outgoing.at(-1);
const endingsRequest = fieldBlock(endingsWrite.data).request;
assert.deepEqual(endingsRequest.changes, [{ field: endingsField, expectedValue: `[${endingOne}]`, newValue: `[${endingTwo}]` }]);
message({ type: "editor:saved", revision: "home-unlocks-v2", requestId: endingsWrite.requestId });
await new Promise(setImmediate);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await saveEndings;
const endingsReceipt = endingsWrite.data.replace(/(<script[^>]*id="pi-field-edits"[^>]*>)[\s\S]*?(<\/script>)/, (_, open, close) =>
  `${open}${JSON.stringify({ version: 1, saved: { [endingsField]: `[${endingTwo}]` }, result: { id: endingsRequest.id, status: "saved" } })}${close}`);
endings.options[0].selected = true;
endings.options[1].selected = false;
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond(endingsReceipt, "home-unlocks-v3");
assert.deepEqual(endings.selectedOptions.map(option => option.value), [endingTwo]);
const roomField = "textroom/LostAndFound/LostAndFoundOffice/Design.value.children[0].Config.Localization_ButtonName";
const roomText = makeField(roomField, "Room original");
panel.querySelectorAll = () => [];
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond("overview content", "home-text-v1");
go("room-text.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") ? [roomText] : [];
await activateLinked("room body", "room-text-v1");
assert.equal(roomText.button?.textContent, "Check and save");
roomText.value = exact;
input(roomText);
const roomFieldSave = roomText.button.listeners.get("click")();
const roomWrite = outgoing.at(-1);
assert.equal(roomWrite.type, "editor:save");
assert.equal(roomWrite.baseRevision, "room-text-v1");
assert.ok(roomWrite.data.startsWith("room body"));
assert.equal(fieldBlock(roomWrite.data).request.sourcePage, undefined);
message({ type: "editor:saved", revision: "room-text-v2", requestId: roomWrite.requestId });
await new Promise(setImmediate);
assert.equal(outgoing.at(-1).text, "/dp-apply-fields your_mods/Old Shop/.preview/room-text.modpage.html " + fieldBlock(roomWrite.data).request.id);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await roomFieldSave;
const roomFieldReceipt = roomWrite.data.replace(/(<script[^>]*id="pi-field-edits"[^>]*>)[\s\S]*?(<\/script>)/, (_, open, close) =>
  `${open}${JSON.stringify({ version: 1, saved: { [roomField]: exact }, result: { id: fieldBlock(roomWrite.data).request.id, status: "saved" } }).replace(/</g, "\\u003c")}${close}`);
message({ type: "editor:fileChanged" });
await respond(roomFieldReceipt, "room-text-v3");
assert.equal(get("state").textContent, "Field saved.");
assert.equal(dirtyEvents.at(-1), false);
go("home.modpage.html");
panel.querySelectorAll = () => [];
await activateLinked("overview content", "home-text-v1");
go("room-text.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") ? [roomText] : [];
roomText.value = "Room original";
await activateLinked(roomFieldReceipt, "room-text-v3");
assert.equal(roomText.value, exact);
const mapX = "map/Harbor/Chart/1002/x";
const mapY = "map/Harbor/Chart/1002/y";
const mapTarget = "map/Harbor/Chart/1002/target";
const x = { ...makeField(mapX, "100.00"), type: "number" };
const y = { ...makeField(mapY, "-50"), type: "number" };
const target = {
  ...makeField(mapTarget, '["Pier", 0]'), type: "select-one",
  options: [{ value: '["Pier", 0]' }, { value: '["Depot", 1]' }],
};
const marker = { style: {}, dataset: { mapX, mapY } };
panel.querySelectorAll = () => [];
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond("overview content", "home-map-v1");
go("chart.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") ? [x, y, target] : selector === "[data-map-x][data-map-y]" ? [marker] : [];
const chartHtml = '<script id="pi-field-edits">' + JSON.stringify({ version: 1, saved: { [mapX]: "160", [mapTarget]: '["Depot",1]' } }) + '</script>';
await activateLinked(chartHtml, "map-v1");
assert.equal(x.button?.textContent, "Check and save");
assert.equal(target.button?.textContent, "Check and save");
assert.equal(target.value, '["Depot", 1]');
assert.equal(marker.style.left, "75%");
assert.equal(marker.style.top, `${50 + 50 / 3.6}%`);
assert.equal(marker.dataset.mapOutside, "false");
get("reload").listeners.get("click")();
const outsideChart = '<script id="pi-field-edits">' + JSON.stringify({ version: 1, saved: { [mapX]: "480" } }) + '</script>';
await respond(outsideChart, "map-v2");
assert.equal(marker.style.left, "125%");
assert.equal(marker.dataset.mapOutside, "true");
marker.closest = () => ({ dataset: { mapImageProjection: "320,180,-0.5,-0.5" } });
get("reload").listeners.get("click")();
await respond(outsideChart, "map-v3");
assert.equal(marker.style.left, "12.5%");
assert.equal(marker.dataset.mapOutside, "false");
assert.equal(x.button.title, "Check and save");
const questField = "quest/Harbor/node/Delivery/Find/name";
const questTitle = makeField(questField, "Find manifest");
const questLabel = { dataset: { questLabel: questField }, textContent: "Find manifest" };
panel.querySelectorAll = () => [];
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond("overview content", "home-quest-v1");
go("quests.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") ? [questTitle] : selector === "[data-quest-label]" ? [questLabel] : [];
await activateLinked('<script id="pi-field-edits">' + JSON.stringify({ version: 1, saved: { [questField]: "Read the harbor ledger" } }) + '</script>', "quest-v1");
assert.equal(questTitle.button?.textContent, "Check and save");
assert.equal(questTitle.value, "Read the harbor ledger");
assert.equal(questLabel.textContent, "Read the harbor ledger");
const endingTitle = "module/Lantern/ending/Dawn/name";
const moduleTitle = makeField(endingTitle, "Dawn");
const titleLabel = { dataset: { moduleLabel: endingTitle }, textContent: "Dawn" };
const oldRequest = { id: "rejected", sourcePage: "module.modpage.html", changes: [{ field: endingTitle, expectedValue: "Dawn", newValue: "Tide" }] };
const legacyFields = '<script id="pi-field-edits">' + JSON.stringify({ version: 1, saved: {}, request: oldRequest }) + '</script>';
const overviewEnding = makeField(endingTitle, "Other ending");
panel.querySelectorAll = selector => selector.includes("input[name]") ? [overviewEnding] : [];
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond("overview" + legacyFields, "home-module-v1");
assert.equal(overviewEnding.value, "Other ending", "a legacy request cannot prefill the same field on the wrong page");
overviewEnding.value = "Tide";
input(overviewEnding);
const legacyPendingCount = outgoing.length;
const blockedLegacySave = overviewEnding.button.listeners.get("click")();
assert.equal(outgoing.length, legacyPendingCount, "never retry or overwrite an unresolved legacy field request");
await blockedLegacySave;
go("module.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") ? [moduleTitle] : selector === "[data-module-label]" ? [titleLabel] : [];
const moduleHTML = '<h1>Module</h1>';
const rejectedPage = moduleHTML + '<script id="pi-field-edits">' + JSON.stringify({ version: 1, saved: {}, request: oldRequest,
  result: { id: oldRequest.id, status: "error", message: "distinct endings share the collection title" } }) + '</script>';
await activateLinked(rejectedPage, "module-v1");
assert.equal(moduleTitle.button?.textContent, "Check and save");
assert.equal(moduleTitle.value, "Dawn", "a completed request must not reapply a rejected change");
assert.equal(titleLabel.textContent, "Dawn", "the summary shows the last saved title");
moduleTitle.value = "Harbor";
const retryModule = moduleTitle.button.listeners.get("click")();
const recovery = outgoing.at(-1);
assert.equal(recovery.type, "editor:save");
assert.equal(recovery.baseRevision, "module-v1");
assert.deepEqual(fieldBlock(recovery.data).request.changes, [{ field: endingTitle, expectedValue: "Dawn", newValue: "Harbor" }]);
message({ type: "editor:saved", revision: "module-v2", requestId: recovery.requestId });
await new Promise(setImmediate);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await retryModule;
cover.value = "cover-a";
panel.querySelectorAll = () => [];
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond('<script id="pi-field-edits">' + JSON.stringify({ version: 1, saved: { [coverField]: "cover-b" } }) + '</script>', 'cover-overview-v1');
go("module.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") ? [cover] : selector === "img[data-asset-field]" ? [coverImage] : [];
await activateLinked(moduleHTML, "cover-module-v1");
assert.equal(cover.value, "cover-a", "overview receipts cannot change the module page's cover");
assert.equal(imageAttributes.get("src"), pngA);
get("reload").listeners.get("click")();
await respond(moduleHTML + '<script id="pi-field-edits">' + JSON.stringify({ version: 1, saved: { [coverField]: "cover-b" } }) + '</script>', "cover-module-v2");
assert.equal(cover.value, "cover-b", "the local module receipt updates its own cover");
assert.equal(imageAttributes.get("src"), pngB);

// Each document owns its own snapshot. Old copy history is not a source of model options.
{
  const field = "npc.900301.model", portrait = "roleModel.A.portrait";
  const select = {
    ...makeField(field, "A"), type: "select-one",
    options: [{ value: "A", dataset: { headPreview: pngA } }, { value: "B", dataset: { headPreview: pngB } }],
    get selectedOptions() { return this.options.filter(o => o.value === this.value); },
    append(option) { this.options.push(option); },
  };
  const head = { setAttribute(name, value) { this[name] = value; }, removeAttribute(name) { delete this[name]; } };
  const card = { dataset: { roleCard: field }, querySelector: selector => selector === "img[data-role-head]" ? head : null };
  const homeSelectors = selector => selector.includes("input[name]") ? [select] : selector === "[data-role-card]" ? [card] : [];
  panel.querySelectorAll = homeSelectors;
  message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
  const overview = '<script type="application/json" id="pi-field-edits">' + JSON.stringify({ version: 1, saved: {
    [field]: "B", [portrait]: "cover-b", "npc.900301.copySource.NPC_900301": "A",
  } }) + '</script>';
  await respond(overview, "model-overview");
  assert.equal(select.value, "B");
  assert.equal(select.options.length, 2);
  for (const [value, image] of [["A", pngA], ["B", pngB], ["A", pngA], ["B", pngB]]) {
    select.value = value;
    panel.listeners.get("change")({ target: select });
    assert.equal(head.src, image);
  }
  go("role-model-900301.modpage.html");
  const hiddenPicker = { ...makeField("roleModel.Hidden.portrait", ""), type: "select-one",
    closest: selector => selector.includes("[hidden]") ? {} : null };
  const picker = { ...makeField(portrait, "cover-a"), type: "select-one", options: [...coverChoices, { value: "" }],
    closest: selector => selector === "main[data-role-id]" ? { dataset: { roleId: "900301" } } : null };
  panel.querySelectorAll = selector => selector.includes("input[name]") ? [hiddenPicker, picker] : [];
  await activateLinked(originalPage, "model-detail");
  assert.equal(picker.value, "cover-a", "the overview cannot overwrite the static portrait field");
  assert.equal(hiddenPicker.button, undefined, "hidden legacy panels must not capture bindings");
  picker.value = "cover-b";
  input(picker);
  const pendingSave = picker.button.listeners.get("click")();
  const posted = outgoing.at(-1);
  const { request } = fieldBlock(posted.data);
  assert.equal(posted.baseRevision, "model-detail");
  assert.equal(request.sourcePage, undefined);
  assert.equal(request.changes[0].characterId, 900301);
  assert.equal(request.changes[0].expectedValue, "cover-a");
  message({ type: "editor:saved", revision: "posted", requestId: posted.requestId });
  await new Promise(setImmediate);
  message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
  await pendingSave;
  picker.value = ""; // An edit made while waiting cannot be applied to a retired binding.
  const result = { id: request.id, status: "saved", field: portrait, value: "cover-b", stale: true };
  message({ type: "editor:fileChanged" });
  await respond(posted.data.replace(/(<script[^>]*id="pi-field-edits"[^>]*>)[\s\S]*?(<\/script>)/,
    (_, open, close) => open + JSON.stringify({ version: 1, saved: { [portrait]: "cover-b" }, staleFields: [portrait], result }) + close), "saved");
  assert.equal(picker.disabled, true);
  assert.equal(picker.button.disabled, true);
  assert.equal(picker.value, "cover-b", "retiring a field leaves the saved value visible");
  assert.equal(dirty(picker), "false");
  assert.match(get("state").textContent, /saved.*update/i);
  go("home.modpage.html");
  panel.querySelectorAll = homeSelectors;
  await activateLinked(overview, "model-overview");
  assert.equal(select.button.disabled, false);
}

const overallFeedback = get("page-feedback-note");
const footerSend = get("send-feedback");
assert.equal(footerSend.listeners.get("click"), get("save").listeners.get("click"), "both send buttons share the same handler");
assert.equal(footerSend.disabled, get("save").disabled);
panel.querySelectorAll = () => [];
message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/home.modpage.html" } });
await respond(originalPage, "feedback-home-v1");
go("module.modpage.html");
await activateLinked(moduleHTML, "feedback-module-v1");
const overallText = "请把结局改成两条。\n保留原对白 <原文> 和 </script>。";
overallFeedback.value = overallText;
overallFeedback.listeners.get("input")();
assert.equal(dirtyEvents.at(-1), true);
go("home.modpage.html");
assert.equal(outgoing.at(-1).type, "editor:openFile");
message({ type: "editor:error", requestId: outgoing.at(-1).requestId, code: "CANCELLED" });
assert.equal(overallFeedback.value, overallText);
const sendOverall = footerSend.listeners.get("click")();
assert.equal(footerSend.disabled, true);
assert.equal(get("save").disabled, true);
const overallWrite = outgoing.at(-1);
assert.equal(overallWrite.type, "editor:save");
assert.equal(overallWrite.baseRevision, "feedback-module-v1");
assert.ok(overallWrite.data.startsWith(moduleHTML));
assert.doesNotMatch(overallWrite.data, /"sourcePage"/);
assert.equal(host.readBlock(overallWrite.data).controls.piModPageFeedback, overallText);
message({ type: "editor:saved", revision: "feedback-module-v2", requestId: overallWrite.requestId });
await new Promise(setImmediate);
assert.equal(outgoing.at(-1).type, "editor:sendPrompt");
assert.equal(outgoing.at(-1).text, '/page-annotated "your_mods/Old Shop/.preview/module.modpage.html"');
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await sendOverall;
assert.equal(footerSend.disabled, false);
assert.equal(dirtyEvents.at(-1), false);
go("home.modpage.html");
await activateLinked(originalPage, "feedback-home-v1");
assert.equal(overallFeedback.value, "", "the overview does not show a linked page’s feedback");
go("module.modpage.html");
await activateLinked(overallWrite.data, "feedback-module-v2");
assert.equal(overallFeedback.value, overallText, "reopening the source page restores its submitted feedback");
message({ type: "editor:init", writable: false, file: { path: "reference/.preview/read-only.modpage.html" } });
await respond(originalPage, "feedback-readonly-v1");
assert.equal(footerSend.disabled, true);
assert.equal(overallFeedback.readOnly, true);

const firstSlot = "item.720101.icon";
const secondSlot = "item.720102.icon";
const newArtPrompt = (slot, name = `assetPrompt.${slot}`) => ({
  value: "", type: "textarea",
  getAttribute: (attr) => ({ name, "data-asset-prompt-for": slot })[attr] ?? null,
  after(button) { this.button = button; },
});
let firstPrompt = newArtPrompt(firstSlot);
let secondPrompt = newArtPrompt(secondSlot);
const malformedPrompt = newArtPrompt("item.720103.icon", "item.720103.icon");
const choices = [firstPrompt, secondPrompt, malformedPrompt];
panel.querySelectorAll = () => [];
message({ type: "editor:init", writable: true, file: { path: "D:\\Mods\\your_mods\\旧店 Beacon\\.preview\\home.modpage.html" } });
await respond(originalPage, "art-home-v1");
go("items.modpage.html");
panel.querySelectorAll = selector => selector.includes("input[name]") || selector.includes("textarea[data-asset-prompt-for]") ? choices : [];
const artHtml = "<h1>Items</h1>";
await activateLinked(artHtml, "art-items-v1");
assert.equal(firstPrompt.button?.textContent, "Generate candidate");
assert.equal(firstPrompt.button?.getAttribute("data-generate-asset"), firstSlot);
assert.equal(secondPrompt.button?.textContent, "Generate candidate");
assert.equal(malformedPrompt.button, undefined, "a prompt with the wrong control name cannot target an asset");
assert.equal(firstPrompt.button?.disabled, true);
const firstArtText = "  A brass lantern\nwith literal </script> and &.  ";
firstPrompt.value = firstArtText;
secondPrompt.value = "Keep this other card draft";
overallFeedback.value = "Other page feedback";
input(firstPrompt);
input(secondPrompt);
assert.equal(dirtyEvents.at(-1), true);
assert.equal(firstPrompt.button.disabled, false);
const artSend = firstPrompt.button.listeners.get("click")();
assert.equal(firstPrompt.button.disabled, true);
assert.equal(secondPrompt.button.disabled, true);
const artWrite = outgoing.at(-1);
assert.equal(artWrite.type, "editor:save");
assert.equal(artWrite.baseRevision, "art-items-v1");
assert.ok(artWrite.data.startsWith(artHtml));
assert.doesNotMatch(artWrite.data, /"sourcePage"/);
assert.equal(host.readBlock(artWrite.data).comments.length, 0);
assert.deepEqual({ ...host.readBlock(artWrite.data).controls }, { [`assetPrompt.${firstSlot}`]: firstArtText });
message({ type: "editor:saved", revision: "art-items-posted", requestId: artWrite.requestId });
await new Promise(setImmediate);
const itemCommand = '/dp-generate-asset "your_mods/旧店 Beacon/.preview/items.modpage.html" item.720101.icon item-art-design';
assert.equal(outgoing.at(-1).text, itemCommand);
message({ type: "editor:error", requestId: outgoing.at(-1).requestId, code: "SEND_FAILED" });
await artSend;
assert.equal(firstPrompt.value, firstArtText);
assert.equal(secondPrompt.value, "Keep this other card draft");
assert.equal(overallFeedback.value, "Other page feedback");
const pendingCount = outgoing.length;
await secondPrompt.button.listeners.get("click")();
assert.equal(outgoing.length, pendingCount, "a second card cannot overwrite the failed request");
await footerSend.listeners.get("click")();
assert.equal(outgoing.length, pendingCount, "overall feedback cannot overwrite the asset request");
const artRetry = firstPrompt.button.listeners.get("click")();
assert.equal(outgoing.at(-1).type, "editor:sendPrompt", "retry reuses the exact persisted request");
assert.equal(outgoing.at(-1).text, itemCommand);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await artRetry;
assert.equal(firstPrompt.button.disabled, true, "a submitted paid request cannot be sent twice");
assert.equal(secondPrompt.button.disabled, false, "the other prompt stays editable");
const sentCount = outgoing.length;
await firstPrompt.button.listeners.get("click")();
assert.equal(outgoing.length, sentCount);
assert.equal(host.readBlock(artWrite.data).controls[`assetPrompt.${firstSlot}`], firstArtText);

// The candidate and feedback live on the item page. Re-render into fresh controls.
assert.equal(dirtyEvents.at(-1), true, "the other card and note are still drafts");
overallFeedback.value = "";
overallFeedback.listeners.get("input")();
firstPrompt = choices[0] = newArtPrompt(firstSlot);
secondPrompt = choices[1] = newArtPrompt(secondSlot);
message({ type: "editor:fileChanged" });
await respond(`${artHtml}<a href="${candidate}">Candidate</a>`, "art-items-v2");
assert.equal(firstPrompt.value, firstArtText);
assert.equal(secondPrompt.value, "Keep this other card draft");
assert.equal(firstPrompt.button.disabled, false, "a handled request can be revised");
const artRace = firstPrompt.button.listeners.get("click")();
const beforeRace = outgoing.length;
assert.equal(outgoing.at(-1).type, "editor:save");
assert.equal(outgoing.at(-1).baseRevision, "art-items-v2");
message({ type: "editor:error", requestId: outgoing.at(-1).requestId, code: "CONFLICT" });
await artRace;
assert.equal(outgoing.length, beforeRace, "a stale source page blocks new feedback");
assert.match(get("state").textContent, /page has changed/i);

message({ type: "editor:init", writable: false, file: { path: "reference/.preview/read-only.modpage.html" } });
await respond(artHtml, "art-read-only-v1");
assert.equal(firstPrompt.button.disabled, true);
assert.equal(secondPrompt.button.disabled, true);

// Old role pages lacked an empty option, or had a disabled one. Both must
// support clearing a default portrait and picking it again after a save.
for (const legacyEmpty of [false, true]) {
  const name = "roleModel.Tailor.portrait";
  const options = [{ value: "head-a", dataset: { assetPreview: pngA } }];
  if (legacyEmpty) options.unshift({ value: "", disabled: true, dataset: { assetPreview: "" } });
  const owner = { dataset: { roleId: "12", roleCurrent: "Tailor" },
    querySelectorAll: selector => selector === "[data-role-view]" ? [view] : [], querySelector: () => null };
  const select = { ...makeField(name, legacyEmpty ? "" : "head-a"), name, type: "select-one", options,
    append(option) { options.push(option); }, closest: selector => selector === "main[data-role-id]" ? owner : null };
  const view = { dataset: { roleView: "Tailor" },
    querySelector: selector => selector === "select[data-role-picker]" ? select : null };
  const preview = { ...coverImage, dataset: { assetField: name }, nextElementSibling: { tagName: "SPAN" } };
  panel.querySelectorAll = selector => selector === "main[data-role-id]" ? [owner] :
    selector.includes("input[name]") ? [select] : selector === "img[data-asset-field]" ? [preview] : [];
  message({ type: "editor:init", writable: true, file: { path: "your_mods/Beacon/.preview/home.modpage.html" } });
  await respond(originalPage, "legacy-portrait");
  assert.equal(options.filter(option => option.value === "" && !option.disabled).length, 1,
    "the empty portrait option is available on old pages");
  select.value = "";
  panel.listeners.get("change")({ target: select });
  assert.equal(preview.hidden, true);
  assert.equal(imageAttributes.has("src"), false);
  assert.equal(preview.nextElementSibling.textContent, "未配置");
  assert.equal(dirty(select), String(!legacyEmpty));
  host.syncFieldValues({ saved: { [name]: "" } });
  assert.equal(dirty(select), "false");
  select.value = "head-a";
  panel.listeners.get("change")({ target: select });
  assert.equal(dirty(select), "true");
  assert.equal(imageAttributes.get("src"), pngA);
}

// The page supplies only the selectors. Check controls mounted next to each
// save button, including the existing explicit prompt on one older card.
const autoSlots = ["roleModel.NPC_900301.portrait", "partner.720103.portrait", "investigator.420.portrait",
  "item.720101.icon", "magic.512.icon", coverField];
const picker = field => ({ ...makeField(field, ""), type: "select-one" });
const autoPickers = autoSlots.map(picker);
const explicitSlot = "roleModel.NPC_900302.portrait";
const explicitPrompt = newArtPrompt(explicitSlot);
const excluded = [picker("investigator.420.model"), picker("npc.900304.model"),
  { ...picker("roleModel.NPC_900305.portrait"), disabled: true }, picker(explicitSlot)];
const mounted = element => element ? [element, ...element.children.flatMap(mounted), ...element.following.flatMap(mounted)] : [];
const prompts = picker => mounted(picker.button).filter(el => el.tag === "textarea");
const pickers = [...autoPickers, ...excluded];
panel.querySelectorAll = selector => {
  const textareas = [explicitPrompt, ...pickers.flatMap(prompts)];
  if (selector.includes("input[name]")) return [...pickers, ...textareas,
    ...pickers.flatMap(p => mounted(p.button)).filter(el => el.tag === "input")];
  return selector.includes("textarea[data-asset-prompt-for]") ? textareas : [];
};
message({ type: "editor:init", writable: true, file: { path: "your_mods/Beacon/.preview/home.modpage.html" } });
await respond(originalPage, "art-auto-v1");
for (const [i, field] of autoSlots.entries()) {
  const select = autoPickers[i];
  assert.equal(select.button?.textContent, "Check and save");
  assert.equal(prompts(select).length, 1, `${field} gets a prompt without any authored textarea`);
  const [control] = prompts(select);
  assert.equal(control.getAttribute("name"), "assetPrompt." + field);
  assert.equal(control.getAttribute("data-asset-prompt-for"), field);
  assert.equal(control.getAttribute("data-field-binding"), null);
  const buttons = mounted(select.button).filter(el => el.getAttribute("data-generate-asset") === field);
  assert.equal(buttons.length, 1);
  assert.equal(buttons[0].disabled, true);
}
assert.equal(excluded.flatMap(prompts).length, 0, "models, disabled fields and existing prompts get no additional prompts");
assert.equal(explicitPrompt.button.getAttribute("data-generate-asset"), explicitSlot);

const [npcPortrait, otherPortrait] = autoPickers;
const [autoPrompt] = prompts(npcPortrait);
const generate = mounted(npcPortrait.button).find(el => el.getAttribute("data-generate-asset") === autoSlots[0]);
const autoLabel = mounted(npcPortrait.button).find(el => el.tag === "label" && el.htmlFor === autoPrompt.id);
assert.equal(autoLabel.textContent, "Image prompt");
message({ type: "editor:theme", language: "zh-CN" });
assert.equal(autoLabel.textContent, "生成提示词");
assert.equal(generate.textContent, "生成候选图");
autoPrompt.value = "  金发，红眼。\n表情邪恶。";
input(autoPrompt);
prompts(otherPortrait)[0].value = "Do not send this draft";
input(prompts(otherPortrait)[0]);
assert.equal(dirty(npcPortrait), "false");
assert.equal(generate.disabled, false);
const autoSend = generate.listeners.get("click")();
const autoWrite = outgoing.at(-1);
assert.equal(autoWrite.type, "editor:save");
assert.deepEqual({ ...host.readBlock(autoWrite.data).controls }, { "assetPrompt.roleModel.NPC_900301.portrait": autoPrompt.value });
assert.ok(!autoWrite.data.includes("pi-field-edits"));
message({ type: "editor:saved", revision: "art-auto-v2", requestId: autoWrite.requestId });
await new Promise(setImmediate);
assert.equal(outgoing.at(-1).text, '/dp-generate-asset "your_mods/Beacon/.preview/home.modpage.html" roleModel.NPC_900301.portrait character-art-design');
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await autoSend;
assert.equal(generate.disabled, true);

message({ type: "editor:fileChanged" });
await respond(originalPage, "art-auto-v3");
assert.equal(prompts(npcPortrait)[0].value, autoPrompt.value);
npcPortrait.closest = selector => selector === "main[data-role-id]" ? { dataset: { roleId: "900301" } } : null;
npcPortrait.value = "head-a";
input(npcPortrait);
const savePortrait = npcPortrait.button.listeners.get("click")();
const portraitWrite = outgoing.at(-1);
assert.deepEqual(fieldBlock(portraitWrite.data).request.changes, [{ field: autoSlots[0], expectedValue: "", newValue: "head-a", characterId: 900301 }]);
assert.ok(!portraitWrite.data.includes("assetPrompt."));
message({ type: "editor:saved", revision: "art-auto-v4", requestId: portraitWrite.requestId });
await new Promise(setImmediate);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await savePortrait;
message({ type: "editor:fileChanged" });
// Reusing a portrait on an older copy must not move its drafts to the latest copy.
const portraitReceipt = {
  version: 1,
  saved: { "npc.900301.model": "NPC_900301", "npc.900301.copyTarget": "NPC_900301_2",
    [autoSlots[0]]: "head-a", "roleModel.NPC_900301_2.portrait": "head-a" },
  result: { id: fieldBlock(portraitWrite.data).request.id, status: "saved" },
};
await respond(portraitWrite.data.replace(/(<script[^>]*id="pi-field-edits"[^>]*>)[\s\S]*?(<\/script>)/,
  (_, open, close) => open + JSON.stringify(portraitReceipt) + close), "art-auto-portrait-saved");
assert.equal(prompts(npcPortrait)[0].value, autoPrompt.value, "keep the active copy's draft");
message({ type: "editor:fileChanged" });
// The agent may clear a failed preview by emptying its controls but keep the script and sourcePage.
const emptyEnvelope = '<script type="application/json" id="pi-page-feedback">' +
  JSON.stringify({ version: 1, sourcePage: "other.modpage.html", comments: [], controls: {} }) + '</script>';
await respond(originalPage + emptyEnvelope, "art-auto-cleared");

const sourceName = "assetSource." + autoSlots[0];
const artNodes = mounted(npcPortrait.button);
const ownImage = artNodes.find(el => el.getAttribute("name") === sourceName);
assert.ok(ownImage, "a generatable portrait accepts a local or linked image");
const choose = artNodes.find(el => el.getAttribute("data-pick-image") === autoSlots[0]);
const replace = artNodes.find(el => el.getAttribute("data-replace-asset") === autoSlots[0]);
assert.equal(replace.disabled, true);
const failedPick = choose.listeners.get("click")();
message({ type: "editor:error", code: "PICK_FAILED", requestId: outgoing.at(-1).requestId });
await failedPick;
assert.match(get("state").textContent, /picker|选择图片|選擇圖片/i);
const localPath = 'D:/My Images/a " b.png';
for (const path of [localPath, ""]) {
  const picking = choose.listeners.get("click")();
  const pick = outgoing.at(-1);
  assert.equal(pick.type, "editor:pickImage");
  message({ type: "editor:imagePicked", requestId: pick.requestId, path });
  await picking;
  assert.equal(ownImage.value, localPath);
  assert.equal(outgoing.at(-1), pick);
}
assert.equal(replace.disabled, false);
assert.equal(host.readControls()[sourceName], undefined, "ordinary feedback omits local paths");
assert.equal(prompts(npcPortrait)[0].value, autoPrompt.value);
const replacing = replace.listeners.get("click")();
const replacement = outgoing.at(-1);
assert.equal(replacement.type, "editor:save");
assert.deepEqual({ ...host.readBlock(replacement.data).controls }, { [sourceName]: localPath });
message({ type: "editor:saved", revision: "art-auto-v5", requestId: replacement.requestId });
await new Promise(setImmediate);
assert.equal(outgoing.at(-1).text, '/dp-replace-asset "your_mods/Beacon/.preview/home.modpage.html" roleModel.NPC_900301.portrait character-art-design');
const replaceCommand = outgoing.at(-1).text;
message({ type: "editor:error", code: "AGENT_BUSY", requestId: outgoing.at(-1).requestId });
await replacing;
assert.match(get("state").textContent, /replac|替换|替換/i);
assert.equal(replace.disabled, false);
const beforeRetry = outgoing.length;
const retryReplacement = replace.listeners.get("click")();
assert.equal(outgoing.length, beforeRetry + 1);
assert.equal(outgoing.at(-1).text, replaceCommand);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await retryReplacement;
assert.match(get("state").textContent, /replac|替换|替換/i);
assert.equal(replace.disabled, true);

// A failed remote preview can leave its submitted block in the entry page.
ownImage.value = "https://example.org/corrected.png";
input(ownImage);
const resubmit = async (button, name, value) => {
  const index = outgoing.length;
  const promise = button.listeners.get("click")();
  const saved = outgoing[index];
  assert.equal(saved?.type, "editor:save", "a correction on the same target must supersede the stale request");
  assert.deepEqual({ ...host.readBlock(saved.data).controls }, { [name]: value });
  message({ type: "editor:saved", requestId: saved.requestId, revision: "updated-" + index });
  await new Promise(setImmediate);
  assert.equal(outgoing.at(-1).type, "editor:sendPrompt");
  message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
  await promise;
};
await resubmit(replace, sourceName, ownImage.value);
const artBtn = artNodes.find(el => el.getAttribute("data-generate-asset") === autoSlots[0]);
await resubmit(artBtn, "assetPrompt." + autoSlots[0], autoPrompt.value);
const clear = artNodes.find(el => el.getAttribute("data-clear-asset") === autoSlots[0]);
assert.equal(clear.hidden, false);
const conflicted = clear.listeners.get("click")();
message({ type: "editor:error", requestId: outgoing.at(-1).requestId, code: "CONFLICT" });
await conflicted;
assert.equal(clear.hidden, false, "a failed clear must leave the pending request intact");
const clearing = clear.listeners.get("click")();
const clearWrite = outgoing.at(-1);
assert.equal(clearWrite.type, "editor:save");
assert.doesNotMatch(clearWrite.data, /pi-page-feedback/);
message({ type: "editor:saved", requestId: clearWrite.requestId, revision: "cleared" });
await clearing;
assert.equal(outgoing.at(-1), clearWrite);
assert.equal(clear.hidden, true);
assert.equal(artBtn.disabled, false);
assert.equal(ownImage.value, "https://example.org/corrected.png");
assert.equal(prompts(npcPortrait)[0].value, autoPrompt.value);

// An outstanding replacement outlives its old model picker. It must be
// possible to clear it without switching back or losing the new drafts.
const priorSlot = "roleModel.Model_NPC_050.portrait";
const rolePage = "role-900301.modpage.html";
const modelReceipt = '<script id="pi-field-edits">' +
  JSON.stringify({ version: 1, saved: { "npc.900301.model": "NPC_900301" } }) + '</script>';
const legacyFeedback = controls => '<script id="pi-page-feedback">' +
  JSON.stringify({ version: 1, sourcePage: rolePage, comments: [], controls }, null, 2) + '</script>';
message({ type: "editor:init", writable: true, file: { path: "your_mods/Beacon/.preview/home.modpage.html" } });
await respond(originalPage + legacyFeedback({ piModPageFeedback: "For another document" }), "legacy-note");
assert.equal(overallFeedback.value, "", "legacy linked notes are not shown on the parent page");
assert.equal(dirtyEvents.at(-1), false);
overallFeedback.value = "Local notes";
overallFeedback.listeners.get("input")();
const beforeLegacySend = outgoing.length;
const legacySend = send();
assert.equal(outgoing.length, beforeLegacySend, "preserve unresolved notes for another document");
await legacySend;
const outstanding = originalPage + modelReceipt + legacyFeedback({ ["assetSource." + priorSlot]: localPath });
message({ type: "editor:init", writable: true, file: { path: "your_mods/Beacon/.preview/home.modpage.html" } });
const beforeLegacy = outgoing.length;
await respond(outstanding, "switch-home");
assert.equal(outgoing.length, beforeLegacy, "legacy feedback must not cause automatic navigation");
const previousBar = get("previous-asset");
const clearPrevious = get("clear-previous-asset");
assert.equal(previousBar?.hidden, false, "the previous model's request remains reachable after switching");
assert.match(get("previous-asset-label").textContent, /Model_NPC_050/);
assert.ok(!get("previous-asset-label").textContent.includes(localPath));
const newPrompt = prompts(npcPortrait)[0];
newPrompt.value = "New model draft";
input(newPrompt);
overallFeedback.value = "Do not clear this note";
const newGenerate = mounted(npcPortrait.button).find(el => el.getAttribute("data-generate-asset") === autoSlots[0]);
const beforeClear = outgoing.length;
await newGenerate.listeners.get("click")();
assert.equal(outgoing.length, beforeClear, "the new request must not silently overwrite the previous one");
const clearOld = clearPrevious.listeners.get("click")();
const clearOldWrite = outgoing.at(-1);
assert.equal(clearOldWrite.type, "editor:save");
assert.equal(clearOldWrite.baseRevision, "switch-home");
assert.doesNotMatch(clearOldWrite.data, /pi-page-feedback/);
assert.equal(fieldBlock(clearOldWrite.data).saved["npc.900301.model"], "NPC_900301");
message({ type: "editor:saved", requestId: clearOldWrite.requestId, revision: "switch-cleared" });
await clearOld;
assert.equal(previousBar.hidden, true);
assert.equal(overallFeedback.value, "Do not clear this note");
assert.equal(newPrompt.value, "New model draft");
const freshGeneration = newGenerate.listeners.get("click")();
const freshWrite = outgoing.at(-1);
assert.equal(freshWrite.type, "editor:save");
assert.equal(freshWrite.baseRevision, "switch-cleared");
assert.doesNotMatch(freshWrite.data, /"sourcePage"/);
assert.deepEqual({ ...host.readBlock(freshWrite.data).controls }, { ["assetPrompt." + autoSlots[0]]: newPrompt.value });
message({ type: "editor:saved", requestId: freshWrite.requestId, revision: "switch-generated" });
await new Promise(setImmediate);
message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
await freshGeneration;
assert.equal(previousBar.hidden, true, "the matching control already has its own clear action");
const afterNew = outgoing.length;
await clearPrevious.listeners.get("click")();
assert.equal(outgoing.length, afterNew, "a stale clear action cannot delete the new request");

// The entry page may not have any image controls. The request belongs to
// the linked role page, and feedback with extra data is never safe to clear.
overallFeedback.value = "";
message({ type: "editor:init", writable: true, file: { path: "your_mods/Beacon/.preview/home.modpage.html" } });
const roleSelectors = panel.querySelectorAll;
panel.querySelectorAll = () => [];
const legacyGenerated = originalPage + legacyFeedback({ ["assetPrompt." + autoSlots[0]]: newPrompt.value });
await respond(legacyGenerated, "legacy-generated");
assert.equal(previousBar.hidden, false);
assert.ok(get("previous-asset-label").textContent.includes("role-900301"));
assert.ok(get("previous-asset-label").textContent.includes(autoSlots[0]));
message({ type: "editor:fileChanged" });
await respond(legacyGenerated.replace('"comments": []', '"comments": [], "extra": 1'), "mixed");
assert.equal(previousBar.hidden, true, "unrecognized feedback must not be cleared by the image action");
panel.querySelectorAll = roleSelectors;

message({ type: "editor:init", writable: false, file: { path: "reference/.preview/read-only.modpage.html" } });
await respond(originalPage, "art-auto-read-only");
assert.equal(autoPickers.flatMap(prompts).length, 0, "read-only pages do not advertise generation");

// Reopening a retired field keeps its saved preview but cannot issue any more changes.
{
  const field = autoSlots[0];
  const retired = picker(field);
  const active = makeField("npc.900301.description", "Before");
  panel.querySelectorAll = selector => selector.includes("input[name]") ? [retired, active] : [];
  message({ type: "editor:init", writable: true, language: "en", file: { path: "your_mods/Beacon/.preview/role.modpage.html" } });
  const snapshot = originalPage + '<script type="application/json" id="pi-field-edits">' +
    JSON.stringify({ version: 1, saved: { [field]: "head-b" }, staleFields: [field] }) + '</script>';
  await respond(snapshot, "retired");
  assert.equal(retired.value, "head-b");
  assert.equal(retired.disabled, true);
  assert.equal(retired.button.disabled, true);
  assert.equal(active.button.disabled, false);
  message({ type: "editor:theme", language: "zh-CN" });
  assert.match(retired.button.textContent, /更新/);
  const before = outgoing.length;
  const controls = mounted(retired.button);
  for (const [prefix, attr] of [["assetPrompt.", "data-generate-asset"], ["assetSource.", "data-replace-asset"]]) {
    const entry = controls.find(el => el.getAttribute("name") === prefix + field);
    entry.value = "new image";
    input(entry);
    const action = controls.find(el => el.getAttribute(attr) === field);
    assert.equal(action.disabled, true);
    await action.listeners.get("click")();
  }
  await retired.button.listeners.get("click")();
  assert.equal(outgoing.length, before);
  active.value = "New description";
  input(active);
  const localEdit = active.button.listeners.get("click")();
  const localWrite = outgoing.at(-1);
  assert.equal(localWrite.baseRevision, "retired");
  assert.deepEqual(fieldBlock(localWrite.data).staleFields, [field], "an unrelated local edit must keep the retired marker");
  message({ type: "editor:error", requestId: localWrite.requestId, code: "CONFLICT" });
  await localEdit;
  go("index.modpage.html");
  const model = { ...picker("npc.900301.model"), value: "A" };
  const name = makeField("npc.900301.name", "Tailor");
  const description = makeField("npc.900301.description", "A stranger");
  panel.querySelectorAll = selector => selector.includes("input[name]") ? [model, name, description] : [];
  await activateLinked(originalPage, "return-to-overview");
  assert.equal(dirtyEvents.at(-1), false);
  assert.equal(name.button.disabled, false);
  assert.equal(description.button.disabled, false);
  assert.equal(description.value, "A stranger", "the role page draft never appears on the overview");
  assert.equal(model.button.disabled, false, "the overview's model is editable even when reached from the role page");
  model.value = "B";
  input(model);
  const savingModel = model.button.listeners.get("click")();
  const posted = outgoing.at(-1);
  assert.equal(posted.type, "editor:save");
  assert.equal(posted.baseRevision, "return-to-overview");
  assert.equal(fieldBlock(posted.data).staleFields, undefined, "the retired portrait stays on its original page");
  assert.equal(fieldBlock(posted.data).request.sourcePage, undefined);
  message({ type: "editor:error", requestId: posted.requestId, code: "CONFLICT" });
  await savingModel;
  assert.equal(dirtyEvents.at(-1), true);
}

// null means no picker or no authored prompt. Empty attributes use defaults.
const characterArt = "character-art-design", generalArt = "general";
const itemArt = "item-art-design", magicArt = "magic-art-design", moduleArt = "module-art-design";
const shopArt = "shop-art-design", roomArt = "text-room-art-design";
const withSkill = (control, skill) => ({
  ...control, getAttribute: attr => attr === "data-asset-skill" ? skill : control.getAttribute(attr),
});
for (const [slot, pickerSkill, promptSkill, expected] of [
  ["map/Old Shop/大厅/DefaultMapBg", null, "", "map-art-design"],
  ["room/M/K/9007199254740993123/SpriteTexture", null, "", "room-art-design"],
  ["buff.1.IconPathReference", null, "", "trait-art-design"],
  ["MonsterBattleSkill.23.MonsterSkillIconReference", null, "", "battle-art-design"],
  ["BattleSkill.23.BattleSkillIconReference", null, "", "battle-art-design"],
  ["item.720101.icon", roomArt, "map-art-design", "map-art-design"],
  ["item.720101.icon", "room-art-design", "invalid", "room-art-design"],
  ["item.720101.icon", itemArt, "trait-art-design", "trait-art-design"],
  ["item.720101.icon", "battle-art-design", null, "battle-art-design"],
  ["map/M/../DefaultMapBg", null, "", generalArt],
  ["map//K/DefaultMapBg", null, "", generalArt],
  ["room/../K/1/SpriteTexture", null, "", generalArt],
  ["room/M/K//SpriteTexture", null, "", generalArt],
  ["room/M/K/1e3/SpriteTexture", null, "", generalArt],
  ["buff.0.IconPathReference", null, "", generalArt],
  ["MonsterBattleSkill.-1.MonsterSkillIconReference", null, "", generalArt],
  ["BattleSkill.1.MonsterSkillIconReference", null, "", generalArt],
  ["shop.药店.RoleImgReference", null, "", shopArt],
  ["shop/Old Shop/药店/RoleImgReference", null, "", shopArt],
  ["text-room/Old Shop/大厅/DefaultRoomCover", null, "", roomArt],
  ["text-room/M/K/TriggerDatas/0/RoomCoverRes", null, "", roomArt],
  ["text-room/M/K/TriggerDatas/12/RoomCoverRes", null, "", roomArt],
  ["shop.药店.RoleImgReference", null, generalArt, generalArt],
  ["item.720101.icon", roomArt, shopArt, shopArt],
  ["item.720101.icon", roomArt, "invalid", roomArt],
  ["shop.a.b.RoleImgReference", null, "", generalArt],
  ["shop//K/RoleImgReference", null, "", generalArt],
  ["shop/M/../RoleImgReference", null, "", generalArt],
  ["shop/M\\X/K/RoleImgReference", null, "", generalArt],
  ["text-room/./K/DefaultRoomCover", null, "", generalArt],
  ["text-room/M//DefaultRoomCover", null, "", generalArt],
  ["text-room/M/K/TriggerDatas/-1/RoomCoverRes", null, "", generalArt],
  ["text-room/M/K/TriggerDatas/1.2/RoomCoverRes", null, "", generalArt],
  ["text-room/M/K/RoomCoverRes", null, "", generalArt],
  ["room/M/K/DefaultRoomCover", null, "", generalArt],
  ["investigator.420.portrait", "", null, characterArt],
  ["partner.720103.portrait", "", null, characterArt],
  ["item.720101.icon", "", null, itemArt],
  ["magic.512.icon", "", null, magicArt],
  ["item.720101.icon", characterArt, "asset-design", generalArt],
  ["magic.512.icon", "asset-design", "invalid", generalArt],
  ["item.720101.icon", generalArt, generalArt, generalArt],
  ["magic.512.icon", generalArt, null, generalArt],
  ["module/Old Shop/cover", null, generalArt, generalArt],
  ["magic.512.icon", itemArt, magicArt, magicArt],
  ["item.720101.icon", moduleArt, "../mod-page", moduleArt],
  ["magic.512.icon", itemArt, null, itemArt],
  ["scene.3.speaker", null, "untrusted", generalArt],
  ["item.720101.preview", null, "", generalArt],
  ["item.-12.icon", null, "../mod-page", itemArt],
  ["magic.-12.icon", null, "", generalArt],
  ["module/Old Shop/background", null, "", generalArt],
  ["module/Old\\Shop/cover", null, "", generalArt],
  ["roleModel.NPC_001.idle", null, "", "2d-animation-design"],
  ["roleModel.NPC_001.move", null, "", "2d-animation-design"],
  ["roleModel.NPC_001.walk", null, "", "2d-animation-design"],
  ["roleModel.NPC_001.run", null, "", "2d-animation-design"],
  ...["attack","shoot","magic","throw","brawl","death"].map(kind=>["roleModel.NPC_001."+kind, null, "", "2d-animation-design"]),
  ["roleModel.NPC_001.idleFrame", null, "", "animation-art-design"],
  ["module/Old Shop/cover", null, "", moduleArt],
  ["npc.900301.illustration", null, "", characterArt],
  ["scene.3.speaker", null, characterArt, characterArt],
  ["item.720101.icon", characterArt, null, characterArt],
  ["item.720101.icon", characterArt, generalArt, generalArt],
  ["item.720101.icon", characterArt, "../mod-page", characterArt],
  ["roleModel.NPC_900301.portrait", "untrusted", null, characterArt],
]) {
  const select = pickerSkill === null ? null : withSkill(picker(slot), pickerSkill);
  const timing = /\.(idle|move|walk|run)$/.test(slot) ? ["frameCount","frameDuration"].map((key,i)=>({
    type:"number",value:i?"0.12":"19", getAttribute:attr=>attr==="name"?key+"."+slot:null,
  })) : [];
  const manual = promptSkill === null ? null : withSkill(newArtPrompt(slot), promptSkill);
  panel.querySelectorAll = selector => {
    if (selector.includes("input[name]")) return [select, manual,...timing].filter(Boolean);
    return selector.includes("textarea[data-asset-prompt-for]") && manual ? [manual] : [];
  };
  message({ type: "editor:init", writable: true, file: { path: "your_mods/Old Shop/.preview/index.modpage.html" } });
  await respond(originalPage, "target-v1");
  const control = manual ?? prompts(select)[0];
  const button = manual?.button ?? mounted(select.button).find(el => el.getAttribute("data-generate-asset") === slot);
  if (timing.length) timing[0].value = "20";
  control.value = "A quiet shop";
  input(control);
  assert.equal(dirtyEvents.at(-1), true, "an image prompt is an editable draft");
  const sending = button.listeners.get("click")();
  assert.equal(outgoing.at(-1).type, "editor:save");
  assert.doesNotMatch(outgoing.at(-1).data, /"sourcePage"/);
  message({ type: "editor:saved", revision: "target-v2", requestId: outgoing.at(-1).requestId });
  await new Promise(setImmediate);
  const target = slot.includes(" ") ? JSON.stringify(slot) : slot;
  if (timing.length) {
    const controls = host.readBlock(outgoing.at(-2).data).controls;
    assert.equal(controls["frameDuration."+slot],"0.12");
    assert.equal(controls["frameCount."+slot],"20");
  }
  assert.equal(outgoing.at(-1).text, `/dp-generate-${expected==="2d-animation-design"?"animation":"asset"} "your_mods/Old Shop/.preview/index.modpage.html" ${target} ${expected}`);
  message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
  await sending;
  assert.equal(dirtyEvents.at(-1), false, "submitting the sole prompt clears the dirty hint");

  message({ type: "editor:fileChanged" });
  await respond(originalPage, "target-cleared");
  if (slot.startsWith("roleModel.NPC_001.")) continue;
  const group = mounted(manual?.button ?? select.button);
  const path = group.find(el => el.getAttribute("name") === "assetSource." + slot);
  const replaceButton = group.find(el => el.getAttribute("data-replace-asset") === slot);
  path.value = "https://example.org/image.png?x=1&y=2";
  input(path);
  assert.equal(dirtyEvents.at(-1), true, "image replacement paths also trigger dirty protection");
  const replacing = replaceButton.listeners.get("click")();
  const save = outgoing.at(-1);
  assert.equal(save.type, "editor:save");
  assert.doesNotMatch(save.data, /"sourcePage"/);
  assert.deepEqual({ ...host.readBlock(save.data).controls }, { ["assetSource." + slot]: path.value });
  message({ type: "editor:saved", revision: "target-v3", requestId: save.requestId });
  await new Promise(setImmediate);
  assert.equal(outgoing.at(-1).text, `/dp-replace-asset "your_mods/Old Shop/.preview/index.modpage.html" ${target} ${expected}`);
  message({ type: "editor:sent", requestId: outgoing.at(-1).requestId });
  await replacing;
  assert.equal(dirtyEvents.at(-1), false);
}

const coverPrompt = newArtPrompt("module/Old Shop/cover");
panel.querySelectorAll = selector => selector.includes("input[name]") || selector.includes("textarea[data-asset-prompt-for]") ? [coverPrompt] : [];
message({ type: "editor:init", writable: true, file: { path: "reference/.preview/index.modpage.html" } });
await respond(originalPage, "unbound-prompt");
coverPrompt.value = "No writable mod";
input(coverPrompt);
const beforeUnbound = outgoing.length;
await coverPrompt.button.listeners.get("click")();
assert.equal(outgoing.length, beforeUnbound, "missing mod path blocks both saving and sending");
const artTemplate = read(".pi/prompts/dp-generate-asset.md");
assert.match(artTemplate, /\$1.*pi-page-feedback.*assetPrompt\.\$2.*sourcePage/);
assert.match(artTemplate, /argument-hint: .*<美术SKILL或general>/);
assert.ok(artTemplate.includes("$3"));
assert.match(artTemplate, /generate_2d_asset.*previewPath.*sourcePath.*manage_mod_assets.*`preview`.*省略 `assetType`/);
assert.ok(pageSkill.includes("data-asset-skill"));
assert.match(artTemplate, /等待玩家确认.*不登记.*不替换/);
assert.match(artTemplate, /应用成功后.*工程 PNG.*当前页.*内嵌预览图/);
assert.match(artTemplate, /HTML.*转义.*`textarea`.*pi-page-feedback\.controls.*assetPrompt\.\$2.*草稿.*批注/);
assert.ok(pageSkill.includes("/dp-generate-asset"));
const replaceTemplate = read(".pi/prompts/dp-replace-asset.md");
assert.match(replaceTemplate, /argument-hint: .*<美术SKILL或general>/);
assert.match(replaceTemplate, /\$1.*pi-page-feedback.*assetSource\.\$2.*sourcePage/);
assert.ok(replaceTemplate.includes("$3"));
assert.match(replaceTemplate, /后续回复中确认.*previewPath/);
for (const template of [artTemplate, replaceTemplate]) {
  assert.match(template, /确认后重读.*general.*manage_mod_assets.*无需读取美术 SKILL/);
}
assert.ok(pageSkill.includes("/dp-replace-asset"));
console.log("PASS: mod-page editor, path-specific feedback, inline art, and localized UI contract");

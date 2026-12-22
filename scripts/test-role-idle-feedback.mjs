import {createHash} from "node:crypto";
import {writeRgbaPng} from "../.pi/lib/mod-asset-image.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { updateIdlePage } from "../tools/role-idle-feedback.ts";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
const page = (name, role = 2) =>
  `<main data-role-id="${role}"><code data-role-code>${name}</code><span data-idle-candidate></span><textarea name="assetPrompt.roleModel.${name}.idleFrame"></textarea><textarea name="assetPrompt.roleModel.${name}.idle" data-first-frame-path="">old</textarea></main>`;
const feedback = (target) =>
  '<script type="application/json" id="pi-page-feedback">' +
  JSON.stringify({
    controls: { ["assetPrompt.roleModel.A." + target]: "<hey>&$&", other: "retain" },
    comments: ["保留"],
  }) +
  "</script>";
test("all motion targets share a staged frame and retain separate prompts after a split", () => {
  const many = name => page(name).replace("</main>", ["move","walk","run","attack"].map(k =>
    `<textarea name="assetPrompt.roleModel.${name}.${k}" data-first-frame-path="">${k}</textarea>`).join("")+"</main>");
  const stage = updateIdlePage(many("A"), {thumbnail:"xyz", colors:[[0,0,0]], path:"new.png",link:"frame.html"});
  assert.equal(stage.match(/data-first-frame-path="new.png"/g).length,1);
  assert.match(updateIdlePage(stage+feedback("attack"),{html:many("NPC_2")}),/NPC_2.attack">&lt;hey/);
  assert.match(updateIdlePage(stage+feedback("move"),{html:many("NPC_2")}),/NPC_2.move">&lt;hey/);
  const out = updateIdlePage(stage+feedback("walk"),{html:many("NPC_2")});
  assert.match(out,/NPC_2.walk">&lt;hey/);
  assert.match(out,/NPC_2.run">run/);
  assert.match(out,/data-approved-starting-frame/);
  assert.match(updateIdlePage(out,{html:many("NPC_2")}),/data-first-frame-path="new.png"/);
  assert.doesNotMatch(updateIdlePage(out,{html:many("Other")}),/data-approved-starting-frame/);
  assert.doesNotMatch(out,/assetPrompt.roleModel.A.walk/);
  assert.doesNotMatch(updateIdlePage(page("A"),{html:many("B")}),/undefined/);
});
test("stage keeps current art and unrelated feedback, refresh rebases prompt names on split", () => {
  const staged = updateIdlePage(page("A") + feedback("idleFrame"), {
    thumbnail:"xyz", colors:[[0,0,0]],
    path: "your_mods/a/.preview/asset-video-z.png",
    link: "idle-z.modpage.html",
  });
  assert.match(staged, /已确认起始帧/);
  assert.match(staged, /data-first-frame-path="your_mods/);
  assert.ok(staged.includes("&lt;hey&gt;&amp;$&"));
  assert.match(staged, /retain/);
  const applied = updateIdlePage(staged.split("<script")[0] + feedback("idle"), { html: page("B") });
  assert.match(applied, /roleModel.B.idleFrame">&lt;hey/);
  assert.doesNotMatch(applied, /已确认起始帧/);
  assert.match(applied, /保留/);
  assert.match(applied, /retain/);
  assert.throws(() => updateIdlePage(staged, { html: page("B", 3) }));
});
test("idle commands separate candidate and application and never use generic preview for animation", () => {
  const read = (f) => readFileSync(new URL("../.pi/prompts/" + f + ".md", import.meta.url), "utf8");
  assert.match(read("dp-generate-asset"), /animation-art-design[\s\S]*跳过/);
  const cmd = read("dp-generate-animation");
  for (const k of [
    "frameDuration.$2",
    "frameCount.$2",
    "manifestPath",
    "apply_2d_animation",
    "data-first-frame-path",
  ])
    assert.ok(cmd.includes(k));
});
test("staged frame paths remain workspace-relative across alternate workspace spellings", async (t) => {
  const parent = mkdtempSync(join(tmpdir(), "role-stage-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const cwd = join(parent, "app"),
    dir = "your_mods/demo/.preview/",
    src = join(parent, "real");
  mkdirSync(join(src, dir), { recursive: true });
  symlinkSync(src, cwd, "junction");
  const id = "12345678-1234-1234-1234-123456789abc";
  const file = dir + "role.modpage.html",
    first = dir + "asset-video-" + id + ".png",
    link = dir + "idle-" + id + ".modpage.html";
  writeFileSync(join(src, file), page("A") + feedback("idleFrame"));
  const {encodeStartingPalette} = await import("../.pi/lib/starting-palette.ts");
  const png = writeRgbaPng({width:1,height:1,rgba:Buffer.from([12,23,34,255])});
  const gameFile = "asset-expanded-" + id + ".png";
  const hash = bytes => createHash("sha256").update(bytes).digest("hex");
  const palette = encodeStartingPalette([[12,23,34]]);
  writeFileSync(join(src, first), png);
  writeFileSync(join(src, link), "candidate");
  writeFileSync(join(src, dir, gameFile), png);
  writeFileSync(join(src, first.replace(".png", ".gpl")), palette);
  writeFileSync(join(src, first.replace(".png", ".json")), JSON.stringify({
    version:1,gameFile,chromaKey:"#FF00FF",gameSha256:hash("old frame"),sha256:hash("old input"),paletteSha256:hash("old palette")
  }));
  execFileSync(
    process.execPath,
    [fileURLToPath(new URL("../tools/role-idle-feedback.ts", import.meta.url)), "stage", file, first, link],
    { cwd },
  );
  assert.match(readFileSync(join(src,file),"utf8"),/data-palette-path="your_mods[^"]+gpl"[\s\S]*title="#0c1722"/);
  assert.ok(readFileSync(join(src, file), "utf8").includes('data-first-frame-path="' + first + '"'));
});
test("page refresh keeps unrelated requests inside the document and refuses a pending field write", () => {
  const doc = "<body>" + page("A") + feedback("idle") + "</body>";
  assert.match(updateIdlePage(doc, { html: "<body>" + page("B") + "</body>" }), /retain[\s\S]*<\/body>$/);
  assert.throws(
    () =>
      updateIdlePage(doc + '<script id="pi-field-edits">{"request":{"id":"save"}}</script>', { html: page("B") }),
    /SAVE_PENDING/,
  );
});

import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import test from "node:test";

const read = path => readFileSync(new URL(`../.pi/${path}`, import.meta.url), "utf8");
const skill = name => read(`skills/${name}/SKILL.md`);
test("character generation uses the approved starting frame and palette", () => {
  const design = skill("animation-art-design"), motion = skill("2d-animation-design");
  for (const doc of [design, motion]) {
    assert.ok(doc.includes("Approved Starting Frame") && doc.includes("Approved Palette"));
  }
  assert.ok(design.includes("palettePath"));
  assert.ok(motion.indexOf("Approved Starting Frame") < motion.indexOf("frameCount"));
  assert.match(motion, /更换服装.*起始帧设计/);
  const command = read("prompts/dp-generate-animation.md");
  for (const doc of [design, motion, skill("role-model-design"), command]) {
    assert.doesNotMatch(doc, /data-approved-starting-frame|role-idle-feedback|pi-page-feedback|data-role-id/);
  }
  const examples = [...motion.matchAll(/`(generate_2d_animation|apply_2d_animation)`\s+~~~json\s+([\s\S]*?)~~~/g)]
    .map(([,tool, json]) => ({ tool, ...JSON.parse(json) }));
  const custom = examples.find(e => e.tool === "generate_2d_animation" && /[\u4e00-\u9fff]/.test(e.actionKey));
  assert.ok(custom?.firstFramePath && custom.prompt && custom.replacementModel);
  assert.ok(examples.some(e => e.tool === "apply_2d_animation" && e.type === custom.type &&
    e.modDir === custom.modDir && e.file?.startsWith("Game/RoleModel/") && e.manifestPath && !e.roleId));
});
const types = {
  item: "item", magic: "magic", module: "cover", shop: "shop", "text-room": "general",
  map: "general", room: "general", trait: "general", battle: "general",
};
import { staticArt, artPrompt } from "../.pi/lib/static-art.ts";
function checkExamples(art) {
  const guide = skill(art);
  assert.match(guide, /Editor.*先读.*\.\.\/static-art\.md.*Mod Page 对照页.*等待玩家确认/, art);
  const examples = [...guide.matchAll(/~~~json\s*([\s\S]*?)~~~/g)].map(m => JSON.parse(m[1]));
  assert.ok(examples.length, art);
  for (const args of examples) {
    const recipe = staticArt[args.type];
    assert.ok(recipe && args.modDir, args.type);
    assert.ok(recipe.reference);
    assert.equal(!!args.size,!recipe.size);
    assert.doesNotMatch(guide,/contentReference|editCurrent|gameReference|style_reference_path|重绘时先核实参考图|修改当前图片/);
    if (recipe.size) assert.doesNotMatch(guide, /<width>x<height>/);
    assert.ok(args.playerReference || args.prompt);
    assert.ok(!args.prompt?.includes("以下为固定提示词"));
    const actual = artPrompt(args.type, args.prompt ?? "", !!args.playerReference);
    assert.ok(actual.endsWith(args.playerReference ? recipe.fixed.replaceAll("图一","图二").replaceAll("图 1","图 2") : recipe.fixed));
  }
  return examples;
}

test("all static art types route to a skill with a working example", () => {
  for (const skillName of new Set(Object.values(staticArt).map(r=>r.skill))) {
    const examples=checkExamples(skillName);
    for(const [type,r] of Object.entries(staticArt)) if(r.skill===skillName)
      assert.ok(examples.some(a=>a.type===type),type);
  }
  const guide=read("skills/static-art.md");
  assert.match(guide, /generate_2d_asset/);
  assert.match(guide,/Image 1.*Image 0/);
  const call = guide.match(/manage_mod_assets\(\{([^}]+)\}\)/)?.[1] ?? "";
  assert.match(call, /action:"preview".*type:\d+.*key:"[^"]+"/);
  assert.match(guide, /previewPath.*相对路径.*当前图.*候选图/);
  assert.match(guide,/只更新目标.*ReferenceType.*Key/);
});

for (const [topic, type] of Object.entries(types)) {
  const art = `${topic}-art-design`;
  test(`${topic}-design delegates generation to ${art}`, () => {
    const body = skill(`${topic}-design`);
    assert.ok(body.includes(`../${art}/SKILL.md`), `missing link to ${art}`);
    assert.doesNotMatch(body, /\basset-design\b|"prompt"\s*:|固定风格段/);
  });

  test(`${art} uses short static asset examples`, () => {
    checkExamples(art);
  });
}

test("delivery pages link to editors and leave art controls to them", () => {
  const page = skill("mod-page");
  assert.match(page, /提供打开原文件的链接.*正式编辑器/);
  assert.doesNotMatch(page, /assetPrompt\.|data-field-binding|deliveryPage/);
  assert.match(skill("mod-creator"), /即使只改一个文件.*更新成品小结/);
});

test("static art applies selected originals directly but previews new or processed images", () => {
  const artSkills = new Set([...Object.keys(types).map(t => t + "-art-design"), ...Object.values(staticArt).map(r => r.skill)]);
  for (const name of artSkills) {
    const guide = skill(name);
    assert.doesNotMatch(guide, /assetPrompt\.|assetSource\.|pi-page-feedback|来源页|textarea|data-role-id/, name);
    assert.match(guide, /成品图.*原样替换.*直接应用/, name);
    assert.match(guide, /生成或加工.*对照页.*确认/, name);
    assert.doesNotMatch(guide, /本轮停下.*确认图片|要求直接应用.*跳过/, name);
  }
});

test("the same confirmation rule applies to chat, page replacements and single frames", () => {
  for (const guide of [skill("mod-creator"), read("skills/static-art.md"), read("prompts/dp-replace-asset.md"), skill("2d-animation-design")]) {
    assert.match(guide, /原样.*无需再次确认/);
    assert.match(guide, /加工.*展示.*确认后再写入/);
  }
  assert.match(skill("extra-animation-art-design"), /成品帧.*2d-animation-design/);
  assert.match(skill("2d-animation-design"), /抽帧.*展示.*确认后再写入/);
});

test("active agent instructions have no retired asset-design route", () => {
  const root = new URL("../.pi/", import.meta.url);
  assert.equal(existsSync(new URL("skills/asset-design/SKILL.md", root)), false);
  const sources = readdirSync(root, { recursive: true })
    .map(path => path.replaceAll("\\", "/"))
    .filter(path => /^(skills|prompts|extensions)\/.*\.(md|ts|mjs|js)$/.test(path));
  assert.deepEqual(["../AGENTS.md", ...sources].filter(path => /\basset-design\b/.test(read(path))), []);
});

test("character pages share the character art skill", () => {
  for (const topic of ["character", "investigator", "partner", "role-model"]) {
    assert.ok(skill(`${topic}-design`).includes("../character-art-design/SKILL.md"), topic);
  }
  assert.match(skill("character-art-design"), /^name: character-art-design\s*$/m);
});

for (const [command, tool] of [["dp-generate-asset", "generate_2d_asset"], ["dp-replace-asset", "manage_mod_assets"]]) {
  test(`${command} bypasses skill loading for general only`, () => {
    const prompt = read(`prompts/${command}.md`);
    const general = prompt.replaceAll("$3", "general");
    assert.doesNotMatch(general, /general\/SKILL\.md/);
    assert.match(general, /\bgeneral\b[^。\n]*不读取美术 SKILL/);
    assert.ok(prompt.includes(tool));
    assert.equal(prompt.match(/\$3/g)?.length, 1);
    assert.match(prompt, /\.pi\/skills\/.*同名目录.*SKILL\.md/);
  });
}

test("ExtraAnim examples use registered animation tools without character inputs", async () => {
  const require = createRequire(join(resolve(process.env.PI_DESKTOP_DIR ?? join(import.meta.dirname, "../../pi-desktop")), "package.json"));
  const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false, alias: { typebox: require.resolve("typebox") } });
  const { Value } = require("typebox/value");
  const tools = new Map();
  for (const verb of ["generate", "apply"]) {
    const extension = await jiti.import(join(import.meta.dirname, "../.pi/extensions/" + verb + "-2d-animation.ts"));
    extension.default({ registerTool: tool => tools.set(tool.name, tool) });
  }
  const guide = skill("extra-animation-art-design");
  const examples = [...guide.matchAll(/`(generate_2d_animation|apply_2d_animation)`\s+~~~json\s+([\s\S]*?)~~~/g)]
    .map(([,tool, json]) => ({ tool, args: JSON.parse(json) }));
  const methods = new Set();
  for (const {tool, args} of examples) {
    const schema = tools.get(tool).parameters;
    for (const name of Object.keys(args)) assert.ok(schema.properties[name], tool + "." + name);
    assert.ok(Value.Check(schema, args), JSON.stringify(args));
    assert.ok(!args.firstFramePath && !args.replacementModel && !args.actionKey);
    if (args.action === "generate") {
      assert.ok(args.prompt && args.size && args.file.startsWith("Game/ExtraAnim/") && args.segment > 0);
      assert.equal(!!args.chromaKey, args.type !== "background");
      methods.add(args.type);
    }
  }
  assert.deepEqual(methods, new Set(["once","loop","background"]));
  assert.ok(examples.some(e=>e.tool === "apply_2d_animation" && e.args.file && e.args.manifestPath));
});

test("2D tools label only optional parameters as Optional", () => {
  for (const tool of ["generate-2d-animation", "apply-2d-animation"]) {
    const schema = read("extensions/" + tool + ".ts").split("parameters: Type.Object({")[1].split("async execute")[0];
    const fields = schema.split(/\n(?=\s*\w+: Type\.)/).slice(1);
    assert.ok(fields.length > 0, tool);
    for (const field of fields) {
      const [, name, type] = field.match(/^\s*(\w+): Type\.(\w+)/);
      const [, description] = field.match(/description: "([^"]+)"/);
      assert.equal(description.startsWith("Optional. "), type === "Optional", tool + "." + name);
    }
  }
});

test("idle tools describe each parameter and leave workflows in the animation skill", () => {
  for (const verb of ["generate", "apply"]) {
    const source = read("extensions/" + verb + "-2d-animation.ts");
    const schema = source.split("parameters: Type.Object({")[1].split("async execute")[0];
    assert.ok(schema.includes(verb === "generate" ? "actionKey:" : "file:"));
    const guidance = source.match(/promptGuidelines:\s*\[([\s\S]*?)\]/)[1];
    assert.ok(guidance.includes(verb + "_2d_animation"));
    assert.doesNotMatch(guidance, /firstFramePath|manifestPath|frameCount|replacementModel/);
    assert.doesNotMatch(source, /\bomit\b/i);
    if (verb === "generate") {
      assert.match(source, /Ark credits/);
      assert.match(guidance, /2d-animation-design/);
    } else {
      assert.match(guidance, /player confirms.*generated or processed/);
      assert.match(guidance, /finished version.*without asking again/);
    }
  }
  assert.doesNotMatch(read("lib/idle-animation-tool.ts"), /INVALID_IDLE_REQUEST:[^\n]*\bomit\b/i);
  for (const field of ["firstFramePath","replacementModel","manifestPath","frameCount","frameDuration"])
    assert.ok(skill("2d-animation-design").includes(field));
});

test("generation guidance delegates business rules to page commands and art skills", () => {
  const source = read("extensions/generate-2d-asset.ts");
  const guidance = source.match(/promptGuidelines:\s*\[([\s\S]*?)\]/)?.[1] ?? "";
  assert.match(guidance, /generate_2d_asset.*page command.*art skill/);
  assert.doesNotMatch(guidance, /-art-design|\bsize\b|pagePath/);
  const schema = source.split("async execute")[0];
  assert.doesNotMatch(schema, /\bomit\b|Project_Depersonal|\d+x\d+|for replacements/i);
  assert.match(schema, /Bound mod directory/);
  assert.match(schema, /WIDTHxHEIGHT/);
  assert.match(skill("mod-creator"), /通用静态图.*保留玩家原话.*transparent.*opaque/);
  assert.doesNotMatch(skill("module-art-design"), /传入原图宽高/);
  for (const topic of ["character", ...Object.keys(types)]) assert.match(skill(topic + "-art-design"), /generate_2d_asset/);
});

test("motion guidance reserves the closing pose constraint for idle", () => {
  const skillText = skill("2d-animation-design");
  assert.ok(skillText.includes("行走和奔跑只约束视频起始帧"));
  assert.ok(skillText.includes("工具跳过起步"));
  assert.ok(skillText.includes("待机首尾姿势对齐"));
  assert.ok(!skillText.includes("只用它参考外观与构图"));
});

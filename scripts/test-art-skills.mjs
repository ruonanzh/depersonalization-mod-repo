import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(`../.pi/${path}`, import.meta.url), "utf8");
const skill = name => read(`skills/${name}/SKILL.md`);
test("animation requests require a shared approved starting frame and palette", () => {
  const design = skill("animation-art-design"), motion = skill("2d-animation-design");
  for (const doc of [design, motion]) {
    assert.ok(doc.includes("Approved Starting Frame") && doc.includes("Approved Palette"));
  }
  assert.ok(design.includes("palettePath"));
  assert.ok(motion.indexOf("Approved Starting Frame") < motion.indexOf("frameCount"));
  assert.match(motion, /更换服装.*起始帧设计/);
  const command = read("prompts/dp-generate-animation.md");
  assert.match(command, /data-approved-starting-frame.*data-palette-path/);
  assert.doesNotMatch(command, /否则复用当前待机首帧/);
});
const types = {
  item: "item", magic: "magic", module: "cover", shop: "shop", "text-room": "general",
  map: "general", room: "general", trait: "general", battle: "general",
};
const manual = Object.keys(types).filter(name => name === "shop" || types[name] === "general");
const keys = new Set(["modDir", "type", "prompt", "gameReference", "playerReference", "size", "background"]);
const backgrounds = { map: "opaque", room: "transparent", trait: "transparent", battle: "transparent" };

for (const [topic, type] of Object.entries(types)) {
  const art = `${topic}-art-design`;
  test(`${topic}-design delegates generation to ${art}`, () => {
    const body = skill(`${topic}-design`);
    assert.ok(body.includes(`../${art}/SKILL.md`), `missing link to ${art}`);
    assert.doesNotMatch(body, /\basset-design\b|"prompt"\s*:|固定风格段/);
  });

  test(`${art} has standalone generate_2d_asset examples`, () => {
    const body = skill(art);
    assert.ok(body.split(/\r?\n/).includes(`name: ${art}`), "skill name must match its folder");
    assert.match(body, /\bgenerate_2d_asset\b/);
    assert.doesNotMatch(body, /\basset-design\b/);
    assert.ok(!body.includes("../" + topic + "-design/"), "standalone art should not reload its business page skill");
    const blocks = [...body.matchAll(/^(`{3}|~{3})json[ \t]*\r?\n([\s\S]*?)^\1[ \t]*\r?$/gm)];
    if (type !== "general") assert.equal(blocks.length, 3);
    const examples = blocks.map(block => JSON.parse(block[2]));
    const modes = new Set();
    const [reference, fixed] = [...body.matchAll(/^\s*~~~text\r?\n([\s\S]*?)^\s*~~~/gm)]
      .map(block => block[1].trim().replaceAll("\r\n", "\n"));
    assert.ok(reference && fixed);
    for (const args of examples) {
      for (const [key, value] of Object.entries(args)) {
        assert.ok(keys.has(key), `unknown argument ${key}`);
        assert.ok(typeof value === "string" && value.trim(), `invalid ${key}`);
      }
      assert.equal(args.type, type);
      assert.equal(args.background, backgrounds[topic], topic);
      assert.ok(args.modDir);
      if (type === "general") {
        assert.match(args.size, /^(?:[1-9]\d*x[1-9]\d*|<width>x<height>)$/);
        assert.equal(args.prompt.split("\n\n").at(-1), fixed);
        const game = !!args.gameReference;
        const player = !!args.playerReference;
        modes.add(game ? (player ? "both" : "game") : (player ? "player" : "text"));
        assert.equal(/图\s*[一1]|image\s*1/i.test(args.prompt), game || player);
        assert.equal(/图\s*[二2]|image\s*2/i.test(args.prompt), game && player);
        if (game && player) {
          assert.notEqual(args.playerReference, args.gameReference);
          assert.equal(args.prompt.split("\n\n").at(-2), reference);
        }
        continue;
      }
      const parts = args.prompt.split(/\n\n/);
      assert.equal(parts.pop(), fixed);
      if (args.playerReference) assert.equal(parts.pop(), reference);
      assert.ok(parts.length <= 1 && parts.every(text => text.trim()));
      modes.add(parts.length ? (args.playerReference ? "both" : "text") : "image");
      assert.match(args.prompt, /图\s*[一1]|image\s*1/i);
      assert.equal(/图\s*[二2]|image\s*2/i.test(args.prompt), !!args.playerReference);
      if (args.playerReference) assert.notEqual(args.playerReference, args.gameReference);
    }
    if (type === "general") {
      for (const mode of ["text", "player", "game", "both"]) assert.ok(modes.has(mode), mode);
      assert.match(fixed, /像素/);
      if (["room", "battle", "trait"].includes(topic)) assert.match(fixed, /透明/);
      if (topic === "map") assert.match(fixed, /图钉/);
      if (topic === "text-room") {
        assert.match(fixed, /场景.*底边/);
        assert.match(fixed, /白条/);
      }
      return;
    }
    assert.deepEqual(modes, new Set(["text", "image", "both"]));
    assert.equal(new Set(examples.map(args => args.prompt)).size, 3);
  });
}

test("mod-page routes handwritten art controls to the skill for each target", () => {
  const page = skill("mod-page");
  for (const topic of manual) assert.ok(page.includes(`../${topic}-art-design/SKILL.md`), topic);
  for (const target of ["DefaultMapBg", "SpriteTexture", "IconPathReference", "MonsterSkillIconReference", "BattleSkillIconReference"]) {
    assert.ok(page.includes(target), target);
  }
});

test("handwritten art controls distinguish the saved prompt from the pending request", () => {
  for (const topic of manual) {
    const guide = skill(`${topic}-art-design`);
    assert.match(guide, /textarea.*pi-page-feedback\.controls.*assetPrompt\.<目标>/, topic);
  }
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
  for (const topic of ["character", "investigator", "partner", "role-model", "mod-page"]) {
    assert.ok(skill(topic === "mod-page" ? topic : `${topic}-design`).includes("../character-art-design/SKILL.md"), topic);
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

test("2D tools label only optional parameters as Optional", () => {
  for (const tool of ["generate-2d-asset", "generate-2d-animation", "apply-2d-animation"]) {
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
  for (const [verb, count] of [["generate", 10], ["apply", 6]]) {
    const source = read("extensions/" + verb + "-2d-animation.ts");
    const schema = source.split("parameters: Type.Object({")[1].split("async execute")[0];
    assert.equal(schema.match(/description: "/g)?.length, count);
    const guidance = source.match(/promptGuidelines:\s*\[([\s\S]*?)\]/)[1];
    assert.ok(guidance.includes(verb + "_2d_animation"));
    assert.doesNotMatch(guidance, /firstFramePath|manifestPath|frameCount|replacementModel/);
    assert.doesNotMatch(source, /\bomit\b/i);
    if (verb === "generate") {
      assert.match(source, /Ark credits/);
      assert.match(guidance, /2d-animation-design/);
    } else assert.match(guidance, /player confirms/);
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
  assert.match(skill("mod-creator"), /通用静态图保留玩家原话.*transparent.*opaque/);
  assert.match(skill("module-art-design"), /替换已有封面时.*原图宽高/);
  for (const topic of ["character", ...Object.keys(types)]) assert.match(skill(topic + "-art-design"), /generate_2d_asset/);
});

test("motion guidance reserves the closing pose constraint for idle", () => {
  const skillText = skill("2d-animation-design");
  assert.ok(skillText.includes("行走和奔跑只约束视频起始帧"));
  assert.ok(skillText.includes("工具跳过起步"));
  assert.ok(skillText.includes("待机首尾姿势对齐"));
  assert.ok(!skillText.includes("只用它参考外观与构图"));
});

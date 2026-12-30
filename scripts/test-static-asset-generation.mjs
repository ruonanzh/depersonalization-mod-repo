import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { crc32, deflateSync } from "node:zlib";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts")
    ? specifier + ".ts" : specifier, context);
} });
const { generateStaticAsset, planStaticAsset } = await import("../.pi/lib/static-asset-generation.ts");
const { requestArkImage } = await import("../.pi/lib/ark-image.ts");
const { findUnfake, runUnfake } = await import("../.pi/lib/static-asset-unfake.ts");
const { pngInfo, readRgbaPng, writeRgbaPng } = await import("../.pi/lib/mod-asset-image.ts");
const { outlineItemIcon } = await import("../.pi/lib/static-icon-framing.ts");
hooks.deregister();

const modDir = "your_mods/Art";
const request = { modDir, prompt: "A painted lantern with copper feet.\nKeep its shape clear." };
const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
const signature = Buffer.from("89504e470d0a1a0a", "hex");

function chunk(name, data = Buffer.alloc(0)) {
  const result = Buffer.alloc(data.length + 12);
  result.writeUInt32BE(data.length, 0);
  result.write(name, 4, "ascii");
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, -4)), result.length - 4);
  return result;
}

function png(width, height, color = 45, box = [0, 0, Math.ceil(width / 2), height]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8;
  header[9] = 6;
  const stride = width * 4 + 1;
  const pixels = Buffer.alloc(stride * height);
  const [left, top, boxWidth, boxHeight] = box;
  for (let y = top; y < top + boxHeight; y++) {
    for (let x = left; x < left + boxWidth; x++) {
      pixels.fill(color, y * stride + 1 + x * 4, y * stride + 4 + x * 4);
      pixels[y * stride + 4 + x * 4] = 255;
    }
  }
  return Buffer.concat([signature, chunk("IHDR", header), chunk("IDAT", deflateSync(pixels)), chunk("IEND")]);
}

async function fixture(t) {
  const root = await mkdtemp(join(tmpdir(), "dp-generate-art-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = join(root, modDir, "Project_Depersonal");
  await mkdir(project, { recursive: true });
  await writeFile(join(project, "untouched.txt"), "unchanged");
  return { root, project, preview: join(root, modDir, ".preview") };
}

test("whole scenes keep the original and an opaque 128-color game preview, including 1x canvases", async t => {
  const {root,project}=await fixture(t);
  const style=join(root,"room.png");
  await writeFile(style,png(64,64));
  for(const [type,size,scale,template] of [
    ["room-interior","416x352",3,"KSDLDHSJNH_YPGLS"],
    ["room-exterior","672x416",2,"TKDNT_FQJYZ"],
    ["room-interior","960x960",1,"KSDLDHSJNH_YPGLS"],
  ]){
    let sent;
    const result=await generateStaticAsset(root,entries,{...request,type,size},{
      resolveDefaultStyle:async ref=>{assert.equal(ref.scene,template);return style},
      confirm:async()=>true,findUnfake:async()=>"unfake",
      generate:async input=>{
        const {plan,references}=input;
        assert.equal(plan.background,"opaque");
        assert.equal(plan.factor,scale);
        assert.equal(pngInfo(references[0]).width,64*scale);
        assert.match(input.prompt,/正交/);
        sent=png(plan.source.width,plan.source.height,62,[0,0,plan.source.width,plan.source.height]);
        return sent;
      },
      unfake:async(cmd,input,plan)=>{
        assert.equal(plan.maxColors,128);
        return png(plan.output.width,plan.output.height);
      },
    });
    assert.deepEqual(await readFile(join(root,result.rawPath)),sent);
    assert.match(result.rawPath,/scene-.*\.raw\.png$/);
    assert.notEqual(result.previewPath,result.rawPath);
    assert.equal(result.processing,"unfake");
    assert.equal(pngInfo(await readFile(join(root,result.previewPath))).width,result.width);
    assert.deepEqual(await readdir(project),["untouched.txt"]);
  }
});

test("idle reference controls the canvas and gap, with explicit ground and float overrides", async t => {
  const { root } = await fixture(t);
  const style = png(960, 960, 22);
  const player = png(8, 8, 78);
  await writeFile(join(root, "cat.png"), player);
  for (const [grounded, gap] of [[undefined, 9], [true, 0], [false, 14]]) {
    const result = await generateStaticAsset(root, entries, {
      ...request, type: "idleFrame", modelName: "Model_NPC_148", playerReference: "cat.png", grounded,
    }, {
      async resolveIdleReference(model, size) {
        assert.equal(model, "Model_NPC_148");
        assert.equal(size, undefined);
        return { model, size: "64x64", gameReference: "extracted.png", bytes: style, bottomGap: 9, expand: false };
      },
      confirm: async () => true, findUnfake: async () => "unfake",
      async generate({ plan, references }) {
        assert.deepEqual(references, [style, png(16, 16, 78)]);
        assert.deepEqual(plan.output, { width: 64, height: 64 });
        return png(960, 960, 22, [0, 0, 150, 750]);
      },
      unfake: async () => png(64, 64, 31, [0, 0, 10, 50]),
    });
    assert.equal(result.bottomGap, gap);
    assert.equal(result.modelName, "Model_NPC_148");
    assert.equal(result.gameReference, "extracted.png");
    const page = await readFile(join(root, result.pagePath), "utf8");
    assert.match(page, /玩家参考图/);
    assert.doesNotMatch(page, /cat\.png/);
    const image = readRgbaPng(await readFile(join(root, result.previewPath)));
    assert.equal(image.rgba.findLastIndex((v, i) => i % 4 === 3 && v > 0), ((63-gap)*64+10)*4-1);
  }
});

test("idle model options reject conflicting or missing references before confirmation", async t => {
  const { root } = await fixture(t);
  for (const extra of [{}, { modelName: "test", gameReference: "x" }, { modelName: "test", floating: true },
    { type: "general", modelName: "test" }, { type: "npc", grounded: false }]) {
    await assert.rejects(generateStaticAsset(root, entries, { ...request, type: "idleFrame", ...extra }, {}),
      /IDLE_FRAME_INVALID/);
  }
});

test("idleFrame delivers a single page with clickable originals and aligned game and hires frames", async t => {
  const { root, preview, project } = await fixture(t);
  const raw = png(864, 1152, 75, [180, 54, 360, 919]);
  const reduced = png(48, 64, 60, [10, 3, 20, 51]);
  await writeFile(join(root, "reference.png"), reduced);
  const art = await generateStaticAsset(root, entries, { ...request, type: "idleFrame", gameReference: "reference.png" }, {
    findUnfake: async () => "unfake", confirm: async () => true,
    async generate({ plan, references }) {
      assert.equal(plan.background, "transparent");
      assert.deepEqual(references, [reduced]);
      assert.equal(plan.factor, 18);
      return raw;
    },
    unfake: async () => reduced,
  });
  assert.match(art.pagePath, /^your_mods\/Art\/\.preview\/idle-[\da-f-]+\.modpage\.html$/);
  assert.deepEqual([art.width, art.height], [128, 96]);
  const load = file => readFile(join(root, file));
  assert.deepEqual(await load(art.rawPath), raw);
  assert.deepEqual(await load(art.unfakePath), reduced);
  assert.equal(art.chromaKey, "#FF00FF");
  for (const [file, k] of [[art.previewPath, 1], [art.firstFramePath, 18]]) {
    const { width, height, rgba } = readRgbaPng(await load(file));
    assert.deepEqual([width, height], [128*k, 96*k]);
    const foot = 4*((height - 1)*width + 50*k);
    assert.equal(rgba.readUInt32BE(foot), k === 1 ? 0x3c3c3cff : 0x4b4b4bff);
    assert.equal(rgba.readUInt32BE(foot - 4), k === 1 ? 0 : 0xff00ffff);
  }
  const page = (await load(art.pagePath)).toString();
  assert.match(page, /<title>起始帧设计/);
  assert.match(page, /调色板/);
  assert.match(page, /游戏风格参考/);
  const palette = await load(art.palettePath);
  assert.match(palette.toString(), /60\s+60\s+60/);
  assert.equal(JSON.parse(await load(art.firstFramePath.replace(".png",".json"))).paletteSha256,
    (await import("node:crypto")).createHash("sha256").update(palette).digest("hex"));
  assert.match(page, /高分辨率起始帧/);
  assert.match(page, /#FF00FF/);
  assert.deepEqual([...page.matchAll(/href="([^"]+)"/g)].map(m => m[1]).sort(),
    [art.rawPath, art.unfakePath, art.previewPath, art.firstFramePath, art.palettePath].map(file => file.split("/").at(-1)).sort());
  assert.equal(page.match(/data:image\/png;base64,/g).length, 5);
  const metadata = JSON.parse(await readFile(join(root, art.firstFramePath.replace(/\.png$/, ".json")), "utf8"));
  assert.equal(metadata.gameFile, art.previewPath.split("/").at(-1));
  assert.equal(metadata.chromaKey, art.chromaKey);
  assert.equal((await readdir(preview)).length, 7);
  assert.deepEqual(await readdir(project), ["untouched.txt"]);
});

test("explicit idleFrame canvas stays fixed and floating subjects retain their bottom space", async t => {
  const { root } = await fixture(t);
  await writeFile(join(root, "reference.png"), png(48, 64));
  for (const floating of [true, false]) {
    const art = await generateStaticAsset(root, entries, { ...request, type: "idleFrame", gameReference: "reference.png", size: "48x64", floating }, {
      findUnfake: async () => "unfake", confirm: async () => true,
      generate: async () => png(864, 1152, 60, [0, 18, 180, 901]), unfake: async () => png(48, 64, 31, [0, 0, 10, 51]),
    });
    assert.notEqual(art.firstFramePath, art.rawPath);
    const video = readRgbaPng(await readFile(join(root, art.firstFramePath)));
    assert.deepEqual([video.width, video.height], [864, 1152]);
    const lastRow = floating ? 918 : 1151;
    assert.equal(video.rgba.readUInt32BE(4*864*lastRow), 0x3c3c3cff);
    assert.equal(video.rgba.readUInt32BE(4*864*(lastRow - 901)), 0xff00ffff);
    assert.equal(video.rgba.readUInt32BE(4*864*1151), floating ? 0xff00ffff : 0x3c3c3cff);
    assert.deepEqual([art.width, art.height], [48, 64]);
    const image = readRgbaPng(await readFile(join(root, art.previewPath)));
    assert.equal(image.rgba[4*48*63+3], floating ? 0 : 255);
    const html = await readFile(join(root, art.pagePath), "utf8");
    assert.equal(html.match(/href="/g).length, floating ? 4 : 5);
    assert.equal(html.includes("游戏尺寸起始帧 / Unfake 成图"), floating);
    assert.doesNotMatch(html, /class="idle-narrow"|两张扩边图/);
  }
  for (const params of [{ type: "idleFrame", floating: true }, { type: "idleFrame", background: "opaque" }, { floating: true }])
    await assert.rejects(generateStaticAsset(root, entries, { ...request, ...params }, {}), /IDLE_FRAME_INVALID/);
});

test("a 1:1 idleFrame labels a shared raw image and leaves the raw PNG available on failure", async t => {
  const { root, preview } = await fixture(t);
  await writeFile(join(root, "reference.png"), png(48, 64));
  const input = { ...request, type: "idleFrame", gameReference: "reference.png", size: "960x960" };
  const services = { confirm: async () => true, generate: async () => png(960, 960) };
  const result = await generateStaticAsset(root, entries, input, services);
  assert.equal(result.rawPath, result.previewPath);
  assert.equal(result.unfakePath, undefined);
  const page = await readFile(join(root, result.pagePath), "utf8");
  assert.equal(page.match(/href="/g).length, 3);
  assert.match(page, /游戏尺寸起始帧 \/ Seedream 原图/);
  assert.doesNotMatch(page, /Unfake/);
  assert.notEqual(result.firstFramePath, result.previewPath);
  const empty = png(960, 960, 0, [0, 0, 0, 0]);
  let original;
  await assert.rejects(generateStaticAsset(root, entries, input, { ...services, generate: async () => empty }), error => {
    original = error.rawPath;
    return error.code === "IDLE_FRAME_FAILED";
  });
  assert.deepEqual(await readFile(join(root, original)), empty);
  assert.equal((await readdir(preview)).length, 6);
});

test("video key protects magenta artwork and leaves the transparent sources untouched", async t => {
  const { root } = await fixture(t);
  const sprite = readRgbaPng(png(960, 960, 80, [4, 4, 2, 2]));
  sprite.rgba.writeUInt32BE(0xf415dcff, 4*(4*960+4));
  sprite.rgba.writeUInt32BE(0x12345680, 4*(4*960+5));
  sprite.rgba.writeUInt32BE(0x1234567f, 4*(958*960+5));
  const original = writeRgbaPng(sprite);
  await writeFile(join(root, "reference.png"), png(48, 64));
  const art = await generateStaticAsset(root, entries, { ...request, type: "idleFrame", gameReference: "reference.png", size: "960x960", floating: true }, {
    confirm: async () => true, generate: async () => original,
  });
  assert.notEqual(art.chromaKey, "#FF00FF");
  const key = parseInt(art.chromaKey.slice(1) + "FF", 16);
  const { rgba } = readRgbaPng(await readFile(join(root, art.firstFramePath)));
  assert.equal(rgba.readUInt32BE(0), key);
  assert.equal(rgba.readUInt32BE(4*(958*960+5)), key);
  assert.equal(rgba.readUInt32BE(4*(4*960+4)), 0xf415dcff);
  assert.equal(rgba.readUInt32BE(4*(4*960+5)), 0x123456ff);
  assert.deepEqual(await readFile(join(root, art.previewPath)), original);
  assert.ok((await readFile(join(root, art.pagePath), "utf8")).includes(art.chromaKey));
});

test("each preset separates the requested final canvas from the Seedream canvas", () => {
  for (const [type, width, height] of [["item", 25, 25], ["magic", 102, 113], ["npc", 336, 505], ["npc-icon", 64, 64],
    ["cover", 126, 177], ["shop", 640, 360]]) {
    const { source, output, factor } = planStaticAsset(type);
    assert.deepEqual(output, { width, height });
    assert.deepEqual(source, { width: width * factor, height: height * factor });
    assert.ok(factor > 1);
    assert.ok(source.width * source.height >= 921_600);
    assert.ok(width * height * (factor - 1) ** 2 < 921_600);
  }
  assert.deepEqual(planStaticAsset("npc").source, { width: 1008, height: 1515 });
  assert.equal(planStaticAsset("npc").factor, 3);
  assert.equal(planStaticAsset("npc").background, "transparent");
  assert.equal(planStaticAsset("npc-icon").background, "transparent");
  assert.equal(planStaticAsset("shop").background, "opaque");
  assert.equal(planStaticAsset("magic").background, "opaque");
  assert.deepEqual(planStaticAsset().source, { width: 2048, height: 2048 });
  assert.deepEqual(planStaticAsset("general", "640x360").output, { width: 640, height: 360 });
  assert.throws(() => planStaticAsset("item", "0x25"), /ASSET_SIZE_INVALID/);
  assert.throws(() => planStaticAsset("general", "300x5"), /ASSET_SIZE_INVALID/);
});

test("the player subject precedes the built-in style and the request writes only previews", async t => {
  const { root, project, preview } = await fixture(t);
  const player = png(18, 22, 12), game = png(18, 22, 22), reduced = png(25, 25, 32);
  await writeFile(join(root, "player.png"), player);
  await writeFile(join(root, "game.png"), game);
  const steps = [];
  const output = await generateStaticAsset(root, entries, {
    ...request, type: "item", playerReference: "player.png",
  }, {
    async resolveDefaultStyle() { return "game.png"; },
    async findUnfake() { steps.push("unfake-ready"); return "unfake"; },
    async confirm() { steps.push("confirmed"); return true; },
    async generate({ prompt, plan, references }) {
      steps.push("sent");
      assert.ok(prompt.startsWith(request.prompt + "\n\n取图一的主体"));
      assert.equal(plan.background, "transparent");
      assert.deepEqual(references[0], player);
      assert.deepEqual(pngInfo(references[1]), { width: 702, height: 858 });
      return png(plan.source.width, plan.source.height);
    },
    async unfake(_command, input, { factor, output }) {
      steps.push("scaled");
      assert.deepEqual(pngInfo(await readFile(input)), { width: 25 * factor, height: 25 * factor });
      assert.deepEqual(output, { width: 25, height: 25 });
      return reduced;
    },
  });
  assert.deepEqual(steps, ["unfake-ready", "confirmed", "sent", "scaled"]);
  assert.deepEqual([output.width, output.height, output.processing], [25, 25, "unfake"]);
  assert.match(output.rawPath, /^your_mods\/Art\/\.preview\/.+\.raw\.png$/);
  assert.match(output.previewPath, /^your_mods\/Art\/\.preview\/.+\.png$/);
  const styled = readRgbaPng(await readFile(join(root, output.previewPath)));
  assert.deepEqual([styled.width, styled.height], [25, 25]);
  assert.deepEqual([...styled.rgba.subarray(0, 4)], [17, 17, 17, 255]);
  assert.equal(styled.rgba[4 * (25 + 1)], 32);
  assert.equal((await readdir(preview)).length, 2);
  assert.equal(await readFile(join(project, "untouched.txt"), "utf8"), "unchanged");
});

test("item art below 90% is enlarged and centered before Unfake, with the raw PNG preserved", async t => {
  const { root, preview } = await fixture(t);
  const style = join(root, "style.png");
  await writeFile(style, png(25, 25));
  const raw = png(975, 975, 45, [100, 200, 400, 200]);
  let framed;
  const output = await generateStaticAsset(root, entries, { ...request, type: "item" }, {
    async resolveDefaultStyle() { return style; },
    async confirm() { return true; },
    async generate() { return raw; },
    async findUnfake() { return "unfake"; },
    async unfake(_command, input) {
      assert.ok(Buffer.isBuffer(input), "Unfake must receive the framed image");
      framed = input;
      return png(25, 25);
    },
  });
  assert.deepEqual(framed, png(975, 975, 45, [48, 268, 878, 439]));
  assert.deepEqual(await readFile(join(root, output.rawPath)), raw);
  assert.equal((await readdir(preview)).length, 2);
});

test("the framing step leaves large and empty art unchanged", async t => {
  const { root } = await fixture(t);
  const style = join(root, "style.png");
  await writeFile(style, png(25, 25));
  for (const [type, box] of [["item", [7, 8, 400, 878]], ["item", [0, 0, 0, 0]],
    ["item", [0, 0, 975, 975]], ["battle", [0, 0, 975, 975]]]) {
    const raw = png(975, 975, 45, box);
    await generateStaticAsset(root, entries, { ...request, type }, {
      async resolveDefaultStyle() { return style; },
      async confirm() { return true; },
      async generate() { return raw; },
      async findUnfake() { return "unfake"; },
      async unfake(_command, input) {
        assert.equal(typeof input, "string");
        assert.deepEqual(await readFile(input), raw);
        return png(25, 25);
      },
    });
  }
});

test("each dedicated type sends the player first and the built-in style last", async t => {
  const expected = {
    item: { type: 1004, key: "icon_item_luosidao" },
    magic: { type: 1008, key: "icon_magic_kuweishu" },
    npc: { type: 1011, key: "priesthood_npc_figure" },
    "npc-icon": { type: 1001, key: "icon_head_feilipu_diff_01" },
    shop: { type: 1019, key: "zhahuodian_role_1" },
    cover: { type: 1009, key: "icon_module_03" },
  };
  const { root } = await fixture(t);
  const original = png(25, 25, 44), player = png(26, 24, 55);
  const originalPath = join(root, "original.png");
  await writeFile(originalPath, original);
  await writeFile(join(root, "player.png"), player);
  for (const [type, defaultStyle] of Object.entries(expected)) {
    for (const playerReference of [undefined, "player.png"]) {
      let resolved = false;
      await generateStaticAsset(root, entries, { ...request, type, playerReference }, {
        async resolveDefaultStyle(reference) {
          assert.deepEqual(reference, defaultStyle);
          resolved = true;
          return originalPath;
        },
        async confirm() { assert.equal(resolved, true); return true; },
        async generate({ plan, references }) {
          assert.equal(references.length, playerReference ? 2 : 1);
          if (playerReference) assert.deepEqual(references[0], player);
          const side = 25 * plan.factor;
          assert.deepEqual(pngInfo(references.at(-1)), { width: side, height: side }, type);
          return png(plan.source.width, plan.source.height);
        },
        async findUnfake() { return "unfake"; },
        async unfake(_command, _input, plan) {
          assert.ok(plan.factor > 1);
          return png(plan.output.width, plan.output.height);
        },
      });
    }
  }
});

test("portrait generation uses its fixed size and the smallest supported integer canvas", async t => {
  const { root } = await fixture(t);
  const gameReference = join(root, "original.png");
  await writeFile(gameReference, png(694, 726));
  const width = 336, height = 505, factor = 3;
  const output = await generateStaticAsset(root, entries, { ...request, type: "npc" }, {
    async resolveDefaultStyle() { return gameReference; },
    async findUnfake() { return "unfake"; },
    async confirm() { return true; },
    async generate({ plan }) {
      assert.deepEqual(plan.source, { width: width * factor, height: height * factor });
      return png(plan.source.width, plan.source.height);
    },
    async unfake(command, input, plan) {
      assert.equal(command, "unfake");
      assert.equal(plan.factor, factor);
      assert.deepEqual(pngInfo(await readFile(input)), plan.source);
      return png(width, height);
    },
  });
  assert.equal(output.processing, "unfake");
  assert.notEqual(output.rawPath, output.previewPath);
  assert.deepEqual(pngInfo(await readFile(join(root, output.previewPath))), { width, height });
});

test("a dedicated type cannot reach confirmation when its style image is unavailable", async t => {
  const { root } = await fixture(t);
  const style = join(root, "missing.png");
  const services = {
    async confirm() { assert.fail("Confirmation requires a usable style image."); },
    async generate() { assert.fail("A dedicated type cannot be sent without style."); },
    async findUnfake() { assert.fail("Resolve the style first."); },
    async unfake() { assert.fail("Resolve the style first."); },
  };
  await assert.rejects(generateStaticAsset(root, entries, { ...request, type: "general", gameReference: style }, services),
    /Use a readable local game reference image/);
  for (const resolveDefaultStyle of [async () => undefined, async () => style, async () => { throw Error("missing"); }]) {
    await assert.rejects(generateStaticAsset(root, entries, { ...request, type: "cover" }, {
      ...services, resolveDefaultStyle,
    }), /ASSET_REFERENCE_INVALID: Could not load the built-in style image.*try_set_game_dir/);
  }
});

for (const options of [{ type: "general", background: "transparent" }, { background: "opaque" }]) {
  test(`general generation sends a requested ${options.background} background to the provider`, async t => {
    const { root } = await fixture(t);
    await generateStaticAsset(root, entries, { ...request, ...options }, {
      async confirm() { return true; },
      async generate({ plan }) {
        assert.equal(plan.background, options.background);
        return png(plan.source.width, plan.source.height);
      },
    });
  });
}

test("general generation without a final size preserves the returned PNG unchanged", async t => {
  const { root, preview } = await fixture(t);
  let expected;
  const output = await generateStaticAsset(root, entries, request, {
    async resolveDefaultStyle() { assert.fail("General must not choose a style image automatically."); },
    async confirm() { return true; },
    async generate({ plan, references }) {
      assert.deepEqual(references, []);
      assert.equal(plan.background, "auto");
      expected = png(plan.source.width, plan.source.height);
      return expected;
    },
    async findUnfake() { assert.fail("Unfake should only be needed for reductions."); },
    async unfake() { assert.fail("The original PNG is already the deliverable."); },
  });
  assert.equal(output.processing, "none");
  assert.equal(output.previewPath, output.rawPath);
  assert.deepEqual(await readFile(join(root, output.previewPath)), expected);
  assert.equal((await readdir(preview)).length, 1);
});

test("general uses only the optional reference images in style-then-subject order", async t => {
  const { root } = await fixture(t);
  const player = png(25, 25, 12), style = png(25, 25, 22);
  await writeFile(join(root, "player.png"), player);
  await writeFile(join(root, "style.png"), style);
  for (const gameReference of [undefined, "style.png"]) {
    await generateStaticAsset(root, entries, { ...request, size: "960x960", playerReference: "player.png", gameReference }, {
      async resolveDefaultStyle() { assert.fail("General must not choose a style image automatically."); },
      async confirm() { return true; },
      async generate({ plan, references }) {
        assert.deepEqual(references, gameReference ? [style, player] : [player]);
        return png(plan.source.width, plan.source.height);
      },
      async findUnfake() { assert.fail("The test sizes do not need Unfake."); },
      async unfake() { assert.fail("The test sizes do not need Unfake."); },
    });
  }
});

test("a failed Unfake leaves the raw image and reports its path", async t => {
  const { root, preview } = await fixture(t);
  const style = join(root, "style.png");
  await writeFile(style, png(25, 25));
  await assert.rejects(generateStaticAsset(root, entries, { ...request, type: "item" }, {
    async resolveDefaultStyle() { return style; },
    async confirm() { return true; },
    async generate({ plan }) { return png(plan.source.width, plan.source.height); },
    async findUnfake() { return "unfake"; },
    async unfake() { return png(26, 25); },
  }), error => error.code === "UNFAKE_FAILED" && /^your_mods\/Art\/\.preview\/.+\.raw\.png$/.test(error.rawPath));
  assert.deepEqual((await readdir(preview)).map(file => file.endsWith(".raw.png")), [true]);
});

test("binding, unsafe preview paths, invalid inputs and declined requests cannot reach Ark", async t => {
  const { root, preview } = await fixture(t);
  const style = join(root, "style.png");
  await writeFile(style, png(25, 25));
  const services = {
    async resolveDefaultStyle() { return style; },
    async confirm() { return false; },
    async generate() { assert.fail("Invalid or declined requests must never call Ark."); },
    async findUnfake() { throw new Error("UNFAKE_REQUIRED"); },
    async unfake() { assert.fail("Unexpected Unfake."); },
  };
  await assert.rejects(generateStaticAsset(root, [], request, services), /MOD_DIRECTORY_REQUIRED/);
  await assert.rejects(generateStaticAsset(root, entries, { ...request, prompt: " " }, services), /ASSET_PROMPT_INVALID/);
  await assert.rejects(generateStaticAsset(root, entries, { ...request, playerReference: "https://example.com/no.png" }, services), /ASSET_REFERENCE_INVALID/);
  await assert.rejects(generateStaticAsset(root, entries, { ...request, type: "item" }, services), /UNFAKE_REQUIRED/);
  await assert.rejects(generateStaticAsset(root, entries, request, services), /ARK_GENERATION_NOT_CONFIRMED/);
  await assert.rejects(readdir(preview), { code: "ENOENT" });
  await symlink(root, preview, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(generateStaticAsset(root, entries, request, { ...services, confirm: async () => true }), /ASSET_PREVIEW_INVALID/);
});

test("Ark uses one request, rejects malformed output and does not echo server text", async () => {
  const expected = png(8, 12);
  const references = [png(5, 5), png(5, 6)];
  const parameters = { prompt: request.prompt, plan: planStaticAsset("item"), references };
  const config = { baseUrl: "https://example.local/api/v3", model: "example", apiKey: "canary" };
  let calls = 0;
  const result = await requestArkImage(config, parameters, undefined, async (endpoint, options) => {
    calls++;
    assert.equal(endpoint, "https://example.local/api/v3/images/generations");
    assert.equal(options.headers.Authorization, "Bearer canary");
    const sent = JSON.parse(options.body);
    assert.equal(sent.model, config.model);
    assert.equal(sent.prompt, request.prompt);
    assert.equal(sent.size, parameters.plan.source.width + "x" + parameters.plan.source.height);
    assert.equal(Object.hasOwn(sent, "sequential_image_generation"), false);
    assert.equal(sent.output_format, "png");
    assert.equal(sent.background, "transparent");
    assert.deepEqual(sent.image, references.map(bytes => "data:image/png;base64," + bytes.toString("base64")));
    return Response.json({ data: [{ b64_json: expected.toString("base64") }] });
  });
  assert.equal(calls, 1);
  assert.deepEqual(result, expected);
  await assert.rejects(requestArkImage(config, parameters, undefined, async () =>
    new Response("SECRET_SERVER_ECHO", { status: 400 })), error => /HTTP 400/.test(error.message) && !/SECRET_SERVER_ECHO/.test(error.message));
    for (const status of [429, 200]) {
      const error = {code:"RateLimitExceeded",message:"Limit exceeded canary https://host.test/path?signature=private"};
      await assert.rejects(requestArkImage(config, parameters, undefined, async () =>
        Response.json(status===200 ? {data:[{error}]} : {error}, {status,headers:{"x-tt-logid":"log123"}})), e=>{
          assert.equal(e.diagnostics.httpStatus,status);
          assert.equal(e.diagnostics.requestId,"log123");
          assert.equal(e.diagnostics.providerCode,error.code);
          assert.match(e.diagnostics.providerMessage,/Limit exceeded/);
          assert.doesNotMatch(JSON.stringify(e),/canary|host\.test|private/);
          return true;
        });
    }
  await assert.rejects(requestArkImage(config, parameters, undefined, async () =>
    Response.json({ data: [{ b64_json: "invalid" }, { b64_json: "also invalid" }] })), /ARK_IMAGE_INVALID/);
});

test("bundled Unfake reduces a known RGBA canvas to its exact integer target", async t => {
  if (!(process.platform === "win32" && process.arch === "x64" || process.platform === "darwin" && process.arch === "arm64")) {
    t.skip("This platform has no bundled Unfake executable.");
    return;
  }
  const { root } = await fixture(t);
  const input = join(root, "input.png");
  await writeFile(input, png(96, 80));
  const result = await runUnfake(await findUnfake(), input, { factor: 4, output: { width: 24, height: 20 } });
  assert.deepEqual(pngInfo(result), { width: 24, height: 20 });
  assert.equal(result[25], 6, "preserve an RGBA channel");
});

test("existing model starting frame is free and includes a companion palette", async t => {
  const { root } = await fixture(t);
  const { currentIdleInput } = await import("../.pi/lib/current-idle-input.ts");
  const config = join(root, modDir, "Project_Depersonal/Assets/Resources/Config");
  await mkdir(join(config, "Game/RoleModel"), {recursive:true});
  await writeFile(join(config, "Game/RoleModel/model.txt"), JSON.stringify({ Data: {
    __type: "RoleModelData,Assembly-CSharp", value: { ModelName: "Model_Custom_005",
      AnimationList: [{Key:"idle",SpriteDatas:[{AnimSprite:{ReferenceType:1018,Key:"sprite"}}]}],
    },
  }}));
  await writeFile(join(config, "InternalConfigure.txt"), JSON.stringify({ResourceReferenceConfigure:{value:{
    ResourceMap: {1018:[{Key:"sprite",Path:"Resources/original",Ext:".png"}]},
  }}}));
  await writeFile(join(config, "../original.png"), png(19, 56, 42));
  const options = { modDir, type: "idleFrame", modelName: "Model_Custom_005" };
  const result = await generateStaticAsset(root, entries, options, {
    async extractIdle(parent, model) {
      assert.equal(model, options.modelName);
      return currentIdleInput(parent, undefined, model);
    }
  });
  assert.equal(result.width,128);
  assert.equal(result.height,96);
  const html = await readFile(join(root,result.pagePath),"utf8");
  assert.doesNotMatch(html,/Seedream|Unfake/);
  assert.match(html,/调色板/);
  assert.match(await readFile(join(root,result.palettePath),"utf8"),/GIMP Palette/);
  await assert.rejects(generateStaticAsset(root, entries, {...options,playerReference:"player.png"},{}),/ASSET_PROMPT_INVALID/);
});

test("starting frame prefers idle, falls back to the configured action and skips Spine", async t => {
  const { root, project } = await fixture(t);
  const { currentIdleInput } = await import("../.pi/lib/current-idle-input.ts");
  const mod = join(root, modDir);
  const assets = join(root, "StreamingAssets");
  const config = join(project, "Assets/Resources/Config");
  const dlc = join(assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config");
  const action = (Key, sprite) => ({ Key, SpriteDatas: sprite ? [{ AnimSprite: { Key: sprite, ReferenceType: 1018 } }] : [] });
  async function model(path, ModelName, DefaultName, AnimationList, AnimType = 0) {
    await mkdir(join(path, "Game/RoleModel"), { recursive: true });
    await writeFile(join(path, "Game/RoleModel", ModelName + ".txt"), JSON.stringify({ Data: {
      __type: "RoleModelData,Assembly-CSharp", value: { ModelName, DefaultName, AnimationList, AnimType },
    } }));
  }
  for (const path of [config, dlc]) {
    await mkdir(path, { recursive: true });
    const key = path === dlc ? "asleep" : "standing";
    await writeFile(join(path, "InternalConfigure.txt"), JSON.stringify({ ResourceReferenceConfigure: { value: {
      ResourceMap: { 1018: [{ Key: key, Path: "Resources/pose", Ext: ".png" }] },
    } } }));
    await writeFile(join(path, "../pose.png"), png(32, 48, path === dlc ? 83 : 42));
  }
  const move = action("move", "unused");
  await model(config, "Local", "move", [move, action("idle", "standing")]);
  await model(config, "Custom", "招手", [move, action("招手", "standing")]);
  await model(assets, "Model_NPC_009_SP01", "sp_idle", [move, action("sp_idle", "standing")]);
  await model(dlc, "Dlc", "sleep", [action("idle"), action("sleep", "asleep")]);
  await model(config, "Unknown", "unknown", [action("move", "standing")]);
  await model(config, "Spine", "sleep", [action("sleep", "standing")], 1);
  for (const [name, color, game] of [["Local", 42], ["Custom", 42], ["Model_NPC_009_SP01", 42, assets], ["Dlc", 83, assets]]) {
    const frame = await currentIdleInput(mod, game, name);
    assert.equal(readRgbaPng(frame.game).rgba[0], color, name);
  }
  for (const name of ["Unknown", "Spine"]) {
    await assert.rejects(currentIdleInput(mod, undefined, name), /IDLE_INPUT_INVALID/);
  }
});

test("maps and room objects require an explicit canvas before reading images", async t => {
  const {root} = await fixture(t);
  for (const type of ["map","room-object"]) {
    await assert.rejects(generateStaticAsset(root, entries, {...request,type}, {}), /ASSET_SIZE_INVALID/);
  }
});

test("only the style follows the generation scale while player pixels retain the minimum scale", async t => {
  const {root,project} = await fixture(t);
  for (const [width,height,factor] of [[5,8,4],[9,6,3],[11,11,2],[12,12,2],[15,25,2],[16,16,1],[25,25,1]]) {
    const player=png(width,height,99), style=png(11,11,33);
    await writeFile(join(root,"player.png"),player);
    await writeFile(join(root,"game.png"),style);
    await generateStaticAsset(root,entries,{modDir,type:"buff",playerReference:"player.png"},{
      resolveDefaultStyle:async()=> "game.png",findUnfake:async()=>"unfake",confirm:async()=>true,
      generate:async({references,prompt,plan})=>{
        assert.equal(references.length,2);
        assert.match(prompt,/取图一的主体.*图二/);
        const [p,g]=references.map(readRgbaPng);
        assert.deepEqual([g.width,g.height,g.rgba[0]],[968,968,33]);
        assert.equal(g.rgba[(6*88-1)*4+3],255);
        assert.equal(g.rgba[6*88*4+3],0);
        assert.deepEqual([p.width,p.height],[width*factor,height*factor]);
        if(factor===1)assert.deepEqual(references[0],player);
        const orig=readRgbaPng(player);
        for(let y=0;y<p.height;y++)for(let x=0;x<p.width;x++) {
          const at=(Math.floor(y/factor)*width+Math.floor(x/factor))*4;
          assert.equal(p.rgba.readUInt32LE(4*(y*p.width+x)),orig.rgba.readUInt32LE(at));
        }
        return png(plan.source.width,plan.source.height);
      },unfake:async()=>style
    });
    assert.deepEqual(await readFile(join(root,"player.png")),player);
  }
  assert.deepEqual(await readdir(project),["untouched.txt"]);
});

test("map and room use a built-in style without inheriting its size", async t => {
  const {root}=await fixture(t);
  await writeFile(join(root,"style.png"),png(24,18));
  for(const [type,key] of [["room-object","oldBlueBox"],["map","mapPanel_map_1"]]){
    await generateStaticAsset(root,entries,{...request,type,size:"40x21"},{
      resolveDefaultStyle:async ref=>{assert.equal(ref.key,key);return "style.png"},
      findUnfake:async()=>"unfake",confirm:async()=>true,
      generate:async({plan})=>{
        assert.deepEqual(plan.output,{width:40,height:21});
        return png(plan.source.width,plan.source.height);
      },unfake:async()=>png(40,21)
    });
  }
});

test("myth entries use icon_mythological_116 at 95x87 and projections skip AI", async t => {
  const { root } = await fixture(t);
  const size = { width: 95, height: 87 };
  await writeFile(join(root, "style.png"), png(95, 87));
  let reference;
  const result = await generateStaticAsset(root, entries, { ...request, type: "myth-entry" }, {
    resolveDefaultStyle: async ref => {
      reference = ref;
      return "style.png";
    },
    findUnfake: async () => "unfake",
    confirm: async () => true,
    generate: async ({ plan, references }) => {
      assert.deepEqual(plan.output, size);
      assert.deepEqual(pngInfo(references[0]), plan.source);
      return png(plan.source.width, plan.source.height);
    },
    unfake: async () => png(95, 87),
  });
  assert.deepEqual(reference, { type: 1005, key: "icon_mythological_116" });
  assert.deepEqual(pngInfo(await readFile(join(root, result.previewPath))), size);
  assert.throws(() => planStaticAsset("myth-projection"), { code: "ASSET_TYPE_INVALID" });
});

test("only standalone transparent icons enlarge small subjects before reduction", async t => {
  const { root } = await fixture(t);
  await writeFile(join(root,"game.png"),png(25,25));
  for (const type of ["buff","battle","explore-skill","relation-skill","option-tip","location-icon","npc-icon","room-object","myth-entry","action-icon"]) {
    const size = type === "room-object" ? "40x21" : undefined;
    const frame = ["buff","battle","explore-skill","relation-skill","option-tip"].includes(type);
    await generateStaticAsset(root,entries,{...request,type,size},{
      resolveDefaultStyle: async () => "game.png", confirm: async () => true, findUnfake: async () => "unfake",
      generate: async ({plan}) => png(plan.source.width,plan.source.height,45,[20,30,300,150]),
      async unfake(_command,input,{output}) {
        assert.equal(Buffer.isBuffer(input),frame,type);
        return png(output.width,output.height);
      }
    });
  }
});

test("dynamic canvases cap style enlargement at an integer without shrinking existing images", async t => {
  const { root } = await fixture(t);
  for (const [type,size,w,h,scale] of [
    ["map","32x18",640,360,2], ["room-object","40x21",24,18,34],
    ["room-object","1x1",24,18,68], ["map","1920x1080",640,360,1],
    ["map","16x16",2048,1024,1], ["room-object","1200x900",11,11,2]
  ]) {
    const style = png(w,h);
    await writeFile(join(root,"style.png"),style);
    await assert.rejects(generateStaticAsset(root,entries,{...request,type,size},{
      resolveDefaultStyle:async () => "style.png",confirm:async () => true,findUnfake:async () => "unfake",
      async generate({references}) {
        assert.deepEqual(pngInfo(references[0]),{width:w*scale,height:h*scale});
        if (scale === 1) assert.deepEqual(references[0],style);
        throw Error("verified");
      }
    }),/verified/);
  }
});

test("a general image scales an explicit game reference but not a matching player reference", async t => {
  const { root } = await fixture(t);
  const bytes = png(25,25);
  await writeFile(join(root,"same.png"),bytes);
  await generateStaticAsset(root,entries,{...request,size:"480x480",gameReference:"same.png",playerReference:"same.png"},{
    findUnfake: async () => "unfake", confirm: async () => true,
    async generate({references}) {
      assert.deepEqual(pngInfo(references[0]),{width:50,height:50});
      assert.deepEqual(references[1],bytes);
      return png(960,960);
    },
    unfake: async () => png(480,480)
  });
});

test("myth entries reduce to 64 colors before applying the item outline", async t => {
  if (!(process.platform === "win32" && process.arch === "x64" || process.platform === "darwin" && process.arch === "arm64"))
    return t.skip("This platform has no bundled Unfake executable.");
  const { root } = await fixture(t);
  await writeFile(join(root, "style.png"), png(95, 87));
  let reduced;
  const result = await generateStaticAsset(root, entries, { ...request, type: "myth-entry" }, {
    resolveDefaultStyle: async () => "style.png", findUnfake, confirm: async () => true,
    generate: async ({ plan: { source, factor } }) => {
      const image = readRgbaPng(png(source.width, source.height));
      for (let y = 0; y < source.height; y++) {
        for (let x = 0; x < source.width / 2; x++) {
          const i = (y * source.width + x) * 4;
          image.rgba[i] = Math.floor(x / factor) * 5;
          image.rgba[i + 1] = Math.floor(y / factor) * 2;
        }
      }
      return writeRgbaPng(image);
    },
    unfake: async (command, input, plan, signal) => {
      assert.equal(plan.maxColors, 64);
      reduced = await runUnfake(command, input, plan, signal);
      return reduced;
    },
  });
  const { rgba } = readRgbaPng(reduced);
  const colors = new Set();
  for (let i = 0; i < rgba.length; i += 4)
    if (rgba[i + 3]) colors.add(rgba.readUIntBE(i, 3));
  assert.ok(colors.size <= 64, "palette size: " + colors.size);
  const final = await readFile(join(root, result.previewPath));
  assert.deepEqual(pngInfo(final), { width: 95, height: 87 });
  assert.deepEqual(final, outlineItemIcon(reduced));
  assert.notDeepEqual(final, reduced);
});

test("generated items get a one-pixel inner outline and battle icons stay unchanged", async t => {
  const { root } = await fixture(t);
  await writeFile(join(root, "game.png"), png(25, 25));
  const icon = readRgbaPng(png(25, 25, 0, [0, 0, 0, 0]));
  const at = (x, y) => (y * 25 + x) * 4;
  for (let y = 5; y <= 15; y++) {
    for (let x = 5; x <= 15; x++) {
      if (x === 10 && y === 10) continue;
      icon.rgba.set(x === 5 ? [35, 25, 22, 255] : [220, 135, 70, 255], at(x, y));
    }
  }
  const input = writeRgbaPng(icon);
  async function preview(type, bytes) {
    const result = await generateStaticAsset(root, entries, { ...request, type }, {
      resolveDefaultStyle: async () => "game.png", findUnfake: async () => "unfake", confirm: async () => true,
      generate: async ({ plan }) => png(plan.source.width, plan.source.height),
      unfake: async () => bytes,
    });
    return readFile(join(root, result.previewPath));
  }
  assert.deepEqual(await preview("battle", input), input);
  const output = await preview("item", input);
  const { rgba } = readRgbaPng(output);
  const pixel = (x, y) => [...rgba.subarray(at(x, y), at(x, y) + 4)];
  assert.deepEqual(pixel(15, 10), [114, 70, 36, 255]);
  assert.deepEqual(pixel(5, 10), [18, 13, 11, 255]);
  assert.deepEqual(pixel(10, 9), [114, 70, 36, 255]);
  assert.deepEqual(pixel(9, 9), [220, 135, 70, 255]);
  for (let i = 3; i < rgba.length; i += 4) assert.equal(rgba[i], icon.rgba[i]);
});

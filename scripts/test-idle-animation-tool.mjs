import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, readdir, realpath, rename, rm, symlink, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { readRgbaPng, writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts")
    ? specifier + ".ts" : specifier, context);
} });
const { runIdleAnimationTool } = await import("../.pi/lib/idle-animation-tool.ts");
hooks.deregister();

const modDir = "your_mods/Art";
const entries = [{ type: "custom", customType: "mod", data: { modPath: modDir } }];
const config = { baseUrl: "https://ark.example.test/api/v3", region: "cn", billing: "payg",
  confirmBeforeUse: true, models: { video: "test-video" }, apiKey: "secret-test-key" };
const mp4 = Buffer.alloc(24);
mp4.write("ftyp", 4, "ascii");
const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");
const base = { modDir, type: "idle" };

async function fixture(t) {
  const sessionCwd = await mkdtemp(join(tmpdir(), "dp-idle-job-"));
  t.after(() => rm(sessionCwd, { recursive: true, force: true }));
  const cwd = await realpath(sessionCwd);
  const mod = join(cwd, modDir);
  const preview = join(mod, ".preview");
  await mkdir(join(mod, "Project_Depersonal"), { recursive: true });
  await mkdir(preview);
  const firstFramePath = join(preview, "asset-video.png");
  const gameFramePath = join(preview, "asset-generated.png");
  const first = writeRgbaPng({ width: 2, height: 2, rgba: Buffer.alloc(16, 255) });
  const game = writeRgbaPng({ width: 64, height: 64, rgba: Buffer.alloc(64 * 64 * 4, 255) });
  const palette = Buffer.from("GIMP Palette\nName: Starting Frame\nColumns: 8\n#\n12 34 56\n");
  await writeFile(join(preview,"asset-video.gpl"),palette);
  await writeFile(firstFramePath, first);
  await writeFile(gameFramePath, game);
  await writeFile(join(mod, "saved.mp4"), mp4);
  const events = [];
  const generate = { ...base, action: "generate", prompt: "Breathe once.", firstFramePath: join(sessionCwd, modDir, ".preview", "asset-video.png") };
  const timing = { durationsMs: [200, 300, 500], showCounts: [2, 3, 5], loop: true, animSpeed: 1 };
  const services = {
    async readInput(workspace, bound, file) {
      assert.equal(bound, mod);
      assert.equal(workspace, cwd);
      assert.equal(file, firstFramePath);
      return { firstFramePath, gameFramePath, gameWidth: 64, gameHeight: 64, scale: 16, chromaKey: "#FF00FF",
        sha256: sha256(first), gameSha256: sha256(game), paletteSha256: sha256(palette) };
    },
    async readTiming(_bound, _streaming, params) { return { ...timing, ...(params.replacementModel ? { model: params.replacementModel } : {}) }; },
    getStreamingAssets: () => undefined,
    async findDecoder() { events.push("preflight-decode"); return { ffmpeg: "ffmpeg", ffprobe: "ffprobe" }; },
    async findUnfake() { events.push("preflight-unfake"); return "unfake"; },
    async getConfig() { events.push("config"); return config; },
    async confirm() { events.push("confirm"); return "confirmed"; },
    async renderFrames(options) {
      assert.deepEqual(options.palette, [[12,34,56]]);
      return renderFixture(options);
    },
    pollMs: 1,
  };
  async function renderFixture(options, expectedVideo = mp4, expectedDelays = timing.durationsMs) {
      events.push("render");
      assert.deepEqual(options.gamePreview, game);
      assert.deepEqual(options.frameDurationsMs, expectedDelays);
      assert.deepEqual(await readFile(options.videoPath), expectedVideo);
      const apngPath = join(options.outputDir, "preview.png");
      await writeFile(apngPath, "fake APNG");
      const framePaths = await Promise.all(expectedDelays.map(async (_, i) => {
        const file = join(options.outputDir, `frame-0${i + 1}.png`);
        await writeFile(file, `fake frame ${i}`);
        return file;
      }));
      return { width: 64, height: 64, apngPath, framePaths, sampledFrames: [0, 19, 48], tailFrame: 96, source: { fps: 24 }, qa: { uniqueFrames: 3 } };
  }
  return { cwd, mod, preview, generate, first, game, events, services, renderFixture,
    call: (params, overrides = {}, signal) => runIdleAnimationTool(sessionCwd, entries, params, { ...services, ...overrides }, signal),
    local: { ...base, action: "process", videoPath: modDir + "/saved.mp4", firstFramePath } };
}

test("missing explicit RoleModel actions stop before video or pose payment", async t => {
  const f = await fixture(t);
  const target = join(f.mod, "Project_Depersonal/Assets/Resources/Config/Game/RoleModel/keeper.txt");
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(target, JSON.stringify({ Data: { __type: "RoleModelData,Assembly-CSharp",
    value: { ModelName: "keeper", AnimSpeed: 2, AnimationList: [{ Key: "idle", SpriteDatas: [] }] } } }));
  for (const type of ["once", "pose"]) {
    const result = await f.call({ ...f.generate, type, replacementModel: "keeper", actionKey: "查看怀表" },
      { readTiming: undefined, confirm() { f.events.push("confirm"); return "cancelled"; } });
    assert.deepEqual(f.events, []);
    assert.equal(result.ok, false);
    assert.equal(result.code, "IDLE_ACTION_MISSING");
  }
});

const extraFile = "Game/ExtraAnim/蓝火.txt";
async function extraFixture(t, loop = true) {
  const f = await fixture(t);
  const target = join(f.mod, "Project_Depersonal/Assets/Resources/Config", extraFile);
  await mkdir(join(target, ".."), { recursive: true });
  await writeFile(target, JSON.stringify({ Data: { value: { EffectName: "蓝火", AnimSpeed: 2,
    AnimationList: [{ AnimName: "火星", ExtraAnims: [] }, { AnimName: "燃烧", IsLoop: loop,
      ExtraAnims: [{ ShowCount: 2 }, { ShowCount: 3 }] }] } } }));
  const renderFixture = (options, raw, delays) => f.renderFixture({ ...options, gamePreview: f.game }, raw, delays);
  return { ...f, renderFixture, target, extra: { modDir, file: extraFile, segment: 2, size: "64x64", type: "loop" } };
}

test("ExtraAnim sends text only, keeps the selected segment's timing, and resumes without another charge", async t => {
  const f = await extraFixture(t);
  const before = await readFile(f.target);
  let body, consent = 0;
  const generate = { ...f.extra, action: "generate", prompt: "幽蓝火焰" };
  const pending = await f.call(generate, {
    confirm() { consent++; return "confirmed"; },
    async fetch(_, options) {
      body = JSON.parse(options.body);
      return Response.json({ id: "extra-fire" });
    }, pollTimeoutMs: 0,
  });
  assert.equal(pending.code, "ARK_VIDEO_PENDING");
  assert.deepEqual(body.content.map(item => item.type), ["text"]);
  assert.equal(body.ratio, "1:1");
  assert.match(body.content[0].text, /幽蓝火焰[\s\S]*循环[\s\S]*#FF00FF/);
  const resume = { modDir, action: "check", type: "loop", job: pending.job };
  const done = await f.call(resume, {
    async fetch(url, options) {
      assert.notEqual(options.method, "POST");
      return String(url).endsWith("extra-fire") ? Response.json({ status: "succeeded", content: { video_url: "https://example.test/video" } }) : new Response(mp4);
    },
    async renderExtraFrames(options) {
      assert.equal(options.chromaKey, "#FF00FF");
      assert.deepEqual(options.frameDurationsMs, [100, 150]);
      assert.equal(options.loop, true);
      return f.renderFixture(options, mp4, [100, 150]);
    },
  });
  assert.equal(done.ok, true, done.code);
  assert.equal(done.timing.actionKey, "燃烧");
  const page = await readFile(join(f.cwd, done.pagePath), "utf8");
  assert.match(page, /燃烧/);
  const pageDir = join(f.cwd, modDir, ".preview");
  const image = page.match(/<img[^>]+src="([^"]+\.png)"/)[1];
  assert.equal(join(f.cwd, done.apngPath), join(pageDir, image));
  assert.equal(await readFile(join(pageDir, image), "utf8"), "fake APNG");
  assert.doesNotMatch(page, /base64,|<script|<video|\.mp4/i);
  assert.deepEqual(await readFile(f.target), before);
  assert.equal((await f.call(generate)).manifestPath, done.manifestPath);
  assert.equal(consent, 1);
  assert(!f.events.includes("confirm"));
});

test("ExtraAnim backgrounds keep the full frame, once supports green screens and neither uses an approved character", async t => {
  for (const [type, size, ratio, repeat, key] of [
    ["background","427x240","16:9",true], ["background","427x240","16:9",false], ["once","140x188","3:4",false,"#00FF00"],
  ]) {
    const f = await extraFixture(t, type === "once" || repeat);
    const input = { ...f.extra, type, size, chromaKey: key, frameCount: 3, frameDuration: .06 };
    let body;
    const r = await f.call({ ...input, action: "generate", prompt: "特效" }, { async fetch(_, options) {
      body = JSON.parse(options.body);
      return Response.json({ error: {} }, { status: 400 });
    } });
    assert.equal(r.code, "ARK_VIDEO_SUBMIT_REJECTED");
    assert.equal(body.ratio, ratio);
    assert.equal(body.content.length, 1);
    if (key) assert.match(body.content[0].text, /只发生一次[\s\S]*#00FF00/);
    else {
      assert.doesNotMatch(body.content[0].text, /#FF00FF|#00FF00|抠像/);
      assert.equal(body.content[0].text.includes("形成连续循环"), repeat);
      assert.equal(body.content[0].text.includes("只播放一次"), !repeat);
    }
    const local = await f.call({ ...input, action: "process", videoPath: f.local.videoPath }, {
      getConfig: () => assert.fail("local processing does not need Ark"),
      async renderExtraFrames(options) {
        assert.equal(options.chromaKey, key);
        assert.equal(options.loop, repeat);
        assert.equal(options.gameWidth + "x" + options.gameHeight, size);
        return { ...await f.renderFixture(options, mp4, [60,60,60]),
          width: options.gameWidth, height: options.gameHeight };
      },
    });
    assert.equal(local.ok, true, local.code);
    const resumed = await f.call({ modDir, type, action: "check", job: local.job });
    assert.equal(resumed.manifestPath, local.manifestPath);
    assert.equal(resumed.apngPath, local.job + "/result/preview.png");
    assert.equal(resumed.timing.loop, repeat);
  }
});

test("ExtraAnim verifies the target before asking for payment and never submits on cancellation", async t => {
  const f = await extraFixture(t);
  const generate = { ...f.extra, action: "generate", prompt: "火焰" };
  const bad = await f.call({ ...generate, segment: 7 });
  assert.equal(bad.ok, false);
  assert.deepEqual(f.events, []);
  const cancelled = await f.call(generate, { confirm: () => "cancelled", fetch: () => assert.fail("no requests") });
  assert.equal(cancelled.code, "ARK_VIDEO_DECLINED");
  assert.equal((await readdir(f.preview)).some(name=>name.startsWith("loop-animation-")),false);
});

test("custom requests keep the player prompt, never default to running and constrain only loops at both ends", async t => {
  const f = await fixture(t);
  for (const [type, actionKey] of [["once","查看怀表"], ["loop","擦桌子"]]) {
    let body;
    const prompt = "向右，" + actionKey + "。";
    const result = await f.call({ ...f.generate, type, actionKey, prompt }, { readTiming: undefined,
      async fetch(_, options) {
        body = JSON.parse(options.body);
        return Response.json({ error: { code: "InvalidParameter" } }, { status: 400 });
      }
    });
    assert.equal(result.code, "ARK_VIDEO_SUBMIT_REJECTED");
    const request = JSON.parse(await readFile(join(f.cwd, result.job, "request.json")));
    const roles = body.content.slice(1).map(image => image.role);
    assert.deepEqual(roles, type === "once" ? ["first_frame"] : ["first_frame","last_frame"]);
    assert.equal(!!request.lastFrame, type === "loop");
    assert.ok(body.content[0].text.startsWith(prompt));
    assert.doesNotMatch(body.content[0].text, /run in place|idle cycle|gait/i);
    assert.match(body.content[0].text, type === "once" ? /final pose/ : /starting pose/);
  }
});

test("saved videos use the exact action key in the preview, manifest and resumed job", async t => {
  const f = await fixture(t);
  const jobs = new Set();
  for (const [type, actionKey] of [["once","查看怀表"],["once","挥手告别"],["loop","擦桌子"],["move","负伤移动"]]) {
    const result = await f.call({ ...f.local, type, actionKey, frameCount: 3, frameDuration: 0.2 }, {
      readTiming: undefined,
      renderFrames(options) {
        assert.equal(options.type, type);
        assert.equal(options.loop, type !== "once");
        return f.renderFixture(options, mp4, [200, 200, 200]);
      },
    });
    assert.equal(result.ok, true, result.code);
    const manifest = JSON.parse(await readFile(join(f.cwd, result.manifestPath)));
    assert.equal(manifest.timing.actionKey, actionKey);
    assert.equal(manifest.timing.loop, type !== "once");
    assert.equal(result.apngPath, result.job + "/result/preview.png");
    assert.equal(await readFile(join(f.cwd, result.apngPath), "utf8"), "fake APNG");
    const page = await readFile(join(f.cwd, result.pagePath), "utf8");
    assert.ok(page.includes(actionKey));
    assert.equal(join(f.preview, page.match(/<img[^>]+src="([^"]+)"/)[1]), join(f.cwd, result.apngPath));
    assert.equal((await f.call({modDir, type, action:"check", job: result.job})).timing.actionKey, actionKey);
    jobs.add(result.job);
  }
  assert.equal(jobs.size, 4);
  assert.ok(!f.events.includes("confirm"));
});

test("checking an existing character job exposes the old APNG as preview.png without another render", async t => {
  const f = await fixture(t);
  const first = await f.call(f.local);
  const legacy = join(f.cwd, first.job, "result/idle.apng");
  await rename(join(f.cwd, first.apngPath), legacy);
  const resumed = await f.call({ ...base, action: "check", job: first.job }, {
    renderFrames: () => assert.fail("already rendered"),
    getConfig: () => assert.fail("already generated"),
  });
  assert.equal(resumed.apngPath, first.job + "/result/preview.png");
  assert.deepEqual(await readFile(join(f.cwd, resumed.apngPath)), await readFile(legacy));
});

test("a Spine target never submits a sprite job even with an approved starting frame", async t => {
  const f = await fixture(t);
  const dir = join(f.mod, "Project_Depersonal/Assets/Resources/Config/Game/RoleModel");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir,"Spine.txt"), JSON.stringify({Data:{__type:"RoleModelData,Assembly-CSharp",
    value:{ModelName:"Spine",AnimType:1,SpineAnimationList:[]}}}));
  const result = await f.call({...f.generate, type:"once", actionKey:"挥手", replacementModel:"Spine"},
    {readTiming:undefined,confirm:async() => "cancelled"});
  assert.equal(result.ok, false);
  assert.deepEqual(f.events, []);
});

test("generation methods are never used as custom action names", async t => {
  const f = await fixture(t);
  for (const type of ["once", "loop", "pose"]) {
    for (const actionKey of [undefined, "", " "])
      await assert.rejects(f.call({ ...f.generate, type, actionKey }, { confirm: async () => "cancelled" }), /INVALID_IDLE_REQUEST/);
  }
  assert.deepEqual(f.events, []);
});

test("movement requests constrain the starting frame, a continuous gait, and no idle prompt", async t => {
  const f = await fixture(t);
  for (const type of ["move", "walk", "run"]) {
    let body;
    const result = await f.call({ ...f.generate, type, prompt: "Move steadily." }, { async fetch(_, options) {
      body = JSON.parse(options.body);
      return Response.json({ error: { code: "InvalidParameter" } }, { status: 400 });
    } });
    assert.equal(result.code, "ARK_VIDEO_SUBMIT_REJECTED");
    assert.deepEqual(body.content.slice(1).map(image => image.role), ["first_frame"]);
    const request = JSON.parse(await readFile(join(f.cwd, result.job, "request.json")));
    assert.equal(request.firstFrame, "first-frame.png");
    assert.equal(request.lastFrame, undefined);
    assert.equal(request.referenceImage, undefined);
    assert.equal(request.ratio, "adaptive");
    assert.match(body.content[0].text, new RegExp(type + " in place", "i"));
    assert.match(body.content[0].text, /Start from the supplied first frame/);
    assert.match(body.content[0].text, /Face screen right throughout/);
    assert.doesNotMatch(body.content[0].text, /idle cycle|facing direction/);
  }
});

test("movement jobs publish the selected action and reject cross-action recovery", async t => {
  const f = await fixture(t);
  for (const type of ["move", "walk", "run"]) {
    const result = await f.call({ ...f.local, type }, { renderFrames(options) {
      assert.equal(options.type, type);
      return f.renderFixture(options);
    } });
    assert.equal(result.ok, true);
    assert(result.job.includes("/" + type + "-animation-"));
    assert.equal(JSON.parse(await readFile(join(f.cwd, result.manifestPath))).type, type);
    assert.match(await readFile(join(f.cwd, result.pagePath), "utf8"), type === "move" ? /通用移动动画/ : type === "walk" ? /行走动画/ : /奔跑动画/);
    for (const action of ["process", "check"]) {
      assert.equal((await f.call({ ...base, type, action, job: result.job })).ok, true);
      assert.equal((await f.call({ ...base, action, job: result.job })).code, "IDLE_JOB_INVALID");
    }
  }
});

test("generation preflights and confirms before one POST, then republishes its completed page without Ark", async t => {
  const f = await fixture(t);
  const network = [];
  const result = await f.call(f.generate, { async fetch(input, options) {
    const url = String(input);
    network.push(options.method ?? "GET");
    if (options.method === "POST") {
      assert.deepEqual(f.events, ["preflight-decode", "preflight-unfake", "config", "confirm"]);
      const subdirs = (await readdir(f.preview, { withFileTypes: true })).filter(entry => entry.isDirectory());
      const saved = await readFile(join(f.preview, subdirs[0].name, "request.json"), "utf8");
      assert.doesNotMatch(saved, /secret-test-key|;base64,/);
      assert.equal(url, config.baseUrl + "/contents/generations/tasks");
      const body = JSON.parse(options.body);
      assert.deepEqual([body.duration, body.resolution, body.generate_audio, body.ratio], [4, "480p", false, "adaptive"]);
      assert.equal(JSON.parse(saved).ratio, body.ratio);
      assert.match(body.content[0].text, /Face screen right throughout/);
      assert.match(body.content[0].text, /Breathe once\.[\s\S]+#FF00FF/);
      assert.deepEqual(body.content.slice(1).map(attachment => attachment.role), ["first_frame", "last_frame"]);
      assert.deepEqual(body.content.slice(1).map(attachment => attachment.image_url.url),
        Array(2).fill("data:image/png;base64," + f.first.toString("base64")));
      return Response.json({ id: "ark-idle-1" });
    }
    if (url.endsWith("/ark-idle-1")) return Response.json({ id: "ark-idle-1", status: "succeeded", content: { video_url: "https://cdn.example.test/raw.mp4?private=test" } });
    assert.equal(options.headers, undefined);
    return new Response(mp4);
  } });
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.deepEqual(network, ["POST", "GET", "GET"]);
  assert.match(result.pagePath, /^your_mods\/Art\/\.preview\/idle-animation-[0-9a-f]{32}\.modpage\.html$/);
  const originalPage = await readFile(join(f.cwd, result.pagePath), "utf8");
  assert.match(originalPage, /待机动画预览/);
  const manifest = JSON.parse(await readFile(join(f.cwd, result.manifestPath), "utf8"));
  assert.deepEqual(manifest.timing.durationsMs, [200, 300, 500]);
  assert.equal(manifest.qa.uniqueFrames, 3);
  assert.equal(await readFile(join(f.cwd, result.framePaths[2]), "utf8"), "fake frame 2");
  await rm(join(f.cwd, result.pagePath));
  for (const action of ["check", "process", "generate"]) {
    const params = action === "generate" ? f.generate : { ...base, action, job: result.job };
    const again = await f.call(params, { getConfig: () => assert.fail("Ark was used"), findDecoder: () => assert.fail("decoder was used") });
    assert.deepEqual(again, result);
  }
  assert.equal(await readFile(join(f.cwd, result.pagePath), "utf8"), originalPage);
  assert.deepEqual(await readdir(join(f.mod, "Project_Depersonal")), []);
});

test("a lost submission response leaves a receipt and never retries the POST", async t => {
  const f = await fixture(t);
  let submits = 0;
  const fetch = async () => { submits++; throw new Error("Sensitive remote response"); };
  const lost = await f.call(f.generate, { fetch });
  assert.equal(lost.code, "ARK_VIDEO_SUBMIT_UNCERTAIN");
  const retry = await f.call(f.generate, { fetch });
  const check = await f.call({ ...base, action: "check", job: lost.job }, { fetch });
  assert.deepEqual(retry, lost);
  assert.deepEqual(check, lost);
  assert.equal(submits, 1);
});

test("a 503 preserves safe diagnostics and never repeats the POST", async t => {
  const f = await fixture(t);
  const failed=await f.call(f.generate,{fetch:async()=>Response.json({error:{code:"Unavailable",message:"Authorization: Bearer private-value"}},{status:503})});
  assert.equal(failed.code,"ARK_VIDEO_SUBMIT_UNCERTAIN");
  assert.equal(failed.httpStatus,503);
  assert.doesNotMatch(JSON.stringify(failed), /private-value/);
  assert.deepEqual(await f.call(f.generate,{fetch:()=>assert.fail()}),failed);
});

test("Ark non-moderation errors survive check without replaying a paid request", async t => {
  const f = await fixture(t);
  const failed = await f.call(f.generate, { fetch: async () => Response.json({error:{
    code:"InvalidParameter.Image", message:"Aspect ratio invalid. Bearer secret-test-key\nNEXT: data:image/png;base64,AAAABBBB"
  }},{status:400,headers:{"x-request-id":"test-123"}}) });
  assert.equal(failed.httpStatus,400);
  assert.equal(failed.providerCode,"InvalidParameter.Image");
  assert.equal(failed.requestId,"test-123");
  assert.match(failed.providerMessage,/Aspect ratio/);
  const saved = await readFile(join(f.cwd, failed.job, "terminal.json"), "utf8");
  assert.doesNotMatch(saved,/secret-test-key|AAAABBBB|base64/);
  const check = await f.call({...base,action:"check",job:failed.job},{fetch:()=>assert.fail()});
  assert.deepEqual(check,failed);
});

test("Ark failures preserve structured codes across check and exclude unsafe values", async t => {
  const f = await fixture(t);
  const message = "untrusted error from https://private.example.test/link?token=secret";
  const moderationCode = "OutputVideoSensitiveContentDetected";
  const scenarios = [
    { code: moderationCode, permitted: true, http: false },
    { code: "InputImageSensitiveContentDetected", permitted: true, http: true },
    { code: message, permitted: false, http: false },
    { code: moderationCode + "\n", permitted: false, http: false },
  ];
  for (const [index, scenario] of scenarios.entries()) {
    const error = { code: scenario.code, message, url: "https://private.example.test/link?token=secret" };
    const failed = await f.call({ ...f.generate, prompt: `Test rejection ${index}` }, { async fetch(_url, options) {
      if (options.method === "POST") return scenario.http ? Response.json({ error }, { status: 400 }) : Response.json({ id: "ark-moderation" });
      return Response.json({ id: "ark-moderation", status: "failed", error });
    } });
    assert.equal(failed.code, scenario.http ? "ARK_VIDEO_SUBMIT_REJECTED" : "ARK_VIDEO_TASK_FAILED");
    assert.equal(failed.providerCode, scenario.permitted ? scenario.code : undefined);
    const saved = await readFile(join(f.cwd, failed.job, "terminal.json"), "utf8");
    assert.doesNotMatch(saved, /untrusted error from https|private\.example|secret/);
    assert.equal(JSON.parse(saved).providerCode, failed.providerCode);
    const check = await f.call({ ...base, action: "check", job: failed.job }, { fetch: () => assert.fail("terminal failure should be cached") });
    assert.deepEqual(check, failed);
    let posts = 0;
    const retry = await f.call({ ...f.generate, prompt: `Test rejection ${index}` }, {
      async fetch(_url, options) {
        if (options.method === "POST") posts++;
        return Response.json({ error }, { status: 400 });
      },
    });
    assert.equal(posts, 1);
    assert.notEqual(retry.job, failed.job);
    assert.equal(retry.code, "ARK_VIDEO_SUBMIT_REJECTED");
    assert.deepEqual(await f.call({ ...base, action: "check", job: failed.job }), failed);
  }
});

test("parallel identical generation calls share one immutable job and one consent", async t => {
  const f = await fixture(t);
  const waiting = Promise.withResolvers();
  const finish = Promise.withResolvers();
  const first = f.call(f.generate, {
    async confirm() {
      waiting.resolve();
      return finish.promise;
    },
    fetch: () => assert.fail("charge declined"),
  });
  await waiting.promise;
  try {
    const second = await f.call(f.generate, { confirm: () => assert.fail("consent repeated") });
    assert.equal(second.code, "IDLE_JOB_BUSY");
  } finally {
    finish.resolve("cancelled");
    assert.equal((await first).code, "ARK_VIDEO_DECLINED");
  }
});

test("a cancelled poll preserves its task and a check resumes without submitting", async t => {
  const f = await fixture(t);
  const controller = new AbortController();
  const stopped = await f.call(f.generate, { async fetch(_url, options) {
    if (options.method === "POST") return Response.json({ id: "ark-resume" });
    controller.abort();
    throw controller.signal.reason;
  } }, controller.signal);
  assert.equal(stopped.code, "IDLE_CANCELLED");
  assert.equal(stopped.taskId, "ark-resume");
  assert.equal(JSON.parse(await readFile(join(f.cwd, stopped.job, "task.json"), "utf8")).id, "ark-resume");
  const lookup = { ...base, action: "check", job: stopped.job };
  const mismatch = await f.call(lookup, { getConfig: async () => ({ ...config, region: "global" }), fetch: () => assert.fail("wrong route") });
  assert.equal(mismatch.code, "ARK_VIDEO_ROUTE_MISMATCH");
  const pending = await f.call(lookup, { async fetch(_url, options) {
    assert.equal(options.method, "GET");
    return Response.json({ id: "ark-resume", status: "running" });
  } });
  assert.equal(pending.code, "ARK_VIDEO_PENDING");
  const done = await f.call(lookup, { confirm: () => assert.fail("consent repeated"), async fetch(url, options) {
    assert.notEqual(options.method, "POST");
    if (String(url).endsWith("/ark-resume")) return Response.json({ id: "ark-resume", status: "succeeded", content: { video_url: "https://cdn.example.test/raw.mp4" } });
    return new Response(mp4);
  } });
  assert.equal(done.ok, true, JSON.stringify(done));
});

test("a decoder failure and declined charge make no paid request or job reservation", async t => {
  const f = await fixture(t);
  const fetch = () => assert.fail("network used");
  const unsupported = await f.call(f.generate, { fetch, findDecoder() { throw new Error("IDLE_VIDEO_DECODER_REQUIRED: unavailable"); } });
  assert.equal(unsupported.code, "IDLE_VIDEO_DECODER_REQUIRED");
  assert.deepEqual(f.events, []);
  const declined = await f.call(f.generate, { fetch, confirm: async () => "cancelled" });
  assert.equal(declined.code, "ARK_VIDEO_DECLINED");
  assert.deepEqual((await readdir(f.preview)).sort(), ["asset-generated.png", "asset-video.gpl", "asset-video.png"]);
});

const noArk = { getConfig: () => assert.fail("Ark used for local work"), fetch: () => assert.fail("Network used for local work") };

test("local MP4 processing resumes from a saved source, with source and job paths scoped to this mod", async t => {
  const f = await fixture(t);
  const failed = await f.call(f.local, { ...noArk, renderFrames() { throw new Error("DECODE_FAILED: Test render failed"); } });
  assert.equal(failed.code, "DECODE_FAILED");
  assert.deepEqual(await readFile(join(f.cwd, failed.videoPath)), mp4);
  await rm(join(f.mod, "saved.mp4"));
  const copy=join(f.cwd,failed.job,"palette.gpl");
  const original=await readFile(join(f.preview,"asset-video.gpl"));
  assert.deepEqual(await readFile(copy),original);
  assert.equal(JSON.parse(await readFile(join(f.cwd,failed.job,"recipe.json"))).paletteSha256,sha256(original));
  await writeFile(copy,"changed");
  assert.equal((await f.call({...base, action:"process", job:failed.job},noArk)).code,"IDLE_JOB_INVALID");
  await writeFile(copy, "GIMP Palette\n22 33 44\n");
  const edited = Buffer.concat([mp4, Buffer.from("edited")]);
  await writeFile(join(f.cwd, failed.videoPath), edited);
  const retry = await f.call({ ...base, action: "process", job: failed.job }, {
    ...noArk, async renderFrames(options) {
      assert.deepEqual(options.palette, [[22,33,44]]);
      return f.renderFixture(options, edited);
    }
  });
  assert.equal(retry.ok, true, JSON.stringify(retry));
  await assert.rejects(f.call({ ...f.local, videoPath: "other.mp4" }, noArk), /INVALID_IDLE_PATH/);
  await assert.rejects(f.call({ ...base, action: "check", job: `${failed.job}/../other-job` }, noArk), /INVALID_IDLE_PATH/);
  const foreign = join(f.cwd, "outside.mp4");
  await writeFile(foreign, mp4);
  try { await symlink(foreign, join(f.mod, "link.mp4"), "file"); }
  catch (error) { if (error.code === "EPERM") return; throw error; }
  await assert.rejects(f.call({ ...f.local, videoPath: modDir + "/link.mp4" }, noArk), /INVALID_IDLE_PATH/);
});
test("idle, walk and run share one approved frame and palette", async t => {
  const f = await fixture(t);
  const expected = await readFile(join(f.preview, "asset-video.gpl"));
  for (const type of ["idle","move","walk","run"]) {
    const result = await f.call({...f.local, type});
    assert.equal(result.ok, true);
    const dir = join(f.cwd, result.job);
    const recipe = JSON.parse(await readFile(join(dir, "recipe.json")));
    assert.equal(recipe.sha256, sha256(f.first));
    assert.equal(recipe.gameSha256, sha256(f.game));
    assert.equal(recipe.paletteSha256, sha256(expected));
    assert.deepEqual(await readFile(join(dir,"palette.gpl")), expected);
  }
});

test("old jobs can resume without a palette snapshot", async t => {
  const f = await fixture(t);
  const failed = await f.call(f.local, { renderFrames() { throw new Error("DECODE_FAILED"); } });
  const dir = join(f.cwd, failed.job);
  const recipe = JSON.parse(await readFile(join(dir, "recipe.json")));
  delete recipe.paletteSha256;
  const old = join(f.preview,"idle-animation-" + sha256(JSON.stringify(recipe)).slice(0,32));
  await mkdir(old);
  await writeFile(join(old, "recipe.json"),JSON.stringify(recipe));
  await writeFile(join(old, "game-frame.png"),f.game);
  await writeFile(join(old, "first-frame.png"),f.first);
  await writeFile(join(old, "source.mp4"),mp4);
  const resumed = await f.call({...base,action:"process",job:old}, { renderFrames(options) {
    assert.equal(options.palette,undefined);
    return f.renderFixture(options);
  }});
  assert.equal(resumed.ok,true,JSON.stringify(resumed));
});

test("a revised palette creates a new local job and repeating it reuses that job", async t => {
  const f = await fixture(t);
  const original = await f.call(f.local, noArk);
  assert.equal(original.ok, true);
  const palette = Buffer.from("GIMP Palette\n4 5 6\n");
  await writeFile(join(f.preview, "asset-video.gpl"), palette);
  const process = () => f.call(f.local, { ...noArk, renderFrames(options) {
    assert.deepEqual(options.palette, [[4,5,6]]);
    return f.renderFixture(options);
  } });
  const next = await process();
  assert.equal(next.ok, true);
  assert.notEqual(next.job, original.job);
  assert.deepEqual(await readFile(join(f.cwd, next.job, "palette.gpl")), palette);
  assert.equal((await process()).job, next.job);
  assert.equal(f.events.filter(x => x === "render").length, 2);
});

test("reject malformed palette before charging", async t=>{
  const f=await fixture(t);
  await writeFile(join(f.preview,"asset-video.gpl"),"tampered");
  assert.equal((await f.call(f.generate)).code,"IDLE_INPUT_INVALID");
  assert.deepEqual(f.events,[]);
});
test("replacement model alone cannot authorize the current frame", async t => {
  const f = await fixture(t);
  const {writeRgbaPng,readRgbaPng} = await import("../.pi/lib/mod-asset-image.ts");
  const {restoreIdleSprite} = await import("../.pi/lib/idle-reference.ts");
  const sprite = writeRgbaPng({width:1,height:1,rgba:Buffer.from([255,0,255,255])});
  const game = restoreIdleSprite(sprite,{width:1,height:1,rectWidth:64,rectHeight:64,offsetX:4,offsetY:9});
  assert.equal(readRgbaPng(game).rgba.readUInt32BE((54*64+4)*4),0xff00ffff);
  const config=join(f.mod,"Project_Depersonal/Assets/Resources/Config");
  await mkdir(join(config,"Game/RoleModel"),{recursive:true});
  await writeFile(join(config,"Game/RoleModel/Test.txt"),JSON.stringify({Data:{__type:"RoleModelData,Assembly-CSharp",value:{
    ModelName:"Test",AnimationList:[{Key:"idle",SpriteDatas:[{AnimSprite:{ReferenceType:1018,Key:"custom"}}]}]}}}));
  await writeFile(join(config,"InternalConfigure.txt"),JSON.stringify({ResourceReferenceConfigure:{value:{ResourceMap:{
    1018:[{Key:"custom",Path:"Resources/original",Ext:".png"}]}}}}));
  const params={...f.generate,firstFramePath:undefined,replacementModel:"Test"};
  const opts={readTiming:undefined,readInput:undefined,confirm:async()=>"cancelled"};
  await assert.rejects(f.call(params,opts), /INVALID_IDLE_REQUEST/);
  assert.deepEqual(f.events,[]);
  await writeFile(join(config,"../original.png"),game);
  await assert.rejects(f.call(params,opts), /INVALID_IDLE_REQUEST/);
  const { currentIdleInput } = await import("../.pi/lib/current-idle-input.ts");
  const frame = await currentIdleInput(f.mod,undefined,"Test");
  assert.equal(frame.info.scale,15);
  assert.notEqual(frame.info.chromaKey,"#FF00FF");
  assert.deepEqual(frame.game,game);
  const enlarged=readRgbaPng(frame.first);
  assert.equal(enlarged.width,960);
  assert.equal(enlarged.rgba.readUInt32BE((810*960+60)*4),0xff00ffff);
});

test("existing tight investigator keeps pixel colors on a bottom aligned game canvas and opaque video key", async () => {
  const { prepareCurrentFrame } = await import("../.pi/lib/current-idle-input.ts");
  const { writeRgbaPng, readRgbaPng } = await import("../.pi/lib/mod-asset-image.ts");
  const game = writeRgbaPng({width:19,height:56,rgba:Buffer.alloc(19*56*4,255)});
  const out = prepareCurrentFrame(game, "Model_Custom_005");
  const frame = readRgbaPng(out.game), high = readRgbaPng(out.first);
  assert.deepEqual([frame.width,frame.height,high.width,high.height],[128,96,2304,1728]);
  assert.equal(frame.rgba.filter((v,i)=>i%4===3 && v===255).length,19*56);
  assert.equal(frame.rgba.readUInt32BE((95*128+54)*4),0xffffffff);
  assert.equal(high.rgba.readUInt32BE(0),parseInt(out.info.chromaKey.slice(1)+"ff",16));
  assert.equal(high.rgba.readUInt32BE((1727*2304+54*18)*4),0xffffffff);
  const narrow = prepareCurrentFrame(game, "Other");
  assert.deepEqual([narrow.info.gameWidth, narrow.info.gameHeight], [23,56]);
});

test("single poses retain gold and magenta effects without changing the approved palette", {
  skip: !process.env.UNFAKE_BIN && !(process.platform === "win32" && process.arch === "x64") &&
    !(process.platform === "darwin" && process.arch === "arm64"),
}, async t => {
  const f = await fixture(t);
  const palette = await readFile(join(f.preview, "asset-video.gpl"));
  const body = 0x0c2238ff, gold = 0xeea121ff, magic = 0xf874edff;
  const rgba = Buffer.alloc(8 * 8 * 4);
  const pixel = (x, color) => rgba.writeUInt32BE(color, (3 * 8 + x) * 4);
  pixel(1, body);
  await writeFile(f.generate.firstFramePath, writeRgbaPng({ width: 8, height: 8, rgba }));
  const game = Buffer.alloc(4 * 4 * 4);
  game.writeUInt32BE(body, 4 * 4);
  await writeFile(join(f.preview, "asset-generated.png"), writeRgbaPng({ width: 4, height: 4, rgba: game }));
  pixel(3, gold);
  pixel(5, magic);
  pixel(7, 0x00ff007f);
  const raw = writeRgbaPng({ width: 8, height: 8, rgba });
  for (const type of ["shoot", "pose"]) {
    const result = await f.call({ ...f.generate, type, actionKey: type === "pose" ? "举手示意" : undefined }, {
      async readInput(...args) {
        return { ...await f.services.readInput(...args), gameWidth: 4, gameHeight: 4, scale: 2 };
      },
      readTiming: undefined, findUnfake: undefined, generateImage: async () => raw,
    });
    assert.equal(result.ok, true, result.code);
    const out = readRgbaPng(await readFile(join(f.cwd, result.framePaths[0])));
    const bottomRow = out.rgba.subarray(-4 * out.width);
    assert.deepEqual([0, 4, 8, 12].map(i => bottomRow.readUInt32BE(i)), [body, gold, magic, 0]);
    assert.deepEqual(await readFile(join(f.cwd, result.job, "palette.gpl")), palette);
  }
});

test("combat sends only centered transparent input and grounds a single quantized frame", async t => {
  const f = await fixture(t);
  const file = f.generate.firstFramePath;
  const raw = Buffer.alloc(8*8*4, Buffer.from([255,0,255,255]));
  raw.writeUInt32BE(0x112233ff, 56*4);
  const first = writeRgbaPng({width:8,height:8,rgba:raw});
  const game = writeRgbaPng({width:4,height:4,rgba:Buffer.alloc(64,255)});
  await writeFile(file,first);
  await writeFile(join(f.preview,"asset-generated.png"),game);
  for (const type of ["attack","shoot","magic","throw","brawl","death","pose"]) {
    const actionKey = type === "pose" ? "举手示意" : undefined;
    let prompt;
    const result = await f.call({...f.generate,type,actionKey,frameCount:1}, {
      async readInput(...args) { return {...await f.services.readInput(...args),sha256:sha256(first),gameSha256:sha256(game),gameWidth:4,gameHeight:4,scale:2}; },
      readTiming: undefined,
      async generateImage(route,input){
        prompt = input.prompt;
        assert.equal(input.references.length,1);
        const b=readRgbaPng(input.references[0]).rgba;
        assert.deepEqual([...b].filter(x=>x>0),[17,34,51,255]);
        assert.equal(b.readUInt32BE(36*4),0x112233ff);
        assert.ok(input.prompt.startsWith(f.generate.prompt));
        return input.references[0];
      },
      async unfake(command,bytes,plan){
        assert.equal(plan.factor,2);
        assert.deepEqual(plan.palette,[[12,34,56]]);
        const rgba=Buffer.alloc(64);rgba.writeUInt32BE(0x0c2238ff,20);
        return writeRgbaPng({width:4,height:4,rgba});
      }
    });
    assert.equal(result.ok,true,result.code);
    assert.equal(result.framePaths.length,1);
    if (type === "pose") {
      assert.equal(result.timing.actionKey, actionKey);
      assert.ok(prompt.startsWith(f.generate.prompt + "\n\n基于图1"));
      assert.ok((await readFile(join(f.cwd, result.pagePath), "utf8")).includes(actionKey));
    }
    const out=readRgbaPng(await readFile(join(f.cwd,result.framePaths[0])));
    assert.equal(out.rgba.readUInt32BE(52),0x0c2238ff);
    assert.match(await readFile(join(f.cwd,result.pagePath),"utf8"),/data:image/);
  }
  assert.ok(!f.events.includes("preflight-decode"));
});

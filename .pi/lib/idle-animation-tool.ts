import { animationMethods, isSinglePose, usesLastFrame } from "./movement-defaults.ts";
import { combatPose } from "./combat-pose.ts";
import { AssetGenerationError } from "./asset-generation-error.ts";
import type { VideoAnimationType } from "./idle-animation-job.ts";
import { pngInfo } from "./mod-asset-image.ts";
import { parseStartingPalette } from "./starting-palette.ts";
import { link, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import type { ArkConfig } from "./ark.ts";
import {
  arkVideoEndpoint, ArkVideoError, downloadIdleVideo, getIdleVideo, idleVideoOptions, isIdleMp4, isIdleVideoTaskId,
  submitIdleVideo,
} from "./ark-video.ts";
import { cleanDiagnostics, type ArkDiagnostics } from "./ark-diagnostics.ts";
import { MAX_DOWNLOAD_BYTES } from "./download-body.ts";
import { animationPreviewFile, findIdleVideoDecoder, renderIdleAnimationFrames, validateIdleAnimationFramePlan } from "./idle-animation-frames.ts";
import { readIdleAnimationInput, readIdleAnimationTiming } from "./idle-animation-input.ts";
import {
  animationJobName, type AnimationType, boundedFile, checksum, ensurePreview, IdleAnimationError, jobPattern, jsonBytes, pathEntry, portablePath,
  publishJobFile, readJobJson, resolveIdlePath,
} from "./idle-animation-job.ts";
import { idleAnimationPage } from "./idle-animation-page.ts";
import { extraAnimationPrompt } from "./extra-animation-prompt.ts";
import { renderExtraAnimationFrames } from "./extra-animation-frames.ts";
import { readExtraAnimationTiming } from "./extra-animation-target.ts";
import { boundProjectParent, projectParent } from "./native-project.ts";
import { findUnfake } from "./static-asset-unfake.ts";

const maxPngBytes = 16 * 1024 * 1024;
const maxPreviewBytes = 96 * 1024 * 1024;
const activeJobs = new Set<string>();

export type IdleAnimationParams = {
  action: "generate" | "check" | "process";
  type: AnimationType | "background";
  file?: string;
  segment?: number;
  size?: string;
  chromaKey?: "#FF00FF" | "#00FF00";
  actionKey?: string;
  modDir: string;
  firstFramePath?: string;
  videoPath?: string;
  prompt?: string;
  replacementModel?: string;
  frameCount?: number;
  frameDuration?: number;
  job?: string;
};

type Timing = Awaited<ReturnType<typeof readIdleAnimationTiming>>;
type Input = Omit<Awaited<ReturnType<typeof readIdleAnimationInput>>, "firstFramePath" | "gameFramePath">;
type CharacterVideo = Input & {
  paletteSha256?: string;
  stableCycle?: true;
  type?: VideoAnimationType; // Pre-movement jobs have no type and always represent idle.
  firstFramePath: string; gameFramePath: string;
};
type ExtraVideo = {
  type: "loop" | "once" | "background";
  extra: { file: string; segment: number };
  gameWidth: number; gameHeight: number;
  chromaKey?: "#FF00FF" | "#00FF00";
};
type VideoInput = (CharacterVideo | ExtraVideo) & { version: 1; timing: Timing };
type Recipe = VideoInput & ({ mode: "ark"; prompt: string; attempt?: number } | { mode: "local"; sourceSha256: string });
type StartingImages = { first: Buffer; game: Buffer; palette: Buffer };
type Manifest = {
  type?: VideoAnimationType | "background";
  version: 1; width: number; height: number; source: unknown; qa: unknown; sampledFrames: number[]; tailFrame: number;
  timing: Timing; sourceSha256: string; frameFiles: string[];
};
type Trace = ArkDiagnostics & { job: string; taskId?: string; videoPath?: string };
export type IdleAnimationResult = Trace & ({ ok: false; code: string } | {
  ok: true; pagePath: string; apngPath?: string; framePaths: string[]; manifestPath: string; timing: Timing;
});

type Services = {
  getConfig: () => Promise<ArkConfig>;
  generateImage?: typeof import("./ark-image.ts").requestArkImage;
  unfake?: typeof import("./static-asset-unfake.ts").runUnfake;
  confirm: (config: ArkConfig) => Promise<"confirmed" | "cancelled" | "unconfirmed">;
  getStreamingAssets: () => string | undefined;
  readInput?: typeof readIdleAnimationInput;
  readTiming?: typeof readIdleAnimationTiming;
  findDecoder?: typeof findIdleVideoDecoder;
  findUnfake?: typeof findUnfake;
  renderFrames?: typeof renderIdleAnimationFrames;
  renderExtraFrames?: typeof renderExtraAnimationFrames;
  page?: typeof idleAnimationPage;
  fetch?: typeof fetch;
  pollMs?: number;
  pollTimeoutMs?: number;
};
type Job = { cwd: string; mod: string; path: string; trace: Trace };

function validateParams(params: IdleAnimationParams): ExtraVideo | undefined {
  if ("duration" in params) throw new Error("INVALID_IDLE_REQUEST: Use frameDuration in seconds per frame.");
  const { action, type, job, firstFramePath, videoPath, prompt, replacementModel, frameCount, frameDuration } = params;
  const { file, segment, size, chromaKey, actionKey } = params;
  if (!animationMethods.includes(type) || !["generate", "check", "process"].includes(action)) {
    throw new Error("INVALID_IDLE_REQUEST: Select a video type and an action of generate, check, or process.");
  }
  if (job !== undefined || action === "check") {
    const inputs = [firstFramePath, videoPath, prompt, replacementModel, actionKey, frameCount, frameDuration, file, segment, size, chromaKey];
    if (!job || action === "generate" || isSinglePose(type) || inputs.some(v => v !== undefined))
      throw new Error("INVALID_IDLE_REQUEST: Use the returned job with check or process without generation inputs.");
    return;
  }
  const invalidSource = action === "generate" ? videoPath !== undefined || !prompt?.trim() || prompt.length > 12_000 :
    !videoPath || prompt !== undefined;
  if (!isSinglePose(type) && frameCount !== undefined && (!Number.isInteger(frameCount) || frameCount < 2 || frameCount > 256))
    throw new Error("INVALID_IDLE_REQUEST: frameCount must be an integer from 2 to 256.");
  if (file !== undefined || type === "background" || segment !== undefined || size || chromaKey) {
    if (invalidSource || !file || !segment || !size || !/^\d+x\d+$/.test(size) || firstFramePath || replacementModel || actionKey ||
        (type !== "loop" && type !== "once" && type !== "background") || (chromaKey && type === "background"))
      throw new Error("INVALID_IDLE_REQUEST: For ExtraAnim, supply file, segment, size, type and either a prompt for generate or videoPath for process.");
    const [gameWidth, gameHeight] = size.split("x").map(Number);
    return { type, extra: { file, segment }, gameWidth, gameHeight,
      chromaKey: type === "background" ? undefined : chromaKey ?? "#FF00FF" };
  }
  if ((type === "once" || type === "loop" || type === "pose") && !actionKey?.trim())
    throw new Error("INVALID_IDLE_REQUEST: Supply the exact actionKey for once, loop or pose.");
  if (isSinglePose(type)) {
    if (action !== "generate" || !firstFramePath || invalidSource || (frameCount !== undefined && frameCount !== 1))
      throw new Error("INVALID_IDLE_REQUEST: Single poses require generate, firstFramePath, a prompt and one frame.");
  } else if (!firstFramePath || invalidSource) {
    throw new Error("INVALID_IDLE_REQUEST: Supply firstFramePath with a prompt for generate or with videoPath for local process.");
  }
}

async function approvedInput(workspace: string, mod: string, firstPath: string, services: Services, signal?: AbortSignal) {
  const info = await (services.readInput ?? readIdleAnimationInput)(workspace, mod, firstPath);
  const first = await boundedFile(mod, info.firstFramePath, maxPngBytes, signal);
  const game = await boundedFile(mod, info.gameFramePath, maxPngBytes, signal);
  if (!first || !game) throw new IdleAnimationError("IDLE_INPUT_CHANGED");
  const palette = await boundedFile(mod, info.firstFramePath.replace(/\.png$/i, ".gpl"), 16384, signal);
  if (!palette) throw new IdleAnimationError("IDLE_INPUT_INVALID");
  try { parseStartingPalette(palette); }
  catch { throw new IdleAnimationError("IDLE_INPUT_INVALID"); }
  // Identify this submission by the bytes we actually snapshot.
  return { first, game, palette, info: {
    ...info, sha256: checksum(first), gameSha256: checksum(game), paletteSha256: checksum(palette),
    firstFramePath: portablePath(workspace, info.firstFramePath), gameFramePath: portablePath(workspace, info.gameFramePath),
  } };
}

function videoPrompt(prompt: string, chromaKey: string, type: AnimationType) {
  if (type !== "idle") {
    const motion = type === "once" ? "Start from the supplied first frame. Perform the requested action once over four seconds. Show the complete motion and hold the final pose briefly. Do not repeat the action. "
      : type === "loop" ? "Start from the supplied first frame. Complete one cycle of the requested motion in place over four seconds and return to the exact starting pose. "
      : `Start from the supplied first frame. ${type === "move" ? "Move" : type === "walk" ? "Walk" : "Run"} in place immediately and maintain a steady pace through the end. ` +
        (type === "move" ? "Repeat the described motion continuously without changing position or returning to idle. " : "Repeat the gait without pausing or returning to a standing pose. ");
    return `${prompt}\n\n${motion}` +
      `Face screen right throughout. Keep the camera, framing, character proportions, pixel scale, and costume fixed. ` +
      `Keep the entire background flat and uniformly ${chromaKey}. Preserve empty margins and sharp pixel edges. No scenery, shadows, effects, text, or additional objects.`;
  }
  return `${prompt}\n\nComplete one idle cycle over four seconds and return to the exact starting pose. ` +
    "Face screen right throughout. Keep the camera, framing, character proportions, pixel scale, and costume fixed. " +
    `Keep the entire background flat and uniformly ${chromaKey}. ` +
    "Preserve the empty margins, sharp pixel edges, and any planted points. Keep the scene free from scenery, shadows, effects, text, and additional objects.";
}

function nameFor(recipe: Recipe) {
  return animationJobName(recipe.type ?? "idle", recipe);
}

async function moveDirectory(job: Job, stage: string, destination: string) {
  try {
    await rename(stage, destination);
  } catch (error) {
    if (!["EEXIST", "ENOTEMPTY", "EPERM", "EACCES"].includes((error as NodeJS.ErrnoException).code ?? "") ||
        !await pathEntry(job.mod, destination, "directory")) throw error;
  }
}

async function prepareJob(job: Job, recipe: Recipe, images?: StartingImages, raw?: Buffer) {
  const stage = await mkdtemp(join(dirname(job.path), ".idle-stage-"));
  try {
    if (images) {
      await writeFile(join(stage, "first-frame.png"), images.first, { flush: true });
      await writeFile(join(stage, "game-frame.png"), images.game, { flush: true });
      await writeFile(join(stage, "palette.gpl"), images.palette, { flush: true });
    }
    if (raw) await writeFile(join(stage, "source.mp4"), raw, { flush: true });
    await writeFile(join(stage, "recipe.json"), jsonBytes(recipe), { flush: true });
    await moveDirectory(job, stage, job.path);
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

async function readRecipe(job: Job) {
  const recipe = await readJobJson(job.mod, join(job.path, "recipe.json")) as Recipe | undefined;
  if (!recipe || recipe.version !== 1 || !["ark", "local"].includes(recipe.mode) || nameFor(recipe) !== basename(job.path)) {
    throw new IdleAnimationError("IDLE_JOB_INVALID");
  }
  return recipe;
}

async function readResult(job: Job, recipe: Recipe): Promise<IdleAnimationResult | undefined> {
  const dir = join(job.path, "result");
  const manifest = join(dir, "manifest.json");
  const data = await readJobJson(job.mod, manifest) as Manifest | undefined;
  if (!data) return;
  const { frameFiles } = data;
  const apng = join(dir, animationPreviewFile);
  const digits = Math.max(2, String(recipe.timing.durationsMs.length).length);
  if (data.version !== 1 || (data.type === undefined ? "idle" : data.type) !== (recipe.type ?? "idle") ||
      JSON.stringify(data.timing) !== JSON.stringify(recipe.timing) ||
      !Array.isArray(frameFiles) || frameFiles.length !== recipe.timing.durationsMs.length ||
      !frameFiles.every((file, i) => file === `frame-${String(i + 1).padStart(digits, "0")}.png`) ||
      !(await Promise.all(frameFiles.map(file => pathEntry(job.mod, join(dir, file), "file")))).every(Boolean)) {
    throw new IdleAnimationError("IDLE_JOB_INVALID");
  }
  if (!await pathEntry(job.mod, apng, "file")) {
    // Older character jobs only have idle.apng. Keep existing links working.
    const legacy = join(dir, "idle.apng");
    if (!await pathEntry(job.mod, legacy, "file")) throw new IdleAnimationError("IDLE_JOB_INVALID");
    await link(legacy, apng);
  }
  const page = join(dirname(job.path), basename(job.path) + ".modpage.html");
  if (!await pathEntry(job.mod, page, "file")) {
    const document = await boundedFile(job.mod, join(dir, "preview.html"), maxPreviewBytes);
    if (!document) throw new IdleAnimationError("IDLE_JOB_INVALID");
    await publishJobFile(job.mod, page, document);
  }
  return {
    ...job.trace, ok: true, pagePath: portablePath(job.cwd, page), apngPath: portablePath(job.cwd, apng),
    manifestPath: portablePath(job.cwd, manifest), framePaths: frameFiles.map(file => portablePath(job.cwd, join(dir, file))),
    timing: recipe.timing,
  };
}

async function preflight(services: Services, signal?: AbortSignal) {
  const decoder = await (services.findDecoder ?? findIdleVideoDecoder)(signal);
  const unfake = await (services.findUnfake ?? findUnfake)();
  signal?.throwIfAborted();
  return { decoder, unfake };
}

async function readSnapshot(job: Job, name: string, signal?: AbortSignal) {
  const bytes = await boundedFile(job.mod, join(job.path, name), name === "palette.gpl" ? 16384 : maxPngBytes, signal);
  if (!bytes) throw new IdleAnimationError("IDLE_JOB_INVALID");
  return bytes;
}

async function snapshotPalette(job: Job, signal?: AbortSignal) {
  const bytes = await readSnapshot(job, "palette.gpl", signal);
  try { return parseStartingPalette(bytes); }
  catch { throw new IdleAnimationError("IDLE_JOB_INVALID"); }
}

async function renderJob(job: Job, recipe: Recipe, raw: Buffer, tools: Awaited<ReturnType<typeof preflight>>, services: Services, signal?: AbortSignal) {
  const stage = await mkdtemp(join(job.path, ".result-"));
  try {
    const options = {
      ...tools, videoPath: join(job.path, "source.mp4"), outputDir: stage, signal,
      frameDurationsMs: recipe.timing.durationsMs, loop: recipe.timing.loop,
      gameWidth: recipe.gameWidth, gameHeight: recipe.gameHeight,
    };
    let result;
    if ("extra" in recipe) {
      result = await (services.renderExtraFrames ?? renderExtraAnimationFrames)({ ...options, chromaKey: recipe.chromaKey });
    } else {
      const gamePreview = await readSnapshot(job, "game-frame.png", signal);
      const size = pngInfo(gamePreview);
      if (size.width !== recipe.gameWidth || size.height !== recipe.gameHeight) throw new IdleAnimationError("IDLE_JOB_INVALID");
      result = await (services.renderFrames ?? renderIdleAnimationFrames)({
        ...options, type: recipe.stableCycle || recipe.type === "once" || recipe.type === "loop" ? recipe.type : undefined,
        scale: recipe.scale, chromaKey: recipe.chromaKey, gamePreview,
        palette: recipe.paletteSha256 ? await snapshotPalette(job, signal) : undefined,
      });
    }
    const { width, height, source, qa, sampledFrames, tailFrame } = result;
    const page = (services.page ?? idleAnimationPage)({
      type: recipe.type, src: basename(job.path) + "/result/" + animationPreviewFile, width, height,
      frameDurationsMs: recipe.timing.durationsMs,
      actionKey: recipe.timing.actionKey, replacementModel: recipe.timing.model, loop: recipe.timing.loop,
      ...("extra" in recipe && { extra: recipe.extra }),
    });
    if (page.length > maxPreviewBytes) throw new IdleAnimationError("IDLE_FILE_TOO_LARGE");
    await writeFile(join(stage, "preview.html"), page, { signal });
    await writeFile(join(stage, "manifest.json"), jsonBytes({
      version: 1, type: recipe.type ?? "idle", width, height, source, qa, sampledFrames, tailFrame, timing: recipe.timing,
      sourceSha256: checksum(raw), frameFiles: result.framePaths.map(file => basename(file)),
    } satisfies Manifest), { signal });
    signal?.throwIfAborted();
    await moveDirectory(job, stage, join(job.path, "result"));
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
  const saved = await readResult(job, recipe);
  if (!saved) throw new IdleAnimationError("IDLE_PROCESS_FAILED");
  return saved;
}

function textVideoRatio(width: number, height: number) {
  const ratios = ["1:1", "4:3", "3:4", "16:9", "9:16", "21:9"];
  const distance = (ratio: string) => {
    const [w, h] = ratio.split(":").map(Number);
    return Math.abs(Math.log(width * h / (height * w)));
  };
  return ratios.reduce((best, ratio) => distance(ratio) < distance(best) ? ratio : best);
}

async function startArkJob(job: Job, recipe: Recipe & { mode: "ark" }, config: ArkConfig, services: Services, signal?: AbortSignal) {
  const source = "extra" in recipe ? { ratio: textVideoRatio(recipe.gameWidth, recipe.gameHeight) } :
    await readSnapshot(job, "first-frame.png", signal);
  if (Buffer.isBuffer(source)) pngInfo(source);
  const claim = join(job.path, "request.json");
  signal?.throwIfAborted();
  if (!await publishJobFile(job.mod, claim, jsonBytes({
    version: 1, endpoint: arkVideoEndpoint(config), region: config.region, billing: config.billing,
    model: config.models.video, ...idleVideoOptions(), prompt: recipe.prompt,
    ...(Buffer.isBuffer(source) ? {
      firstFrame: "first-frame.png", ...(usesLastFrame(recipe.type) ? { lastFrame: "first-frame.png" } : {}),
      sha256: checksum(source),
    } : source),
  }))) return;

  try {
    const id = await submitIdleVideo(config, recipe.prompt, source, services.fetch ?? fetch, signal, "extra" in recipe ? undefined : recipe.type);
    job.trace.taskId = id;
    // Persist the paid task ID even if the session cancelled while the response was in flight.
    await publishJobFile(job.mod, join(job.path, "task.json"), jsonBytes({ id }));
  } catch (error) {
    if (error instanceof ArkVideoError && (error.code === "ARK_VIDEO_SUBMIT_REJECTED" ||
        (error.code === "ARK_VIDEO_SUBMIT_UNCERTAIN" && error.diagnostics.httpStatus))) {
      await publishJobFile(job.mod, join(job.path, "terminal.json"), jsonBytes({ code: error.code, ...error.diagnostics }));
    }
    throw error;
  }
}

async function retrieveArkVideo(job: Job, services: Services, wait: boolean, signal?: AbortSignal, configured?: ArkConfig) {
  const id = job.trace.taskId;
  const claim = await readJobJson(job.mod, join(job.path, "request.json"));
  if (!id || !claim) throw new IdleAnimationError(claim ? "ARK_VIDEO_SUBMIT_UNCERTAIN" : "IDLE_JOB_NOT_SUBMITTED");
  const config = configured ?? await services.getConfig();
  if (claim.endpoint !== arkVideoEndpoint(config) || claim.billing !== config.billing || claim.region !== config.region) {
    throw new IdleAnimationError("ARK_VIDEO_ROUTE_MISMATCH");
  }
  const deadline = AbortSignal.timeout(services.pollTimeoutMs ?? 12 * 60_000);
  const polling = signal ? AbortSignal.any([signal, deadline]) : deadline;
  const fetcher = services.fetch ?? fetch;
  try {
    do {
      const task = await getIdleVideo(config, id, fetcher, polling).catch(error => {
        if (!wait || !(error instanceof ArkVideoError) || error.code !== "ARK_VIDEO_LOOKUP_UNAVAILABLE") throw error;
        return;
      });
      if (task?.status === "succeeded") return await downloadIdleVideo(task.videoUrl, fetcher, signal);
      if (task && (task.status === "failed" || task.status === "cancelled" || task.status === "expired")) {
        await publishJobFile(job.mod, join(job.path, "terminal.json"), jsonBytes({
          code: "ARK_VIDEO_TASK_FAILED", status: task.status, ...task.diagnostics,
        }));
        throw new ArkVideoError("ARK_VIDEO_TASK_FAILED", task.diagnostics);
      }
      if (wait) await delay(services.pollMs ?? 8_000, undefined, { signal: polling });
    } while (wait);
  } catch (error) {
    signal?.throwIfAborted();
    if (!deadline.aborted) throw error;
  }
  throw new IdleAnimationError("ARK_VIDEO_PENDING");
}

export async function runIdleAnimationTool(cwd: string, entries: readonly unknown[], params: IdleAnimationParams, services: Services, signal?: AbortSignal): Promise<IdleAnimationResult> {
  const effect = validateParams(params);
  const mod = await boundProjectParent(cwd, await projectParent(cwd, params.modDir), entries);
  const workspace = resolve(mod, "../..");
  const preview = join(mod, ".preview");
  const trace = { job: params.job ?? "" } as Trace;
  const failure = (code: string): IdleAnimationResult => ({ ...trace, ok: false, code });
  let owned: string | undefined;
  try {
    signal?.throwIfAborted();
    let prepared: { recipe: Recipe; images?: StartingImages; raw?: Buffer } | undefined;
    let path: string;
    if (params.job) {
      path = resolveIdlePath(workspace, mod, params.job, cwd);
      if (dirname(path) !== preview || !jobPattern.test(basename(path))) throw new Error("INVALID_IDLE_JOB: Use the exact job path returned by generate_2d_animation.");
      if (!await pathEntry(mod, path, "directory")) throw new IdleAnimationError("IDLE_JOB_MISSING");
    } else {
      const { type } = params;
      let input: VideoInput;
      let images: StartingImages | undefined;
      if (effect) {
        const timing = await readExtraAnimationTiming(mod, { ...params, ...effect.extra, type: effect.type });
        validateIdleAnimationFramePlan({ ...effect, scale: 1, frameDurationsMs: timing.durationsMs });
        input = { version: 1, ...effect, timing };
      } else {
        if (type === "background") throw new IdleAnimationError("IDLE_INPUT_INVALID");
        const approved = await approvedInput(workspace, mod,
          resolveIdlePath(workspace, mod, params.firstFramePath!, cwd), services, signal);
        const { info } = approved;
        images = approved;
        const timing = await (services.readTiming ?? readIdleAnimationTiming)(mod,
          params.replacementModel ? services.getStreamingAssets() : undefined, { ...params, type });
        if (isSinglePose(type)) {
          const command = await (services.findUnfake ?? findUnfake)();
          const config = await services.getConfig();
          const consent = await services.confirm(config);
          if (consent !== "confirmed") return failure(consent === "cancelled" ? "ARK_VIDEO_DECLINED" : "ARK_VIDEO_NOT_CONFIRMED");
          return await combatPose(workspace, mod, type, params.prompt!, timing, approved,
            command, config, trace, services.generateImage, services.unfake, signal);
        }
        validateIdleAnimationFramePlan({ ...info, frameDurationsMs: timing.durationsMs });
        const movement = type === "move" || type === "walk" || type === "run";
        input = { ...info, version: 1, type, timing, ...(movement ? { stableCycle: true as const } : {}) };
      }
      let recipe: Recipe;
      let raw: Buffer | undefined;
      if (params.action === "generate") {
        const prompt = "extra" in input ? extraAnimationPrompt(params.prompt!, input.type, input.chromaKey, input.timing.loop) :
          videoPrompt(params.prompt!, input.chromaKey, input.type ?? "idle");
        recipe = { ...input, mode: "ark", prompt };
      } else {
        const videoPath = resolveIdlePath(workspace, mod, params.videoPath!, cwd);
        if (extname(videoPath).toLowerCase() !== ".mp4") throw new Error("INVALID_IDLE_SOURCE: Supply an MP4 within the bound mod.");
        raw = await boundedFile(mod, videoPath, MAX_DOWNLOAD_BYTES, signal);
        if (!raw || !isIdleMp4(raw)) throw new IdleAnimationError("IDLE_SOURCE_INVALID");
        recipe = { ...input, mode: "local", sourceSha256: checksum(raw) };
      }
      path = join(preview, nameFor(recipe));
      // Only a definitive rejection or failed task permits a new paid attempt.
      // Preserve old job paths and coalesce duplicate requests on the next attempt.
      if (recipe.mode === "ark") {
        for (let attempt = 2; await pathEntry(mod, path, "directory"); attempt++) {
          signal?.throwIfAborted();
          const terminal = await readJobJson(mod, join(path, "terminal.json"));
          if (terminal?.code !== "ARK_VIDEO_TASK_FAILED" && terminal?.code !== "ARK_VIDEO_SUBMIT_REJECTED") break;
          recipe = { ...recipe, attempt };
          path = join(preview, nameFor(recipe));
        }
      }
      prepared = { recipe, images, raw };
    }
    trace.job = portablePath(workspace, path);
    const job = { cwd: workspace, mod, path, trace };
    if (activeJobs.has(path)) return failure("IDLE_JOB_BUSY");
    activeJobs.add(path);
    owned = path;

    let tools: Awaited<ReturnType<typeof preflight>> | undefined;
    let config: ArkConfig | undefined;
    if (!await pathEntry(mod, path, "directory")) {
      if (!prepared) throw new IdleAnimationError("IDLE_JOB_MISSING");
      tools = await preflight(services, signal);
      if (prepared.recipe.mode === "ark") {
        config = await services.getConfig();
        const consent = await services.confirm(config);
        if (consent !== "confirmed") return failure(consent === "cancelled" ? "ARK_VIDEO_DECLINED" : "ARK_VIDEO_NOT_CONFIRMED");
      }
      signal?.throwIfAborted();
      await ensurePreview(mod);
      await prepareJob(job, prepared.recipe, prepared.images, prepared.raw);
    }

    const recipe = await readRecipe(job);
    if ((recipe.type === undefined ? "idle" : recipe.type) !== params.type) throw new IdleAnimationError("IDLE_JOB_INVALID");
    const task = await readJobJson(mod, join(path, "task.json"));
    if (task) {
      if (!isIdleVideoTaskId(task.id) || recipe.mode !== "ark") throw new IdleAnimationError("IDLE_JOB_INVALID");
      trace.taskId = task.id;
    }
    const rawPath = join(path, "source.mp4");
    if (await pathEntry(mod, rawPath, "file")) trace.videoPath = portablePath(workspace, rawPath);
    const done = await readResult(job, recipe);
    if (done) return done;

    let raw: Buffer | undefined = await boundedFile(mod, rawPath, MAX_DOWNLOAD_BYTES, signal);
    if (!raw) {
      if (recipe.mode !== "ark") throw new IdleAnimationError("IDLE_JOB_INVALID");
      const terminal = await readJobJson(mod, join(path, "terminal.json"));
      if (terminal?.code === "ARK_VIDEO_TASK_FAILED" || terminal?.code === "ARK_VIDEO_SUBMIT_REJECTED" ||
          (terminal?.code === "ARK_VIDEO_SUBMIT_UNCERTAIN" && !trace.taskId)) {
        Object.assign(trace, cleanDiagnostics(terminal));
        return failure(terminal.code);
      }
      const claim = await pathEntry(mod, join(path, "request.json"), "file");
      if (params.action === "process") return failure(trace.taskId ? "ARK_VIDEO_PENDING" : claim ? "ARK_VIDEO_SUBMIT_UNCERTAIN" : "IDLE_JOB_NOT_SUBMITTED");
      if (params.action === "generate" && !claim) {
        if (!config) {
          tools ??= await preflight(services, signal);
          config = await services.getConfig();
          const consent = await services.confirm(config);
          if (consent !== "confirmed") return failure(consent === "cancelled" ? "ARK_VIDEO_DECLINED" : "ARK_VIDEO_NOT_CONFIRMED");
        }
        await startArkJob(job, recipe, config, services, signal);
      }
      raw = await retrieveArkVideo(job, services, params.action === "generate", signal, config);
      if (!await publishJobFile(mod, rawPath, raw)) {
        const saved = await boundedFile(mod, rawPath, MAX_DOWNLOAD_BYTES, signal);
        if (!saved || !saved.equals(raw)) throw new IdleAnimationError("IDLE_JOB_INVALID");
      }
      trace.videoPath = portablePath(workspace, rawPath);
    }
    if (!isIdleMp4(raw)) throw new IdleAnimationError("IDLE_SOURCE_INVALID");
    return await renderJob(job, recipe, raw, tools ?? await preflight(services, signal), services, signal);
  } catch (error) {
    if (error instanceof ArkVideoError || error instanceof AssetGenerationError) {
      Object.assign(trace, error.diagnostics);
      return failure(error.code);
    }
    if (signal?.aborted) return failure("IDLE_CANCELLED");
    if (error instanceof IdleAnimationError) return failure(error.code);
    const message = error instanceof Error ? error.message : "";
    if (/^INVALID_IDLE_(?:PATH|JOB|SOURCE):/.test(message)) throw error;
    const code = /^([A-Z][A-Z_]+)(?::|$)/.exec(message)?.[1];
    if (code) return failure(code);
    return failure("IDLE_PROCESS_FAILED");
  } finally {
    if (owned) activeJobs.delete(owned);
  }
}

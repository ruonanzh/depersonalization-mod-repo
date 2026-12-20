import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { basename, dirname, join, normalize, resolve } from "node:path";
import { buildInConfigs, tableFiles } from "../../tools/shipped-configs.ts";
import { parseCompatibleEs3 } from "./es3.ts";
import { pngInfo, readRgbaPng } from "./mod-asset-image.ts";
import { configDir, PROJECT_NAME } from "./native-project.ts";
import { roleModelData } from "./role-model.ts";
import { object } from "./room-design.ts";
import type { AnimationType } from "./idle-animation-job.ts";
import { animationDefaults, isCombatAction } from "./movement-defaults.ts";

const videoName = /^asset-video-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.png$/i;
const keyColors = new Set(["#FF00FF", "#00FF00", "#00FFFF", "#0000FF", "#FFFF00", "#FF0000"]);
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

export function idleFrameMetadata(
  game: { file: string; bytes: Buffer },
  hires: { file: string; bytes: Buffer },
  chromaKey: string,
  palette?: Buffer,
) {
  return {
    file: hires.file.replace(/\.png$/, ".json"),
    bytes: Buffer.from(
      JSON.stringify({
        version: 1,
        gameFile: basename(game.file),
        chromaKey,
        sha256: hash(hires.bytes),
        gameSha256: hash(game.bytes),
        ...(palette && { paletteSha256: hash(palette) }),
      }),
    ),
  };
}

async function inside(path: string, dir: string, limit = 16 * 1024 * 1024) {
  const actual = await realpath(path);
  const entry = await lstat(path);
  if (entry.size > limit || dirname(actual) !== dir || !entry.isFile())
    throw new Error("IDLE_INPUT_INVALID: Select a firstFramePath in the bound mod preview.");
  return actual;
}

const missing = (error: unknown) => (error as NodeJS.ErrnoException)?.code === "ENOENT";

export async function readIdleAnimationInput(cwd: string, modRoot: string, firstFramePath: string) {
  const dir = join(await realpath(modRoot), ".preview");
  const supplied = normalize(
    resolve(firstFramePath.replaceAll("\\", "/").startsWith(".preview/") ? modRoot : cwd, firstFramePath),
  );
  const match = videoName.exec(basename(supplied));
  if (!match || (await realpath(dirname(supplied))) !== dir)
    throw new Error("IDLE_INPUT_INVALID: Use the idle frame tool's firstFramePath.");
  const file = await inside(supplied, dir);
  const high = await readFile(file);
  const info = pngInfo(high);
  const id = match[1];
  const names = ["expanded", "grounded", "generated"].map((type) => "asset-" + type + "-" + id + ".png");
  const metaFile = file.replace(/\.png$/, ".json");
  const metadata = await inside(metaFile, dir, 4096)
    .then(async (path) => {
      const value = object(JSON.parse(await readFile(path, "utf8")));
      if (!value) throw new Error("IDLE_INPUT_INVALID: Invalid idle frame metadata.");
      return value;
    })
    .catch((error) => {
      if (!missing(error)) throw error;
      return undefined;
    });
  const sha256 = hash(high);
  let gameFramePath: string | undefined;
  let chromaKey: string;
  if (metadata !== undefined) {
    if (
      metadata.version !== 1 ||
      !names.includes(String(metadata.gameFile)) ||
      metadata.sha256 !== sha256 ||
      !keyColors.has(String(metadata.chromaKey))
    )
      throw new Error("IDLE_INPUT_INVALID: The idle frame metadata does not match the reference.");
    gameFramePath = await inside(join(dir, String(metadata.gameFile)), dir);
    chromaKey = String(metadata.chromaKey);
  } else {
    // Before the sidecar, idleFrame used the same UUID for the three possible game-frame names.
    for (const name of names) {
      try {
        gameFramePath = await inside(join(dir, name), dir);
        break;
      } catch (error) {
        if (!missing(error)) throw error;
      }
    }
    const frame = readRgbaPng(high);
    if (!frame) throw new Error("IDLE_INPUT_INVALID: Invalid legacy video reference.");
    const votes = new Map<string, number>();
    // Count border pixels so a foot or antenna touching a corner doesn't select the key.
    for (let y = 0; y < frame.height; y++) {
      for (let x = 0; x < frame.width; x += y === 0 || y === frame.height - 1 ? 1 : Math.max(1, frame.width - 1)) {
        const i = (y * frame.width + x) * 4,
          color = "#" + frame.rgba.toString("hex", i, i + 3).toUpperCase();
        if (frame.rgba[i + 3] === 255 && keyColors.has(color)) votes.set(color, (votes.get(color) ?? 0) + 1);
      }
    }
    const ranked = [...votes].sort((a, b) => b[1] - a[1]);
    if (!ranked.length || ranked[0][1] === ranked[1]?.[1])
      throw new Error("IDLE_INPUT_INVALID: Could not verify the original video background color.");
    chromaKey = ranked[0][0];
  }
  if (!gameFramePath) throw new Error("IDLE_INPUT_INVALID: The companion game frame is missing.");
  const game = await readFile(gameFramePath);
  const gameSha256 = hash(game),
    size = pngInfo(game);
  if (metadata && metadata.gameSha256 !== gameSha256)
    throw new Error("IDLE_INPUT_INVALID: Invalid companion game frame.");
  const scale = info.width / size.width;
  if (!Number.isInteger(scale) || scale < 1 || scale !== info.height / size.height)
    throw new Error("IDLE_INPUT_INVALID: The reference and game canvases must have a common integer scale.");
  return {
    firstFramePath: file,
    gameFramePath,
    gameWidth: size.width,
    gameHeight: size.height,
    scale,
    chromaKey,
    sha256,
    gameSha256,
    ...(typeof metadata?.paletteSha256 === "string" ? { paletteSha256: metadata.paletteSha256 } : {}),
  };
}

type TimingOptions = { type?: AnimationType; replacementModel?: string; frameCount?: number; frameDuration?: number };

export async function readIdleAnimationTiming(
  modRoot: string,
  streamingAssets: string | undefined,
  options: TimingOptions,
) {
  const type = options.type ?? "idle";
  const current = options.replacementModel === undefined ? undefined :
    await currentIdle(modRoot, streamingAssets, options.replacementModel, type);
  const animSpeed = current?.animSpeed ?? 1;
  const anim = current?.anim;
  const defaults = animationDefaults(type);
  const frameCount = options.frameCount ?? defaults.frameCount;
  const combat = isCombatAction(type);
  const sprites = anim?.SpriteDatas;
  const prior = combat && Array.isArray(sprites) && sprites.length === 1 ? object(sprites[0]) : undefined;
  const count = prior?.ShowCount;
  const originalDuration = typeof count === "number" && count > 0 ? count / (10 * Math.abs(animSpeed)) : undefined;
  const frameDuration = options.frameDuration ?? originalDuration ?? defaults.frameDuration;
  const ms = frameDuration * 1000;
  if (!Number.isInteger(frameCount) || (combat ? frameCount !== 1 : frameCount < 2 || frameCount > 256) ||
      !Number.isFinite(frameDuration) || ms < 1 || ms > 65535)
    throw new Error("IDLE_TIMING_INVALID: Supply one frame for combat or 2 to 256 frames for idle, move, walk, or run, and 0.001 to 65.535 seconds per frame.");
  const durationsMs = Array<number>(frameCount).fill(ms);
  // PlaySpriteAnimation advances one ShowCount per 100 ms at unit speed.
  const showCounts = Array<number>(frameCount).fill(ms * Math.abs(animSpeed) / 100);
  const loop = combat ? (typeof prior !== "undefined" && typeof anim?.IsLoop === "boolean" ? anim.IsLoop : type === "death")
    : anim?.IsLoop !== false;
  return { durationsMs, showCounts, loop, animSpeed,
    ...(options.replacementModel ? { model: options.replacementModel } : {}) };
}

export async function currentIdle(modRoot: string, streamingAssets: string | undefined, modelName: string, type: AnimationType = "idle") {
  const roots = [
    join(modRoot, PROJECT_NAME, configDir),
    ...(streamingAssets ? buildInConfigs(streamingAssets) : []),
  ];
  for (const root of roots) {
    for (const file of tableFiles(join(root, "Game", "RoleModel")).sort(
      (a, b) =>
        Number(basename(b, ".txt") === modelName) -
        Number(basename(a, ".txt") === modelName),
    )) {
      const model = roleModelData(parseCompatibleEs3(await readFile(file, "utf8"))?.Data);
      if (model?.ModelName !== modelName) continue;
      // A confirmed new first frame can supply the first idle of a walk-only model.
      // Reuse still requires a real sprite in currentIdleInput.
      const list = model.AnimationList ?? [];
      const anim = Array.isArray(list) &&
        (object(list.find((row) => object(row)?.Key === type)) ?? {} as Record<string, unknown>);
      const animSpeed = model.AnimSpeed ?? 1;
      if (!anim || typeof animSpeed !== "number" || !Number.isFinite(animSpeed) || !animSpeed)
        throw new Error("IDLE_TIMING_INVALID: Cannot read this model's animation and playback speed.");
      return { animSpeed, anim, root };
    }
  }
  throw new Error("IDLE_MODEL_MISSING: Cannot find the requested RoleModel in the project or the game.");
}

import { createHash } from "node:crypto";
import { lstat, readFile, realpath } from "node:fs/promises";
import { basename, dirname, join, normalize, resolve } from "node:path";
import { buildInConfigs, tableFiles } from "../../tools/shipped-configs.ts";
import { parseEs3 } from "./es3.ts";
import { pngInfo, readRgbaPng } from "./mod-asset-image.ts";
import { configDir, PROJECT_NAME } from "./native-project.ts";
import { roleModelData } from "./role-model.ts";
import { object } from "./room-design.ts";

const videoName = /^asset-video-([\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})\.png$/i;
const keyColors = new Set(["#FF00FF", "#00FF00", "#00FFFF", "#0000FF", "#FFFF00", "#FF0000"]);
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");

export function idleFrameMetadata(
  game: { file: string; bytes: Buffer },
  hires: { file: string; bytes: Buffer },
  chromaKey: string,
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
  };
}

type TimingOptions = { replacementModel?: string; frameCount?: number; duration?: number };
const positive = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value) && value > 0;

export async function readIdleAnimationTiming(
  modRoot: string,
  streamingAssets: string | undefined,
  options: TimingOptions,
) {
  if (options.replacementModel === undefined) {
    const count = options.frameCount ?? 18,
      seconds = options.duration ?? 5.2;
    if (!Number.isSafeInteger(count) || count < 2 || count > 256 || !positive(seconds))
      throw new Error("IDLE_TIMING_INVALID: Supply a positive cycle duration and 2 to 256 frames.");
    const ms = (1000 * seconds) / count;
    return {
      durationsMs: Array<number>(count).fill(ms),
      showCounts: Array<number>(count).fill(ms / 100),
      loop: true,
      animSpeed: 1,
    };
  }
  if (!options.replacementModel.trim() || options.frameCount !== undefined || options.duration !== undefined)
    throw new Error("IDLE_TIMING_INVALID: A replacement uses the selected model's idle timing.");
  const roots = [
    join(modRoot, PROJECT_NAME, configDir),
    ...(streamingAssets ? buildInConfigs(streamingAssets) : []),
  ];
  for (const root of roots) {
    for (const file of tableFiles(join(root, "Game", "RoleModel")).sort(
      (a, b) =>
        Number(basename(b, ".txt") === options.replacementModel) -
        Number(basename(a, ".txt") === options.replacementModel),
    )) {
      const model = roleModelData(parseEs3(await readFile(file, "utf8"))?.Data);
      if (model?.ModelName !== options.replacementModel) continue;
      const anim =
        Array.isArray(model.AnimationList) &&
        object(model.AnimationList.find((row) => object(row)?.Key === "idle"));
      const animSpeed = model.AnimSpeed ?? 1;
      if (!anim || typeof animSpeed !== "number" || !Number.isFinite(animSpeed) || !animSpeed)
        throw new Error("IDLE_TIMING_INVALID: Cannot read this model's idle and playback speed.");
      // PlaySpriteAnimation.Play uses 0.1 seconds per ShowCount in current mode.
      let counts: unknown[] = [];
      if (anim.IsUseOldMode === true) {
        const interval = anim.IntervalTime;
        if (Array.isArray(anim.Sprites) && positive(interval)) counts = anim.Sprites.map(() => interval * 10);
      } else if (Array.isArray(anim.SpriteDatas)) {
        counts = anim.SpriteDatas.map((row) => {
          const sprite = object(row);
          return sprite ? sprite.ShowCount ?? 1 : undefined;
        });
      }
      if (!counts.length || !counts.every(positive))
        throw new Error("IDLE_TIMING_INVALID: The original idle has no usable frame holds.");
      if (animSpeed < 0) counts.reverse();
      return {
        durationsMs: counts.map((n) => (n * 100) / Math.abs(animSpeed)),
        showCounts: counts,
        loop: anim.IsLoop !== false,
        animSpeed,
        model: options.replacementModel,
      };
    }
  }
  throw new Error("IDLE_MODEL_MISSING: Cannot find the requested RoleModel in the project or the game.");
}

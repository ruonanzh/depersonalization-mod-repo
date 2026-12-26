import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { access, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { AssetGenerationError } from "./asset-generation-error.ts";
import type { StillImage } from "./still-image.ts";

const run = promisify(execFile);

export async function findUnfake() {
  const path = process.env.UNFAKE_BIN || (
    process.platform === "darwin" && process.arch === "arm64" ? "macos-arm64/unfake" :
    process.platform === "win32" && process.arch === "x64" ? "windows-x64/unfake.exe" : undefined
  );
  if (path) {
    const file = process.env.UNFAKE_BIN ? resolve(path) :
      fileURLToPath(new URL("../../vendor/unfake/" + path, import.meta.url));
    try {
      await access(file, constants.X_OK);
      if ((await stat(file)).isFile()) return file;
    } catch { /* The installation is unavailable. */ }
  }
  throw new AssetGenerationError("UNFAKE_REQUIRED",
    "The Unfake executable is unavailable. Update the workspace or set UNFAKE_BIN to a native Unfake executable.");
}

export async function runUnfake(
  command: string, input: string | Buffer,
  plan: {
    factor: number; inputFormat?: StillImage["format"]; maxOutputBytes?: number;
    palette?: readonly (readonly [number, number, number])[];
    outputPalette?: readonly (readonly [number, number, number])[];
    maxColors?: number;
  },
  signal?: AbortSignal,
) {
  return withUnfakeDirectory(signal, async dir => {
    const inputPath = typeof input === "string" ? input : join(dir, "input." + (plan.inputFormat ?? "png"));
    if (typeof input !== "string") await writeFile(inputPath, input, { signal });
    const palettePath = join(dir, "palette.txt");
    const execute = async (args: string[], name: string) => {
      const output = join(dir, name);
      await run(command, [...args, "--output", output],
        { signal, timeout: 60_000, maxBuffer: 512 * 1024, windowsHide: true });
      if (plan.maxOutputBytes !== undefined && (await stat(output)).size > plan.maxOutputBytes)
        throw new RangeError("Unfake output exceeds the image limit.");
      return output;
    };
    let source = inputPath;
    const palette = plan.palette ?? plan.outputPalette;
    if (palette) {
      const colors = palette.map(rgb => "#" + Buffer.from(rgb).toString("hex"));
      await writeFile(palettePath, colors.join("\n") + "\n", { signal });
      if (plan.palette) source = await execute(["quantize", inputPath, "--palette", palettePath], "mapped.png");
    }
    const reduced = await execute(["downscale", source, "--scale", String(plan.factor),
      "--method", plan.palette ? "nearest" : "dominant", "--no-align", "--no-elastic"], "reduced.png");
    const colors = palette ? ["--palette", palettePath] : plan.maxColors ? ["-c", String(plan.maxColors)] : undefined;
    const output = colors ? await execute(["quantize", reduced, ...colors], "final.png") : reduced;
    return await readFile(output, { signal });
  });
}

export async function runUnfakePalette(command: string, visiblePng: Buffer, signal?: AbortSignal, maxColors = 16) {
  return withUnfakeDirectory(signal, async dir => {
    const input = join(dir, "visible.png");
    const output = join(dir, "reduced.png");
    const manifest = join(dir, "palette.json");
    await writeFile(input, visiblePng, { signal });
    await run(command, ["quantize", input, "-c", String(maxColors), "-o", output, "--manifest", manifest],
      { signal, timeout: 60_000, maxBuffer: 512 * 1024, windowsHide: true });
    const data = JSON.parse(await readFile(manifest, { encoding: "utf8", signal })) as { quantize?: { palette?: unknown } };
    const palette = data.quantize?.palette;
    if (!Array.isArray(palette) || palette.length < 1 || palette.length > maxColors ||
        !palette.every(color => typeof color === "string" && /^#[0-9a-f]{6}$/i.test(color))) {
      throw new Error("INVALID_UNFAKE_PALETTE");
    }
    return palette as string[];
  });
}

async function withUnfakeDirectory<T>(signal: AbortSignal | undefined, fn: (dir: string) => Promise<T>) {
  signal?.throwIfAborted();
  const dir = await mkdtemp(join(tmpdir(), "dp-unfake-"));
  try {
    return await fn(dir);
  } finally {
    await rm(dir, { force: true, recursive: true, maxRetries: 3 });
  }
}

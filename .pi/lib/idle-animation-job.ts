import { createHash, randomUUID } from "node:crypto";
import { link, lstat, mkdir, open, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { isSafeSegment } from "./native-project.ts";

export const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";
export const exists = (error: unknown) => (error as NodeJS.ErrnoException).code === "EEXIST";
export const checksum = (bytes: Buffer | string) => createHash("sha256").update(bytes).digest("hex");
export const portablePath = (root: string, file: string) => relative(root, file).split(sep).join("/");
import { animationTypes, type AnimationType, type CombatAction } from "./movement-defaults.ts";
export type { AnimationType };
export type VideoAnimationType = Exclude<AnimationType, CombatAction>;
export const jobPattern = new RegExp("^(?:" + animationTypes.join("|") + ")-animation-[a-f0-9]{32}$");
export function animationJobName(type: string, recipe: object) {
  return type + "-animation-" + checksum(JSON.stringify(recipe)).slice(0, 32);
}

export class IdleAnimationError extends Error {
  readonly code: string;

  constructor(code: string) {
    super(code);
    this.code = code;
  }
}

function checkedParts(root: string, file: string) {
  const path = relative(root, file);
  const parts = path.split(sep);
  if (isAbsolute(path) || parts.some(part => !isSafeSegment(part))) {
    throw new Error("INVALID_IDLE_PATH: Use a path within the bound mod directory.");
  }
  return parts;
}

export async function pathEntry(root: string, file: string, kind: "file" | "directory") {
  const parts = checkedParts(root, file);
  let item = root;
  let stat;
  try {
    for (const [i, part] of parts.entries()) {
      item = join(item, part);
      stat = await lstat(item);
      const wanted = i < parts.length - 1 ? "directory" : kind;
      if (wanted === "directory" ? !stat.isDirectory() : !stat.isFile()) {
        throw new Error("INVALID_IDLE_PATH: Use real files and directories in the bound mod.");
      }
    }
  } catch (error) {
    if (!missing(error)) throw error;
    return;
  }
  return stat;
}

export function resolveIdlePath(workspace: string, mod: string, input: string, cwd = workspace) {
  // Resolve both Windows and portable workspace separators on the host platform.
  if (!input || input.split(/[\\/]/).some(part => part === "." || part === "..") ||
    /^[\\/]{2}|[\x00-\x1f]|^[a-z]:(?![\\/])/i.test(input)) {
    throw new Error("INVALID_IDLE_PATH: Use a path within the bound mod directory.");
  }
  const supplied = resolve(cwd, input.replaceAll("\\", sep));
  const fromCwd = relative(cwd, supplied);
  const file = !isAbsolute(fromCwd) && fromCwd !== ".." && !fromCwd.startsWith(".." + sep)
    ? resolve(workspace, fromCwd) : supplied;
  checkedParts(mod, file);
  return file;
}

export async function boundedFile(mod: string, path: string, max: number, signal?: AbortSignal) {
  signal?.throwIfAborted();
  if (!await pathEntry(mod, path, "file")) return;
  const file = await open(path, "r");
  try {
    const { size } = await file.stat();
    if (size > max) throw new IdleAnimationError("IDLE_FILE_TOO_LARGE");
    const bytes = Buffer.alloc(size + 1);
    let offset = 0;
    while (offset < bytes.length) {
      const { bytesRead } = await file.read({ buffer: bytes, offset });
      signal?.throwIfAborted();
      if (bytesRead === 0) break;
      offset += bytesRead;
    }
    if (offset !== size) throw new IdleAnimationError("IDLE_INPUT_CHANGED");
    return bytes.subarray(0, size);
  } finally {
    await file.close();
  }
}

export async function ensurePreview(mod: string) {
  const dir = join(mod, ".preview");
  if (!(await pathEntry(mod, dir, "directory"))) {
    try { await mkdir(dir); }
    catch (error) { if (!exists(error)) throw error; }
    await pathEntry(mod, dir, "directory");
  }
  return dir;
}

// A hard link publishes the complete, flushed file with single-writer semantics.
export async function publishJobFile(mod: string, path: string, bytes: Buffer) {
  const folder = dirname(path);
  if (!await pathEntry(mod, folder, "directory")) throw new IdleAnimationError("IDLE_JOB_INVALID");
  if (await pathEntry(mod, path, "file")) return false;
  const temp = join(folder, randomUUID() + ".tmp");
  try {
    await writeFile(temp, bytes, { flag: "wx", flush: true });
    try {
      await link(temp, path);
      return true;
    } catch (error) {
      if (!exists(error) || !await pathEntry(mod, path, "file")) throw error;
      return false;
    }
  } finally {
    await rm(temp, { force: true });
  }
}

export function jsonBytes(value: object) {
  return Buffer.from(JSON.stringify(value, null, 2) + "\n");
}

export async function readJobJson(mod: string, path: string, limit = 64 * 1024) {
  const bytes = await boundedFile(mod, path, limit);
  if (!bytes) return;
  try {
    const data: unknown = JSON.parse(bytes.toString("utf8"));
    if (data && typeof data === "object" && !Array.isArray(data)) return data as Record<string, unknown>;
  } catch { /* Invalid receipts cannot be resumed. */ }
  throw new IdleAnimationError("IDLE_JOB_INVALID");
}

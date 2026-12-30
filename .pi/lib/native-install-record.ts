import { randomUUID } from "node:crypto";
import {
  lstatSync,
  readFileSync,
  renameSync,
  unlinkSync,
  writeFileSync,
} from "node:fs";
import { isAbsolute, join, relative } from "node:path";

const RECORD_FILE = ".pi-mod.json";

export class InvalidInstallRecord extends Error {}

export function readInstallRecord(parent: string): Record<string, unknown> {
  const path = join(parent, RECORD_FILE);
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return {};
  if (!stat.isFile())
    throw new InvalidInstallRecord(`Expected a regular file at ${path}.`);
  try {
    const record: unknown = JSON.parse(readFileSync(path, "utf8"));
    if (record && typeof record === "object" && !Array.isArray(record)) {
      return record as Record<string, unknown>;
    }
  } catch (error) {
    if (!(error instanceof SyntaxError)) throw error;
  }
  throw new InvalidInstallRecord(`Expected JSON object in ${path}.`);
}

export function recordedInstallName(
  record: Record<string, unknown>,
  installRoot: string,
  modName: string,
): string | undefined {
  if (typeof record.installRoot !== "string" || !isAbsolute(record.installRoot) ||
      relative(installRoot, record.installRoot) !== "") return;
  const name = record.installedDir;
  if (typeof name !== "string") return;
  if (name === modName && !/^[0-9]+$/.test(name)) return name;
  // Only accept a single directory name this project could have allocated.
  if (name.startsWith(modName) && /^_pimod(?:[1-9][0-9]*)?$/.test(name.slice(modName.length))) return name;
}

export function writeInstallRecord(
  parent: string,
  record: Record<string, unknown>,
  installRoot: string,
  modName: string,
  installedDir: string,
) {
  const path = join(parent, RECORD_FILE);
  const temporary = `${path}.tmp-${randomUUID()}`;
  const next = { name: modName, ...record, installedDir, installRoot };
  try {
    writeFileSync(temporary, JSON.stringify(next, null, 2) + "\n", {
      flag: "wx",
    });
    renameSync(temporary, path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") {
      try {
        unlinkSync(temporary);
      } catch {
        /* preserve the original error */
      }
    }
    throw error;
  }
}

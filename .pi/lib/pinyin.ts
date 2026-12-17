import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { isBaseline, knownRuntime } from "./game-build.ts";

// The pinyin table is data extracted from the game's own PinYinConverterCore.dll.
// It is not part of this repository: tools/pinyin-table.ps1 writes it to the
// local data directory, and this module loads it at run time. A missing table or
// a table that does not match the installed DLL leaves the folder-name checks
// unverified (PARTIAL) instead of failing the extension load.
export const PINYIN_TABLE_ENV = "DEPERSONAL_PINYIN_TABLE";
export const PINYIN_TABLE_PATH = join(homedir(), ".gamer-agent-pi", "pinyin", "table.txt");

export type PinyinTable = Map<string, string>;

export type PinyinTableState =
  | { ok: true; path: string; first: PinyinTable }
  | { ok: false; path: string; message: string };

type PinyinFile = { first: PinyinTable; metadata: Record<string, string> };
type DllFingerprint = { sha256: string; bytes: number };

// GameHelper.CheckStrExitCN tests only char[0] of the key and accepts U+4E00 to
// U+9FBB. The editor names a module folder after the same key, so a key that
// starts in this range has a pinyin folder name.
export function editorTransliterates(key: string): boolean {
  return /^[\u4e00-\u9fbb]/.test(key);
}

function tablePath(hotfix: boolean): string {
  return process.env[PINYIN_TABLE_ENV]?.trim() || (hotfix
    ? join(homedir(), ".gamer-agent-pi", "pinyin", "table-27439983.txt") : PINYIN_TABLE_PATH);
}

function generationCommand(path: string, managedDir: string | undefined): string {
  const managed = managedDir ?? join("<game data folder>", "Managed");
  return `powershell -NoProfile -File tools/pinyin-table.ps1 -ManagedDir "${managed}" -OutFile "${path}"`;
}

function parsePinyinTable(text: string): PinyinFile | undefined {
  const metadata: Record<string, string> = {};
  const first: PinyinTable = new Map();
  let body = false;
  for (const raw of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    if (!body) {
      const equals = line.indexOf("=");
      if (equals > 0) {
        metadata[line.slice(0, equals).trim()] = line.slice(equals + 1).trim();
        continue;
      }
      body = true;
    }
    const colon = line.indexOf(":");
    if (colon <= 0) return undefined;
    const syllable = line.slice(0, colon);
    for (const character of line.slice(colon + 1)) first.set(character, syllable);
  }
  if (!first.size || !metadata.sha256 || !/^\d+$/.test(metadata.bytes ?? "")) return undefined;
  return { first, metadata };
}

function installedDll(managedDir: string | undefined): DllFingerprint | undefined {
  if (!managedDir) return undefined;
  try {
    const bytes = readFileSync(join(managedDir, "PinYinConverterCore.dll"));
    return { sha256: createHash("sha256").update(bytes).digest("hex"), bytes: bytes.length };
  } catch {
    // The game is not installed or the library is unreadable: the table cannot be
    // bound to this build, which is an unverified result rather than an error.
    return undefined;
  }
}

// Loads the local pinyin table and checks the DLL fingerprint it records against
// the installed PinYinConverterCore.dll. Never throws for missing or stale data.
export function loadPinyinTable(managedDir?: string): PinyinTableState {
  const hotfix = !!managedDir && isBaseline(managedDir);
  const path = tablePath(hotfix);
  const source = hotfix ? resolve(managedDir!, "../../../..", "Depersonalization-Release_BackUpThisFolder_ButDontShipItWithYourGame", "Managed") : managedDir;
  const dll = installedDll(source);
  const unverified = {
    ok: false as const, path,
    message: path + ": could not verify module folder names for this build. Verify the installed PinYinConverterCore.dll before regenerating the table.",
  };
  if (hotfix && (!dll || !knownRuntime(managedDir!))) {
    return unverified;
  }
  const command = generationCommand(path, managedDir);
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return {
      ok: false,
      path,
      message: `${path}: could not verify module folder names, because the pinyin table is missing. Generate it with: ${command}`,
    };
  }
  const parsed = parsePinyinTable(text);
  if (!parsed) {
    return {
      ok: false,
      path,
      message: `${path}: could not verify module folder names, because the pinyin table has no syllable lines and DLL fingerprint the tool can read. Regenerate it with: ${command}`,
    };
  }
  if (!dll) {
    return {
      ok: false,
      path,
      message: `${path}: could not verify module folder names, because the installed game's PinYinConverterCore.dll could not be read, so the pinyin table could not be checked against this build. Generate it with: ${command}`,
    };
  }
  const recorded = parsed.metadata;
  if (recorded.sha256 !== dll.sha256 || Number(recorded.bytes) !== dll.bytes) {
    const version = recorded.version ? " " + recorded.version : "";
    return {
      ok: false,
      path,
      message: `${path}: could not verify module folder names, because the pinyin table records PinYinConverterCore.dll${version} with SHA-256 ${recorded.sha256} (${recorded.bytes} bytes), but the installed game has SHA-256 ${dll.sha256} (${dll.bytes} bytes). Regenerate it with: ${command}`,
    };
  }
  // GameHelper.ConvertChineseCharactersToPinYin in 27439983 uses U{0:X4}
  // for unsupported characters. Never fill holes in an incomplete table.
  if (hotfix) {
    const digest = createHash("sha256").update(text.replace(/\r\n/g, "\n")).digest("hex");
    if (digest !== "9746aabf7896f412c023a3fd84ff3ab2b017f703243d9d75037850319bbeffc4") {
      return unverified;
    }
    for (let code = 0x4e00; code <= 0x9fbb; code++) {
      const char = String.fromCharCode(code);
      if (!parsed.first.has(char)) parsed.first.set(char, "U" + code.toString(16).toUpperCase());
    }
  }
  return { ok: true, path, first: parsed.first };
}

// Records one unverified result per run: the message names the table path, the
// reason and the command that rebuilds the table from the installed game.
export function notePinyinUnavailable(
  report: { warnings: string[]; partial: boolean },
  state: PinyinTableState & { ok: false },
): void {
  report.partial = true;
  if (!report.warnings.includes(state.message)) report.warnings.push(state.message);
}

// Build 21475384 GameHelper.ToPinYin: a key outside the CJK range is returned
// unchanged; otherwise the trimmed key is transliterated character by character
// with Pinyins[0] minus its tone digit, and other characters are kept. The game
// throws for a character its library has no entry for, so this returns undefined.
export function toPinYin(table: PinyinTable, key: string): string | undefined {
  if (!editorTransliterates(key)) return key;
  let folder = "";
  for (const character of key.trim()) {
    const code = character.codePointAt(0)!;
    if (code < 0x4e00 || code > 0x9fbb) {
      folder += character;
      continue;
    }
    const syllable = table.get(character);
    if (!syllable) return undefined;
    folder += syllable;
  }
  return folder;
}

// The first character ToPinYin cannot convert, for the diagnostic that reports
// why the folder name is unknown.
export function unconvertibleCharacter(table: PinyinTable, key: string): string | undefined {
  if (!editorTransliterates(key)) return undefined;
  for (const character of key.trim()) {
    const code = character.codePointAt(0)!;
    if (code >= 0x4e00 && code <= 0x9fbb && !table.has(character)) return character;
  }
  return undefined;
}

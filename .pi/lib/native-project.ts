import { lstat, readdir, readFile, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { boundedText } from "./tool-output";

export const PROJECT_NAME = "Project_Depersonal";
export const DELIVERY_DIR = ".delivery";
export const MOD_DIR_PARAMETER =
  "Existing project parent containing Project_Depersonal. Absolute or relative to the workspace root, for example your_mods/night_train.";

const configDir = "Assets/Resources/Config";
const modulesDir = `${configDir}/GameModules`;
const moduleFile = "ModuleForm.txt";
const winDevices = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;
const privateNames = new Set([
  ".git",
  ".gitattributes",
  ".gitignore",
  ".gitmodules",
  ".hg",
  ".svn",
  ".vscode",
  ".idea",
  ".preview",
  DELIVERY_DIR,
  ".private",
  "private",
  "author-private",
  "author-notes.txt",
  "private-notes.txt",
  ".ds_store",
  "__macosx",
  "thumbs.db",
  "id_rsa",
  "id_dsa",
  "id_ecdsa",
  "id_ed25519",
]);
const uploaderFiles = /^(?:uploader|fileid)(?:\.(?:rtmeta|rtview|json))?$/i;

export class InvalidProject extends Error {}

export interface ProjectEntry {
  path: string;
  directory: boolean;
}

interface Report {
  errors: string[];
  warnings: string[];
  partial: boolean;
}

export async function statIfPresent(path: string) {
  try {
    return await lstat(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    return undefined;
  }
}

export async function projectParent(workspace: string, input: string): Promise<string> {
  if (!input?.trim()) {
    throw new Error("INVALID_MOD_DIR: Provide the project parent, for example your_mods/night_train.");
  }
  const parent = resolve(workspace, input);
  if (!(await statIfPresent(parent))?.isDirectory()) {
    throw new Error(`INVALID_MOD_DIR: ${parent} is missing, is a link, or is not a directory.`);
  }
  return parent;
}

export async function projectForDelivery(
  workspace: string,
  parent: string,
  entries: readonly unknown[],
): Promise<string> {
  const yourMods = join(workspace, "your_mods");
  const name = relative(yourMods, parent);
  if (!name || name.includes(sep) || !isSafeSegment(name) || isAbsolute(name)) {
    throw new Error("INVALID_MOD_DIR: Provide a direct mod folder inside the workspace's your_mods directory.");
  }
  const binding = entries.findLast((entry) => {
    const item = entry as { type?: string; customType?: string; data?: { modPath?: string } } | null;
    return (
      item?.type === "custom" &&
      item.customType === "mod" &&
      typeof item.data?.modPath === "string" &&
      item.data.modPath
    );
  }) as { data: { modPath: string } } | undefined;
  if (!binding) {
    throw new Error("MOD_DIRECTORY_REQUIRED: Call create_mod_folder before preparing a delivery project.");
  }
  if (relative(parent, resolve(workspace, binding.data.modPath)) !== "") {
    throw new Error("MOD_WRITE_DENIED: Provide the mod directory bound to this session.");
  }
  const realWorkspace = await realpath(workspace);
  if (
    !(await statIfPresent(yourMods))?.isDirectory() ||
    relative(realWorkspace, await realpath(parent)) !== join("your_mods", name)
  ) {
    throw new Error("INVALID_MOD_DIR: The workspace's your_mods and the bound folder must be real directories.");
  }
  return join(realWorkspace, "your_mods", name);
}

function isSafeSegment(name: string): boolean {
  // Mod and room keys become path segments in ModuleManager. Reject aliases that
  // also escape or change meaning when a project moves to Windows.
  return Boolean(name && !/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(name) && !winDevices.test(name));
}

function privateEntry(name: string): boolean {
  // Reserve only explicit names. In particular, Battlehub's unnamed room has
  // dot-prefixed file names and all unknown editor files must remain intact.
  const lower = name.toLowerCase();
  return privateNames.has(lower) || lower === ".env" || lower.startsWith(".env.") || uploaderFiles.test(name);
}

export async function projectTree(parent: string, signal?: AbortSignal): Promise<ProjectEntry[]> {
  const root = join(parent, PROJECT_NAME);
  if (!(await statIfPresent(root))?.isDirectory()) {
    throw new InvalidProject(`${PROJECT_NAME} is missing or is not a real directory.`);
  }
  const files: ProjectEntry[] = [];
  async function walk(path: string, prefix: string) {
    for (const name of await readdir(path)) {
      signal?.throwIfAborted();
      const relativePath = prefix ? `${prefix}/${name}` : name;
      if (privateEntry(name)) continue;
      if (!isSafeSegment(name)) {
        throw new InvalidProject(`Unsupported path segment: ${JSON.stringify(relativePath)}.`);
      }
      const absolutePath = join(path, name);
      const stat = await lstat(absolutePath);
      if (stat.isDirectory()) {
        files.push({ path: relativePath, directory: true });
        await walk(absolutePath, relativePath);
      } else if (stat.isFile()) {
        files.push({ path: relativePath, directory: false });
      } else {
        throw new InvalidProject(`Link or special file in project: ${relativePath}.`);
      }
    }
  }
  // Do not accept a casing alias on Windows that cannot open on a case-sensitive Mac volume.
  if (!(await readdir(parent)).includes(PROJECT_NAME)) {
    throw new InvalidProject(`Use the exact directory name ${PROJECT_NAME}.`);
  }
  await walk(root, "");
  return files;
}

type Es3Object = Record<string, unknown>;

function object(value: unknown): Es3Object | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Es3Object) : undefined;
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function payload(es3: Es3Object, key: string): Es3Object | undefined {
  return object(object(es3[key])?.value);
}

// ES3 in build 21475384 accepts additional string escapes and literal control
// characters. Decode a temporary string for inspection. Copy always uses the file bytes.
function parseEs3(text: string): Es3Object | undefined {
  const json = text.replace(/^\uFEFF/, "");
  try {
    return object(JSON.parse(json));
  } catch {
    const compatible = json.replace(/"(?:[^"\\]|\\[\s\S])*"/g, (token) =>
      token.replace(/\\(?:["\\/bfnrt]|u[\da-fA-F]{4})|\\[\s\S]|[\x00-\x1f]/g, (value) =>
        /^\\(?:["\\/bfnrt]|u[\da-fA-F]{4})$/.test(value) ? value : JSON.stringify(value).slice(1, -1),
      ),
    );
    try {
      return object(JSON.parse(compatible));
    } catch {
      return undefined;
    }
  }
}

async function readEs3(root: string, path: string, report: Report) {
  const es3 = parseEs3(await readFile(join(root, path), "utf8"));
  if (!es3) {
    report.warnings.push(`Could not inspect the ES3 keys in ${path}.`);
    report.partial = true;
  }
  return es3;
}

function roomReferences(module: Es3Object): Set<string> {
  // ModuleManager.CreateModulePackageData indexes these two collections.
  const stageRooms = array(module.Stages).flatMap((stage) =>
    array(object(stage)?.Rooms).map((room) => string(object(room)?.DataKey)),
  );
  const mapRooms = array(object(module.TransferMap)?.List).map((node) => string(object(node)?.MapDataKey));
  return new Set([...stageRooms, ...mapRooms].filter(Boolean));
}

function editorTransliterates(key: string): boolean {
  // GameHelper.CheckStrExitCN tests the first character before ToPinYin runs.
  return /^[\u4e00-\u9fbb]/.test(key);
}

export async function validateProject(parent: string, entries: ProjectEntry[], signal?: AbortSignal): Promise<Report> {
  const root = join(parent, PROJECT_NAME);
  const entryMap = new Map(entries.map((entry) => [entry.path, entry.directory]));
  const report: Report = { errors: [], warnings: [], partial: false };

  if (entryMap.get(configDir) !== true) {
    report.errors.push(`Missing ${PROJECT_NAME}/${configDir}.`);
    return report;
  }
  if (entryMap.get("Project.rtmeta") !== false) {
    report.warnings.push(
      "Project.rtmeta is missing. The editor normally creates this metadata when opening a project.",
    );
  }
  const moduleKeys = new Set<string>();
  const modulePrefix = `${modulesDir}/`;
  const roomFiles = new Map<string, string[]>();
  const modules: string[] = [];

  for (const entry of entries) {
    if (entry.directory || !entry.path.startsWith(modulePrefix)) continue;
    const [folder, relativeDir, name, ...rest] = entry.path.slice(modulePrefix.length).split("/");
    if (relativeDir === moduleFile && !name) modules.push(folder);
    if (relativeDir === "Room" && name?.endsWith(".txt") && !rest.length && name !== ".txt") {
      const rooms = roomFiles.get(folder) ?? [];
      rooms.push(name);
      roomFiles.set(folder, rooms);
    }
  }

  if (!modules.length) report.warnings.push("No playable module form was found in Config/GameModules.");
  for (const folder of new Set([...modules, ...roomFiles.keys()])) {
    signal?.throwIfAborted();
    const base = `${modulePrefix}${folder}`;
    const formPath = `${base}/${moduleFile}`;
    const form = entryMap.get(formPath) === false ? await readEs3(root, formPath, report) : undefined;
    const module = form && payload(form, "Module");
    const moduleKey = string(module?.ModuleKey);
    if (form && !isSafeSegment(moduleKey)) {
      report.errors.push(`${formPath}: missing or unsafe Module.value.ModuleKey ${JSON.stringify(moduleKey)}.`);
    } else if (moduleKey && !editorTransliterates(moduleKey) && moduleKey !== folder) {
      report.errors.push(
        `${formPath}: module key ${JSON.stringify(moduleKey)} does not match its directory name ${JSON.stringify(folder)}.`,
      );
    }
    if (moduleKey && moduleKeys.has(moduleKey)) {
      report.warnings.push(`${formPath}: duplicate module key ${JSON.stringify(moduleKey)}.`);
    }
    if (moduleKey) moduleKeys.add(moduleKey);
    const knownRoomKeys = new Set<string>();
    const filenames = roomFiles.get(folder) ?? [];
    const knownRoomFiles = new Set(filenames);
    let opaqueRoom = false;
    for (const file of filenames) {
      signal?.throwIfAborted();
      const path = `${base}/Room/${file}`;
      const es3 = await readEs3(root, path, report);
      if (!es3) {
        opaqueRoom = true;
        continue;
      }
      const room = payload(es3, "Room");
      if (!room) report.errors.push(`${path}: missing Room.value.`);
      if (!payload(es3, "Design")) report.errors.push(`${path}: missing Design.value.`);
      // For non-ASCII keys the engine converts Chinese characters with its
      // own pinyin table. Match the stored RoomKey, not a guessed romanization.
      const roomKey = string(room?.RoomKey);
      if (roomKey && !isSafeSegment(roomKey)) {
        report.errors.push(`${path}: unsafe Room.value.RoomKey ${JSON.stringify(roomKey)}.`);
      }
      if (roomKey) knownRoomKeys.add(roomKey);
    }
    if (!module) continue;
    for (const key of roomReferences(module)) {
      if (!isSafeSegment(key)) {
        report.errors.push(`${formPath}: unsafe room reference ${JSON.stringify(key)}.`);
        continue;
      }
      const found = editorTransliterates(key) ? knownRoomKeys.has(key) || opaqueRoom : knownRoomFiles.has(`${key}.txt`);
      if (!found) {
        report.errors.push(`${formPath}: room reference ${JSON.stringify(key)} has no matching room in ${base}/Room.`);
      }
    }
  }
  return report;
}

export function reportText(report: Report, ending: string): string {
  const findings = [
    ...report.errors.map((error) => `FAIL: ${error}`),
    ...report.warnings.map((warning) => `WARN: ${warning}`),
  ];
  return findings.length ? boundedText(findings.join("\n"), ending, 190) : ending;
}

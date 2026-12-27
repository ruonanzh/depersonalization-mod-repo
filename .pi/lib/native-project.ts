import { unchecked, type PartialFindings } from "./unchecked-finding";
import { lstat, open, readdir, readFile, realpath } from "node:fs/promises";
import { dirname, isAbsolute, join, posix, relative, resolve, sep } from "node:path";
import { runtimeHierarchy } from "./runtime-hierarchy";
import { readerBuild, type ReaderBuild } from "./game-build";
import { boundedText } from "./tool-output";
import { object, parseEs3, referenceRangeErrors, roomReferenceErrors } from "./room-design";
import { fieldText, parseCompatibleEs3, readEs3Int32, type Es3FieldText, type Es3PropertyRanges } from "./es3";
import { eventActionFields, eventActionRoots } from "./native-element-types";
import { loadEndingLocalization, type EndingLocalization } from "./ending-localization";
import { int32TokenError, ModuleChecks, TableChecks, visitRecords, type CharacterReference, type MonsterSkillReference, type PartnerEnding, type TableReference } from "./native-references";
import { NpcModelIndex, roomSources, type SceneNpc } from "./npc-model-check";
import { TextCommandChecks } from "./native-text-parser";
import { SnapshotDependencies } from "./snapshot-dependencies.ts";
import {
  editorTransliterates,
  loadPinyinTable,
  notePinyinUnavailable,
  toPinYin,
  unconvertibleCharacter,
} from "./pinyin";

export const PROJECT_NAME = "Project_Depersonal";
export const MOD_DIR_PARAMETER =
  "Existing project parent containing Project_Depersonal. Absolute or relative to the workspace root, for example your_mods/night_train.";

export const configDir = "Assets/Resources/Config";
const modulesDir = `${configDir}/GameModules`;
const resourceRegistry = `${configDir}/InternalConfigure.txt`;
const itemIconDir = "Assets/Resources/Texture/Item/";
const moduleFile = "ModuleForm.txt";
const winDevices = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(?:\.|$)/i;

export class InvalidProject extends Error {}

export interface ProjectEntry {
  path: string;
  directory: boolean;
}

interface Report extends PartialFindings {
  usesMDJX?: boolean;
  errors: string[];
  references: (TableReference | PartnerEnding | CharacterReference | MonsterSkillReference)[];
  // Files under the package root, outside Project_Depersonal, that the player
  // loads for this project. Installation copies these beside the project.
  packageFiles: string[];
}

type FileFindings = PartialFindings & { errors: string[] };

async function statIfPresent(path: string) {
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

export function sessionModPath(entries: readonly unknown[]): string | undefined {
  const binding = entries.findLast((entry) => {
    const item = entry as { type?: string; customType?: string; data?: { modPath?: string } } | null;
    return (
      item?.type === "custom" &&
      item.customType === "mod" &&
      typeof item.data?.modPath === "string" &&
      item.data.modPath
    );
  }) as { data: { modPath: string } } | undefined;
  return binding?.data.modPath;
}

export async function boundProjectParent(
  workspace: string,
  parent: string,
  entries: readonly unknown[],
): Promise<string> {
  const yourMods = join(workspace, "your_mods");
  const name = relative(yourMods, parent);
  if (!name || name.includes(sep) || !isSafeSegment(name) || isAbsolute(name)) {
    throw new Error("INVALID_MOD_DIR: Provide a direct mod folder inside the workspace's your_mods directory.");
  }
  const modPath = sessionModPath(entries);
  if (!modPath) {
    throw new Error("MOD_DIRECTORY_REQUIRED: Open the mod-development session bound to this project.");
  }
  if (relative(parent, resolve(workspace, modPath)) !== "") {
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

export function isSafeSegment(name: string): boolean {
  // Mod and room keys become path segments in ModuleManager. Reject aliases that
  // also escape or change meaning when a project moves to Windows.
  return Boolean(name && !/[\\/:*?"<>|\x00-\x1f]|[. ]$/.test(name) && !winDevices.test(name));
}

export function es3ConfigRelativePath(path: string | undefined): string | undefined {
  const normalized = path?.replaceAll("\\", "/");
  return normalized && /[^/]+[._]txt$/.test(normalized) && normalized.split("/").every(isSafeSegment)
    ? normalized
    : undefined;
}

export async function projectTree(parent: string, signal?: AbortSignal, include?: (relativePath: string) => boolean): Promise<ProjectEntry[]> {
  const root = join(parent, PROJECT_NAME);
  if (!(await statIfPresent(root))?.isDirectory()) {
    throw new InvalidProject(`${PROJECT_NAME} is missing or is not a real directory.`);
  }
  const files: ProjectEntry[] = [];
  async function walk(path: string, prefix: string) {
    for (const name of await readdir(path)) {
      signal?.throwIfAborted();
      const relativePath = prefix ? `${prefix}/${name}` : name;
      if (include && !include(relativePath)) continue;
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

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function string(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function payload(es3: Es3Object, key: string): Es3Object | undefined {
  return object(object(es3[key])?.value);
}

// Project records outside the game tables and room directories.
function projectRecordKey(path: string) {
  if (path === resourceRegistry) return "ResourceReferenceConfigure";
  if (path === configDir + "/TestConfig.txt") return "Data";
  const file = path.slice(configDir.length + 1);
  if (/^Voice\/[^/]+\/AISpeaker\/(?:[^/]+\/)?Record\.txt$/.test(file)) return "Data";
  if (/^Voice\/[^/]+\/Config\/All\.txt$/.test(file)) return "VoiceDubbingForm";
}

// The parsed document plus a reader of the original text of any property or
// array item. Reference fields that the game reads as an Int32 are checked on
// that text, never on the parsed JavaScript value.
function parseFileEs3(text: string, path: string, report: FileFindings, build: ReaderBuild) {
  let stringError: string | undefined;
  const properties: Es3PropertyRanges = new WeakMap();
  const checkResourceKey = (key: string, start: number, end: number) => {
    const result = readEs3Int32(text.slice(start, end));
    if (!result.ok) report.errors.push(int32TokenError(path + ": ResourceMap[" + key + "]", result));
  };
  const onError = (message: string) => { stringError = message; };
  // Shipped ChatParam prose contains literal curly quotes inside ASCII strings.
  const es3 = path.startsWith(configDir + "/Game/ChatParam/")
    ? parseCompatibleEs3(text, onError, undefined, properties)
    : parseEs3(text, onError, undefined, properties, build === "27439983",
        path === resourceRegistry ? checkResourceKey : undefined);
  if (stringError) {
    report.errors.push(`${path}: ${stringError}`);
  } else if (!es3) {
    unchecked(report, `Could not inspect the ES3 keys in ${path}.`);
  } else {
    const key = projectRecordKey(path);
    if (key === "VoiceDubbingForm") {
      if (!Array.isArray(object(es3[key])?.value))
        report.errors.push(path + ": missing required ES3 load key VoiceDubbingForm or its value array.");
    } else if (key && !payload(es3, key)) {
      report.errors.push(path + ": missing required ES3 load key " + key + " or its value object.");
    }
  }
  return { es3, raw: fieldText(text, properties) };
}

async function readEs3(root: string, path: string, report: Report, build: ReaderBuild) {
  return parseFileEs3(await readFile(join(root, path), "utf8"), path, report, build);
}

function referenceAssetSections(path: string): readonly string[] {
  // Some exported scene templates use a literal "_txt" suffix.
  if (/^Game\/SceneTemplate\/[^/]+[._]txt$/.test(path)) return ["SceneTemplate"];
  if (/^Game\/RoleModel\/[^/]+\.txt$/.test(path)) return ["RoleModel", "Data"];
  if (/^GameModules\/[^/]+\/BigMap\/[^/]+\.txt$/.test(path)) return ["BigMap"];
  return [];
}

function checkReferenceAsset(es3: Es3Object, path: string, sections: readonly string[], report: FileFindings) {
  if (sections.includes("SceneTemplate") && !payload(es3, "SceneTemplate"))
    report.errors.push(path + ": missing SceneTemplate.value required by LoadSceneTemplate.");
  if (sections.includes("RoleModel") && !payload(es3, "Data"))
    report.errors.push(path + ": missing Data.value for the role model record.");
  for (const issue of referenceRangeErrors(es3, sections)) report.errors.push(`${path}: ${issue}`);
}

function checkRoomRecord(es3: Es3Object, path: string, report: FileFindings) {
  const room = payload(es3, "Room");
  if (!room) report.errors.push(`${path}: missing Room.value.`);
  for (const issue of roomReferenceErrors(es3)) report.errors.push(`${path}: ${issue}`);
  const roomKey = string(room?.RoomKey);
  if (roomKey && !isSafeSegment(roomKey)) {
    report.errors.push(`${path}: unsafe Room.value.RoomKey ${JSON.stringify(roomKey)}.`);
  }
  return roomKey;
}

function moduleRecordKey(form: Es3Object, path: string, report: FileFindings, build: ReaderBuild) {
  const module = payload(form, "Module");
  // MOD_Pack_MainHall.GetFolderName uses a constant independent of ModuleKey.
  if (build === "27439983" && /^MOD_Pack_MainHall,\s*(Assembly-CSharp|Project\.Scripts\.Runtime)$/.test(string(module?.__type))) {
    return "主神空间";
  }
  const moduleKey = string(module?.ModuleKey);
  if (!isSafeSegment(moduleKey)) {
    report.errors.push(`${path}: missing or unsafe Module.value.ModuleKey ${JSON.stringify(moduleKey)}.`);
    return "";
  }
  return moduleKey;
}

function slotFinding(report: FileFindings, path: string, field: string, issue: { checked: boolean; message: string }) {
  const location = path + ": " + field.slice(1);
  if (issue.checked) report.errors.push(location + ": " + issue.message);
  else {
    unchecked(report, location + ": " + issue.message);
  }
}

// The candidate is classified by its intended Config path. No project or game
// lookup is required. A recorded assembly directory selects the reader version.
export function checkEs3File(path: string, text: string, gameManagedDir?: string): FileFindings {
  const report: FileFindings = { errors: [], warnings: [], partial: false };
  const build = readerBuild(gameManagedDir);
  const hierarchy = build === "unverified" ? runtimeHierarchy(gameManagedDir) : undefined;
  const { es3, raw } = parseFileEs3(text, path, report, build);
  if (!es3) return report;
  const configPath = path.slice(configDir.length + 1);
  const sections = referenceAssetSections(configPath);
  const table = /^Game\/([^/]+)\/[^/]+\.txt$/.exec(configPath);
  if (sections.length) checkReferenceAsset(es3, path, sections, report);
  if (/^GameModules\/[^/]+\/Room\/[^/]+\.txt$/.test(configPath)) checkRoomRecord(es3, path, report);
  if (/^GameModules\/[^/]+\/ModuleForm\.txt$/.test(configPath)) moduleRecordKey(es3, path, report, build);
  const loaded = table ? new TableChecks().inspectTable(table[1], path, es3, report, raw) : es3;
  if (loaded) visitRecords(loaded, "", () => {}, (issue, field) => slotFinding(report, path, field, issue), build, hierarchy);
  return report;
}

export function roomRegistrations(module: Es3Object): Map<string, Set<string>> {
  // ModuleManager.CreateModulePackageData indexes these two collections, and
  // GameWorldInstance.SetStage installs a BattleRoom for each entry. A stage
  // entry also names the module that holds the room file; a transfer-map key
  // belongs to the module that owns the map.
  const registrations = new Map<string, Set<string>>();
  const register = (key: string, moduleKey: string) => {
    if (!key) return;
    const owners = registrations.get(key) ?? new Set<string>();
    owners.add(moduleKey);
    registrations.set(key, owners);
  };
  for (const stage of array(module.Stages)) {
    for (const room of array(object(stage)?.Rooms)) {
      const entry = object(room);
      register(string(entry?.DataKey), string(entry?.ModuleKey));
    }
  }
  for (const node of array(object(module.TransferMap)?.List)) {
    register(string(object(node)?.MapDataKey), "");
  }
  return registrations;
}

const pngHeader = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");

const enterRoomOption = "GamePlayEvent.Transfer.EnterRoomOption";

interface RoomTarget {
  key: string;
  source: string;
}

interface RoomNodeTarget extends RoomTarget {
  roomFile: string;
}

function es3TypeName(row: Es3Object, declared: string): string {
  // ES3ObjectType.Read inspects the first property of an object: a leading
  // "__type" selects that reader, otherwise the declared type's reader reads the
  // value. Following __type in any other position would invent a reader chain.
  if (Object.keys(row)[0] === "__type" && typeof row.__type === "string" && row.__type.trim()) {
    return row.__type.split(",")[0].trim();
  }
  return declared;
}

function directRoomKey(option: Es3Object | undefined): string {
  const target = object(option?.Target_Node);
  return target?.IsUseTriggerElement || target?.TargetNodeKey || target?.TargetNpcKey || target?.IsHero
    ? "" : string(option?.RoomKey);
}

interface TravelLink {
  target: string;
  singleUse?: string;
}

// Follow explicit travel buttons only. A script that changes stages or runs
// other actions alongside a transfer is not evidence of a reusable route.
export function roomTravelLinks(es3: Es3Object): TravelLink[] {
  const kind = es3TypeName(payload(es3, "Room") ?? {}, "");
  const links: TravelLink[] = [];
  if (kind !== "TextRoomConfig" && kind !== "MapRoomConfig") return links;
  function visit(node: Es3Object | undefined) {
    if (!node || node.active === false) return;
    for (const raw of array(node.components)) {
      const part = object(raw);
      if (!part) continue;
      const type = es3TypeName(part, "");
      if (kind === "MapRoomConfig" && type === "MOD_Data_MapNode") {
        const target = directRoomKey(object(part.EnterRoomOpt));
        if (target) links.push({ target });
      }
      if (kind !== "TextRoomConfig" || type !== "MOD_Data_Node") continue;
      for (const tag of array(object(object(part.EventData)?.Tags)?.Tags)) {
        const config = object(object(tag)?.Config);
        if (!config || es3TypeName(config, "") !== "GamePlayTag.TouchTriggerConfig" ||
            config.IsCloseEnter || array(config.TagChecks).length || array(object(config.NeedItems)?.Ids).length) continue;
        const opts = array(config.Opts);
        const opt = object(opts[0]);
        if (opts.length !== 1 || !opt || es3TypeName(opt, "") !== enterRoomOption) continue;
        const target = directRoomKey(opt);
        if (!target) continue;
        const key = string(part.Key) || string(node.name);
        const title = string(object(config.Localization_ButtonName)?.InputText) || string(object(tag)?.TipTitle);
        const singleUse = config.IsDouble || config.IsStageRest || config.IsRoleRest
          ? undefined : [key, title].filter(Boolean).join(" / ");
        links.push({ target, singleUse });
      }
    }
    for (const child of array(node.children)) visit(object(child));
  }
  visit(payload(es3, "Design"));
  return links;
}

export function travelRisks(graph: ReadonlyMap<string, readonly TravelLink[]>) {
  const risks: { source: string; link: TravelLink; only: boolean }[] = [];
  for (const [source, links] of graph) {
    const exits = links.filter(link => link.target !== source && graph.has(link.target));
    for (const link of exits) {
      if (link.singleUse === undefined) continue;
      const reachable = new Set([link.target]);
      for (const key of reachable) {
        if (key === source) break;
        for (const next of graph.get(key) ?? []) reachable.add(next.target);
      }
      if (reachable.has(source)) risks.push({ source, link, only: exits.length === 1 });
    }
  }
  return risks;
}

function collectEventRoomTargets(
  row: Es3Object,
  source: string,
  rooms: RoomTarget[],
  nodeTargets: RoomNodeTarget[] | undefined,
  roomFile: string,
) {
  const eventData = object(row.EventData);
  if (!eventData) return;
  const visit = (value: Es3Object, path: string, declared: string) => {
    const fields = eventActionFields.get(es3TypeName(value, declared));
    if (!fields) return;
    for (const [field, target, list, slot] of fields) {
      const child = value[field];
      if (child === null || child === undefined) continue;
      const elements = list ? (Array.isArray(child) ? child : undefined) : [child];
      if (!elements) continue;
      elements.forEach((element, index) => {
        if (!element || typeof element !== "object" || Array.isArray(element)) return;
        const elementRow = element as Es3Object;
        const location = path + "." + field + (list ? "[" + index + "]" : "");
        if (slot) {
          // EnterRoomOption.Run enters Target_Node's room when that resolves;
          // otherwise it looks up a door and then a room by RoomKey.
          if (es3TypeName(elementRow, "GamePlayEvent.BaseOption") === enterRoomOption) {
            const node = object(elementRow.Target_Node);
            const nodeKey = string(node?.TargetNodeKey);
            if (nodeTargets && !node?.IsHero && !node?.IsUseTriggerElement && nodeKey) {
              nodeTargets.push({
                key: nodeKey,
                source: location + ".Target_Node.TargetNodeKey",
                roomFile,
              });
            }
            const key = directRoomKey(elementRow);
            if (key) rooms.push({ key, source: location + ".RoomKey" });
          }
          visit(elementRow, location, "GamePlayEvent.BaseOption");
          return;
        }
        visit(elementRow, location, target);
      });
    }
  };
  visit(eventData, source + ".EventData", "MOD_EventData");
}

// A room's Design value is the scene tree the game loads. Components sit in
// children[].components[]; an object of the same shape elsewhere in the file is
// not a loaded component, so its event data is not read.
function collectSceneEventTargets(
  node: Es3Object,
  scenePath: string,
  source: string,
  rooms: RoomTarget[],
  nodeTargets?: RoomNodeTarget[],
) {
  for (const [index, component] of array(node.components).entries()) {
    const row = object(component);
    if (!row || typeof row.__type !== "string") continue;
    const typeName = row.__type.split(",")[0].trim();
    if (!eventActionRoots.has(typeName)) continue;
    collectEventRoomTargets(row, source + ": " + scenePath + ".components[" + index + "]", rooms, nodeTargets, posix.basename(source));
  }
  for (const [index, child] of array(node.children).entries()) {
    const next = object(child);
    if (next) collectSceneEventTargets(next, scenePath + ".children[" + index + "]", source, rooms, nodeTargets);
  }
}

function commonRoomNodes(design: Es3Object | undefined, source: string) {
  const nodes = new Map<string, string>();
  const root = array(design?.components).map(object).find(row => row && es3TypeName(row, "") === "MapRoomDesignRoot");
  const commonRef = object(root?.Common)?._ES3Ref;
  if (typeof commonRef !== "string" && typeof commonRef !== "number") return nodes;
  const children = array(design?.children);
  const index = children.findIndex(child => String(object(child)?.transformID) === String(commonRef));
  const common = object(children[index]);
  if (!common) return nodes;

  // GetArtMapNode includes Common for every active branch. A branch-only node
  // may never coexist with the jump's target when the player takes that route.
  function visit(node: Es3Object, at: string) {
    for (const [index, component] of array(node.components).entries()) {
      const row = object(component);
      if (!row || es3TypeName(row, "") !== "MOD_Data_Node") continue;
      const key = string(row.Key);
      if (key && !nodes.has(key)) nodes.set(key, `${source}: ${at}.components[${index}].Key`);
    }
    for (const [index, child] of array(node.children).entries()) {
      const next = object(child);
      if (next) visit(next, `${at}.children[${index}]`);
    }
  }
  visit(common, `Design.value.children[${index}]`);
  return nodes;
}

function checkStageRoutes(
  travel: ReadonlyMap<string, TravelLink[]>,
  targets: readonly RoomNodeTarget[],
  module: Es3Object,
  moduleKey: string,
  nodesByRoom: ReadonlyMap<string, ReadonlyMap<string, string>>,
  pinyin: Awaited<ReturnType<typeof loadPinyinTable>> | undefined,
  report: Report,
) {
  if (!targets.length && !travel.size) return;
  const mapRooms = array(object(module.TransferMap)?.List).map(entry => ({
    DataKey: object(entry)?.MapDataKey,
  }));
  const warned = new Set<TravelLink>();
  const reported = new Set<RoomNodeTarget>();
  for (const stage of array(module.Stages)) {
    const graph = new Map<string, TravelLink[]>();
    const files = new Set<string>();
    const seenKeys = new Set<string>();
    // SetStage takes the first stage registration for a key, then adds the
    // module's transfer-map rooms. Restrict evidence to readable local rooms.
    for (const entry of [...array(object(stage)?.Rooms), ...mapRooms]) {
      const row = object(entry);
      const key = string(row?.DataKey);
      if (!key || seenKeys.has(key)) continue;
      seenKeys.add(key);
      if (row?.ModuleKey && row.ModuleKey !== moduleKey) continue;
      const name = editorTransliterates(key) ? (pinyin?.ok ? toPinYin(pinyin.first, key) : undefined) : key;
      if (!name || !nodesByRoom.has(name + ".txt")) continue;
      files.add(name + ".txt");
      const links = travel.get(name + ".txt");
      if (links) graph.set(key, links);
    }
    for (const { source, link, only } of travelRisks(graph)) {
      if (warned.has(link)) continue;
      warned.add(link);
      const issue = only ? "The only detected exit is a single-use interaction." : "This exit is a single-use interaction.";
      report.warnings.push(
        [source, link.singleUse].filter(Boolean).join(" / ") + "\n" + issue +
        "\nPlayers can return from " + link.target + " and lose access to this exit." +
        "\nNEXT: Verify whether this route must remain available. Set IsDouble=true for repeatable travel.",
      );
    }
    for (const target of targets) {
      if (reported.has(target) || !files.has(target.roomFile)) continue;
      const candidates = [...files].flatMap(file => nodesByRoom.get(file)?.get(target.key) ?? []);
      if (candidates.length < 2) continue;
      reported.add(target);
      report.errors.push(
        `${target.source}: event target node ${JSON.stringify(target.key)} is defined in more than one room of the same stage: ${candidates.join(", ")}. Use a unique node key for the intended room.`,
      );
    }
  }
}

// BattleRoom.GenMap creates the NPCs of a room through
// RoomEntity.GetArtMapNode<MOD_Data_Npc>(isUseCurrentBranchId: false), which is
// DesignRoot.GetComponentsInChildren on the loaded Design tree, so every branch
// counts and the other scenes hold no NPC data. CreateComponent hands
// RoleConfigId to CreateInitNpc, which installs an NpcRoleData unless the NPC is a
// hero or a partner; LoadConfigData then returns before any lookup when the field
// is 0.
function collectSceneNpcConfigs(
  node: Es3Object,
  scenePath: string,
  source: string,
  configs: SceneNpc[],
  report: Report,
  raw: Es3FieldText,
) {
  for (const [index, component] of array(node.components).entries()) {
    const row = object(component);
    if (!row || typeof row.__type !== "string") continue;
    if (row.__type.split(",")[0].trim() !== "MOD_Data_Npc") continue;
    const location = source + ": " + scenePath + ".components[" + index + "].RoleConfigId";
    // ES3UserType_MOD_Data_Npc.ReadObject reads RoleConfigId for every component
    // it loads, so a token the game's Int32 reader rejects breaks the load even
    // on the hero, partner and zero branches whose id is not looked up here.
    let id = row.RoleConfigId;
    const token = raw(row, "RoleConfigId");
    if (token !== undefined) {
      const spelling = readEs3Int32(token);
      if (!spelling.ok) {
        report.errors.push(int32TokenError(location, spelling) +
          "; the game cannot read this component's RoleConfigId, so MOD_Data_Npc.CreateComponent cannot create this NPC.");
        continue;
      }
      id = spelling.value;
    }
    // MDJX also uses zero-id components for scenery without a character.
    if (row.IsHeroNpc || row.IsPartner || typeof id !== "number" || !Number.isSafeInteger(id) || id === 0) continue;
    configs.push({ id, source: location, room: roomSources(row) });
  }
  for (const [index, child] of array(node.children).entries()) {
    const next = object(child);
    if (next) collectSceneNpcConfigs(next, scenePath + ".children[" + index + "]", source, configs, report, raw);
  }
}

async function checkItemIconHeader(root: string, path: string, report: Report) {
  const handle = await open(join(root, path), "r");
  try {
    const header = Buffer.alloc(24);
    const { bytesRead } = await handle.read(header, 0, header.length, 0);
    if (bytesRead !== header.length || !header.subarray(0, 16).equals(pngHeader)) {
      report.warnings.push(`${path}: could not read the item icon's PNG dimensions.`);
    }
  } finally {
    await handle.close();
  }
}

// The player branch of _LoadResByExtra builds two candidates from a registered
// Path and Ext: Project_Depersonal/Assets/<Path><Ext> inside the package, then
// <Path> alone under the package root, with no Ext appended there. A Path that
// leaves the package cannot be checked from the project tree; return undefined
// for it instead of looking outside the package.
function packageRelative(path: string): string | undefined {
  const normalized = posix.normalize(path);
  // An empty Path names the package root, which is a directory and never a file.
  if (normalized === ".") return "";
  if (posix.isAbsolute(normalized) || normalized === ".." || normalized.startsWith("../")) return undefined;
  return normalized;
}

async function checkItemIconRegistrations(
  root: string,
  references: { file: string; key: string }[],
  entryMap: Map<string, boolean>,
  registry: Es3Object | undefined,
  report: Report,
  signal?: AbortSignal,
) {
  const packageRoot = dirname(root);
  // ResourceReferenceConfigure.MergeOldData uses the legacy lists only when ResourceMap is empty.
  const map = object(registry?.ResourceMap);
  const usesMap = map !== undefined && Object.keys(map).length > 0;
  const list = usesMap ? "ResourceMap[1004]" : "ItemIconResUnitDaras";
  const registrations = usesMap ? map["1004"] : registry?.ItemIconResUnitDaras;
  // GetResourceData walks ResourceDatas from the last entry back to the first, so
  // the last row for a resource type and key is the one the game loads.
  const registered = new Map<string, { path: string; rowPath: string; ext: string; location: string }>();
  for (const [index, row] of array(registrations).entries()) {
    const entry = object(row);
    if (typeof entry?.Key !== "string") continue;
    const rowPath = string(entry.Path).replaceAll("\\", "/");
    const ext = string(entry.Ext);
    registered.set(entry.Key, {
      path: posix.join("Assets", rowPath + ext),
      rowPath,
      ext,
      location: `${list}[${index}]`,
    });
  }
  const images = new Map<string, string>();
  for (const [path, directory] of entryMap) {
    if (!directory && path.startsWith(itemIconDir) && /\.png$/i.test(path)) {
      const relativeKey = path.slice(itemIconDir.length, -4);
      images.set(relativeKey, path);
      images.set(relativeKey.slice(relativeKey.lastIndexOf("/") + 1), path);
    }
  }
  const checked = new Set<string>();
  for (const { file, key } of references) {
    signal?.throwIfAborted();
    const registration = registered.get(key);
    if (registration !== undefined) {
      const { path, rowPath, ext, location } = registration;
      // Only a registration that names an external PNG gives the player's local
      // file a role; other extensions and empty Ext take the internal or RTE
      // branches, which this check does not cover.
      if (!/\.png$/i.test(ext)) continue;
      const rowNormalized = packageRelative(rowPath);
      if (rowNormalized === undefined) {
        unchecked(report,
          `${file}: could not verify that the registered item icon ${JSON.stringify(key)} has a PNG file, ` +
          `because the registration's Path ${JSON.stringify(rowPath)} leaves the project. ` +
          `The checked registration is ${resourceRegistry} ${location}.`,
        );
        continue;
      }
      // The game opens this file by name, so this check uses the same file system
      // lookup instead of the project's exact spellings: a volume that answers to
      // another case can load the icon, and one that cannot reports it missing.
      if ((await statIfPresent(join(root, ...path.split("/"))))?.isFile() === true) {
        if (!checked.has(path)) {
          await checkItemIconHeader(root, path, report);
          checked.add(path);
        }
        continue;
      }
      // _LoadResByExtra then reads <package root>/<Path> with no Ext appended, so
      // that copy has to travel with the package root during installation.
      if (rowNormalized && !report.packageFiles.includes(rowNormalized)) {
        report.packageFiles.push(rowNormalized);
      }
      const fallback = (await statIfPresent(join(packageRoot, ...rowNormalized.split("/"))))?.isFile() === true;
      if (!fallback) {
        report.errors.push(
          `${file}: item icon ${JSON.stringify(key)} in Data.value.IconPathReference has no PNG file. ` +
          `The effective registration is ${resourceRegistry} ${location} ` +
          `(Path ${JSON.stringify(rowPath)}, Ext ${JSON.stringify(ext)}). ` +
          `The player's _LoadResByExtra branch tries Assets/${rowPath}${ext} in the project first and then ` +
          `${rowPath} under the project's parent folder; neither file exists. ` +
          `This only stops the sprite for this item icon from loading; it does not say the item or the mod fails to load. ` +
          `Correct that registration row or add the PNG it names.`,
        );
      }
      continue;
    }
    const image = images.get(key);
    if (image) {
      report.errors.push(
        `${file}: local PNG ${image} is not registered for item icon ${JSON.stringify(key)}. ` +
        `Register the key and PNG path in ${resourceRegistry}, ${list}.`,
      );
    }
  }
}

export async function validateProject(
  parent: string,
  entries: ProjectEntry[],
  signal?: AbortSignal,
  gameAssets?: string,
  gameManagedDir?: string,
  missingPortraits?: Set<string>,
  gaps?: string[],
): Promise<Report> {
  const root = join(parent, PROJECT_NAME);
  const entryMap = new Map(entries.map((entry) => [entry.path, entry.directory]));
  // Share verification across checks, but skip the table and DLL probe for literal keys.
  let pendingPinyin: ReturnType<typeof loadPinyinTable> | undefined;
  const getPinyin = () => pendingPinyin ??= loadPinyinTable(gameManagedDir);
  const build = readerBuild(gameManagedDir);
  const hierarchy = build === "unverified" ? runtimeHierarchy(gameManagedDir) : undefined;
  const tables = new TableChecks();
  tables.registerModuleDir(modulesDir);
  const report: Report = { errors: [], warnings: [], partial: false, references: [], packageFiles: [] };
  if (gaps) report.unchecked = gaps;
  const textChecks = new TextCommandChecks(root, report);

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
  const itemIcons: { file: string; key: string }[] = [];
  let registry: Es3Object | undefined;
  let opaqueRegistry = false;
  const moduleActions = new Map<string, { row: Es3Object; source: string }[]>();
  const mapRooms = new Map<string, RoomTarget[]>();
  const eventRooms = new Map<string, RoomTarget[]>();
  const eventNodes = new Map<string, RoomNodeTarget[]>();
  const npcConfigs = new Map<string, SceneNpc[]>();
  const models = new NpcModelIndex();
  const dependencies = gameAssets ? undefined : new SnapshotDependencies();
  const sceneNpcs: SceneNpc[] = [];
  async function inspectFile(path: string) {
    const { es3: doc, raw } = await readEs3(root, path, report, build);
    const table = /^Game\/([^/]+)\/[^/]+\.txt$/.exec(path.slice(configDir.length + 1));
    const loaded = table ? tables.inspectTable(table[1], path, doc, report, raw) : doc;
    if (table && loaded) dependencies?.table(table[1], payload(loaded, "Data") ?? {});
    const folder = path.startsWith(modulePrefix) ? path.slice(modulePrefix.length).split("/")[0] : undefined;
    if (loaded) visitRecords(loaded, "", (row, field) => {
      if (path !== resourceRegistry) dependencies?.reference(row);
      if (typeof row.__type !== "string") return;
      const typeName = row.__type.split(",")[0];
      const location = path + ": " + field.slice(1);
      tables.inspectAction(row, location);
      // TextParserOption keeps Content, the command records List and the actions
      // OptLines in one record; Run executes OptLines and never re-reads Content.
      if (typeName === "GamePlayEvent.TextParserOption") textChecks.inspect(row, location);
      // UIMapViewPanel.EnterClick runs EnterRoomOpt as soon as RoomKey is
      // non-empty and EnterRoomOption.Run then takes the direct room branch; the
      // node type is read only by UIMapViewPanel.UpdataNodeDec for the caption,
      // so a ShopNode or MoveNode can carry the same direct room target.
      if (folder && typeName === "MOD_Data_MapNode") {
        const key = directRoomKey(object(row.EnterRoomOpt));
        if (key) {
          const rooms = mapRooms.get(folder) ?? [];
          rooms.push({ key, source: location + ".EnterRoomOpt.RoomKey" });
          mapRooms.set(folder, rooms);
        }
      }
      if (folder && /^(GamePlayEvent\.ModuleClearOption|GamePlayEvent\.Record\.SaveTaskChainOption)(,|$)/.test(row.__type)) {
        const actions = moduleActions.get(folder) ?? [];
        actions.push({ row, source: location });
        moduleActions.set(folder, actions);
      }
    }, (issue, field) => slotFinding(report, path, field, issue), build, hierarchy);
    if (loaded && folder) {
      // MODHelper.LoadRoom loads Design always, Art/BattleRoot/Light when the key
      // exists, and PathFind only for ExploreRoomConfig rooms. Components hang
      // off children[].components[]; walking those entries keeps a root-typed
      // object in any other field from counting as a loaded component.
      const scenes = ["Design", "Art", "BattleRoot"];
      if (es3TypeName(object(object(loaded.Room)?.value) ?? {}, "") === "ExploreRoomConfig") scenes.push("PathFind");
      scenes.push("Light");
      for (const key of scenes) {
        const scene = object(object(loaded[key])?.value);
        if (!scene) continue;
        const rooms = eventRooms.get(folder) ?? [];
        const nodeTargets = key === "Design" ? eventNodes.get(folder) ?? [] : undefined;
        collectSceneEventTargets(scene, key + ".value", path, rooms, nodeTargets);
        eventRooms.set(folder, rooms);
        if (nodeTargets) eventNodes.set(folder, nodeTargets);
        if (key !== "Design") continue;
        const configs = npcConfigs.get(folder) ?? [];
        collectSceneNpcConfigs(scene, key + ".value", path, configs, report, raw);
        npcConfigs.set(folder, configs);
      }
    }
    return doc;
  }

  for (const entry of entries) {
    if (entry.directory || !entry.path.startsWith(configDir + "/")) continue;
    const sections = referenceAssetSections(entry.path.slice(configDir.length + 1));
    if (sections.length) {
      signal?.throwIfAborted();
      const es3 = await inspectFile(entry.path);
      if (es3) checkReferenceAsset(es3, entry.path, sections, report);
      if (sections.includes("RoleModel")) models.addModel(posix.basename(entry.path, ".txt"), es3 && payload(es3, "Data"));
      continue;
    }
    if (!entry.path.startsWith(modulePrefix)) {
      if (entry.path === resourceRegistry ||
          (entry.path.startsWith(configDir + "/Game/") && /\/[^/]+\.txt$/.test(entry.path))) {
        const es3 = await inspectFile(entry.path);
        if (entry.path === resourceRegistry) {
          opaqueRegistry = !es3;
          registry = es3 && payload(es3, "ResourceReferenceConfigure");
        } else if (es3 && /^Game\/Item\/[^/]+\.txt$/.test(entry.path.slice(configDir.length + 1))) {
          const icon = object(payload(es3, "Data")?.IconPathReference);
          if (icon?.ReferenceType === 1004 && typeof icon.Key === "string" && icon.Key) {
            itemIcons.push({ file: entry.path, key: icon.Key });
          }
        }
      } else if (projectRecordKey(entry.path)) {
        // Check the envelope without treating test-party copies as module references.
        await readEs3(root, entry.path, report, build);
      }
      continue;
    }
    const [folder, relativeDir, name, ...rest] = entry.path.slice(modulePrefix.length).split("/");
    if (relativeDir === moduleFile && !name) {
      modules.push(folder);
    } else if (relativeDir === "Room" && name?.endsWith(".txt") && !rest.length && name !== ".txt") {
      const rooms = roomFiles.get(folder) ?? [];
      rooms.push(name);
      roomFiles.set(folder, rooms);
    } else if (/\/[^/]+\.txt$/.test(entry.path) && !/\/Localization_[^/]+$/.test(entry.path)) {
      await inspectFile(entry.path);
    }
  }

  if (!opaqueRegistry && itemIcons.length) await checkItemIconRegistrations(root, itemIcons, entryMap, registry, report, signal);
  if (!modules.length) report.warnings.push("No playable module form was found in Config/GameModules.");
  let endingLocalization: Promise<EndingLocalization> | undefined;
  const loadEndings = () => endingLocalization ??= loadEndingLocalization(root, configDir,
    new Set(entries.filter(entry => !entry.directory).map(entry => entry.path)), signal);
  const unverifiedEndingFiles = new Set<string>();
  for (const folder of new Set([...modules, ...roomFiles.keys()])) {
    signal?.throwIfAborted();
    const base = `${modulePrefix}${folder}`;
    const formPath = `${base}/${moduleFile}`;
    const form = entryMap.get(formPath) === false ? await inspectFile(formPath) : undefined;
    if (entryMap.get(formPath) === false) tables.registerForm(form, formPath);
    const module = form && payload(form, "Module");
    const moduleKey = form ? moduleRecordKey(form, formPath, report, build) : "";
    if (moduleKey && editorTransliterates(moduleKey)) {
      // The editor names a module folder after ToPinYin(moduleKey): the pinyin of a
      // key that starts with a CJK ideograph. GetRecordSign reads the same name, so
      // a folder under another name never answers a lookup.
      const pinyin = await getPinyin();
      if (!pinyin.ok) {
        notePinyinUnavailable(report, pinyin, formPath);
      } else {
        const expectedFolder = toPinYin(pinyin.first, moduleKey);
        if (expectedFolder === undefined) {
          const character = unconvertibleCharacter(pinyin.first, moduleKey);
          unchecked(report,
            `${formPath}: could not verify that the folder is named after ToPinYin(moduleKey) because the game's pinyin converter has no entry for ${JSON.stringify(character ?? moduleKey)}.`,
          );
        } else if (expectedFolder !== folder) {
          report.errors.push(
            `${formPath}: module key ${JSON.stringify(moduleKey)} does not match its directory name ${JSON.stringify(folder)}; ToPinYin(moduleKey) is ${JSON.stringify(expectedFolder)}.`,
          );
        }
      }
    } else if (moduleKey && moduleKey !== folder) {
      // A key outside the CJK range names its own folder, so no pinyin table is
      // needed for this check.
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
    const travel = new Map<string, TravelLink[]>();
    const nodesByRoom = new Map<string, Map<string, string>>();
    let opaqueRoom = false;
    for (const file of filenames) {
      signal?.throwIfAborted();
      const path = `${base}/Room/${file}`;
      const es3 = await inspectFile(path);
      if (!es3) {
        opaqueRoom = true;
        continue;
      }
      const roomKey = checkRoomRecord(es3, path, report);
      travel.set(file, roomTravelLinks(es3));
      nodesByRoom.set(file, commonRoomNodes(payload(es3, "Design"), path));
      // For non-ASCII keys the engine converts Chinese characters with its
      // own pinyin table. Match the stored RoomKey, not a guessed romanization.
      if (roomKey) knownRoomKeys.add(roomKey);
    }
    if (!form || !module) continue;
    const checks = new ModuleChecks(form, formPath, report);
    for (const { row, source } of moduleActions.get(folder) ?? []) checks.inspect(row, source);
    await checks.checkEndingCollisions(loadEndings, unverifiedEndingFiles);
    // EnterRoomOption.Run matches its direct target against BattleRoom.Data.DataKey
    // (MapContent.GetRoom) or the paired door's DataKey, and CreateRoom loads the
    // room by that registered key. The room file's own Room.value.RoomKey is not
    // used on this path, so the check follows the registration and the file name
    // ModuleManager.GetRoomSavePath builds from it.
    const registrations = roomRegistrations(module);
    const pinyin = [...registrations.keys()].some(editorTransliterates) ? await getPinyin() : undefined;
    const checkRoomTargets = (targets: readonly RoomTarget[], label: string) => {
      for (const { key, source } of targets) {
        const owners = registrations.get(key);
        if (!owners) {
          report.errors.push(
            source + ": " + label + " " + JSON.stringify(key) + " is not registered in " + formPath +
            " (Stages[].Rooms[].DataKey or TransferMap.List[].MapDataKey), so GetRoomSavePath cannot find a room file.",
          );
          continue;
        }
        const foreign = [...owners].find((owner) => owner && owner !== moduleKey);
        if (foreign) {
          unchecked(report,
            source + ": could not verify that " + label + " " + JSON.stringify(key) +
            " has a room file, because its registration names module " + JSON.stringify(foreign) +
            "; this check did not read that module's room files.",
          );
          continue;
        }
        let fileName: string | undefined = key;
        if (editorTransliterates(key) && pinyin) {
          if (!pinyin.ok) {
            notePinyinUnavailable(report, pinyin, source);
            continue;
          }
          fileName = toPinYin(pinyin.first, key);
          if (fileName === undefined) {
            unchecked(report,
              source + ": could not verify that " + label + " " + JSON.stringify(key) +
              " has a room file, because the game's pinyin converter has no entry for " +
              JSON.stringify(unconvertibleCharacter(pinyin.first, key) ?? key) + ".",
            );
            continue;
          }
        }
        if (!knownRoomFiles.has(fileName + ".txt")) {
          report.errors.push(
            source + ": " + label + " " + JSON.stringify(key) + " is registered, but " +
            base + "/Room/" + fileName + ".txt does not exist.",
          );
        }
      }
    };
    checkRoomTargets(mapRooms.get(folder) ?? [], "map target room");
    // EnterRoomOption.Run first enters Target_Node's room when that resolves; the
    // event check skips RoomKey in that case. Otherwise it looks up the target
    // room for a connecting door (MapContent.GetDoor(currentRoomKey,
    // targetRoomKey) finds the target room first) and then GetRoom(RoomKey). Both
    // branches need the room registered and loaded, so the same registration and
    // GetRoomSavePath file rules apply.
    checkRoomTargets(eventRooms.get(folder) ?? [], "event target room");
    checkStageRoutes(travel, eventNodes.get(folder) ?? [], module, moduleKey, nodesByRoom, pinyin, report);
    // MOD_Data_Npc.RoleConfigId reaches CharaFactory only on the ordinary NPC
    // branch; see collectSceneNpcConfigs for the branches this skips.
    for (const npc of npcConfigs.get(folder) ?? []) {
      tables.checkCharacter(npc.source, npc.id);
      sceneNpcs.push(npc);
    }
    for (const [key, owners] of registrations) {
      if (!isSafeSegment(key)) {
        report.errors.push(`${formPath}: unsafe room reference ${JSON.stringify(key)}.`);
        continue;
      }
      // A stage entry can name the module that holds the room file. This check
      // reads only this module's Room directory, so a key registered elsewhere
      // stays unverified instead of being reported missing here.
      const foreign = [...owners].find((owner) => owner && owner !== moduleKey);
      if (foreign) {
        unchecked(report,
          `${formPath}: could not verify room reference ${JSON.stringify(key)} because its registration names module ${JSON.stringify(foreign)}; this check did not read that module's room files.`,
        );
        continue;
      }
      const found = editorTransliterates(key) ? knownRoomKeys.has(key) || opaqueRoom : knownRoomFiles.has(`${key}.txt`);
      if (!found) {
        report.errors.push(`${formPath}: room reference ${JSON.stringify(key)} has no matching room in ${base}/Room.`);
      }
    }
  }
  if (unverifiedEndingFiles.size) {
    report.partial = true;
    gaps?.push(...unverifiedEndingFiles);
  }
  await textChecks.resolve(gameAssets, (source, message) => tables.note(source, message), signal);
  await tables.resolve(gameAssets, report, getPinyin, signal);
  models.addRegistry(registry, opaqueRegistry);
  await models.check(sceneNpcs, tables.characterReferences, tables.characterModels, report, gameAssets, getPinyin, signal, missingPortraits);
  report.references = [...tables.references, ...tables.partnerEndings, ...tables.characterReferences, ...tables.monsterSkillReferences];
  if (dependencies) {
    report.usesMDJX = dependencies.usesMDJX(report.references, name => models.hasModel(name), registry, opaqueRegistry);
  } else if (gameAssets) {
    const prefix = join(gameAssets, "DLCUGCProject", "MDJX") + sep;
    report.usesMDJX = report.references.some(ref => ref.target?.startsWith(prefix));
  }
  return report;
}

export function reportText(report: Pick<Report, "errors" | "warnings">, ending: string, extraLines: string[] = []): string {
  const findings = [
    ...report.errors.map((error) => `FAIL: ${error}`),
    ...report.warnings.map((warning) => `WARN: ${warning}`),
    ...extraLines,
  ];
  return findings.length ? boundedText(findings.join("\n"), ending, 190) : ending;
}

export function es3FileReportText(report: FileFindings): string {
  const next = "\nNEXT: Review the reported locations and recheck the file.";
  if (report.errors.length) return reportText(report, "FAIL: Single-file ES3 checks failed." + next);
  if (report.partial) return reportText(report, "PARTIAL: Some single-file ES3 checks could not run." + next);
  return reportText(report, "PASS: Single-file ES3 checks passed.");
}

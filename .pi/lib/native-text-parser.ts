// Build 21475384, Assembly-CSharp.dll: GamePlayEvent.TextParserOption.ParseScript
// splits Content into trimmed lines and calls TextParserHelper.GetOpts. GetOpts
// walks the configured text parsers, records each parsed command line in List,
// runs BaseLine.ParseCommand for every record and stores the non-null actions in
// OptLines. TextParserOption.Run executes OptLines only. Editing Content without
// pressing the editor's 解析文本 button therefore leaves List and OptLines on the
// old text, and the player reads and receives what OptLines holds.
//
// This check replays the same two steps from the project's own Content with the
// bindings the installed game ships in StreamingAssets/Game/MOD_TextParserSaveData.txt
// (TextParserConfig.Instance merges that file over the asset). It compares the
// resulting actions with OptLines by kind, order and fields. Commands whose
// conversion this check does not implement stay unverified instead of guessed.
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { itemEffectiveId } from "./item-id";
import { object, parseEs3 } from "./room-design";
import { shippedConfigs } from "../../tools/shipped-configs.ts";

type Row = Record<string, unknown>;
type Findings = { errors: string[]; warnings: string[]; partial: boolean };

// GameHelper.punctuationMap: GetMatch and CheckMatch test the ASCII spelling.
const punctuation: readonly (readonly [string, string])[] = [
  ["，", ","], ["。", "."], ["！", "!"], ["？", "?"], ["：", ":"], ["；", ";"], ["【", "["], ["】", "]"],
];

function toEnSymb(text: string) {
  let result = text;
  for (const [from, to] of punctuation) result = result.split(from).join(to);
  return result;
}

// TextParserHelper.TransferList: inside an @...@ range a comma stays a literal
// comma, so the patterns can separate parameters on the commas outside it.
function rangeCommaText(text: string) {
  let open = false;
  let closed = false;
  let result = "";
  for (const character of text) {
    if (character === "@") {
      closed = open ? true : closed;
      open = !open;
      result += character;
    } else if (open) {
      result += character === "，" ? "￥" : character === "," ? "$" : character;
    } else {
      result += character;
    }
  }
  return closed ? result : text;
}

function toTransferSymb(text: string) {
  return toEnSymb(rangeCommaText(text));
}

function compilePatterns(patterns: string[], headIcon = false) {
  const compiled: RegExp[] = [];
  for (const pattern of patterns) {
    try {
      // The shipped HeadIcon pattern uses .NET's Unicode word class for names like 开心.
      compiled.push(headIcon
        ? new RegExp(pattern.replaceAll("\\w", "[\\p{L}\\p{Mn}\\p{Nd}\\p{Pc}]"), "u")
        : new RegExp(pattern));
    } catch {
      // A pattern the local engine cannot compile cannot prove anything.
    }
  }
  return compiled;
}

function anyMatch(text: string, patterns: readonly RegExp[]) {
  for (const pattern of patterns) if (pattern.test(text)) return true;
  return false;
}

function firstMatch(text: string, patterns: readonly RegExp[]) {
  for (const pattern of patterns) {
    pattern.lastIndex = 0;
    const match = pattern.exec(text);
    if (match) return match;
  }
  return undefined;
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((entry): entry is string => typeof entry === "string") : [];
}

function array(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

export type TextParserKind = "action" | "dialog" | "range" | "check";

export interface TextParserConfigData {
  readonly textParsers: { kind: TextParserKind; patterns: RegExp[] }[];
  readonly commands: { conversion: string; patterns: RegExp[] }[];
  readonly rangeCommands: { keys: string[]; target: string }[];
  readonly paramCommands: { type: number; patterns: RegExp[] }[];
  readonly keywords: Map<string, string[]>;
  readonly allPatterns: RegExp[];
}

const parserKinds: Record<string, TextParserKind> = {
  ActionCommandParser: "action",
  DialogTextParser: "dialog",
  RangeTextParser: "range",
  CheckTextParser: "check",
};

// MODHelper.GetTextParserSaveDataPath() reads
// <StreamingAssets>/Game/MOD_TextParserSaveData.txt, and ES3.Load takes the
// TextParserSaveData key. Without that file the game falls back to the asset the
// build ships, which this check cannot read; it then reports nothing rather than
// guessing bindings.
export async function loadTextParserConfig(assets: string): Promise<TextParserConfigData | undefined> {
  let doc: Row | undefined;
  try {
    doc = parseEs3(await readFile(join(assets, "Game", "MOD_TextParserSaveData.txt"), "utf8"));
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code ?? "";
    if (["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) return undefined;
    throw error;
  }
  const value = object(object(doc?.TextParserSaveData)?.value);
  if (!value) return undefined;
  const textParsers: TextParserConfigData["textParsers"] = [];
  for (const entry of array(value.TextParsers)) {
    const row = object(entry);
    const kind = parserKinds[text(row?.MatchTypeName)];
    if (kind) textParsers.push({ kind, patterns: compilePatterns(strings(row?.Patterns)) });
  }
  const commands: TextParserConfigData["commands"] = [];
  for (const entry of array(value.Commands)) {
    const row = object(entry);
    const conversion = text(row?.MatchTypeName);
    if (conversion) commands.push({ conversion, patterns: compilePatterns(strings(row?.Patterns)) });
  }
  const rangeCommands: TextParserConfigData["rangeCommands"] = [];
  for (const entry of array(value.RangeCommands)) {
    const row = object(entry);
    const target = text(object(row?.Target)?.__type).split(",")[0].trim();
    if (target) rangeCommands.push({ keys: strings(row?.Keys), target });
  }
  const paramCommands: TextParserConfigData["paramCommands"] = [];
  for (const entry of array(value.ParamCommands)) {
    const row = object(entry);
    const type = typeof row?.Type === "number" ? row.Type : 0;
    paramCommands.push({ type, patterns: compilePatterns(strings(row?.Patterns), type === 1) });
  }
  const keywords = new Map<string, string[]>();
  for (const entry of array(value.KeywordCommands)) {
    const row = object(entry);
    const key = text(row?.Key);
    if (key && !keywords.has(key)) keywords.set(key, strings(row?.Searchs));
  }
  return {
    textParsers,
    commands,
    rangeCommands,
    paramCommands,
    keywords,
    allPatterns: textParsers.flatMap((parser) => parser.patterns),
  };
}

// TextParserHelper.CheckKeyword reads the configured search list, and falls back
// to a literal Contains when the key has no entry.
function hasKeyword(config: TextParserConfigData, line: string, key: string) {
  const searches = config.keywords.get(key);
  return searches ? searches.some((search) => line.includes(search)) : line.includes(key);
}

// TextParserHelper.GetCommandRangeLine: a "->" line opens a range that its own
// "-<" line closes, and nested ranges of the same key are counted.
function commandRangeLines(lines: readonly string[]): string[] {
  if (!lines.length || !lines[0].includes("->")) return [];
  const start = lines[0];
  const collected = [start];
  let open = 0;
  for (let index = 1; index < lines.length; index++) {
    const line = lines[index];
    collected.push(line);
    if (line.includes("->") && start.includes(line.split("->").join(""))) open++;
    if (line.includes("-<") && start.includes(line.split("-<").join(""))) {
      if (open === 0) return collected;
      open--;
    }
  }
  return [];
}

export type Expected =
  | { family: "none" }
  | { family: "dialog"; narrator: boolean; text: string; role?: string }
  | { family: "item"; spec: string }
  | { family: "record"; key: string }
  | { family: "dice"; branches: { field: string; expected: Expected[]; complete: boolean }[] };

type DiceBranch = Extract<Expected, { family: "dice" }>["branches"][number];

interface Unit {
  readonly kind: TextParserKind;
  readonly lines: string[];
  /** 1-based line number of the first consumed source line. */
  readonly line: number;
  readonly roleLine?: string;
  readonly body?: string;
  readonly command?: string;
  readonly startLine?: string;
  readonly contents?: string[];
}

interface Target {
  readonly option: Row;
  readonly location: string;
}

type Actual =
  | { family: "dialog"; narrator: boolean; text: string; hero: boolean; npc: string; node: string; field: string }
  | { family: "item"; ids: number[]; field: string }
  | { family: "record"; key: string; field: string }
  | { family: "dice"; branches: { field: string; actions: Row[] }[] };

// TextParserOption.ParseScript: Content.Split("\r\n", "\r", "\n",
// StringSplitOptions.None) then Trim on every line.
function contentLines(content: unknown) {
  if (typeof content !== "string") return [];
  return content.split(/\r\n|\r|\n/u).map((line) => line.trim());
}

// TextParserHelper.GetParserList walks the configured parsers in order: the first
// one whose pattern matches the next line consumes it (and possibly more), and a
// line that matches none ends the scan, so the rest of Content is never compiled.
function scanLines(lines: readonly string[], config: TextParserConfigData): Unit[] {
  const units: Unit[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    const normalised = toEnSymb(line);
    const parser = normalised ? config.textParsers.find((entry) => anyMatch(normalised, entry.patterns)) : undefined;
    if (!parser) break;
    if (parser.kind === "dialog") {
      // DialogTextParser.RoleCommand = the line ending in ':', then every
      // following line that matches no parser pattern becomes its text. The
      // parser inserts the line break only before a non-empty text, so a leading
      // empty line is dropped and trailing ones are kept.
      let next = index + 1;
      while (next < lines.length && !anyMatch(toTransferSymb(lines[next]), config.allPatterns)) next++;
      let body = "";
      for (const entry of lines.slice(index + 1, next)) {
        if (body) body += "\n";
        body += entry;
      }
      units.push({
        kind: "dialog",
        lines: lines.slice(index, next),
        line: index + 1,
        roleLine: line,
        body,
      });
      index = next;
      continue;
    }
    if (parser.kind === "action" || parser.kind === "check") {
      units.push({
        kind: parser.kind,
        lines: [line],
        line: index + 1,
        ...(parser.kind === "action" ? { command: line } : {}),
      });
      index += 1;
      continue;
    }
    // RangeTextParser: an unclosed range makes GetCommandRangeLine throw inside
    // GenParser, so ParseScript never assigns anything and the old lists stay.
    const range = commandRangeLines(lines.slice(index));
    if (!range.length) break;
    units.push({
      kind: "range",
      lines: range,
      line: index + 1,
      startLine: line,
      contents: range.slice(1, -1),
    });
    index += range.length;
  }
  return units;
}

function trimColons(value: string) {
  return value.replace(/^[：:]+/u, "").replace(/[：:]+$/u, "");
}

// AVG dialogue keeps the non-empty lines. Standard narration groups raw LF
// lines before cleaning them, and an empty group still advances the panel.
// Build 21475384 sets MaxShowLineCount to 1 in the installed UINarratorPanel
// prefab (resources.assets pathID 269437). Narration may also take the AVG
// path at runtime, depending on game state.
function shownLines(value: string) {
  return value
    .split(/\r\n|\r|\n/u)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);
}

function narratorSteps(value: string) {
  return value === "" ? [] : value.split("\n").map((step) => shownLines(step).join("\n"));
}

function addsBlankNarratorSteps(source: string, stored: string) {
  const compiled = narratorSteps(source);
  const executed = narratorSteps(stored);
  if (compiled.length <= executed.length) return false;
  let next = 0;
  for (const step of compiled) {
    if (step === executed[next]) next++;
    else if (step !== "") return false;
  }
  return next === executed.length;
}

function detachedColorText(units: readonly Unit[], dialogIndex: number, body: string) {
  const colorLines: string[] = [];
  for (let index = dialogIndex + 1; index < units.length; index++) {
    const unit = units[index];
    const line = unit.lines[0];
    if (unit.kind !== "check" || !/^<color=[^<>]+>.+<\/color>$/iu.test(line)) break;
    colorLines.push(line);
  }
  // The game consumes these lines as checks and leaves them out of the
  // compiled dialogue. Compare the full marked-up lines at this position.
  return colorLines.length ? [body, ...colorLines].filter(Boolean).join("\n") : undefined;
}

function sameText(left: string, right: string, narrator: boolean) {
  const first = narrator ? narratorSteps(left) : shownLines(left);
  const second = narrator ? narratorSteps(right) : shownLines(right);
  return first.length === second.length && first.every((line, index) => line === second[index]);
}

function matchesSpeaker(expected: Extract<Expected, { family: "dialog" }>, actual: Extract<Actual, { family: "dialog" }>) {
  const role = expected.role ?? "";
  if (expected.narrator || !role || role === "自身" || role === "无") return true;
  return role === "主人公" ? actual.hero : actual.npc === role || actual.node === role;
}

// Two compiled command lines describe the same action when the fields Run reads
// agree. Dialog text is compared the way each panel builds it, so a trailing
// blank line that neither panel shows does not make a record stale.
function sameExpected(left: Expected | undefined, right: Expected | undefined): boolean {
  if (!left || !right) return left === right;
  switch (left.family) {
    case "none":
      return right.family === "none";
    case "dialog":
      return right.family === "dialog" &&
        left.narrator === right.narrator &&
        (left.narrator || (left.role ?? "") === (right.role ?? "")) &&
        sameText(left.text, right.text, left.narrator);
    case "item":
      return right.family === "item" && left.spec === right.spec;
    case "record":
      return right.family === "record" && left.key === right.key;
    case "dice": {
      if (right.family !== "dice") return false;
      const branches = left.branches;
      const others = right.branches;
      return branches.length === others.length &&
        branches.every((branch, index) => {
          const other = others[index];
          return other.field === branch.field &&
            other.expected.length === branch.expected.length &&
            branch.expected.every((entry, at) => sameExpected(entry, other.expected[at]));
        });
    }
  }
}

function trimBrackets(value: string) {
  return value.replace(/^[【[]+/u, "").replace(/[\]】]+$/u, "");
}

// TextParserHelper.TrimSeparatorParam: a parameter list keeps its separator only
// when both sides are numbers (a vector), and otherwise keeps the first part.
function trimSeparatorParam(parameters: string[]) {
  return parameters.map((parameter) => {
    const parts = parameter.split(",");
    if (parts.length <= 1) return parameter;
    const numeric = Number.isFinite(Number(parts[0].trim())) && Number.isFinite(Number(parts[1].trim())) && parts[0].trim() !== "";
    return numeric ? parameter : parts[0];
  });
}

// TextParserHelper.GetParams(Match): group 1..N, TrimSeparatorParam, then the
// transfer symbols are turned back into commas.
function matchParams(match: RegExpExecArray) {
  const groups = match.slice(1).map((group) => group ?? "");
  return trimSeparatorParam(groups).map((group) =>
    group.split("@").join("").split("￥").join("，").split("$").join(","),
  );
}

function paramType(segment: string, config: TextParserConfigData) {
  const matches: { length: number; type: number }[] = [];
  for (const command of config.paramCommands) {
    const match = firstMatch(toTransferSymb(segment), command.patterns);
    if (match) matches.push({ length: match[0].length, type: command.type });
  }
  if (!matches.length) return 0;
  // orderby Length descending, LastOrDefault: the shortest match decides.
  matches.sort((left, right) => right.length - left.length);
  return matches[matches.length - 1].type;
}

// DialogueCommandLine.ParseCommand: a role line with a parameter command keeps
// only its first dash-separated part as the speaker, then 旁白 becomes narration.
function dialogExpected(unit: Unit, config: TextParserConfigData): Expected {
  const raw = trimColons(unit.roleLine ?? "");
  const parts = raw.split("-");
  const parameterised = parts.some((part) => paramType(part, config) !== 0);
  const role = parameterised ? parts[0] : raw;
  const body = unit.body ?? "";
  if (hasKeyword(config, role, "旁白")) return { family: "dialog", narrator: true, text: body };
  // ShowBlackScreenOption is a different action; this check does not compare it.
  if (hasKeyword(config, role, "黑屏")) return { family: "none" };
  return { family: "dialog", narrator: false, text: body, role };
}

// ActionCommandLine.ParseCommand: trim the brackets, then the last binding after
// orderby Match.Length descending wins, which is the shortest matching pattern.
function actionConversion(command: string, config: TextParserConfigData) {
  const inner = trimBrackets(command);
  const converted = toTransferSymb(inner);
  const hits: { conversion: string; length: number; params: string[] }[] = [];
  for (const binding of config.commands) {
    const match = firstMatch(converted, binding.patterns);
    if (match) hits.push({ conversion: binding.conversion, length: match[0].length, params: matchParams(match) });
  }
  if (!hits.length) return undefined;
  hits.sort((left, right) => right.length - left.length);
  return hits[hits.length - 1];
}

function actionExpected(unit: Unit, config: TextParserConfigData): Expected | undefined {
  const conversion = actionConversion(unit.command ?? "", config);
  // No binding matches, so ParseCommand returns null and GetParserList drops it.
  if (!conversion) return { family: "none" };
  switch (conversion.conversion) {
    case "RoleGetItemCommandConversion":
      // TryConversion returns null below two parameters.
      return conversion.params.length < 2 ? { family: "none" } : { family: "item", spec: conversion.params[1] };
    case "SaveRecordCommandConversion":
      return conversion.params.length < 1 ? { family: "none" } : { family: "record", key: conversion.params[0] };
    default:
      // A conversion this check does not replay: its action stays unverified.
      return undefined;
  }
}

const branchOrder: readonly { marker: string; field: string }[] = [
  { marker: "大成功事件", field: "GreatSuccessOpts" },
  { marker: "大失败事件", field: "GreatFailOpts" },
  { marker: "成功事件", field: "SuccessOpts" },
  { marker: "失败事件", field: "FailOpts" },
];

// TextParserHelper.GetHeadKey: the text before the marker, trimmed. A marker at
// the start of the line has no head, so plain 成功事件 and 失败事件 share one.
function headKey(line: string, marker: string, config: TextParserConfigData) {
  const searches = config.keywords.get(marker) ?? [marker];
  for (const search of searches) {
    const at = line.indexOf(search);
    if (at > 0) return line.slice(0, at).trim();
  }
  return "";
}

// TextParserHelper.Assignment(List<string>, ResultFuncData): every marker line
// opens a block that runs until the next marker with the same head key, and
// nested command ranges inside a block are kept whole.
function diceBranches(contents: readonly string[], config: TextParserConfigData) {
  const blocks: { field: string; lines: string[] }[] = [];
  for (let index = 0; index < contents.length; index++) {
    const line = contents[index];
    const branch = branchOrder.find((entry) => hasKeyword(config, line, entry.marker));
    if (!branch) continue;
    const head = headKey(line, branch.marker, config);
    const collected: string[] = [];
    let next = index + 1;
    while (next < contents.length) {
      const range = commandRangeLines(contents.slice(next));
      if (range.length) {
        collected.push(...range);
        next += range.length;
        continue;
      }
      const end = branchOrder.find((entry) => hasKeyword(config, contents[next], entry.marker));
      if (end && headKey(contents[next], end.marker, config) === head) break;
      collected.push(contents[next]);
      next += 1;
    }
    blocks.push({ field: branch.field, lines: collected });
    index = next - 1;
  }
  return blocks;
}

function diceExpected(unit: Unit, config: TextParserConfigData): Expected | undefined {
  const contents = unit.contents ?? [];
  // DiceCheckCommandLine.ParseCommand reads the check parameters from Contents[0]
  // and returns no action when that header holds no usable attribute.
  if (!contents.length) return { family: "none" };
  const branches: DiceBranch[] = [];
  for (const block of diceBranches(contents.slice(1), config)) {
    const inner: Expected[] = [];
    const units = scanLines(block.lines, config);
    // Only a block whose every line compiled to an action can prove an extra
    // stored action is stale; an unconverted line may own it.
    let complete = units.reduce((sum, unit) => sum + unit.lines.length, 0) === block.lines.length;
    for (const child of units) {
      const expected = expectedOf(child, config);
      if (!expected || expected.family === "none") {
        complete = false;
        continue;
      }
      inner.push(expected);
    }
    branches.push({ field: block.field, expected: inner, complete });
  }
  return { family: "dice", branches };
}

function expectedOf(unit: Unit, config: TextParserConfigData): Expected | undefined {
  switch (unit.kind) {
    case "dialog":
      return dialogExpected(unit, config);
    case "action":
      return actionExpected(unit, config);
    case "range": {
      const start = unit.startLine ?? "";
      let target: string | undefined;
      for (const binding of config.rangeCommands) {
        if (binding.keys.some((key) => hasKeyword(config, start, key))) target = binding.target;
      }
      if (target !== "Game.TextParser.DiceCheckCommandLine") return undefined;
      return diceExpected(unit, config);
    }
    default:
      return undefined;
  }
}

function actualOf(action: Row): Actual | undefined {
  const type = text(action.__type).split(",")[0].trim();
  switch (type) {
    case "GamePlayEvent.ShowNarratorOption":
      return {
        family: "dialog",
        narrator: true,
        text: text(object(action.Localization_Des)?.InputText),
        hero: false,
        npc: "",
        node: "",
        field: ".Localization_Des.InputText",
      };
    case "GamePlayEvent.TimeLine.NpcEachDialogOption": {
      const dialogs = array(action.Dialogs);
      const data = object(object(dialogs[0])?.Data);
      // UIDialogBoxElement.EType.Expression (1) plays an emote, even when ExpressionBox is zero.
      if (dialogs.length === 1 && data?.ShowType === 1 && data.IsNarrator !== true) return undefined;
      const role = object(data?.Target_Role);
      return {
        family: "dialog",
        narrator: false,
        text: text(object(data?.Localization_DesKey)?.InputText),
        hero: role?.IsHero === true,
        npc: text(role?.TargetNpcKey),
        node: text(role?.TargetNodeKey),
        field: ".Dialogs[0].Data.Localization_DesKey.InputText",
      };
    }
    case "GamePlayEvent.Drop.AddItemOption": {
      const ids = array(action.Ids).filter((id): id is number => typeof id === "number" && Number.isSafeInteger(id));
      // AddItemOption.Run grants Ids when that list is non-empty, otherwise Id.
      return { family: "item", ids: ids.length ? ids : [typeof action.Id === "number" ? action.Id : 0], field: ids.length ? ".Ids" : ".Id" };
    }
    case "GamePlayEvent.Record.SaveRecordOption": {
      // SaveRecord uses separate keys for ERecordType.Element (0) and Player (2).
      if (action.RecordType === 0 || action.RecordType === 2) return undefined;
      const custom = action.UseCustomWorldKey === true;
      return { family: "record", key: text(custom ? action.CustomWorldKey : action.WorldKey), field: custom ? ".CustomWorldKey" : ".WorldKey" };
    }
    case "GamePlayEvent.DiceCheckOption": {
      const results = object(action.ConfigResultFuncs);
      return {
        family: "dice",
        branches: ["GreatSuccessOpts", "GreatFailOpts", "SuccessOpts", "FailOpts"].map((field) => ({
          field,
          actions: array(results?.[field]).map(object).filter((row): row is Row => !!row),
        })),
      };
    }
    default:
      return undefined;
  }
}

function joinList(items: string[]) {
  if (items.length < 2) return items.join("");
  return items.slice(0, -1).join(", ") + " and " + items[items.length - 1];
}

function describe(expected: Expected): string {
  switch (expected.family) {
    case "dialog":
      return (expected.narrator ? "the narration " : JSON.stringify(expected.role ?? "") + "'s dialogue ") + JSON.stringify(expected.text);
    case "item":
      return "the item grant " + JSON.stringify(expected.spec);
    case "record":
      return "the record key " + JSON.stringify(expected.key);
    default:
      return "an action";
  }
}

function describeActual(actual: Actual): string {
  switch (actual.family) {
    case "dialog":
      return actual.narrator
        ? "the narration " + JSON.stringify(actual.text)
        : (actual.hero ? "the 主人公 dialogue " : JSON.stringify(actual.node || actual.npc) + "'s dialogue ") + JSON.stringify(actual.text);
    case "item":
      return "the item grant " + JSON.stringify(actual.ids);
    case "record":
      return "the record key " + JSON.stringify(actual.key);
    default:
      return "a dice check";
  }
}

// Per-command record payload: the source lines each List entry was built from.
function recordLines(record: Row): string[] | undefined {
  const type = text(record.__type).split(",")[0].trim();
  if (type === "Game.TextParser.DialogueCommandLine") {
    return [text(record.RoleCommand), ...text(record.Text).split("\n")];
  }
  if (type === "Game.TextParser.ActionCommandLine") return [text(record.Command)];
  if (typeof record.StartLine === "string") {
    // RangeTextParser stores the contents without the range's own end line.
    const start = text(record.StartLine);
    return [start, ...strings(record.Contents), start.split("->").join("-<")];
  }
  if (typeof record.CommonContent === "string") return [record.CommonContent, ...strings(record.Contents)];
  return undefined;
}

export type GeneratedDialogue = {
  index: number;
  line: number;
  kind: "dialogue" | "narration";
  record: Row;
  slot: Row;
  speaker?: Row;
  blackScreen?: boolean;
};

function sameLines(left: readonly string[], right: readonly string[]) {
  return left.length === right.length && left.every((line, index) => line === right[index]);
}

export function generatedDialogues(option: Row, config: TextParserConfigData, includeBlackScreen = false): GeneratedDialogue[] {
  const lines = contentLines(option.Content);
  const units = scanLines(lines, config);
  const records = array(option.List), actions = array(option.OptLines);
  // GetParserList emits at most one action per List entry. Missing actions make
  // positional correspondence unsafe, even if some display strings match.
  if (units.length !== records.length || records.length !== actions.length ||
      lines.slice(units.reduce((count, unit) => count + unit.lines.length, 0)).some(Boolean)) return [];
  const result: GeneratedDialogue[] = [];
  for (const [index, unit] of units.entries()) {
    const record = object(records[index]), action = object(actions[index]);
    if (!record || !action) return [];
    const actual = actualOf(action);
    if (unit.kind !== "dialog") {
      const stored = recordLines(record);
      if (!stored || !sameLines(unit.lines, stored) || actual?.family === "dialog") return [];
      continue;
    }
    if (text(record.__type).split(",")[0] !== "Game.TextParser.DialogueCommandLine" ||
        record.RoleCommand !== unit.roleLine || (record.Text ?? "") !== unit.body) return [];
    const expected = dialogExpected(unit, config);
    if (expected.family === "none" && text(action.__type).split(",")[0] === "GamePlayEvent.TimeLine.ShowBlackScreenOption") {
      const slot = object(action.Localization_Des);
      if (!slot || slot.InputText !== unit.body) return [];
      if (includeBlackScreen && typeof record.Text === "string" && unit.lines.length > 1)
        result.push({ index, line: unit.line, kind: "narration", record, slot, blackScreen: true });
      continue;
    }
    if (expected.family !== "dialog" || actual?.family !== "dialog" || expected.narrator !== actual.narrator ||
        expected.text !== actual.text || !matchesSpeaker(expected, actual)) return [];
    const dialogs = array(action.Dialogs);
    const data = object(object(dialogs[0])?.Data);
    if (!expected.narrator && (dialogs.length !== 1 || data?.IsNarrator === true)) return [];
    const slot = object(expected.narrator ? action.Localization_Des : data?.Localization_DesKey);
    if (slot && typeof slot.InputText === "string" && typeof record.Text === "string" && unit.lines.length > 1) {
      result.push({ index, line: unit.line, kind: expected.narrator ? "narration" : "dialogue", record, slot,
        speaker: expected.narrator ? undefined : object(data?.Target_Role) });
    }
  }
  return result;
}

export function rewriteGeneratedDialogue(content: string, edits: ReadonlyMap<number, string>, config: TextParserConfigData) {
  const units = scanLines(contentLines(content), config);
  const breaks = [...content.matchAll(/\r\n|\r|\n/gu)];
  let next = content;
  for (const [index, body] of [...edits].sort(([a], [b]) => b - a)) {
    const unit = units[index];
    const newline = unit && breaks[unit.line - 1];
    if (unit?.kind !== "dialog" || unit.lines.length < 2 || !newline) return undefined;
    const start = newline.index + newline[0].length;
    const end = breaks[unit.line + unit.lines.length - 2]?.index ?? content.length;
    next = next.slice(0, start) + body.replaceAll("\n", newline[0]) + next.slice(end);
  }
  const parsed = scanLines(contentLines(next), config);
  if (parsed.length !== units.length) return undefined;
  const unchanged = units.every((unit, index) => {
    const after = parsed[index];
    const body = edits.get(index);
    return body === undefined ? unit.kind === after.kind && sameLines(unit.lines, after.lines)
      : after.kind === "dialog" && unit.roleLine === after.roleLine && after.body === body;
  });
  return unchanged ? next : undefined;
}

// MODHelper.EditorConfigItemList holds ItemName.InputText + "_" + the record's
// config name; GetIds compares a source name with that first part and returns the
// item's unique id. Anything the source cannot name is reported as unconvertible.
class ItemNames {
  private byName = new Map<string, number[]>();
  private ids = new Set<number>();
  private loaded = false;

  private readonly root: string;
  private readonly assets: string;

  constructor(root: string, assets: string) {
    this.root = root;
    this.assets = assets;
  }

  async load(signal?: AbortSignal) {
    if (this.loaded) return;
    this.loaded = true;
    const directories = [
      join(this.root, "Assets", "Resources", "Config", "Game", "Item"),
      ...shippedConfigs(this.assets).map((config) => join(config, "Game", "Item")),
    ];
    for (const directory of directories) {
      let files: string[];
      try {
        files = (await readdir(directory, { withFileTypes: true }))
          .filter((entry) => entry.isFile() && /\.txt$/i.test(entry.name))
          .map((entry) => entry.name);
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code ?? "";
        if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
        continue;
      }
      for (const name of files) {
        signal?.throwIfAborted();
        let doc: Row | undefined;
        try {
          doc = parseEs3(await readFile(join(directory, name), "utf8"));
        } catch (error) {
          if (signal?.aborted) throw error;
          const code = (error as NodeJS.ErrnoException).code ?? "";
          if (!["ENOENT", "ENOTDIR", "EACCES", "EPERM"].includes(code)) throw error;
          continue;
        }
        const record = object(object(doc?.Data)?.value);
        if (!record) continue;
        const id = itemEffectiveId(record);
        if (typeof id !== "number" || !Number.isSafeInteger(id)) continue;
        this.ids.add(id);
        const itemName = object(record.ItemName)?.InputText;
        if (typeof itemName !== "string" || !itemName) continue;
        const list = this.byName.get(itemName) ?? [];
        if (!list.includes(id)) list.push(id);
        this.byName.set(itemName, list);
      }
    }
  }

  resolve(spec: string) {
    const names = trimColons(spec).split("|");
    const ids: number[] = [];
    const unconvertible: string[] = [];
    for (const raw of names) {
      const name = raw.trim();
      const exact = this.byName.get(name);
      // Several records with one name leave GetIds' first-match order unknown.
      if (exact && exact.length === 1) {
        ids.push(exact[0]);
        continue;
      }
      if (exact && exact.length > 1) return { ambiguous: true, ids: [], unconvertible: [] };
      const numeric = /^\d+$/u.test(name) ? Number(name) : undefined;
      if (numeric !== undefined && this.ids.has(numeric)) {
        ids.push(numeric);
        continue;
      }
      // GetIds falls back to a name that contains the text; the id it returns is
      // the record's config name, so the result stays unverified here.
      for (const known of this.byName.keys()) if (known.includes(name)) return { ambiguous: true, ids: [], unconvertible: [] };
      if (name) unconvertible.push(name);
    }
    return { ambiguous: false, ids, unconvertible };
  }
}

function itemSpecs(expected: Expected | undefined, into: string[]) {
  if (!expected) return;
  if (expected.family === "item") into.push(expected.spec);
  if (expected.family === "dice") for (const branch of expected.branches) for (const entry of branch.expected) itemSpecs(entry, into);
}

interface Compiled {
  readonly target: Target;
  readonly units: Unit[];
  readonly expected: (Expected | undefined)[];
}

export class TextCommandChecks {
  private targets: Target[] = [];

  private readonly root: string;
  private readonly report: Findings;

  constructor(root: string, report: Findings) {
    this.root = root;
    this.report = report;
  }

  inspect(option: Row, location: string) {
    this.targets.push({ option, location });
  }

  async resolve(
    assets: string | undefined,
    note: (source: string, message: string) => void,
    signal?: AbortSignal,
  ) {
    if (!assets || !this.targets.length) return;
    const config = await loadTextParserConfig(assets);
    // Without the game's binding file this check cannot replay ParseScript, so it
    // stays silent instead of reporting every project against guessed rules.
    if (!config) return;
    const compiled: Compiled[] = this.targets.map((target) => {
      const units = scanLines(contentLines(target.option.Content), config);
      return { target, units, expected: units.map((unit) => expectedOf(unit, config)) };
    });
    const specs: string[] = [];
    for (const { expected } of compiled) for (const entry of expected) itemSpecs(entry, specs);
    const items = new ItemNames(this.root, assets);
    if (specs.length) await items.load(signal);
    for (const entry of compiled) this.checkOption(entry, config, items, note);
  }

  // Every diagnostic names the room file and text action, the Content line, and
  // the field of the action OptLines executes.
  //
  // The comparison is between the current Content and OptLines, because those are
  // the two values the game uses: ParseScript reads Content, and Run executes
  // OptLines. The stored command record List is only quoted as evidence when it
  // still holds older source lines; it never decides whether a difference exists.
  private checkOption(
    { target, units, expected }: Compiled,
    config: TextParserConfigData,
    items: ItemNames,
    note: (source: string, message: string) => void,
  ) {
    const actual = array(target.option.OptLines);
    let cursor = 0;
    for (const [index, unit] of units.entries()) {
      const wanted = expected[index];
      if (!wanted || wanted.family === "none") continue;
      // What the stored command record List[index] compiles to.
      const recorded = this.listExpected(target, index, config);
      const found = actual
        .slice(cursor)
        .map((row, offset) => ({ row: object(row) ?? {}, actual: actualOf(object(row) ?? {}), index: cursor + offset }))
        .find((entry) => entry.actual?.family === wanted.family);
      if (!found || !found.actual) {
        if (!recorded || recorded.family === "none") continue;
        const stored = actual.map((row) => actualOf(object(row) ?? {})).find((entry) => !!entry && this.sameAs(recorded, entry, items));
        if (!stored) continue;
        this.report.errors.push(
          target.location + ".OptLines: Content line " + unit.line + " (" + JSON.stringify(unit.lines[0]) + ") compiles to " +
          describe(wanted) + ", but OptLines holds no remaining action of that kind. TextParserOption.Run executes OptLines only, " +
          "so the player does not get this line's effect.",
        );
        continue;
      }
      // ParseScript writes List and OptLines in one pass and Run executes
      // OptLines only, so a source line that compiles to another action than the
      // stored one is a difference the player sees, whether or not the stored
      // record List happens to agree with OptLines.
      const at = target.location + ".OptLines[" + found.index + "]";
      const evidence = this.evidence(target, unit, index, config);
      if (wanted.family === "dice" && found.actual.family === "dice") {
        this.compareDice(wanted, found.actual, at, unit, evidence, items);
      } else if (wanted.family !== "dice" && found.actual.family !== "dice") {
        const detachedText = wanted.family === "dialog" ? detachedColorText(units, index, wanted.text) : undefined;
        this.compareAction(wanted, found.actual, at, unit, evidence, found.row, items, note, detachedText);
      }
      cursor = found.index + 1;
    }
  }

  // The action the stored List entry would produce, read the same way ParseScript
  // reads Content.
  private listExpected(target: Target, index: number, config: TextParserConfigData): Expected | undefined {
    const record = object(array(target.option.List)[index]);
    if (!record) return undefined;
    const payload = recordLines(record);
    if (!payload) return undefined;
    const units = scanLines([payload[0], ...payload.slice(1)], config);
    if (units.length !== 1) return undefined;
    return expectedOf(units[0], config);
  }

  // True when a command record and an executed action describe the same effect.
  private sameAs(expected: Expected, actual: Actual, items: ItemNames): boolean {
    if (expected.family !== actual.family) return false;
    if (expected.family === "dialog" && actual.family === "dialog") {
      return expected.narrator === actual.narrator && sameText(expected.text, actual.text, expected.narrator) &&
        matchesSpeaker(expected, actual);
    }
    if (expected.family === "item" && actual.family === "item") {
      const resolved = items.resolve(expected.spec);
      if (resolved.ambiguous) return false;
      const ids = resolved.ids.length ? resolved.ids : [0];
      return ids.length === actual.ids.length && ids.every((id, index) => actual.ids[index] === id);
    }
    if (expected.family === "record" && actual.family === "record") return expected.key === actual.key;
    if (expected.family === "dice" && actual.family === "dice") {
      return expected.branches.every((branch) => {
        const stored = actual.branches.find((entry) => entry.field === branch.field);
        if (!stored) return false;
        const actions = stored.actions.map((row) => actualOf(row)).filter((entry): entry is Actual => !!entry);
        return this.branchProblem(branch.expected, actions, items, branch.complete) === undefined;
      });
    }
    return false;
  }

  // Records the parsed command line each List entry was built from, so a source
  // edit that left List stale is named as evidence in the same diagnostic.
  private evidence(target: Target, unit: Unit, index: number, config: TextParserConfigData) {
    const list = array(target.option.List);
    const record = object(list[index]);
    const payload = record ? recordLines(record) : undefined;
    if (!payload) return "";
    // ParseScript rebuilds List and the source compiles both ways, so the record
    // is stale only when its lines still produce another action than the current
    // source line. A dialogue record with an empty Text keeps one trailing empty
    // line the source line has no counterpart for, and both read as the same
    // dialogue, so compare the compiled actions instead of the raw text.
    if (sameExpected(this.listExpected(target, index, config), expectedOf(unit, config))) return "";
    return " The command record List[" + index + "] still holds " + JSON.stringify(payload.join(" / ")) +
      " instead of the source lines, so that record was not rebuilt either.";
  }

  private compareAction(
    expected: Exclude<Expected, { family: "none" } | { family: "dice" }>,
    actual: Exclude<Actual, { family: "dice" }>,
    at: string,
    unit: Unit,
    evidence: string,
    row: Row,
    items: ItemNames,
    note: (source: string, message: string) => void,
    detachedText: string | undefined,
  ) {
    if (expected.family === "dialog" && actual.family === "dialog") {
      const where = at + actual.field;
      if (expected.narrator !== actual.narrator) {
        this.report.errors.push(
          where + ": Content line " + unit.line + " (" + JSON.stringify(unit.lines[0]) + ") compiles to " + describe(expected) +
          ", but the executed action is " + describeActual(actual) +
          ". TextParserOption.Run plays OptLines, so the player still gets the stored form." + evidence,
        );
        return;
      }
      if (!sameText(expected.text, actual.text, expected.narrator)) {
        const sourceMatchesStored = detachedText !== undefined
          ? detachedText === actual.text
          : expected.narrator && addsBlankNarratorSteps(expected.text, actual.text);
        const rebuildRisk = matchesSpeaker(expected, actual) && sourceMatchesStored;
        const report = rebuildRisk ? this.report.warnings : this.report.errors;
        const consequence = rebuildRisk
          ? " Rebuilding OptLines from this Content can change the displayed text or how the narrator advances."
          : " TextParserOption.Run plays OptLines, so the player still reads the stored text.";
        report.push(
          where + ": Content line " + unit.line + " (" + JSON.stringify(unit.lines[0]) + ") reads " +
          JSON.stringify(expected.text) + ", but the executed action still holds " + JSON.stringify(actual.text) +
          "." + consequence + evidence,
        );
        return;
      }
      if (!matchesSpeaker(expected, actual)) {
        this.report.errors.push(
          at + ".Dialogs[0].Data.Target_Role: Content line " + unit.line + " (" + JSON.stringify(unit.lines[0]) +
          ") speaks as " + JSON.stringify(expected.role) + ", but the executed dialogue is addressed through " +
          JSON.stringify(actual.hero ? "主人公" : actual.node || actual.npc || null) +
          ". TextParserOption.Run plays OptLines, so the player still sees the stored speaker." + evidence,
        );
      }
      return;
    }
    if (expected.family === "item" && actual.family === "item") {
      const resolved = items.resolve(expected.spec);
      if (resolved.unconvertible.length) {
        // Attach to the item reference the existing check already reports for this
        // action, so no second line is added for the same field.
        const firstId = Array.isArray(row.Ids) && row.Ids.length ? ".Ids[0]" : ".Id";
        note(at + firstId,
          "The source command " + JSON.stringify(unit.command ?? "") + " (Content line " + unit.line + ") names " +
          JSON.stringify(resolved.unconvertible.join("|")) + "; ParseScript resolves item names through " +
          "MODHelper.EditorConfigItemList, and no item record in this project or the installed game has that name, so " +
          "ParseScript keeps the action's default Id 0 and adds no Ids entry.");
      }
      if (resolved.ambiguous) return;
      const expectedIds = resolved.ids.length ? resolved.ids : [0];
      const differs = expectedIds.length !== actual.ids.length || expectedIds.some((id, index) => actual.ids[index] !== id);
      if (differs) {
        this.report.errors.push(
          at + actual.field + ": the source command " + JSON.stringify(unit.command ?? "") + " (Content line " + unit.line +
          ") asks for item " + JSON.stringify(expectedIds) + ", but the executed AddItemOption still grants " +
          JSON.stringify(actual.ids) + ". AddItemOption.Run grants Ids when that list is non-empty and otherwise Id, so " +
          "the player still receives " + JSON.stringify(actual.ids) + "." + evidence,
        );
      }
      return;
    }
    if (expected.family === "record" && actual.family === "record" && expected.key !== actual.key) {
      this.report.errors.push(
        at + actual.field + ": the source command " + JSON.stringify(unit.command ?? "") + " (Content line " + unit.line +
        ") stores record " + JSON.stringify(expected.key) + ", but the executed SaveRecordOption still stores " +
        JSON.stringify(actual.key) + ". SaveRecordOption.Run writes the stored key, so the player still writes the old one." +
        evidence,
      );
    }
  }

  // DiceCheckOption.Run triggers one stored list by result. Branch membership and
  // in-branch order are compared separately, so a swap is found even when the
  // top-level action count stays the same.
  private compareDice(
    expected: Extract<Expected, { family: "dice" }>,
    actual: Extract<Actual, { family: "dice" }>,
    at: string,
    unit: Unit,
    evidence: string,
    items: ItemNames,
  ) {
    const labels: Record<string, string> = {
      GreatSuccessOpts: "大成功事件",
      GreatFailOpts: "大失败事件",
      SuccessOpts: "成功事件",
      FailOpts: "失败事件",
    };
    for (const branch of expected.branches) {
      const stored = actual.branches.find((entry) => entry.field === branch.field);
      if (!stored) continue;
      const storedActions = stored.actions
        .map((row) => actualOf(row))
        .filter((entry): entry is Actual => !!entry);
      const problem = this.branchProblem(branch.expected, storedActions, items, branch.complete);
      if (!problem) continue;
      const expectedText = joinList(branch.expected.map((entry) => describe(entry))) || "no action";
      const storedText = joinList(storedActions.map((entry) => describeActual(entry))) || "no action";
      this.report.errors.push(
        at + ".ConfigResultFuncs." + branch.field + ": the source's " + (labels[branch.field] ?? branch.field) +
        " block now holds " + expectedText + ", but the executed branch " + problem + " (stored: " + storedText +
        "). DiceCheckOption.Run triggers the stored list for that result, so the player still walks the old branch even " +
        "though the number of top-level actions in OptLines is unchanged." + evidence,
      );
    }
  }

  private branchProblem(wanted: Expected[], stored: Actual[], items: ItemNames, complete: boolean) {
    let cursor = 0;
    const matched = new Set<number>();
    for (const entry of wanted) {
      const index = stored.findIndex((actual, offset) => offset >= cursor && actual.family === entry.family);
      if (index < 0) return "holds no action for " + describe(entry);
      const actual = stored[index];
      matched.add(index);
      cursor = index + 1;
      if (entry.family === "dialog" && actual.family === "dialog") {
        if (entry.narrator !== actual.narrator || !sameText(entry.text, actual.text, entry.narrator))
          return "starts with " + describeActual(actual) + " instead of " + describe(entry);
      } else if (entry.family === "item" && actual.family === "item") {
        const resolved = items.resolve(entry.spec);
        if (resolved.ambiguous) continue;
        const ids = resolved.ids.length ? resolved.ids : [0];
        if (ids.join(",") !== actual.ids.join(","))
          return "holds " + describeActual(actual) + " instead of " + describe(entry);
      } else if (entry.family === "record" && actual.family === "record") {
        if (entry.key !== actual.key)
          return "holds " + describeActual(actual) + " instead of " + describe(entry);
      } else if (entry.family === "dice" && actual.family === "dice") {
        // A nested check is not compared here; its own fields stay unverified.
        continue;
      }
    }
    // The game runs every stored action, so an action the current source no
    // longer produces is stale even when each source line still has a match.
    if (complete) {
      const leftover = stored.findIndex((_, index) => !matched.has(index));
      if (leftover >= 0) return "still executes " + describeActual(stored[leftover]) + " that the source no longer produces";
    }
    return undefined;
  }
}

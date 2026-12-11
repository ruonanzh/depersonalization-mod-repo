import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ProfileFieldChange } from "./apply-profile-fields";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document";
import { localizedPageWorkbooks } from "./localized-page-workbooks";
import { configDir, isSafeSegment, PROJECT_NAME } from "./native-project";
import { visitRecords } from "./native-references";
import { generatedDialogues, rewriteGeneratedDialogue, type GeneratedDialogue, type TextParserConfigData } from "./native-text-parser";
import { object } from "./room-design";

type Row = Record<string, unknown>;
type Generated = GeneratedDialogue & { option: Row };
type EventTextField = { field: string; location: string; text: string; slot: Row; sourceLine?: number; generated?: Generated };
type TextSource = { kind: "module" } | { kind: "room" } | { kind: "game"; table: keyof typeof gameRoots };

const workbook = `${configDir}/GameModules/Localization_EventText.xlsx`;
const modules = /^GameModules\/([^/]+)\/(?:ModuleForm\.txt|Room\/([^/]+)\.txt)$/u;
const game = /^Game\/(Item|Magic|Buff|BattleSkill|MonsterBattleSkill)\/([^/]+)\.txt$/u;
const locationPattern = /^[A-Za-z_][A-Za-z_0-9]*(?:\.(?:[A-Za-z_][A-Za-z_0-9]*|-?\d+)|\[\d+\])*$/u;
const generatedPattern = /\.List\[\d+\]\.Text$/u;
const roomTypes = new Set(["TextRoomConfig", "ExploreRoomConfig", "MapRoomConfig"]);
const terrainTypes = new Set(["MOD_Data_BaseUnit", "MOD_Data_Node", "MOD_Data_Npc", "MOD_Data_Door"]);
const gameRoots = {
  Item: { type: "MOD.ItemData", paths: ["ConfigData", "EndingOpts", "GetItemOpts", "ThrowConfigData"] },
  Magic: { type: "MOD.MagicData", paths: ["MagicEffectList", "EffectShow"] },
  Buff: { type: "MOD.BuffTableData", paths: ["Events"] },
  BattleSkill: { type: "MOD.BattleSkillTableData", paths: ["EffectList"] },
  MonsterBattleSkill: { type: "MOD.BattleSkillTableData", paths: ["EffectList"] },
} as const;

function shape(path: string): TextSource | undefined {
  const inModule = modules.exec(path);
  if (inModule && isSafeSegment(inModule[1]) && (inModule[2] === undefined || isSafeSegment(inModule[2])))
    return inModule[2] === undefined ? { kind: "module" } : { kind: "room" };
  const inGame = game.exec(path);
  if (inGame && isSafeSegment(inGame[2])) return { kind: "game", table: inGame[1] as keyof typeof gameRoots };
}

export function isEventTextField(field: unknown): field is `eventtext/${string}` {
  return typeof field === "string" && field.startsWith("eventtext/");
}

export function isGeneratedEventTextField(field: unknown): boolean {
  return isEventTextField(field) && generatedPattern.test(field);
}

function splitField(field: unknown) {
  if (!isEventTextField(field)) return undefined;
  const delimiter = field.lastIndexOf("/");
  const file = field.slice("eventtext/".length, delimiter);
  return shape(file) && locationPattern.test(field.slice(delimiter + 1)) ? file : undefined;
}

function type(row: Row | undefined) {
  return typeof row?.__type === "string" ? row.__type.split(",")[0] : undefined;
}

function within(path: string, parent: string) {
  return path === parent || path.startsWith(`${parent}.`) || path.startsWith(`${parent}[`);
}

export function eventTextFields(data: Row, file: string, parser?: TextParserConfigData): Map<string, EventTextField> {
  const fields = new Map<string, EventTextField>();
  const source = shape(file);
  if (!source) return fields;

  function add(path: string, value: unknown, generated?: Generated) {
    const slot = object(value), location = path.slice(1);
    if (!slot || (typeof slot.InputText !== "string" && slot.InputText !== null) ||
        slot.SheetKey || slot.Characteristic || !locationPattern.test(location)) return;
    const field = `eventtext/${file}/${location}`;
    fields.set(field, { field, location, text: slot.InputText ?? "", slot, sourceLine: generated?.line, generated });
  }
  // Each registered leaf has a native reader. Array paths also cover records
  // that ES3 stores without an explicit child type under a declared list.
  function slots(row: unknown, path: string, name: string) {
    const [head, ...rest] = name.split(".");
    const isList = head.endsWith("[]");
    const key = isList ? head.slice(0, -2) : head;
    const value = object(row)?.[key];
    const current = `${path}.${key}`;
    function child(value: unknown, at: string) {
      if (rest.length) slots(value, at, rest.join("."));
      else add(at, value);
    }
    if (isList) {
      if (Array.isArray(value)) value.forEach((entry, index) => child(entry, `${current}[${index}]`));
    } else child(value, current);
  }

  const roots: string[] = [];
  const hidden: string[] = [];
  if (source.kind === "room") {
    const room = object(object(data.Room)?.value);
    if (!roomTypes.has(type(room) ?? "")) return fields;
    roots.push(".Design.value");
  } else if (source.kind === "module") {
    const module = object(object(data.Module)?.value);
    const intro = object(module?.IntroduceConfig);
    if (!module || !isSafeSegment(typeof module.ModuleKey === "string" ? module.ModuleKey : "")) return fields;
    const introPath = ".Module.value.IntroduceConfig";
    for (const key of ["RuleDes", "ModuleAuthor"]) slots(intro, introPath, key);
    roots.push(`${introPath}.BeforeStartConfig`, ".Module.value.Shop");
  } else {
    const container = object(data.Data);
    const record = object(container?.value);
    const gameRoot = gameRoots[source.table];
    if (!record || (type(record) ?? type(container)) !== gameRoot.type) return fields;
    for (const key of gameRoot.paths) roots.push(`.Data.value.${key}`);
  }

  function generated(row: Row, path: string, includeRegular: boolean) {
    hidden.push(`${path}.List`, `${path}.OptLines`);
    if (!parser) return;
    for (const line of generatedDialogues(row, parser, true)) {
      if (includeRegular || line.blackScreen) add(`${path}.List[${line.index}].Text`, line.slot, { ...line, option: row });
    }
  }
  function showContent(row: Row, path: string, standalone = false) {
    slots(row, path, "OverrideTitle");
    if (source?.kind !== "room" || !standalone) {
      for (const key of ["Localization_ShowDesList[]", "Options[].Localization_Description", "Options[].Localization_OptionTip"])
        slots(row, path, key);
    }
  }

  visitRecords(data, "", (row, path) => {
    if (!roots.some(root => within(path, root)) || hidden.some(parent => within(path, parent))) return;
    const className = type(row);
    if (source.kind === "room" && terrainTypes.has(className ?? "")) {
      slots(row, path, "EventData.Scenario.Data.ScenarioTitle");
      slots(row, path, "EventData.Scenario.Data.ScenarioDescriptions[].Value");
    }
    if (source.kind === "module" && /^\.Module\.value\.Shop\[\d+\]$/u.test(path) && row.OverridePriceConfig !== true)
      hidden.push(`${path}.PriceSucOpt`, `${path}.PriceFailOpt`);
    if (source.kind === "game" && source.table === "Item" &&
        /^\.Data\.value\.(?:ConfigData\[\d+\]|ThrowConfigData)$/u.test(path) && row.ConfigResultFuncs != null) {
      hidden.push(`${path}.ResultFuncs`);
      if (object(row.ConfigResultFuncs)?.IgnoreGreatResult !== true)
        hidden.push(`${path}.ConfigResultFuncs.GreatSuccessOpts`, `${path}.ConfigResultFuncs.GreatFailOpts`);
    }
    // The native wrapper runs TextParser, while Options only regenerate it in the editor.
    if (className === "GamePlayEvent.OptionsToCommandLine") {
      hidden.push(`${path}.Options`);
      const textParser = object(row.TextParser);
      if (textParser && !type(textParser)) generated(textParser, `${path}.TextParser`, source.kind !== "room");
    }
    if (className === "GamePlayEvent.TextParserOption") generated(row, path, source.kind !== "room");

    switch (className) {
      case "MOD_Data_Door":
        for (const key of ["Localization_ButtonName", "Localization_ButtonDes"]) slots(row, path, key);
        break;
      case "GamePlayEvent.TimeLine.NpcEachDialogOption":
        slots(row, path, "Dialogs[].Data.Override_Localization_Name");
        if (source.kind !== "room") slots(row, path, "Dialogs[].Data.Localization_DesKey");
        break;
      case "GamePlayEvent.ShowNarratorOption":
        if (source.kind !== "room") slots(row, path, "Localization_Des");
        break;
      case "GamePlayEvent.TimeLine.ShowBlackScreenOption":
        slots(row, path, "Localization_Des");
        break;
      case "GamePlayEvent.ClearAvgShowContent":
      case "GamePlayEvent.ModuleGamePlay.ClearAvgShowContent":
      case "GamePlayEvent.Event.CheckSelectOption":
        slots(row, path, "Title");
        break;
      case "GamePlayEvent.SwitchAvgCoverOption":
      case "GamePlayEvent.ExploreOpenAVGOption":
        slots(row, path, "CoverTitle");
        break;
      case "GamePlayEvent.ShowHintPanelOption":
        slots(row, path, "LocalizationKey_Des");
        break;
      case "GamePlayEvent.ShowMsgInfoOption":
        for (const key of ["LocalizationKey_ShowDes", "LocalizationKey_ConfirmDes", "LocalizationKey_CancelDes"]) slots(row, path, key);
        break;
      case "GamePlayEvent.ShowFullScreenEventInfoOption":
        slots(row, path, "Localization_Name");
        slots(row, path, Array.isArray(row.Texts) && row.Texts.length ? "Texts[].Localization_Desc" : "DesKeyList[]");
        break;
      case "GamePlayEvent.ShowContentOption": {
        slots(row, path, "Data.Localization_Name");
        const contents = object(row.Data)?.Contents;
        if (Array.isArray(contents)) contents.forEach((value, index) => {
          const content = object(value);
          if (content && !type(content)) showContent(content, `${path}.Data.Contents[${index}]`);
        });
        break;
      }
      case "GamePlayEvent.ShowContent":
        showContent(row, path, true);
        break;
      case "GamePlayEvent.TimeLine.ShowStoryTimePanelOption":
        slots(row, path, "MutiDescList[].Infos[].Localization_Desc");
        break;
      case "TextStoryData":
        slots(row, path, "Texts[].Localization_Desc");
        break;
      case "GamePlayEvent.ShowSelectPanelOption":
        if (source.kind !== "room") {
          const options = row.NOptions == null ? "Options" : "NOptions";
          slots(row, path, `${options}[].Localization_Description`);
          slots(row, path, `${options}[].Localization_OptionTip`);
        }
        slots(row, path, "Skills[].Localization_TipDes");
        break;
      case "GamePlayEvent.ShowEventSelectOption":
        if (source.kind !== "room") {
          for (const key of ["Localization_Name", "Opts[].Localization_Description", "Opts[].Localization_OptionTip"]) slots(row, path, key);
        }
        break;
      case "GamePlayEvent.ShopSpeakOption":
        slots(row, path, "Content.Localization_Desc");
        break;
      case "GamePlayEvent.ShopSelectOption":
        slots(row, path, "ShopSelects[].Localization_Description");
        slots(row, path, "ShopSelects[].Localization_OptionTip");
        break;
      case "MOD.Buff_ShowConfirmPopup":
        slots(row, path, "ContentLoc");
        if (row.ShowConfirmButtons === true) for (const key of ["ConfirmLoc", "CancelLoc"]) slots(row, path, key);
        break;
      case "MOD.Buff_ShowHUDTextOption":
        slots(row, path, "LocData");
        break;
      case "MOD.PlayHudData": {
        const hud = object(row.HudOption);
        if (hud && !type(hud)) slots(hud, `${path}.HudOption`, hud.UseRandomPool === true ? "RandomPool[]" : "LocData");
        break;
      }
      case "BattleSkillEvent.ShowHUDTextOption":
        slots(row, path, row.UseRandomPool === true ? "RandomPool[]" : "LocData");
        break;
    }
  });
  return fields;
}

export async function planEventTextFields(parent: string, paths: Set<string>, changes: ProfileFieldChange[], parser?: TextParserConfigData) {
  const invalid = "TEXT_ROOM_FIELDS_INVALID: Use unique text-room bindings and valid text.";
  if (!Array.isArray(changes) || !changes.length || changes.length > 32) throw new Error(invalid);
  const project = join(parent, PROJECT_NAME);
  const grouped = new Map<string, ProfileFieldChange[]>();
  const seen = new Set<string>();
  for (const change of changes) {
    const file = splitField(change?.field);
    if (!file || seen.has(change.field) || typeof change.expectedValue !== "string" || typeof change.newValue !== "string" ||
        change.newValue.length > 32767 || /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(change.newValue)) throw new Error(invalid);
    seen.add(change.field);
    const path = `${configDir}/${file}`;
    if (!paths.has(path)) throw new Error(`TEXT_ROOM_NOT_FOUND: ${path}.`);
    const pending = grouped.get(file) ?? [];
    pending.push(change);
    grouped.set(file, pending);
  }
  const localization = localizedPageWorkbooks(project, paths, "event-text");
  const writes: Write[] = [];
  const receipts: { field: string; after: string }[] = [];
  for (const [file, pending] of grouped) {
    const fullPath = join(project, configDir, file);
    const previous = await readFile(fullPath);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const document = es3Document(source, true);
    const fields = eventTextFields(document.data, file, parser);
    const patches: { start: number; end: number; value: string }[] = [];
    const generated = new Map<Row, Map<number, string>>();
    for (const change of pending) {
      const field = fields.get(change.field);
      if (!field) {
        if (isGeneratedEventTextField(change.field))
          throw new Error(`TEXT_ROOM_COMMAND_MISMATCH: Cannot match Content, List, and OptLines for ${change.field}.`);
        throw new Error(`TEXT_ROOM_FIELD_NOT_FOUND: ${change.field}.`);
      }
      if (field.text !== change.expectedValue)
        throw new Error(`TEXT_ROOM_FIELD_CONFLICT: ${change.field} now contains ${JSON.stringify(field.text)}.`);
      receipts.push({ field: change.field, after: change.newValue });
      if (change.newValue === field.text) continue;

      if (field.generated) {
        const { record, option, index } = field.generated;
        const span = document.fields?.get(record)?.get("Text");
        if (!span) throw new Error(`TEXT_ROOM_COMMAND_MISMATCH: Cannot match Content, List, and OptLines for ${change.field}.`);
        patches.push({ start: span[0], end: span[1], value: document.encode(change.newValue) });
        const texts = generated.get(option) ?? new Map<number, string>();
        texts.set(index, change.newValue);
        generated.set(option, texts);
      }
      const span = document.ranges.get(field.slot);
      if (!span) throw new Error(`TEXT_ROOM_FIELD_NOT_FOUND: ${change.field}.`);
      const key = await localization.add(workbook, change.field, field.text, change.newValue, field.slot.TarKey);
      const next = document.revise(field.slot, { InputText: change.newValue, TarKey: key });
      patches.push({ start: span[0], end: span[1], value: document.encode(next) });
    }
    for (const [option, texts] of generated) {
      const span = document.fields?.get(option)?.get("Content");
      const next = parser && typeof option.Content === "string" ? rewriteGeneratedDialogue(option.Content, texts, parser) : undefined;
      if (!span || next === undefined) throw new Error("TEXT_ROOM_COMMAND_CHANGED: The edit changes the command structure or cannot be stored verbatim.");
      patches.push({ start: span[0], end: span[1], value: document.encode(next) });
    }
    if (!patches.length) continue;
    const saved = patches.sort((a, b) => b.start - a.start).reduce((raw, { start, end, value }) => raw.slice(0, start) + value + raw.slice(end), source);
    const readBack = eventTextFields(es3Document(saved).data, file, parser);
    if (pending.some(change => readBack.get(change.field)?.text !== change.newValue))
      throw new Error("TEXT_ROOM_FIELDS_INVALID: Saved room text could not be read back.");
    writes.push({ file: fullPath, bytes: Buffer.from(saved), previous });
  }
  const localized = await localization.plan();
  return { changes: receipts, writes: [...writes, ...localized.writes], overrides: [], workbookChecks: localized.workbookChecks };
}

import { projectDefinition } from "./project-sheets.ts";
import { projectSheets } from "./project-fields.ts";
import { realpath, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { localizationFolders } from "./ending-localization";
import { applyWrites, type Write } from "./copy-room";
import { configDir, PROJECT_NAME, projectTree } from "./native-project";
import {
  eventTextWorkbook,
  localizedPageWorkbooks,
  profileTextKey,
} from "./localized-page-workbooks";
import { modRecordKey } from "./mod-index";
import { openCharacter } from "./character-document.ts";
import { profileDefinition } from "./profile-sheets.ts";
import { openItem } from "./item-document.ts";
import { sheetTextChanges } from "./sheet-document.ts";
import { syncVisualRoomEvents } from "./room-text-fields.ts";

type Request = {
  modRoot: string;
  filePath: string;
  previous: string;
  content: string;
};
export async function saveDocument(
  { modRoot, filePath, previous, content }: Request,
  pictureWrites: Write[] = [],
) {
  const root = join(await realpath(modRoot), PROJECT_NAME);
  const path = relative(root, await realpath(filePath))
    .split(sep)
    .join("/");
  const { document, changes, bookKind, workbook, fieldName, keyFor, transfer } =
    prepareSheet(path, content, previous);
  const file = join(root, path);
  const original = await readFile(file);
  if (original.toString("utf8") !== previous) throw Error("PROJECT_CHANGED");
  // Translation keys can be shared across all four localization folders.
  const folders = changes.length ? localizationFolders.map((folder) => configDir + "/" + folder) : [];
  const entries = await projectTree(
    modRoot,
    undefined,
    (name) =>
      name === path || name === transfer?.file ||
      path.startsWith(name + "/") ||
      folders.some(
        (folder) => name === folder || name.startsWith(folder + "/"),
      ) ||
      (changes.length > 0 && name.startsWith(configDir + "/") && name.endsWith("_OnlyLoad.txt")),
  );
  const paths = new Set(entries.filter((x) => !x.directory).map((x) => x.path));
  if (!paths.has(path)) throw Error("INVALID_SHEET_PATH");
  const books = localizedPageWorkbooks(root, paths, bookKind);
  for (const { field, previous: old, current, manual, event } of changes) {
    if (manual) continue;
    const text = current.InputText ?? "",
      originalKey = current.TarKey || "";
    if (
      text.length > 32767 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(text)
    )
      throw Error("INVALID_TRANSLATION_TEXT");
    const quest = bookKind === "module" && field.startsWith("quest/");
    const key = await books.add(
      event ? eventTextWorkbook : quest ? workbook.replace("Localization_Module_", "Localization_Quest_") : workbook,
      event ? "eventtext/" + path.slice(configDir.length + 1) + "/" + field : fieldName(field),
      old?.InputText ?? "",
      text,
      originalKey,
      keyFor?.(field, text, originalKey),
    );
    if (!keyFor || originalKey) current.TarKey = key;
    // The editor has already synchronized the text. Mirror the new key too.
    if (document.scene?.Room?.value?.__type?.startsWith("VisualRoomConfig,") && field.includes(".EventData.")) {
      const owner = field.split(".EventData.")[0].split(/[.\[\]]/).filter(Boolean);
      syncVisualRoomEvents(document.scene, owner.reduce((v, part) => v?.[part], document.scene));
    }
  }
  const saved = document.encode();
  if (Buffer.byteLength(saved) > 8 * 1024 * 1024)
    throw Error("SHEET_TOO_LARGE");
  const { writes } = await books.plan();
  if (transfer && paths.has(transfer.file)) {
    const file = join(root, transfer.file);
    const previous = await readFile(file);
    const form = projectDefinition("module").open(previous.toString("utf8"));
    const maps = form.data.Data.value.TransferMap?.List;
    const map = maps?.find((m: MapRecord) => m.MapDataKey === transfer.before.MapDataKey);
    if (map) {
      const { NodeList, ...current } = transfer.after;
      copyChanges(map, transfer.before, current);
      for (const node of NodeList) {
        const original = transfer.before.NodeList.find((n: MapRecord) => n.NodeKey === node.NodeKey);
        const target = map.NodeList?.find((n: MapRecord) => n.NodeKey === node.NodeKey);
        if (original && target) copyChanges(target, original, node);
      }
      const bytes = Buffer.from(form.encode());
      if (!bytes.equals(previous)) writes.push({ file, bytes, previous });
    }
  }
  // Place the revision-checked ES3 last. A concurrent change rolls back workbook writes.
  await applyWrites([
    ...pictureWrites,
    ...writes,
    { file, bytes: Buffer.from(saved), previous: original },
  ]);
  return saved;
}

// Some registered hints and coordinates differ from their room counterparts.
// Leave those differences alone, including fields edited in ModuleForm meanwhile.
type MapRecord = Record<string, any>;
function copyChanges(target: MapRecord, before: MapRecord, after: MapRecord) {
  for (const [key, value] of Object.entries(after)) {
    const old = before[key], current = target[key];
    if (value === undefined || isDeepStrictEqual(old, value)) continue;
    if (Array.isArray(value) && Array.isArray(old) && Array.isArray(current)) {
      copyChanges(current, old, value);
      if (value.length < old.length) current.splice(value.length, old.length - value.length);
    } else if (value && old && current && typeof value === "object" &&
        typeof old === "object" && typeof current === "object" &&
        value.__type === old.__type) {
      copyChanges(current, old, value);
    } else target[key] = value;
  }
}

function prepareSheet(path: string, content: string, previous: string) {
  const parts =
    path.startsWith(configDir + "/") &&
    /^GameModules\/([^/]+)\/(?:ModuleForm\.txt|Room\/([^/]*)\.txt)$/.exec(
      path.slice(configDir.length + 1),
    );
  if (parts) {
    const [, directory, stem] = parts;
    const room = stem !== undefined;
    const def = projectDefinition(room ? "room" : "module"),
      document = def.open(content),
      before = def.open(previous);
    def.check(document.data, before.data);
    return {
      document,
      transfer: room && document.data.Data.value.transferMap && before.data.Data.value.transferMap
        ? { file: configDir + "/GameModules/" + directory + "/ModuleForm.txt",
          before: before.data.Data.value.transferMap, after: document.data.Data.value.transferMap }
        : undefined,
      changes: def.textChanges(before.data, document.data),
      bookKind: room ? ("text-room" as const) : ("module" as const),
      workbook:
        configDir +
        "/GameModules/Localization_" +
        (room ? "TextRoom" : "Module") +
        "_" +
        directory +
        ".xlsx",
      fieldName: (field: string) =>
        room
          ? [
              "textroom",
              directory,
              stem || document.data.Data.value.RoomKey,
              field,
            ].join("/")
          : field.startsWith("quest/")
            ? ["quest", directory, field.slice("quest/".length)].join("/")
            : ["module", directory, field].join("/"),
      keyFor: undefined,
    };
  }
  const prefix = configDir + "/Game/";
  const match =
    path.startsWith(prefix) &&
    /^([^/]+)\/[^/]+\.txt$/i.exec(path.slice(prefix.length));
  if (match) {
    if (match[1] === "RoleModel") {
      const def = profileDefinition("role_model");
      const document = def.open(content);
      const before = def.open(previous);
      def.check(document.data, before.data);
      return {
        document,
        changes: sheetTextChanges("role_model", before.data.Data.value, document.data.Data.value),
        bookKind: "event-text" as const,
        workbook: eventTextWorkbook,
        fieldName: (field: string) => field,
        keyFor: undefined,
      };
    }
    const extra = Object.entries(projectSheets).find(
      ([, spec]) => spec.table === match[1],
    );
    if (extra) {
      const [kind, spec] = extra,
        def = projectDefinition(kind),
        document = def.open(content),
        before = def.open(previous);
      def.check(document.data, before.data);
      const stem = path.split("/").at(-1)!.slice(0, -4);
      return {
        document,
        changes: def.textChanges(before.data, document.data),
        bookKind: "catalog-text" as const,
        workbook:
          configDir +
          "/GameModules/Localization_" +
          spec.table +
          "_" +
          stem +
          ".xlsx",
        fieldName: (field: string) =>
          ["catalogtext", spec.table, stem, field].join("/"),
        keyFor: undefined,
      };
    }
  }
  const tables = {
    Charator: "npc",
    Item: "item",
    PartnerData: "partner",
    Buff: "buff",
    Career: "career",
    Trait: "trait",
    ItemProcess: "item_process",
    MythicalItem: "mythical_item",
    ExploreInitiativeSkill: "explore_skill",
    Magic: "magic",
    BattleSkill: "battle_skill",
    MonsterBattleSkill: "monster_battle_skill",
  } as const;
  const table =
    match &&
    (Object.keys(tables) as (keyof typeof tables)[]).find(
      (t) => t.toLowerCase() === match[1].toLowerCase(),
    );
  if (!table) throw Error("INVALID_SHEET_PATH");
  const kind = tables[table];
  const profile = kind === "npc" || kind === "partner";
  const open =
    kind === "npc"
      ? openCharacter
      : kind === "item"
        ? openItem
        : profileDefinition(kind).open;
  const document = open(content),
    row = document.data.Data.value;
  const id = modRecordKey(table, row);
  if (!Number.isSafeInteger(id)) throw Error("INVALID_SHEET_ID");
  const before = open(previous).data.Data.value;
  const changes = sheetTextChanges(
    kind === "npc" ? "character" : kind,
    before,
    row,
  );
  const workbook =
    configDir +
    "/GameModules/Localization_" +
    (kind === "npc" ? "NPC" : kind === "partner" ? "Partner" : table) +
    "_" +
    id +
    ".xlsx";
  const bookKind: Parameters<typeof localizedPageWorkbooks>[2] =
    kind === "item_process"
      ? "item"
      : kind === "battle_skill" ||
          kind === "monster_battle_skill" ||
          kind === "mythical_item" ||
          kind === "explore_skill"
        ? "catalog-text"
        : kind;
  return {
    document,
    changes,
    bookKind,
    workbook,
    fieldName: (field: string) =>
      bookKind === "catalog-text"
        ? ["catalogtext", table, id, field].join("/")
        : kind + "." + id + "." + field,
    keyFor: profile
      ? (field: string, text: string, originalKey: string) =>
          profileTextKey(kind, String(id), field, text, originalKey)
      : undefined,
  };
}

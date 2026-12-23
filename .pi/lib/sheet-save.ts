import { realpath, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { localizationFolders } from "./ending-localization";
import { applyWrites } from "./copy-room";
import { configDir, PROJECT_NAME, projectTree } from "./native-project";
import {
  localizedPageWorkbooks,
  profileTextKey,
} from "./localized-page-workbooks";
import { modRecordKey } from "./mod-index";
import { openCharacter } from "./character-document.mjs";
import { profileDefinition } from "./profile-sheets.mjs";
import { openItem } from "./item-document.mjs";
import { sheetTextChanges } from "./sheet-document.mjs";

type Request = {
  modRoot: string;
  filePath: string;
  previous: string;
  content: string;
};
export async function saveDocument({
  modRoot,
  filePath,
  previous,
  content,
}: Request) {
  const root = join(await realpath(modRoot), PROJECT_NAME);
  const path = relative(root, await realpath(filePath))
    .split(sep)
    .join("/");
  const prefix = configDir + "/Game/";
  const match =
    path.startsWith(prefix) &&
    /^([^/]+)\/[^/]+\.txt$/i.exec(path.slice(prefix.length));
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
  const file = join(root, path);
  const original = await readFile(file);
  if (original.toString("utf8") !== previous) throw Error("PROJECT_CHANGED");
  const before = open(previous).data.Data.value;
  const changes = sheetTextChanges(
    kind === "npc" ? "character" : kind,
    before,
    row,
  );
  // Translation keys can be shared across all four localization folders.
  const folders = localizationFolders.map((folder) => configDir + "/" + folder);
  const entries = await projectTree(
    modRoot,
    undefined,
    (name) =>
      name === path ||
      path.startsWith(name + "/") ||
      folders.some(
        (folder) => name === folder || name.startsWith(folder + "/"),
      ) ||
      (name.startsWith(configDir + "/") && name.endsWith("_OnlyLoad.txt")),
  );
  const paths = new Set(entries.filter((x) => !x.directory).map((x) => x.path));
  if (!paths.has(path)) throw Error("INVALID_SHEET_PATH");
  const workbook =
    configDir +
    "/GameModules/Localization_" +
    (kind === "npc" ? "NPC" : kind === "partner" ? "Partner" : table) +
    "_" +
    id +
    ".xlsx";
  const bookKind =
    kind === "item_process"
      ? "item"
      : kind === "battle_skill" ||
          kind === "monster_battle_skill" ||
          kind === "mythical_item" ||
          kind === "explore_skill"
        ? "catalog-text"
        : kind;
  const books = localizedPageWorkbooks(root, paths, bookKind);
  for (const { field, previous: old, current, manual } of changes) {
    if (manual) continue;
    const text = current.InputText ?? "",
      originalKey = current.TarKey || "";
    if (
      text.length > 32767 ||
      /[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/u.test(text)
    )
      throw Error("INVALID_TRANSLATION_TEXT");
    const key = await books.add(
      workbook,
      bookKind === "catalog-text"
        ? ["catalogtext", table, id, field].join("/")
        : kind + "." + id + "." + field,
      old?.InputText ?? "",
      text,
      originalKey,
      profile
        ? profileTextKey(kind, String(id), field, text, originalKey)
        : undefined,
    );
    if (!profile || originalKey) current.TarKey = key;
  }
  const saved = document.encode();
  if (Buffer.byteLength(saved) > 8 * 1024 * 1024)
    throw Error("SHEET_TOO_LARGE");
  const { writes } = await books.plan();
  // Place the revision-checked ES3 last. A concurrent change rolls back workbook writes.
  await applyWrites([
    ...writes,
    { file, bytes: Buffer.from(saved), previous: original },
  ]);
  return saved;
}

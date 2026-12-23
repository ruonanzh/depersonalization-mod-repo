import { realpath, readFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { localizationFolders } from "./ending-localization";
import { applyWrites } from "./copy-room";
import { configDir, PROJECT_NAME, projectTree } from "./native-project";
import {
  localizedPageWorkbooks,
  profileTextKey,
} from "./localized-page-workbooks";
import { itemEffectiveId } from "./item-id";
import { openCharacter } from "./character-document.mjs";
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
    /^(Charator|Item)\/[^/]+\.txt$/i.exec(path.slice(prefix.length));
  if (!match) throw Error("INVALID_SHEET_PATH");
  const npc = match[1].toLowerCase() === "charator";
  const open = npc ? openCharacter : openItem;
  const document = open(content),
    row = document.data.Data.value;
  const id = npc ? row.CharacterId : itemEffectiveId(row);
  if (!Number.isSafeInteger(id)) throw Error("INVALID_SHEET_ID");
  const file = join(root, path);
  const original = await readFile(file);
  if (original.toString("utf8") !== previous) throw Error("PROJECT_CHANGED");
  const before = open(previous).data.Data.value;
  const changes = sheetTextChanges(npc ? "character" : "item", before, row);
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
    (npc ? "NPC" : "Item") +
    "_" +
    id +
    ".xlsx";
  const books = localizedPageWorkbooks(root, paths, npc ? "npc" : "item");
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
      (npc ? "npc." : "item.") + id + "." + field,
      old?.InputText ?? "",
      text,
      originalKey,
      npc
        ? profileTextKey("npc", String(id), field, text, originalKey)
        : undefined,
    );
    if (!npc || originalKey) current.TarKey = key;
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

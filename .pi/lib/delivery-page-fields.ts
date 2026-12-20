import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { battleFieldKeys } from "./character-battle-fields";
import { areaMapPoints } from "./apply-area-map-fields";
import { battleDefinitions } from "./apply-battle-fields";
import { careerDefinitions } from "./apply-career-fields";
import { catalogTextFields, isCatalogTextTable } from "./apply-catalog-text-fields";
import { eventTextFields, isGeneratedEventTextField } from "./apply-event-text-fields";
import { itemDefinitions } from "./apply-item-fields";
import { magicDefinitions } from "./apply-magic-fields";
import { moduleDefinitions, settlementActions } from "./apply-module-fields";
import { questDefinitions } from "./apply-quest-fields";
import { shopDefinitions } from "./apply-shop-fields";
import { isGeneratedRoomTextField, textRoomFields } from "./apply-text-room-fields";
import { traitDefinitions } from "./apply-trait-fields";
import { parseEs3 } from "./es3";
import { modelKey, roleModelData, rolePortraitField } from "./role-model";
import { object } from "./room-design";
import { isSafeSegment } from "./native-project";
import { loadTextParserConfig, type TextParserConfigData } from "./native-text-parser";

export type DeliveryFieldOptions = {
  configFiles?: ReadonlySet<string>;
  gameAssets?: string;
};

const lists = {
  career: { table: "Career", read: careerDefinitions },
  item: { table: "Item", read: itemDefinitions },
  magic: { table: "Magic", read: magicDefinitions },
  trait: { table: "Trait", read: (source: string) => traitDefinitions(source, "trait") },
  buff: { table: "Buff", read: (source: string) => traitDefinitions(source, "buff") },
};

const profiles = {
  characterBattle: { table: "Charator", slots: battleFieldKeys },
  npc: { table: "Charator", slots: ["name", "description", "model"] },
  investigator: { table: "CharacterCreation", slots: ["name", "portrait", "model"] },
  partner: { table: "PartnerData", slots: ["name", "description", "portrait", "defaultUnlock", "endings"] },
};

function physicalSegment(value: string, encoded: boolean) {
  const name = encoded ? decodeURIComponent(value) : value;
  return isSafeSegment(name) && (!encoded || encodeURIComponent(name) === value) ? name : undefined;
}

async function regularPath(root: string, relative: string, directory: boolean) {
  let target = root;
  const parts = relative.split("/");
  for (const [index, part] of parts.entries()) {
    target = join(target, part);
    const info = await lstat(target).catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return undefined;
      throw error;
    });
    if (!(directory || index < parts.length - 1 ? info?.isDirectory() : info?.isFile())) return undefined;
  }
  return target;
}

export function deliveryFieldIndex(root: string, options: DeliveryFieldOptions, signal?: AbortSignal) {
  const sourceCache = new Map<string, Promise<string | undefined>>();
  const fieldCache = new Map<string, Promise<ReadonlySet<string>>>();
  const tableOwners = new Map<string, Promise<Map<string, string>>>();
  let parser: Promise<TextParserConfigData | undefined> | undefined;

  function read(path: string) {
    if (!path.split("/").every(isSafeSegment)) return Promise.resolve(undefined);
    if (!sourceCache.has(path)) sourceCache.set(path, (async () => {
      const target = options.configFiles
        ? options.configFiles.has(path) ? join(root, path) : undefined
        : await regularPath(root, path, false);
      return target && await readFile(target, { encoding: "utf8", signal });
    })());
    return sourceCache.get(path)!;
  }

  async function files(directory: string) {
    if (options.configFiles) return [...options.configFiles].filter(path =>
      path.startsWith(directory + "/") && !path.slice(directory.length + 1).includes("/"));
    const target = await regularPath(root, directory, true);
    if (!target) return [];
    return (await readdir(target, { withFileTypes: true })).filter(file =>
      file.isFile() && file.name.endsWith(".txt") && isSafeSegment(file.name)).map(file => directory + "/" + file.name);
  }

  async function fromRecords(directory: string, getFields: (source: string) => readonly { field: string }[]) {
    const result = new Map<string, string>();
    for (const file of await files(directory)) {
      signal?.throwIfAborted();
      const source = await read(file);
      if (source === undefined) continue;
      try {
        for (const { field } of getFields(source)) result.set(field, file);
      } catch { /* The project check reports unreadable or malformed ES3 separately. */ }
    }
    return result;
  }

  function tableOwner(field: string, key: string, table: string, getFields: (source: string) => readonly { field: string }[]) {
    if (!tableOwners.has(key)) tableOwners.set(key, fromRecords("Game/" + table, getFields));
    return tableOwners.get(key)!.then(owners => owners.get(field));
  }

  function cached(key: string, load: () => Promise<ReadonlySet<string>>) {
    if (!fieldCache.has(key)) fieldCache.set(key, load());
    return fieldCache.get(key)!;
  }

  async function textParser(field: string) {
    if (!isGeneratedRoomTextField(field) && !isGeneratedEventTextField(field)) return undefined;
    if (!options.gameAssets) return undefined;
    return await (parser ??= loadTextParserConfig(options.gameAssets));
  }

  async function owner(field: string, acceptUnverifiedGenerated = false): Promise<string | undefined> {
    signal?.throwIfAborted();
    const [kind, segment, leaf] = field.split("/");
    if (field.startsWith("roleModel.")) {
      return tableOwner(field, "roleModel", "RoleModel", source => {
        const model = roleModelData(parseEs3(source)?.Data);
        return model ? [{ field: rolePortraitField(String(model.ModelName)) }] : [];
      });
    }
    const dotBinding = /^(\w+)\.(0|-?[1-9]\d{0,9})\.(.+)$/.exec(field);
    const [, type, id, slot] = dotBinding ?? [];
    if (type && Number.isInteger(Number(id)) && Number(id) >= -2147483648 && Number(id) <= 2147483647) {
      if (Object.hasOwn(lists, type)) {
        const definition = lists[type as keyof typeof lists];
        return tableOwner(field, type, definition.table, source => definition.read(source).fields);
      }
      if (Object.hasOwn(profiles, type)) {
        const profile = profiles[type as keyof typeof profiles];
        const path = `Game/${profile.table}/${id}.txt`;
        const battleSlot = type === "characterBattle" && /^(?:ai\.(?:mode|reserve|(?:0|[1-9]\d{0,9})\.(?:skill|priority|preference))|skills\.(?:monster|character|magic)\.(?:0|[1-9]\d{0,9}))$/.test(slot);
        if (Number(id) >= 0 && (profile.slots.includes(slot) || battleSlot) && await read(path) !== undefined) return path;
        return;
      }
    }
    if (kind === "catalogtext" && isCatalogTextTable(segment)) {
      return tableOwner(field, `catalogtext/${segment}`, segment, source => catalogTextFields(source, segment).fields);
    }
    if (kind === "eventtext") {
      const path = field.slice(kind.length + 1, field.lastIndexOf("/"));
      const source = await read(path);
      const document = source && parseEs3(source);
      if (!document) return;
      const syntax = await textParser(field);
      if (!syntax && isGeneratedEventTextField(field)) return acceptUnverifiedGenerated ? path : undefined;
      if ((await cached(`eventtext:${path}:${!!syntax}`, async () => new Set(eventTextFields(document, path, syntax).keys()))).has(field)) return path;
      return;
    }
    if (!segment || !leaf) return;
    const roomKind = kind === "textroom" || kind === "map" || kind === "battle";
    const moduleKind = kind === "module" || kind === "quest" || kind === "shop";
    if (!roomKind && !moduleKind) return;
    let directory: string | undefined;
    let room: string | undefined;
    try {
      directory = physicalSegment(segment, kind === "shop" || kind === "battle");
      if (roomKind) room = physicalSegment(leaf, kind === "battle");
    } catch { return; }
    if (!directory || (roomKind && !room)) return;
    const modulePath = `GameModules/${directory}`;
    const path = room ? `${modulePath}/Room/${room}.txt` : `${modulePath}/ModuleForm.txt`;
    const syntax = await textParser(field);
    if (!syntax && isGeneratedRoomTextField(field)) {
      if (acceptUnverifiedGenerated && await read(path) !== undefined) return path;
      return;
    }
    const fields = await cached(`${kind}:${path}:${!!syntax}`, async () => {
      const source = await read(path);
      const document = source && parseEs3(source);
      if (!document) return new Set();
      try {
        if (kind === "textroom") return new Set(textRoomFields(document, directory, room!, syntax).keys());
        if (kind === "map") return new Set(areaMapPoints(document, directory, room!).points.flatMap(point => point.fields.map(entry => entry.field)));
        if (kind === "battle") return new Set(battleDefinitions(source, directory, room!).fields.keys());
        if (kind === "quest") return new Set(questDefinitions(document, directory).fields.keys());
        if (kind === "shop") return new Set(shopDefinitions(source, directory).fields.keys());
        const settlements = [];
        for (const roomPath of await files(modulePath + "/Room")) {
          const roomSource = await read(roomPath);
          const roomDocument = roomSource && parseEs3(roomSource);
          if (roomDocument) settlements.push(...settlementActions(roomDocument, roomPath));
        }
        const { fields, cover } = moduleDefinitions(document, directory, settlements);
        return new Set(cover.field ? [...fields.keys(), cover.field] : fields.keys());
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof Error && /^(?:[A-Z_]+): /.test(error.message)) return new Set();
        throw error;
      }
    });
    if (fields.has(field)) return path;
  }

  async function includes(field: string, roleId?: string) {
    // A static portrait control edits the NPC's current reference, including game models.
    // validate_mod checks the existence of the referenced model separately.
    if (roleId !== undefined && field.startsWith("roleModel.")) {
      if (!/^(0|[1-9]\d{0,9})$/.test(roleId)) return false;
      const source = await read("Game/Charator/" + roleId + ".txt");
      const row = source ? object(object(parseEs3(source)?.Data)?.value) : undefined;
      if (!row || row.CharacterId !== Number(roleId)) return false;
      const key = modelKey(row);
      return !!key && key.isWellFormed() && field === rolePortraitField(key);
    }
    return (await owner(field, true)) !== undefined;
  }

  return { includes, owner };
}

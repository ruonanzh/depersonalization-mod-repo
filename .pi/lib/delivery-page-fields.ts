import { lstat, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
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
  npc: { table: "Charator", slots: ["name", "description"] },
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

  function fromRecords(directory: string, getFields: (source: string) => readonly { field: string }[]) {
    return collect(directory, async path => {
      const source = await read(path);
      if (source === undefined) return [];
      try { return getFields(source).map(({ field }) => field); }
      catch { return []; } // The project check reports an unreadable or malformed ES3 record separately.
    });
  }

  async function collect(directory: string, fieldsOf: (file: string) => Promise<Iterable<string>>) {
    const result = new Set<string>();
    for (const file of await files(directory)) {
      signal?.throwIfAborted();
      for (const binding of await fieldsOf(file)) result.add(binding);
    }
    return result;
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

  async function includes(field: string) {
    signal?.throwIfAborted();
    const [kind, segment, leaf] = field.split("/");
    const dotBinding = /^(\w+)\.(0|-?[1-9]\d{0,9})\.(.+)$/.exec(field);
    const [, type, id, slot] = dotBinding ?? [];
    if (type && Number.isInteger(Number(id)) && Number(id) >= -2147483648 && Number(id) <= 2147483647) {
      if (Object.hasOwn(lists, type)) {
        const definition = lists[type as keyof typeof lists];
        return (await cached(type, () => fromRecords("Game/" + definition.table, source => definition.read(source).fields))).has(field);
      }
      if (Object.hasOwn(profiles, type)) {
        const profile = profiles[type as keyof typeof profiles];
        return Number(id) >= 0 && profile.slots.includes(slot) && await read(`Game/${profile.table}/${id}.txt`) !== undefined;
      }
    }
    if (kind === "catalogtext" && isCatalogTextTable(segment)) {
      return (await cached(`catalogtext/${segment}`, () => fromRecords("Game/" + segment,
        source => catalogTextFields(source, segment).fields))).has(field);
    }
    if (kind === "eventtext") {
      const path = field.slice(kind.length + 1, field.lastIndexOf("/"));
      const source = await read(path);
      const document = source && parseEs3(source);
      if (!document) return false;
      const syntax = await textParser(field);
      if (!syntax && isGeneratedEventTextField(field)) return true; // No parser data for generated text.
      return (await cached(`eventtext:${path}:${!!syntax}`, async () => new Set(eventTextFields(document, path, syntax).keys()))).has(field);
    }
    if (!segment || !leaf) return false;
    const roomKind = kind === "textroom" || kind === "map" || kind === "battle";
    const moduleKind = kind === "module" || kind === "quest" || kind === "shop";
    if (!roomKind && !moduleKind) return false;
    let directory: string | undefined;
    let room: string | undefined;
    try {
      directory = physicalSegment(segment, kind === "shop" || kind === "battle");
      if (roomKind) room = physicalSegment(leaf, kind === "battle");
    } catch { return false; }
    if (!directory || (roomKind && !room)) return false;
    const modulePath = `GameModules/${directory}`;
    const path = room ? `${modulePath}/Room/${room}.txt` : `${modulePath}/ModuleForm.txt`;
    const syntax = await textParser(field);
    if (!syntax && isGeneratedRoomTextField(field)) return await read(path) !== undefined;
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
    return fields.has(field);
  }

  return { includes };
}

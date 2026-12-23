import { readFileSync } from "node:fs";
import { basename } from "node:path";

export type Source = "base" | "MDJX";
type Key = number | string;
type Scene = { branches: { BranchId: number; BranchSceneKey?: string }[]; objects: string[] };
type Room = {
  key: string | null;
  name: string;
  file: string;
  scene?: Scene;
  npcs?: number[];
  items?: number[];
};
type Module = { key: string | null; hasRecord: boolean; rooms: Room[]; endings: string[] };
type Ref = { ReferenceType: number; Key: string; field?: string };
export type Candidate = {
  file: string;
  key: Key;
  index?: number;
  name?: string;
  cover?: boolean;
  actions?: string[];
  path?: string;
  iconPath?: string;
  CharacterSkillList?: number[];
  Magiclist?: number[];
  Bufflist?: number[];
  Specialist?: number[];
  ItemBagList?: number[];
  ItemEquipmentList?: number[];
  ItemWeaponList?: number[];
  paths?: string[];
  spriteNames?: string[];
  skin?: string;
  defaultAction?: string;
  useItemTarget?: boolean;
  targets?: { type?: number; id?: number; weapon?: boolean; conditional?: boolean }[];
  model?: { name: string; prefab: string };
  portrait?: string;
  spine?: string;
  mappings?: [string, string][];
  atlas?: string;
  references?: Ref[];
  effects?: Ref[];
  effectNames?: string[];
  buffIds?: number[];
  commonEffectIds?: number[];
  MonsterSkillList?: number[];
  itemId?: number;
  mythicalId?: number;
  itemType?: number;
  scene?: Scene;
  textKeys?: Record<string, string[]>;
};
type Snapshot = {
  schema: number;
  source: Source;
  build: string;
  tables: Record<string, Candidate[]>;
  resources: Record<
    string,
    { rows: [string, string, string | null][]; keys: string[]; registrations: number }
  >;
  modules: Record<string, Module>;
  clips: { file: string; actions: string[] }[];
};
const prefix = { base: "", MDJX: "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config/" };
export function skillSelectable(id: number, cover: boolean) {
  return !cover && Number.isInteger(id) && id > 0 && id <= 2147483647;
}

function indexedSource(data: Snapshot) {
  const source = data.source;
  const path = (file: string) => prefix[source] + file;
  const origin = (file: string) => ({
    sourceType: source === "base" ? ("base_game" as const) : ("dlc" as const),
    sourcePath: path(file),
    snapshotBuild: data.build,
  });
  const target = (file: string) => "snapshot:" + data.build + "/" + path(file);
  const records = (table: string) => (Object.hasOwn(data.tables, table) ? data.tables[table] : []);
  const byKey = new Map<string, Map<Key, Candidate>>();
  const byFile = new Map<string, Map<string, Candidate>>();
  const byResource = new Map<number, Map<string, Registration[]>>();
  type Registration = { key: string; path: string; ext: string; type: number; order: number };
  function lookup(table: string, key: Key) {
    if (!byKey.has(table)) {
      const keys = new Map<Key, Candidate>();
      for (const row of records(table)) if (!keys.has(row.key)) keys.set(row.key, row);
      byKey.set(table, keys);
    }
    return byKey.get(table)!.get(key);
  }
  function filename(table: string, name: string) {
    if (!byFile.has(table))
      byFile.set(table, new Map(records(table).map((r) => [basename(r.file, ".txt"), r])));
    return byFile.get(table)!.get(name);
  }
  function resources(type: number) {
    if (!byResource.has(type)) {
      const groups = new Map<string, Registration[]>();
      for (const [order, [key, file, ext]] of (data.resources[type]?.rows ?? []).entries()) {
        if (!key) continue;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push({ type, key, path: file, ext: ext ?? "", order });
      }
      byResource.set(type, groups);
    }
    return byResource.get(type)!;
  }
  function registered(type: number, key: string) {
    const row = resources(type).get(key)?.at(-1);
    return row?.path ? row : undefined;
  }
  function animation(row: Candidate) {
    const config = row.spine ? lookup("SpineAnim", row.spine) : undefined;
    const path = config?.path ?? row.path;
    const clips = path ? data.clips.find((c) => c.file === "SpineAnims/" + path)?.actions : undefined;
    return { path, atlas: config?.atlas ?? row.atlas, clips };
  }
  return {
    source,
    build: data.build,
    modules: data.modules,
    clips: data.clips,
    path,
    origin,
    target,
    records,
    lookup,
    filename,
    resources,
    registered,
    animation,
    keys: (type: number) => data.resources[type]?.keys ?? [],
    skills: (table: string) =>
      records(table).filter((row) => typeof row.key === "number" && skillSelectable(row.key, !!row.cover)),
    model: (key: string) => filename("RoleModel", key) ?? lookup("RoleModel", key),
  };
}

export function createCandidateIndex(baseData: Snapshot, dlcData: Snapshot) {
  if (
    baseData.schema !== 2 ||
    dlcData.schema !== 2 ||
    baseData.source !== "base" ||
    dlcData.source !== "MDJX" ||
    !baseData.build ||
    baseData.build !== dlcData.build
  )
    throw new Error("INCOMPATIBLE_CANDIDATE_SNAPSHOTS");
  const base = indexedSource(baseData),
    MDJX = indexedSource(dlcData);
  const sources = [base, MDJX];
  // Tables keep the first hit. Resource registrations apply the last source first.
  function lookup(table: string, key: Key) {
    for (const catalog of sources) {
      const row = catalog.lookup(table, key);
      if (row) return { catalog, row };
    }
  }
  function resource(type: number, key: string) {
    for (const catalog of [MDJX, base]) {
      const row = catalog.registered(type, key);
      if (row) return { catalog, row };
    }
  }
  function filename(table: string, name: string) {
    for (const catalog of sources) {
      const row = catalog.filename(table, name);
      if (row) return { catalog, row };
    }
  }
  return { build: base.build, base, MDJX, sources, lookup, filename, resource };
}

let cache: ReturnType<typeof createCandidateIndex> | undefined;
export function candidateIndex() {
  function read(source: Source): Snapshot {
    return JSON.parse(
      readFileSync(new URL("../../editors/candidates/" + source + ".json", import.meta.url), "utf8"),
    );
  }
  return (cache ??= createCandidateIndex(read("base"), read("MDJX")));
}

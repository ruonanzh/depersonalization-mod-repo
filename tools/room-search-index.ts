import { createHash, randomUUID } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { parseCompatibleEs3, readEs3String } from "../.pi/lib/es3.ts";

import { branchScene, roomIdentity, type RoomChoice } from "./room-layout.ts";
import { configSource, shippedConfigs, tableFiles } from "./shipped-configs.ts";
import { officialBuild, officialFiles, officialNames } from "../.pi/lib/game-config-files.ts";
import { AssetRank, assetKeywords, assetResultLimit, filterRankedAssets, rankAssetMatch } from "../.pi/lib/asset-search.ts";

export function roomFiles(roots: string[]) {
  const sources: {file: string, template: boolean, root: string}[] = [];
  for (const root of roots) {
    const modules = join(root, "GameModules");
    for (const module of officialNames(modules, "dir")) {
      for (const file of tableFiles(join(modules, module, "Room"))) sources.push({ file, template: false, root });
    }
    const templates = join(root, "Game", "SceneTemplate");
    for (const file of officialFiles(templates)) {
      if (/^.+[._]txt$/.test(basename(file))) sources.push({ file, template: true, root });
    }
  }
  return sources;
}

type Source = ReturnType<typeof roomFiles>[number];
type Data = Record<string, any>;
type Entry = Source & {
  key: string;
  label: string;
  objects: string[];
  branches: { BranchId: number; BranchSceneKey?: string }[];
  summaryOnly?: boolean;
  incomplete?: boolean;
};
type Index = { entries: Entry[]; unreadable: string[]; partialSources: string[] };
const maxFullIndexBytes = 128 * 1024;
export const maxDetailBytes = 16 * 1024 * 1024;
const maxLine = 512 * 1024;
// Stored names must own their bytes so the cache does not keep the file or stream chunk alive.
const own = (value: string | undefined) => (typeof value === "string" ? Buffer.from(value).toString("utf8") : "");
const indexedField = /^\s*["“”](name|Key|InputText|ResPath)["“”]\s*:\s*(?=["“”])/;

async function* boundedLines(file: string) {
  let pending = "";
  let skipping = false;
  for await (const chunk of createReadStream(file, { encoding: "utf8" })) {
    const lines = String(chunk).split("\n");
    for (const part of lines.slice(0, -1)) {
      if (!skipping && pending.length + part.length <= maxLine) yield pending + part;
      pending = "";
      skipping = false;
    }
    const tail = lines.at(-1)!;
    if (skipping || pending.length + tail.length > maxLine) {
      skipping = true;
      pending = "";
    } else pending += tail;
  }
  if (!skipping && pending) yield pending;
}

// The game writes Room or Data as its own indented ES3 record.
export async function readLargeRoomSection(file: string, section: "Room" | "Data", visitLine?: (line: string) => void) {
  const header = new RegExp('^(\\s*)["“”]' + section + '["“”]\\s*:\\s*\\{\\s*$');
  let indent: string | undefined, config: Data | undefined;
  let current = "";
  for await (const line of boundedLines(file)) {
    const trimmed = line.trimEnd();
    if (indent !== undefined) {
      current += "\n" + line;
      if (trimmed === indent + "}" || trimmed === indent + "},") {
        const parsed = parseCompatibleEs3("{" + current.replace(/,\s*$/, "") + "}") as Data | undefined;
        if (parsed?.[section]?.value) {
          if (!visitLine) return parsed;
          config = parsed;
        }
        indent = undefined;
      } else if (current.length > maxFullIndexBytes) {
        current = "";
        indent = undefined;
      }
    } else if (!config) {
      const start = header.exec(trimmed);
      if (start) {
        indent = start[1];
        current = line;
      }
    }
    visitLine?.(line);
  }
  return config;
}

async function indexLargeRecord(source: Source): Promise<Entry | undefined> {
  let incomplete = false;
  let sprite = false;
  const objects = new Set<string>();
  const config = await readLargeRoomSection(source.file, source.template ? "Data" : "Room", line => {
    if (line.includes("__type")) sprite = line.includes("EasySave_Sprite,");
    const field = indexedField.exec(line);
    if (field?.[1] === "ResPath" && !sprite) return;
    if (field) {
      try {
        const start = field[0].length;
        const name = readEs3String(line, start, line[start] === '"').value;
        if (name && objects.size < 8000) objects.add(own(name));
        else if (name && !objects.has(name)) incomplete = true;
      } catch {
        /* Invalid fields are checked when reading the actual room. */
      }
    }
  });
  if (!config) {
    return {
      ...source,
      key: basename(source.file, ".txt"),
      label: "",
      objects: [...objects],
      branches: [{ BranchId: 0 }],
      incomplete: true,
    };
  }
  const entry = indexRecord(source, config);
  if (entry) {
    entry.objects = [...objects];
    entry.incomplete = incomplete;
  }
  return entry;
}

export function indexRecord(source: Source, data: Data): Entry | undefined {
  const config = source.template ? data.Data?.value : data.Room?.value;
  if (!config || (!source.template && !config.__type?.startsWith("ExploreRoomConfig,"))) return;
  const objects = new Set<string>();
  function visit(node: Data) {
    if (!node) return;
    if (node.name) objects.add(own(node.name));
    for (const part of node.components ?? []) {
      const key = part.Config?.SpriteTexture?.Key;
      const name = part.NodeName?.InputText;
      if (key) objects.add(own(key));
      if (part.ResPath && part.__type?.startsWith("EasySave_Sprite,")) objects.add(own(part.ResPath));
      if (name) objects.add(own(name));
      if (part.Key) objects.add(own(part.Key));
    }
    for (const child of node.children ?? []) visit(child);
  }
  for (const section of source.template ? ["SceneTemplate"] : ["Design", "Art"]) visit(data[section]?.value);
  return {
    ...source,
    key: own(source.template ? config.TemplateName : config.RoomKey),
    label: own((source.template ? config.SceneTemName : config.Localization_RoomName)?.InputText),
    branches:
      !source.template && config.ArtBranchConfig?.length
        ? config.ArtBranchConfig.map((b: Data) => ({
            BranchId: b.BranchId,
            BranchSceneKey: own(b.BranchSceneKey) || undefined,
          }))
        : [{ BranchId: 0 }],
    objects: [...objects],
  };
}

export async function roomIndex(assets: string): Promise<Index> {
  const files = roomFiles(shippedConfigs(assets)).sort((a, b) => configSource(assets, a.file).localeCompare(configSource(assets, b.file)));
  const hash = createHash("sha256").update("room-index-7:" + assets + ":" + officialBuild(assets));
  const sizes = [];
  for (const file of files) {
    const info = await stat(file.file).catch(() => undefined);
    hash.update(JSON.stringify([file.file, info?.size, info?.mtimeMs, info?.ctimeMs]));
    sizes.push(info?.size ?? 0);
  }
  const dir = join(tmpdir(), "depersonalization-room-index");
  const cache = join(dir, createHash("sha256").update(assets).digest("hex") + ".json");
  const fingerprint = hash.digest("hex");
  try {
    const saved = JSON.parse(await readFile(cache, "utf8"));
    if (saved.fingerprint === fingerprint) return saved.index;
  } catch {
    /* A missing or stale cache is rebuilt. */
  }
  const index: Index = { entries: [], unreadable: [], partialSources: [] };
  for (const [i, file] of files.entries()) {
    const source = configSource(assets, file.file);
    try {
      let entry: Entry | undefined;
      if (sizes[i] > maxFullIndexBytes) {
        entry = await indexLargeRecord(file);
      } else {
        const data = parseCompatibleEs3(await readFile(file.file, "utf8"));
        if (!data) {
          index.unreadable.push(source);
          continue;
        }
        entry = indexRecord(file, data);
      }
      if (sizes[i] > maxDetailBytes || entry?.incomplete) index.partialSources.push(source);
      if (entry) {
        entry.summaryOnly = sizes[i] > maxDetailBytes;
        index.entries.push(entry);
      }
    } catch {
      index.unreadable.push(source);
    }
  }
  const temp = join(dir, randomUUID() + ".tmp");
  try {
    await mkdir(dir, { recursive: true });
    await writeFile(temp, JSON.stringify({ fingerprint, index }), { flag: "wx" });
    await rename(temp, cache);
  } catch {
    // The search remains available if the local cache cannot be saved.
  } finally {
    await rm(temp, { force: true }).catch(() => {});
  }
  return index;
}

function choices(assets: string, index: Index, terms: string[] = [], table?: Map<string, string>) {
  const templates = new Map(index.entries.filter((e) => e.template).map((e) => [e.root + ":" + e.key, e]));
  const keywords = assetKeywords(terms, table);
  return index.entries.flatMap((e) =>
    e.branches.map((b) => {
      const key = branchScene(e.branches, b.BranchId);
      const scene = key && (templates.get(e.root + ":" + key) ?? templates.get(assets + ":" + key));
      const rank = rankAssetMatch(keywords, { key: e.key, name: e.label, file: basename(e.file), scene: key });
      const exact = rank.score === 100;
      const hits = keywords.length ? [...new Set([...e.objects, ...(scene ? scene.objects : [])])]
        .map(object => ({ object, score: rank.add(keywords, { object }, 0.8) }))
        .filter(hit => hit.score).sort((a, b) => b.score - a.score).map(hit => hit.object) : [];
      const choice: RoomChoice = {
        roomId: roomIdentity(assets, e.file, b.BranchId),
        name: e.label || e.key || basename(e.file),
        file: e.file,
        root: e.root,
        template: e.template,
        branch: b.BranchId,
        scene: key,
        sceneFile: scene ? scene.file : undefined,
        sceneRoot: scene ? scene.root : undefined,
        exact,
        matches: hits.length,
      };
      return { choice, hits, rank, summaryOnly: e.summaryOnly || !!(scene && scene.summaryOnly) };
    }),
  );
}

export async function searchRooms(assets: string, terms: string[], table?: Map<string, string>) {
  return rankRooms(assets, await roomIndex(assets), terms, table);
}

export function rankRooms(assets: string, index: Index, terms: string[], table?: Map<string, string>) {
  const rankedRooms = choices(assets, index, terms, table)
    .filter(({ rank }) => rank.score)
    .sort(
      (a, b) =>
        AssetRank.compare(a.rank, b.rank) ||
        Number(a.choice.template) - Number(b.choice.template) ||
        b.choice.matches - a.choice.matches ||
        a.choice.branch - b.choice.branch ||
        a.choice.roomId.localeCompare(b.choice.roomId),
    );
  const { kept: ranked, filteredCount } = filterRankedAssets(rankedRooms);
  const rooms = ranked.slice(0, assetResultLimit).map(({ choice: c, hits, rank, summaryOnly }) => ({
    roomId: c.roomId,
    name: c.name,
    ...rank.result(),
    branch: c.branch,
    source: configSource(assets, c.file),
    template: c.sceneFile && configSource(assets, c.sceneFile),
    matchedObjects: hits.slice(0, 8),
    summaryOnly: !!summaryOnly,
  }));
  return {
    stage: "candidates",
    total: ranked.length,
    filteredCount,
    shown: rooms.length,
    rooms,
    unreadable: index.unreadable,
    partialSources: index.partialSources,
  };
}

export async function resolveIndexedRoom(assets: string, id: string) {
  const index = await roomIndex(assets);
  const match = choices(assets, index).find((c) => c.choice.roomId === id);
  if (!match) throw new Error("INVALID_ROOM_ID: Use a roomId returned by the room search.");
  return match;
}

import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { copyFile, link, lstat, mkdir, readFile, realpath, rename, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { toPinYin } from "./pinyin";
import { officialLogicalPath } from "./game-config-files";
import { es3Document } from "./es3-document";
import { blankResourceRegistry, newGameType } from "./editor-types";
import {
  boundProjectParent,
  configDir,
  isSafeSegment,
  projectParent,
  PROJECT_NAME,
  projectTree,
} from "./native-project";
import { gameNotReady, recordedGame } from "./native-runtime";
import { runAssetWorker } from "./asset-worker";
import { previewAfterSave } from "./project-room-preview";
import type { buildRoomCopy } from "../../tools/copy-room";

type Draft = ReturnType<typeof buildRoomCopy>;
export const newRoomKey = /^[A-Za-z0-9_\u4e00-\u9fbb-]+$/;

type Request = { roomId: string; moduleKey: string; roomKey: string; modDir: string; author?: string };
export const defaultCover = { ReferenceType: 1009, Key: "ModAgentCover" };
export type Write = { file: string; bytes: Buffer; previous?: Buffer };
const missing = (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT";

async function readExisting(file: string) {
  try {
    return await readFile(file);
  } catch (error) {
    if (!missing(error)) throw error;
  }
}

function blankModule(key: string, assemblyTag: string, author?: string) {
  const loc = (text: string) => ({ TarKey: "", SheetKey: "", InputText: text });
  return {
    Module: {
      __type: newGameType("BaseSheetData", assemblyTag),
      value: {
        __type: newGameType("ModuleConfig", assemblyTag),
        ModuleKey: key,
        Type: 0,
        PersonDialog: { PersonDialogs: [] },
        TeamLimit: 1,
        IsLock: false,
        IsGuide: false,
        IsTutorial: false,
        IntroduceConfig: {
          Localization_Name: loc(key),
          Localization_Des: loc(""),
          ModuleAuthor: loc(author?.trim() || "mod agent"),
          ModuleCoverReference: defaultCover,
          Audio: { AudioRes: null, AudioReference: { ReferenceType: 1, Key: null }, Volume: 1, FadeTime: 1 },
          Year: 2,
          Freedom: 0,
          Duration: 1,
          Recommends: [],
          PrefabRoleId: 0,
          ItemList: { Type: 7, Ids: [] },
          BeforeStartConfig: { ConfigOpts: [], ConfigAfterOpts: [] },
        },
        Stages: [{ Name: null, Rooms: [] }],
        Map: { MovePower: 5, BigMapKey: null, MapKeys: [] },
        MeshMap: { ActionCostTriggerEvents: [], RuleModuleStageTriggers: [] },
        Shop: [],
      },
    },
  };
}

// Keep an existing form byte-for-byte outside the stage's Rooms array. This
// matters for ES3 dictionaries, duplicate fields and original localization.
function moduleForm(old: Buffer | undefined, moduleKey: string, roomKey: string, assemblyTag: string, author?: string) {
  const source = old?.toString("utf8") ?? es3Document("{}").encode(blankModule(moduleKey, assemblyTag, author));
  const { data, encode, ranges } = es3Document(source);
  const mod = data.Module?.value;
  if (mod?.ModuleKey !== moduleKey || mod.Type !== 0 || !mod.Stages?.length || !Array.isArray(mod.Stages[0].Rooms))
    throw new Error("INVALID_MODULE: Select an exploration module with a stage and a Rooms list.");
  if (mod.Stages.some((stage: any) => stage.Rooms?.some((r: any) => r.DataKey === roomKey)))
    throw new Error("ROOM_EXISTS: Choose an unused room key.");
  const room = {
    IsBornRoom: !mod.Stages.some((s: any) => s.Rooms?.length),
    ModuleKey: moduleKey,
    DataKey: roomKey,
    ActiveBranchId: 0,
  };
  const stage = mod.Stages[0];
  const appended = encode([...stage.Rooms, room]);
  // Locate the array by its parsed identity, including when several arrays are empty.
  const range = ranges.get(stage.Rooms)!;
  return { bytes: Buffer.from(source.slice(0, range[0]) + appended + source.slice(range[1])), entry: room.IsBornRoom };
}

const registryName = "InternalConfigure.txt";
const legacyLists: Record<number, string> = {
  1: "BgmResUnitDatas",
  2: "SoundResUnitDatas",
  1004: "ItemIconResUnitDaras",
  1009: "ModuleCoverResUnitDatas",
  1018: "RoleModelAnimDatas",
  1020: "MapBgDatas",
  1021: "SceneTextureDatas",
  1022: "ScenePreviewDatas",
  10002: "RoleModelUnitDatas",
};

export async function dependencies(assets: string, config: string, draft: {root: string; template?: string; resourceRefs: Draft["resourceRefs"]; assemblyTag?: unknown}, writes = new Map<string, Write>()): Promise<Write[]> {
  async function include(src: string, dest: string) {
    const bytes = await readFile(src);
    const existing = writes.get(dest)?.bytes ?? (await readExisting(dest));
    if (!existing) writes.set(dest, { file: dest, bytes });
    else if (!existing.equals(bytes)) throw new Error("ASSET_CONFLICT: A different asset already uses " + dest);
  }
  if (draft.template) {
    const dest = join(config, "Game", "SceneTemplate", basename(draft.template));
    const local = await readExisting(dest);
    if (local || !relative(assets, officialLogicalPath(draft.template, assets)).startsWith("Game" + sep)) await include(draft.template, dest);
  }
  if (resolve(draft.root) === resolve(assets)) return [...writes.values()];
  const registration = await readExisting(join(draft.root, registryName));
  if (!registration) return [...writes.values()];
  const registry = es3Document(registration.toString()).data.ResourceReferenceConfigure;
  const source = registry.value;
  const file = join(config, registryName);
  const pending = writes.get(file);
  const old = pending?.bytes ?? await readExisting(file);
  const doc = es3Document(old?.toString() ?? blankResourceRegistry(draft.assemblyTag, registry.__type));
  const wrapped = doc.data.ResourceReferenceConfigure;
  const value = { ...wrapped.value };
  const useMap = Object.keys(value.ResourceMap ?? {}).length > 0 || !old;
  const map = { ...value.ResourceMap };
  const sourceMap = Object.keys(source.ResourceMap ?? {}).length > 0;
  let changed = false;
  for (const { type, key } of draft.resourceRefs) {
    const field = legacyLists[type];
    const entries = sourceMap ? source.ResourceMap[type] : source[field];
    const entry = entries?.findLast((e: any) => e.Key === key);
    if (!entry) continue;
    if (!entry.Path?.startsWith("Resources/") || typeof entry.Ext !== "string")
      throw new Error("INVALID_ASSET: Invalid resource path for " + key);
    const parts = (entry.Path.slice(10) + entry.Ext).split("/");
    if (!parts.every(isSafeSegment)) throw new Error("INVALID_ASSET: Unsafe resource path for " + key);
    const owner = dirname(draft.root);
    const src = join(owner, ...parts);
    if (!(await realpath(src)).startsWith((await realpath(owner)) + sep))
      throw new Error("INVALID_ASSET: Resource is outside its project.");
    await include(src, join(dirname(config), ...parts));
    if (!useMap && !field) throw new Error("INVALID_ASSET: No legacy registration for type " + type);
    const list = (useMap ? map[type] : value[field]) ?? [];
    const existing = list.findLast((e: any) => e.Key === key);
    if (existing) {
      if (existing.Path !== entry.Path || existing.Ext !== entry.Ext)
        throw new Error("ASSET_CONFLICT: Different registration for " + key);
      continue;
    }
    if (useMap) map[type] = [...list, entry];
    else value[field] = [...list, entry];
    changed = true;
  }
  if (changed) {
    if (useMap) value.ResourceMap = map;
    const bytes = Buffer.from(doc.encode({ ...doc.data, ResourceReferenceConfigure: { ...wrapped, value } }));
    writes.set(file, { file, bytes, previous: pending ? pending.previous : old });
  }
  return [...writes.values()];
}

export async function applyWrites(writes: Write[], signal?: AbortSignal) {
  const applied: Write[] = [];
  try {
    for (const write of writes) {
      signal?.throwIfAborted();
      const { file, bytes, previous } = write;
      await mkdir(dirname(file), { recursive: true });
      const temp = join(dirname(file), randomUUID() + ".tmp");
      try {
        await writeFile(temp, bytes, { flag: "wx" });
        if (previous) {
          if (!(await readFile(file)).equals(previous))
            throw new Error("PROJECT_CHANGED: Retry with the current project.");
          await rename(temp, file);
        } else {
          try {
            await link(temp, file);
          } catch (error) {
            if (!["ENOTSUP", "ENOSYS", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
            await copyFile(temp, file, constants.COPYFILE_EXCL);
          }
        }
        applied.push(write);
      } finally {
        await rm(temp, { force: true });
      }
    }
  } catch (error) {
    for (const { file, previous, bytes } of applied.reverse()) {
      if (!(await readExisting(file))?.equals(bytes)) continue;
      if (previous) await writeFile(file, previous);
      else await rm(file);
    }
    throw error;
  }
}

export async function copyRoom(cwd: string, entries: readonly unknown[], request: Request, signal?: AbortSignal) {
  const { roomId, moduleKey, roomKey } = request;
  if (!/^[a-f0-9]{24}$/.test(roomId)) throw new Error("INVALID_ROOM_ID: Use a roomId from find_game_asset.");
  if (![moduleKey, roomKey].every((k) => newRoomKey.test(k) && isSafeSegment(k) && isSafeSegment(toPinYin(k))))
    throw new Error("INVALID_KEY: Use Chinese characters, letters A-Z, digits, underscores or hyphens for the new keys.");
  const parent = await boundProjectParent(cwd, await projectParent(cwd, request.modDir), entries);
  const game = recordedGame(cwd);
  if (!game.ok) return { gameError: gameNotReady(game.reason) };
  const draft = await runAssetWorker<Draft>(
    { kind: "copy-room", assets: game.streamingAssets, roomId, moduleKey, roomKey },
    signal,
  );
  const lock = join(parent, ".copy-room.lock");
  try {
    await mkdir(lock);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err;
    throw new Error("PROJECT_BUSY: Another room copy is in progress.");
  }
  try {
    const project = join(parent, PROJECT_NAME);
    let existing = true;
    try {
      await lstat(project);
    } catch (e) {
      if (!missing(e)) throw e;
      existing = false;
    }
    if (existing) await projectTree(parent, signal);
    const config = join(existing ? project : join(lock, PROJECT_NAME), configDir);
    const base = join(config, "GameModules", toPinYin(moduleKey));
    const file = join(base, "ModuleForm.txt");
    const old = await readExisting(file);
    const room = join(base, "Room", toPinYin(roomKey) + ".txt");
    if (await readExisting(room)) throw new Error("ROOM_EXISTS: Choose an unused room key.");
    const form = moduleForm(old, moduleKey, roomKey, draft.roomTag, request.author);
    const assetsToWrite = new Map<string, Write>();
    await dependencies(game.streamingAssets, config, draft, assetsToWrite);
    if (!old) {
      await dependencies(game.streamingAssets, config, {
        root: resolve(__dirname, "../../reference/default-cover/Config"),
        assemblyTag: draft.roomTag,
        resourceRefs: [{ type: defaultCover.ReferenceType, key: defaultCover.Key }],
      }, assetsToWrite);
    }
    await applyWrites(
      [...assetsToWrite.values(), { file: room, bytes: Buffer.from(draft.roomText) }, { file, bytes: form.bytes, previous: old }],
      signal,
    );
    if (!existing) await rename(join(lock, PROJECT_NAME), project);
    const panorama = await previewAfterSave(cwd, entries, {modDir:request.modDir, moduleKey, roomKey, branchId:0}, signal);
    return {
      moduleKey,
      roomKey,
      branchId: 0,
      entry: form.entry,
      source: draft.source,
      sourceBranch: draft.branch,
      spawn: draft.spawn,
      panorama,
    };
  } finally {
    await rm(lock, { recursive: true, force: true });
  }
}

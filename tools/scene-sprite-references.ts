import { existsSync, readFileSync } from "node:fs";
import { tableFiles } from "./shipped-configs.ts";
import { join } from "node:path";
import type { RoomNode } from "./room-layout.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";

export type PrefabPicture = { preview: import("./asset-previews.ts").Preview | null; geometry?: import("./game-sprites.ts").SpriteGeometry };
export type BundleSprite = { reader: any; env: any; source: string; picture?: PrefabPicture };
export type SceneSprite = { resourcePath?: string; resourceType?: number; resourceKey?: string; spriteRef?: string; unitySprite?: { file: string; pathId: string }; bundleSprite?: BundleSprite; prefabPicture?: PrefabPicture };
export type UnityPointer = { m_FileID: number; m_PathID: bigint };

export function sceneSprite(
  texture?: { ReferenceType: number; Key?: string },
  rendererRef?: string,
  effectSet = false,
): SceneSprite {
  const typed = !effectSet && texture?.Key ? texture : undefined;
  return {
    resourceKey: typed?.Key,
    resourceType: typed?.ReferenceType,
    spriteRef: rendererRef && String(rendererRef) !== "0" ? String(rendererRef) : undefined,
  };
}

// Build 27439983 ships empty ES3GlobalReferences arrays. For previews only,
// use names attached to the same SpriteRenderer reference in shipped templates.
export function templateSpriteNames(assets: string, ids: Set<string>, names = new Map<string, Set<string>>()) {
  const dir = join(assets, "Game", "SceneTemplate");
  const wanted = [...ids].filter(id => !names.has(id));
  if (!wanted.length) return names;
  function visit(node: RoomNode | undefined) {
    if (!node || typeof node !== "object") return;
    if (typeof node.name === "string" && Array.isArray(node.components)) {
      for (const component of node.components) {
        const id = component?.sprite?._ES3Ref;
        if (!id || !ids.has(id) || component?.__type?.split(",")[0] !== "UnityEngine.SpriteRenderer") continue;
        const set = names.get(id) ?? new Set<string>();
        set.add(node.name);
        names.set(id, set);
      }
    }
    if (Array.isArray(node.children)) node.children.forEach(visit);
  }
  for (const file of tableFiles(dir)) {
    const bytes = readFileSync(file);
    if (!wanted.some(id => bytes.includes(id))) continue;
    const template = parseCompatibleEs3(bytes.toString("utf8"))?.SceneTemplate as { value?: RoomNode } | undefined;
    visit(template?.value);
  }
  return names;
}

// RoomSpriteLibrary.RuntimePath redirects these older Unity paths before LoadForOwner.
export const roomSpriteLibrary = "GameModule/Common/Config/RoomSprites";
export function roomResourcePath(path: string) {
  switch (path) {
    case "Packages/com.unity.2d.sprite/Editor/ObjectMenuCreation/DefaultAssets/Textures/v2/Square":
    case "Atlas/RoomSquare:Square": return "Atlas/RoomSquare";
    case "Assets/OutPack_Effect/PixelWeatherFX/Textures/ui_Map:block": return "Atlas/ui_Map:block";
    case "Assets/OutPack_Effect/Cartoon Coffee/VFX Deluxe/Textures/Glow_001": return roomSpriteLibrary + ":Glow_001";
    case "Resources/unity_builtin_extra:Background":
    case "Resources/unity_builtin_extra:UISprite":
    case "Assets/OutPack_Effect/SmokeFx/Animation/Smoke_08/Sprites/Smoke_08-1:Smoke_08-1 0":
    case "Assets/OutPack_Effect/SmokeFx/Animation/Smoke_08/Sprites/Smoke_08-2:Smoke_08-2 0":
      return roomSpriteLibrary + path.slice(path.indexOf(":"));
    default: return path;
  }
}

export function registrationId(scene?: SceneSprite) {
  if (scene?.resourcePath) return "path:" + scene.resourcePath;
  return scene?.resourceKey ? (scene.resourceType ?? 1021) + ":" + scene.resourceKey : undefined;
}

// ResourceLibraryData.LoadMapReference appends in list order. GetResourceData searches from the end.
export function sceneResourcePaths(assets: string, wanted: Set<string> | number) {
  const paths = new Map<string, string>();
  const file = join(assets, "InternalConfigure.txt");
  if ((typeof wanted !== "number" && !wanted.size) || !existsSync(file)) return paths;
  type Entry = { Key: string; Path: string };
  const configure = parseCompatibleEs3(readFileSync(file, "utf8"))?.ResourceReferenceConfigure as
    | {
        value?: {
          ResourceMap?: Record<string, Entry[]>;
          SceneTextureDatas?: Entry[];
          ItemIconResUnitDaras?: Entry[];
          MeshMapNodeIconResUnitDatas?: Entry[];
          RoleModelAnimDatas?: Entry[];
          MapBgDatas?: Entry[];
          TextModSceneDatas?: Entry[];
          RoleModelUnitDatas?: Entry[];
        };
      }
    | undefined;
  const data = configure?.value;
  if (!data) throw new Error("Invalid ResourceReferenceConfigure.");
  const tables = Object.keys(data.ResourceMap ?? {}).length
    ? data.ResourceMap!
    : {
        1021: data.SceneTextureDatas,
        1004: data.ItemIconResUnitDaras,
        1012: data.MeshMapNodeIconResUnitDatas,
        1018: data.RoleModelAnimDatas,
        1020: data.MapBgDatas,
        1013: data.TextModSceneDatas,
        10002: data.RoleModelUnitDatas,
      };
  for (const [type, entries] of Object.entries(tables)) {
    for (const { Key, Path } of entries ?? []) {
      const id = type + ":" + Key;
      if ((typeof wanted === "number" ? Number(type) === wanted : wanted.has(id)) && Path) paths.set(id, Path);
    }
  }
  return paths;
}

type ReferenceReader = {
  position: number;
  length: number;
  readInt32(): number;
  readInt64(): bigint;
  readAlignedString(): string;
};
function readPointer(reader: ReferenceReader): UnityPointer {
  return { m_FileID: reader.readInt32(), m_PathID: reader.readInt64() };
}

// Unity v22 ResourceManager.m_Container is a list of (Resources path, PPtr) pairs.
export function readResourceContainer(reader: ReferenceReader, wanted: Pick<Set<string>, "has">) {
  const paths = new Map<string, UnityPointer[]>();
  const count = reader.readInt32();
  if (count < 0 || count > (reader.length - reader.position) / 16) throw new Error("Invalid resource count.");
  for (let i = 0; i < count; i++) {
    const path = reader.readAlignedString().toLowerCase();
    const ptr = readPointer(reader);
    if (wanted.has(path)) {
      const entries = paths.get(path) ?? [];
      entries.push(ptr);
      paths.set(path, entries);
    }
  }
  return paths;
}

// ES3RefIdDictionary stores parallel arrays of Unity object pointers and signed 64-bit IDs.
// The caller positions the reader immediately after the MonoBehaviour header.
export function readGlobalSpriteRefs(reader: ReferenceReader, wanted: Set<string>) {
  const refs = new Map<string, UnityPointer>();
  const count = reader.readInt32(),
    pointers = reader.position;
  if (count < 0 || count > (reader.length - pointers - 4) / 20)
    throw new Error("Invalid ES3 reference count.");
  reader.position += count * 12;
  if (reader.readInt32() !== count) throw new Error("Mismatched ES3 reference arrays.");
  for (let i = 0; i < count; i++) {
    const id = String(reader.readInt64());
    if (!wanted.has(id)) continue;
    const next = reader.position;
    reader.position = pointers + i * 12;
    refs.set(id, readPointer(reader));
    reader.position = next;
  }
  return refs;
}

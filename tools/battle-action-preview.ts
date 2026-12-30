import { existsSync, readFileSync } from "node:fs";
import { basename, dirname } from "node:path";
import { addressableLookup, type AddressableLocation } from "./addressables.ts";
import { openUnityArchive, unity } from "./unity-archive.ts";
import { readResourceContainer, type BundleSprite } from "./scene-sprite-references.ts";
import { fillGamePreviews } from "./game-sprites.ts";
import type { Preview } from "./asset-previews.ts";

// Build 27502592. Unity MonoBehaviour followed by Odin SerializationData.
// Recognize only the BattleSkillIcon enum -> external Sprite dictionary.
// A changed serialization layout must not produce an unrelated preview.
export function actionPointer(bytes: Buffer, action: number) {
  if (bytes.length < 52) return;
  const name = Buffer.from("BattleConfig");
  if (
    bytes.readUInt32LE(28) !== name.length ||
    !bytes.subarray(32, 32 + name.length).equals(name)
  )
    return;
  const format = (32 + name.length + 3) & ~3;
  if (bytes.readUInt32LE(format) !== 0) return;
  const start = format + 8,
    end = start + bytes.readUInt32LE(format + 4);
  if (end > bytes.length) return;
  const refs = Math.ceil(end / 4) * 4;
  if (refs + 4 > bytes.length) return;
  const size = bytes.readUInt32LE(refs);
  if (refs + 4 + 12 * size > bytes.length) return;
  const blob = bytes.subarray(start, end);
  const field = blob.indexOf(Buffer.from("BattleSkillIcon", "utf16le"));
  if (field < 0) return;
  const key = Buffer.from("042e1d010200000024006b00", "hex"),
    value = Buffer.from("0b010200000024007600", "hex");
  let pos = blob.indexOf(key, field);
  if (pos < field + 9 || pos > field + 2048 || blob[pos - 9] !== 6) return;
  const count = Number(blob.readBigUInt64LE(pos - 8));
  const stride = key.length + 8 + value.length + 4 + 1;
  if (count > 64 || pos + count * stride + 2 > blob.length) return;
  let selected;
  for (let i = 0; i < count; i++) {
    if (!blob.subarray(pos, pos + key.length).equals(key)) return;
    pos += key.length;
    const id = blob.readBigUInt64LE(pos);
    pos += 8;
    if (!blob.subarray(pos, pos + value.length).equals(value)) return;
    pos += value.length;
    const index = blob.readUInt32LE(pos);
    pos += 4;
    if (index >= size || blob[pos++] !== 5) return;
    if (id === BigInt(action)) selected = refs + 4 + 12 * index;
  }
  if (selected === undefined || blob[pos] !== 7 || blob[pos + 1] !== 5) return;
  return {
    m_FileID: bytes.readInt32LE(selected),
    m_PathID: bytes.readBigInt64LE(selected + 4),
  };
}

export function resolveBattleSprite(
  location: AddressableLocation,
  action: number,
  load = (file: string) => unity.load(readFileSync(file)),
): BundleSprite | undefined {
  const { bundle, internalId, dependencies } = location;
  const env = load(bundle);
  const file = env.objects.find((obj: any) => obj.type === unity.ClassID.AssetBundle);
  const entry = file?.read().m_Container.find(([path]: [string]) => path === internalId);
  if (!entry) return;
  const config = env.resolve(entry[1].asset, file).object;
  if (config?.type !== unity.ClassID.MonoBehaviour || config.bytes.length > 8 * 1024 * 1024)
    return;
  const ref = actionPointer(Buffer.from(config.bytes), action);
  if (!ref) return;
  const hit = env.resolve(ref, config);
  if (hit.object?.type === unity.ClassID.Sprite)
    return { reader: hit.object, env, source: bundle };
  if (hit.status !== "fileNotLoaded" || !hit.fileName) return;

  // Build 27670744 / #621: two UI groups hold external BattleSkillIcon
  // sprites. Filter by group, but identify the sprite by its full pointer.
  for (const source of dependencies) {
    if (!/_atlas_battlepanel_|_icon_battleskill_/i.test(basename(source))) continue;
    try {
      const dependency = load(source);
      const reader = dependency.objects.find((obj: any) =>
        obj.type === unity.ClassID.Sprite &&
        obj.fileName === hit.fileName && obj.pathId === ref.m_PathID,
      );
      if (reader) return { reader, env: dependency, source };
    } catch {
      // A missing atlas does not prevent loading another dependency.
    }
  }
}

function resourceSprite(assets: string, action: number) {
  const archive = openUnityArchive(dirname(assets));
  const manager = "globalgamemanagers",
    resource = "config/battleconfig";
  try {
    const info = [...archive.index(manager).byId.values()].find(
      (x) => x.classId === unity.ClassID.ResourceManager,
    );
    if (!info) return;
    const ptr = readResourceContainer(
      archive.object(manager, info),
      new Set([resource]),
    ).get(resource)?.[0];
    const hit = ptr && archive.locate(ptr, { fileName: manager });
    if (!hit || hit.info.byteSize > 8 * 1024 * 1024) return;
    const ref = actionPointer(
      Buffer.from(archive.object(hit.name, hit.info).bytes),
      action,
    );
    const sprite = ref && archive.locate(ref, { fileName: hit.name });
    if (!sprite || sprite.info.classId !== unity.ClassID.Sprite) return;
    return { file: sprite.name, pathId: String(sprite.info.pathId) };
  } finally {
    archive.close();
  }
}

export async function battleActionPreview(assets: string, action: number) {
  const hit = addressableLookup(assets)("hybrid-res/Config/BattleConfig.asset", "BattleConfig");
  const scene = hit && existsSync(hit.bundle)
    ? { bundleSprite: resolveBattleSprite(hit, action) }
    : { unitySprite: resourceSprite(assets, action) };
  if (!scene.bundleSprite && !scene.unitySprite) return;
  const target: { preview: Preview | null } = { preview: null };
  await fillGamePreviews(
    assets,
    [{ key: "", scene, target }],
    [],
    true,
  );
  return target.preview?.image;
}

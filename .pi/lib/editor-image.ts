import { dirname, join } from "node:path";
import { officialFile } from "./game-config-files.ts";
import { installedHotfix } from "./game-hotfix.ts";
import { textureOverride } from "./editor-assets";
import { preparePngBytes } from "./mod-asset-image";
import { previewDirectory } from "../../tools/asset-previews";
import { runAssetWorker } from "./asset-worker";
import { recordedGame } from "./native-runtime";
import { configDir, PROJECT_NAME } from "./native-project";
import { boundedFile } from "./idle-animation-job";
import { candidateIndex } from "./candidate-index";
import { parseCompatibleEs3 } from "./es3";
import { sheetImage, firstIdleFrame, battleAction } from "./sheet-image";
import { object } from "./room-design";
import { modRecordKey } from "./mod-index";
import { defaultHead } from "./role-model";

import type { FrameReference, RoomTexture as Texture } from "../../tools/room-preview-textures";

type Request = { cwd: string; modRoot: string; reference: string };
type Origin = "base" | "MDJX";
type ImageKey = { type: number; key: string };

async function catalogData(assets: string, relative: string) {
  const path = join(assets, relative);
  const file = officialFile(path);
  const root = file === path ? assets : installedHotfix(assets, false).hotfix?.configRoot;
  if (!root) return;
  const bytes = await boundedFile(root, file, 8 * 1024 * 1024);
  if (bytes) return parseCompatibleEs3(bytes.toString("utf8"));
}

// The room editor can read local ExtraAnim files directly from the mod index.
export async function sceneAnimation({ cwd, params }: { cwd: string; params: { name: string } }) {
  if (typeof params?.name !== "string") return null;
  const game = recordedGame(cwd);
  if (!game.ok) return null;
  const hit = candidateIndex().lookup("ExtraAnim", params.name);
  if (!hit) return null;
  const data = await catalogData(game.streamingAssets, hit.catalog.path(hit.row.file));
  const row = object(object(data?.Data)?.value);
  return row?.EffectName === params.name ? row : null;
}

// Use only filenames from the existing catalog. Read a selected record when
// its icon depends on flags, a model frame or a global table entry.
async function recordImage(
  assets: string,
  source: Origin,
  table: string,
  id: number | string,
  load: (image: ImageKey) => Promise<Buffer | undefined>,
): Promise<Buffer | undefined> {
  if (table === "Prefab") {
    if (source !== "base" || typeof id !== "string" || !id || id.length > 512)
      return;
    const file = await runAssetWorker<string | undefined>({
      kind: "prefab-preview",
      assets,
      key: id,
    });
    if (file) return boundedFile(previewDirectory(), file, 8 * 1024 * 1024);
    return;
  }
  const catalog = candidateIndex()[source];
  const model = table === "RoleModel";
  if (model ? typeof id !== "string" : !Number.isInteger(id)) return;
  if (
    ![
      "Item",
      "Charator",
      "Buff",
      "BattleSkill",
      "MonsterBattleSkill",
      "Magic",
      "RoleModel",
      "MythicalItem",
      "ExploreInitiativeSkill",
      "GlobalSkills",
      "GlobalRoleAttrs",
    ].includes(table)
  )
    return;
  const record = catalog.lookup(table, id);
  if (!record) return;
  const data = await catalogData(assets, catalog.path(record.file));
  let row = object(object(data?.Data)?.value);
  if (table === "GlobalSkills" || table === "GlobalRoleAttrs") {
    const global = object(object(data?.GlobalData)?.value);
    const rows = global?.[table === "GlobalSkills" ? "Skills" : "RoleAttrs"];
    row = Array.isArray(rows)
      ? object(rows.find((entry) => entry?.Id === id))
      : undefined;
  }
  if (!row) return;
  if (model) {
    if (row.ModelName !== id) return;
    const first = firstIdleFrame(row);
    const image = sheetImage(table, row);
    if (image && object(first?.AnimSprite)?.Key === image.key) {
      const result = await load(image);
      if (result) return result;
    }
    if (first && object(first.Sprite)?._ES3Ref != null) {
      try {
        const bytes = await runAssetWorker<Uint8Array>({
          kind: "current-idle",
          assets,
          first,
        });
        if (bytes?.length) return Buffer.from(bytes);
      } catch {
        /* Some models have only a portrait. */
      }
    }
    const head = object(defaultHead(row)?.IconResference);
    if (typeof head?.Key === "string" && head.Key)
      return load({ type: 1001, key: head.Key });
    return;
  }
  if (modRecordKey(table, row) !== id) return;
  const image = sheetImage(table, row);
  if (image) return load(image);
  const action = battleAction(table, row);
  if (action) return loadAction(assets, action);
  if (table === "Charator") {
    const key = record.model?.name || record.model?.prefab;
    if (key) {
      const modelSource = catalog.lookup("RoleModel", key) ? source : "base";
      const portrait = await recordImage(
        assets,
        modelSource,
        "RoleModel",
        key,
        load,
      );
      if (portrait) return portrait;
    }
    if (record.model?.prefab)
      return recordImage(assets, "base", "Prefab", record.model.prefab, load);
  }
}

function parseReference(reference: unknown) {
  if (typeof reference !== "string" || reference.length > 1024) return;
  try {
    return JSON.parse(reference);
  } catch {
    return;
  }
}

// Built-in art is addressed by Unity resource name, never a disk path.
function resourceReference(ref: { animation?: string; interlude?: string; sprite?: string }) {
  const resource = ref.animation ?? ref.interlude;
  if (typeof resource !== "string") return;
  if (ref.animation != null ? !/^(Effect|GameModule)\//.test(resource) : !resource.startsWith("UI/Textures/Icon/")) return;
  if (ref.sprite !== undefined && (typeof ref.sprite !== "string" || !ref.sprite || ref.sprite.length > 256)) return;
  if (resource.length > 512 ||
      resource.split("/").some((part: string) => !part || part === "." || part === ".." || /[\\:\x00-\x1f]/.test(part))) return;
  return { resourcePath: resource, sprite: ref.sprite };
}

export async function previewFrames(cwd: string, modRoot: string, references: unknown[]) {
  const game = recordedGame(cwd);
  const refs = references.map(reference => {
    const ref = parseReference(reference);
    if (!game.ok && ref?.type !== 1021) return;
    if (!ref?.animation) return textureKey(ref);
    const path = resourceReference(ref);
    if (path) return { resourcePath: path.resourcePath + (path.sprite ? ":" + path.sprite : "") };
  });
  return loadTextures(refs, game.ok ? game.streamingAssets : undefined, modRoot);
}

// The same resolver as room backgrounds handles project overrides, DLC PNGs
// and Unity sprites. Neither the editor nor the response supplies a file path.
export async function previewImage({ cwd, modRoot, reference }: Request) {
  const ref = parseReference(reference);
  const game = recordedGame(cwd);
  if (!game.ok) return [1012, 1020, 1021].includes(ref?.type) ? loadTexture(ref, undefined, modRoot) : undefined;
  const assets = game.streamingAssets;
  const load = async (image: ImageKey) => (await loadTexture(image, assets, modRoot))?.bytes;
  if (ref?.source === "base" || ref?.source === "MDJX")
    return { bytes: await recordImage(assets, ref.source, ref.table, ref.id, load), geometry: undefined };
  if (ref?.animation != null || ref?.interlude != null) {
    const path = resourceReference(ref);
    if (!path) return;
    const frame = await runAssetWorker<Texture | undefined>({
      kind: "original-texture-preview", assets, reference: path,
    });
    if (frame) return { bytes: await boundedFile(previewDirectory(), frame.previewFile, 8 * 1024 * 1024), geometry: ref.animation ? frame.geometry : undefined };
    return;
  }
  if (ref?.action !== undefined) return { bytes: await loadAction(assets, ref.action), geometry: undefined };
  return loadTexture(ref, assets, modRoot);
}
async function loadAction(assets: string, action: number) {
  if (!Number.isInteger(action) || action < 1 || action > 5) return;
  const file = await runAssetWorker<string | undefined>({
    kind: "battle-action-preview",
    assets,
    action,
  });
  if (file) return boundedFile(previewDirectory(), file, 8 * 1024 * 1024);
}
function textureKey(ref: ImageKey) {
  if (
    ![
      1001, 1002, 1003, 1004, 1005, 1006, 1007, 1008, 1009, 1010, 1011, 1012, 1013, 1014, 1016, 1017, 1018, 1019, 1020, 1021, 1023,
    ].includes(ref?.type) ||
    typeof ref.key !== "string" ||
    !ref.key ||
    ref.key.length > 512 ||
    /[/\\:\x00-\x1f]/.test(ref.key)
  )
    return;
  return { type: ref.type, key: ref.key };
}

export async function loadTexture(ref: ImageKey, assets: string | undefined, modRoot: string) {
  const key = textureKey(ref);
  if (key) return (await loadTextures([key], assets, modRoot))[0];
}

async function loadTextures(refs: (FrameReference | undefined)[], assets: string | undefined, modRoot: string) {
  if (!refs.some(Boolean)) return refs.map(() => undefined);
  const images = await runAssetWorker<(Texture | undefined)[]>({
    kind: "room-preview-texture",
    root: join(modRoot, PROJECT_NAME, configDir),
    assets,
    references: refs,
  });
  return Promise.all(refs.map((ref, i) => textureBytes(images[i], ref, assets, modRoot)));
}

async function textureBytes(image: Texture | undefined, ref: FrameReference | undefined, assets: string | undefined, modRoot: string) {
  if (!image) {
    if (!assets || !ref || !("key" in ref)) return;
    // Some DLC icons are JPEGs. Preserve the room worker's PNG-only contract.
    const config = join(modRoot, PROJECT_NAME, configDir);
    const row = await textureOverride(config, assets, ref.type, ref.key);
    if (!row || !/^\.jpe?g$/i.test(row.extension)) return;
    const parts = row.path.split(/[/\\]/);
    if (
      parts.shift() !== "Resources" ||
      parts.some((p) => !p || p === "." || p === ".." || p.includes(":"))
    )
      return;
    const bytes = await boundedFile(
      row.root === config ? modRoot : assets,
      join(dirname(row.root), ...parts) + row.extension,
      8 * 1024 * 1024,
    );
    if (bytes) return { bytes: (await preparePngBytes(bytes)).bytes, geometry: undefined };
    return;
  }
  const root =
    image.source === "game"
      ? previewDirectory()
      : image.source === "bundled"
        ? assets
        : modRoot;
  if (!root) return;
  return { bytes: await boundedFile(root, image.previewFile, 8 * 1024 * 1024), geometry: image.geometry };
}

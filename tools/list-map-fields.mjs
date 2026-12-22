import { lstat } from "node:fs/promises";
import { registerHooks } from "node:module";
import { dirname, join, relative, resolve, sep } from "node:path";
import mapProjection from "../editors/depersonalization_mod_page/map-projection.js";

const { mapPreviewCanvas, parseMapImageProjection, projectMapPoint } = mapProjection;

const filename = process.argv[2] && resolve(process.argv[2]);
const match = filename && /\/GameModules\/([^/]+)\/Room\/([^/]+)\.txt$/.exec(filename.replaceAll("\\", "/"));
if (!match) {
  console.error("Usage: node tools/list-map-fields.mjs <GameModules/.../Room/...txt> [point name] [--image-projection originX,originY,scaleX,scaleY]");
  process.exitCode = 1;
} else {
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
  } });
  const { areaMapContext, areaMapPoints } = await import("../.pi/lib/apply-area-map-fields.ts");
  const { readAssetConfig } = await import("../.pi/lib/editor-assets.ts");
  const { isSafeSegment } = await import("../.pi/lib/native-project.ts");
  const { recordedGame } = await import("../.pi/lib/native-runtime.ts");
  hooks.deregister();
  const [, module, room] = match;
  const config = resolve(dirname(filename), "../../..");
  const settings = recordedGame(process.cwd());
  const map = areaMapPoints(await readAssetConfig(filename) ?? {}, module, room);
  const context = await areaMapContext(config, module, map.roomKey, settings.ok ? settings.managedDir : undefined);
  const targets = (await Promise.all(context.roomKeys.map(context.target))).filter(Boolean);

  async function backgroundFile() {
    if (map.background?.ReferenceType !== 1020 || !map.background.Key) return undefined;
    const owner = dirname(config);
    const registry = (await readAssetConfig(join(config, "InternalConfigure.txt")))?.ResourceReferenceConfigure?.value;
    const resourceMap = registry?.ResourceMap;
    const entries = resourceMap && Object.keys(resourceMap).length ? resourceMap[1020] : registry?.MapBgDatas;
    const entry = Array.isArray(entries) && entries.findLast(row => row?.Key === mapKey);
    if (!entry?.Path?.startsWith("Resources/") || ![".png", ".jpg", ".jpeg", ".webp"].includes(entry.Ext?.toLowerCase())) return undefined;
    const parts = (entry.Path.slice(10) + entry.Ext).split("/");
    if (!parts.every(isSafeSegment)) return undefined;
    const file = join(owner, ...parts);
    const regularFile = await lstat(file).catch(error => { if (error.code !== "ENOENT") throw error; });
    if (regularFile?.isFile()) return relative(process.cwd(), file).split(sep).join("/");
  }
  const mapKey = map.background?.Key;
  const args = process.argv.slice(3);
  const projectionIndex = args.indexOf("--image-projection");
  const imageProjection = projectionIndex === -1 ? undefined : parseMapImageProjection(args.splice(projectionIndex, 2)[1]);
  if (projectionIndex !== -1 && !imageProjection) throw new TypeError("Invalid --image-projection. Use four finite numbers and nonzero scales.");
  const query = args[0] ?? "";
  const points = map.points.filter(item => String(item.name ?? item.key).includes(query)).map(({ point, ...item }) => ({
    ...item,
    previewPosition: projectMapPoint(item.coordinates?.x, item.coordinates?.y, imageProjection),
  }));
  console.log(JSON.stringify({ roomKey: map.roomKey, background: { key: mapKey, file: await backgroundFile() },
    coordinateNote: "Coordinates are custom UI positions (TarUIPos). Saving them does not change scene positions or transfer map records.",
    canvas: mapPreviewCanvas, imageProjection, targets, clues: context.clues, records: context.records, points }, null, 2));
}

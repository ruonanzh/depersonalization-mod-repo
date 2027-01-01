import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { resourceRows } from "../.pi/lib/editor-assets.ts";
import { sceneSpritePaths } from "../tools/game-sprites.ts";
import { roomFiles } from "../tools/room-search-index.ts";
import { roomResourcePath } from "../tools/scene-sprite-references.ts";
import { snapshotBuild } from "./export-editor-candidates.mjs";

const read = file => parseCompatibleEs3(readFileSync(file, "utf8"));

function usedPaths(assets) {
  const used = new Map();
  function visit(node) {
    for (const part of node?.components ?? []) {
      if (!part.ResPath || !part.__type?.startsWith("EasySave_Sprite,")) continue;
      const path = roomResourcePath(part.ResPath).split(":")[0];
      used.set(path.toLowerCase(), path);
    }
    node?.children?.forEach(visit);
  }
  // Walk all branches, including inactive nodes. A room preview only sees one branch.
  for (const { file } of roomFiles([assets])) {
    const doc = read(file);
    for (const key of ["Art", "Design", "Light", "SceneTemplate"]) visit(doc[key]?.value);
  }
  return used;
}

function spritePaths(assets, known, casing) {
  const used = usedPaths(assets);
  const paths = sceneSpritePaths(assets, used, {
    has: key => !known.has(key) && (used.has(key) ||
      (/^(gamemodule|scene|atlas)\//.test(key) && !/\/(cg|closeup)\//.test(key))),
  }, casing);
  return [...paths].sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0);
}

export function sceneMaterials(assets, build) {
  const registry = read(join(assets, "InternalConfigure.txt")).ResourceReferenceConfigure.value;
  const entries = type => resourceRows(registry, type).map(row => [row.Key, row.Path]);
  // ResourceManager lowercases paths. Recover spelling from text-room art and
  // old scenery entries even when a later registration now owns the same key.
  const rows = entries(1021);
  const casing = new Map([...rows, ...entries(1013)].map(([, path]) => [path.toLowerCase(), path]));
  const scenery = new Map(rows);
  const known = new Set([...scenery.values(), ...new Map(entries(1020)).values()].map(path => path.toLowerCase()));
  const tags = Object.create(null);
  for (const { FilterName, SceneSprtie } of read(join(assets, "SceneTextureFilterName.txt")).FilterData.value) {
    const key = SceneSprtie?.Key;
    if (!FilterName || !scenery.has(key)) continue;
    const list = tags[key] ??= [];
    if (!list.includes(FilterName)) list.push(FilterName);
  }
  const paths = spritePaths(assets, known, casing);
  return { build: snapshotBuild(assets, build), tags: { ...tags }, paths };
}

if (import.meta.main) {
  const [assets, build] = process.argv.slice(2);
  if (!assets || !/^\d+$/.test(build))
    throw new Error("Usage: node scripts/build-scene-materials.mjs <StreamingAssets> <SteamBuildId>");
  const data = sceneMaterials(resolve(assets), build);
  writeFileSync(join(import.meta.dirname, "../editors/candidates/scene-materials.json"), JSON.stringify(data) + "\n");
  console.log(data.build, Object.keys(data.tags).length, "tagged keys,", data.paths.length, "additional sprites");
}

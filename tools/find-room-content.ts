import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { shippedConfigs } from "./shipped-configs.ts";
import { parseEs3 } from "../.pi/lib/es3.ts";
import { previewCatalog, type Preview } from "./asset-previews.ts";
import { fillGamePreviews } from "./game-sprites.ts";

// Unity local TRS, applied from the immediate parent up to the root.
function positionInRoot(local, ancestors) {
  if (!local) return undefined;
  let { x, y, z } = local;
  for (let i = ancestors.length - 1; i >= 1; i--) {
    const t = ancestors[i];
    if (!t?.localPosition || !t.localRotation || !t.localScale) return undefined;
    x *= t.localScale.x;
    y *= t.localScale.y;
    z *= t.localScale.z;
    const q = t.localRotation;
    const dx = 2 * (q.y * z - q.z * y);
    const dy = 2 * (q.z * x - q.x * z);
    const dz = 2 * (q.x * y - q.y * x);
    x += q.w * dx + q.y * dz - q.z * dy + t.localPosition.x;
    y += q.w * dy + q.z * dx - q.x * dz + t.localPosition.y;
    z += q.w * dz + q.x * dy - q.y * dx + t.localPosition.z;
  }
  return ancestors.length ? { x, y, z } : { x: 0, y: 0, z: 0 };
}

type Layer = {
  object: string, path: string[], spriteKey: string, matchedBy: "spriteKey" | "objectName",
  role: "background" | "object", file: string, root: string,
};

export async function findRoomContent(assets: string, terms: string[]) {
  const roots = shippedConfigs(assets);
  const matches = (...values: unknown[]) => values.some(v => typeof v === "string" && terms.some(term => v.toLowerCase().includes(term)));
  let count = 0;
  const rows: Record<string, unknown>[] = [];
  const skipped: string[] = [];
  const templates = new Map<string, Layer[]>();
  const groups: { name: string, root: string, branches: string[], layers: Layer[], whole: boolean }[] = [];
  function emit(file: string, row: Record<string, unknown>) {
    count++;
    if (rows.length < 100) rows.push({ file: relative(assets, file), ...row });
  }

  function inspect(file, template, root) {
    let data: Record<string, any> | undefined;
    try { data = parseEs3(readFileSync(file, "utf8")); } catch { /* Report unreadable originals below. */ }
    if (!data) { skipped.push(relative(assets, file)); return; }
    const config = template ? data.Data?.value : data.Room?.value;
    if (!template && !config?.__type?.startsWith("ExploreRoomConfig,")) return;
    const name = template ? config?.TemplateName : config.RoomKey;
    const label = template ? config?.SceneTemName?.InputText : config.Localization_RoomName?.InputText;
    const branches = config?.ArtBranchConfig?.map(b => b.BranchSceneKey);
    const whole = matches(basename(file, ".txt"), name, label, ...(branches ?? []));
    const before = rows.length;
    const layers: Layer[] = [];
    if (whole) {
      emit(file, { kind: template ? "template" : "room", name, label, templates: branches });
    }
    function visit(node, path, enabled, ancestors) {
      if (!node) return;
      const location = [...path, node.name];
      const components = node.components ?? [];
      const active = enabled && node.active !== false;
      const transform = components.find(c => c.__type?.split(",")[0] === "Transform");
      const localPosition = transform?.localPosition;
      const sprite = components.find(c => c.Config?.SpriteTexture)?.Config.SpriteTexture;
      const renderer = components.find(c => c.__type?.includes("SpriteRenderer"));
      const event = components.find(c => c.__type?.startsWith("MOD_Data_"));
      const typedKey = sprite?.ReferenceType === 1021 && sprite.Key;
      const spriteKey = typedKey || (!sprite?.Key && renderer?.sprite?._ES3Ref && node.name);
      if (active && spriteKey && renderer?.enabled !== false && !renderer?.forceRenderingOff) {
        const background = [node.name, spriteKey].some(s => /(?:^|[_\s-])(?:bg|background)(?:$|[_\s-])|背景/i.test(s));
        layers.push({ root, file: relative(assets, file), object: node.name, path: location, spriteKey,
          matchedBy: typedKey ? "spriteKey" : "objectName", role: background ? "background" : "object" });
      }
      if (matches(node.name, sprite?.Key, event?.Key, event?.NodeName?.InputText)) {
        emit(file, { kind: renderer || sprite ? "art" : event ? "interaction" : "object",
          path: location, objectRef: node._ES3Ref, active, localPosition, positionInRoot: positionInRoot(localPosition, ancestors),
          rendererEnabled: renderer?.enabled, sprite, spriteRef: renderer?.sprite?._ES3Ref, key: event?.Key });
      }
      const parents = [...ancestors, transform];
      for (const child of node.children ?? []) visit(child, location, active, parents);
    }
    for (const key of template ? ["SceneTemplate"] : ["Design", "Art"]) visit(data[key]?.value, [key], true, []);
    if (template) templates.set(root + ":" + name, layers);
    if (rows.length > before) groups.push({ name, root, branches: branches ?? [], layers, whole });
  }

  for (const root of roots) {
    const modules = join(root, "GameModules");
    for (const module of existsSync(modules) ? readdirSync(modules, { withFileTypes: true }) : []) {
      if (!module.isDirectory()) continue;
      const rooms = join(modules, module.name, "Room");
      if (!existsSync(rooms)) continue;
      for (const f of readdirSync(rooms)) if (/^.+\.txt$/.test(f)) inspect(join(rooms, f), false, root);
    }
    const templates = join(root, "Game", "SceneTemplate");
    if (existsSync(templates)) for (const f of readdirSync(templates)) {
      if (/^.+[._]txt$/.test(f)) inspect(join(templates, f), true, root);
    }
  }
  // Keep the image paths ahead of the potentially much longer search rows.
  // Give each matching room a turn before using its remaining layers.
  const queues = groups.sort((a, b) => Number(b.whole) - Number(a.whole)).map(group => {
    const layers = [...group.layers, ...group.branches.flatMap(key =>
      templates.get(group.root + ":" + key) ?? templates.get(assets + ":" + key) ?? [])];
    const priority = (layer: Layer) => matches(layer.object, layer.spriteKey) ? 2 : Number(layer.role === "background");
    return layers.sort((a, b) => priority(b) - priority(a)).map(layer => ({room: group.name, layer}));
  });
  const selected: {room: string, layer: Layer}[] = [];
  for (let index = 0; selected.length < 24 && queues.some(q => index < q.length); index++) {
    for (const queue of queues) if (queue[index] && selected.length < 24) selected.push(queue[index]);
  }
  const catalog = selected.length && previewCatalog(roots, file => {
    try { return parseEs3(readFileSync(file, "utf8")); }
    catch { skipped.push(relative(assets, file)); }
  }, [1021]);
  const candidates = selected.map(({room, layer}) => {
    const { root, ...object } = layer;
    const preview: Preview | null = catalog && layer.matchedBy === "spriteKey"
      ? catalog.find(root, { ReferenceType: 1021, Key: layer.spriteKey }) ?? null : null;
    return { room, ...object, preview };
  });
  await fillGamePreviews(assets, candidates.filter(c => !c.preview).map(target => ({ key: target.spriteKey, target })), skipped);
  const previews = candidates.filter(c => c.preview);
  return { source: assets, kind: "room", matches: count, shown: rows.length, previews, rows, unreadable: skipped };
}

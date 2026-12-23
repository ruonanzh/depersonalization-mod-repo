import { readFileSync, readdirSync, existsSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { shippedConfigs } from "./shipped-configs.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { previewCatalog, type Preview } from "./asset-previews.ts";
import { fillGamePreviews } from "./game-sprites.ts";
import { buildRoomPreviews } from "./room-preview.ts";
import { branchScene, positionInRoot, roomIdentity, type RoomAncestors, type RoomChoice, type RoomNode } from "./room-layout.ts";
import { sceneSprite, type SceneSprite } from "./scene-sprite-references.ts";
import { roomStructure } from "./room-structure.ts";

type Layer = {
  scene: SceneSprite,
  object: string, path: string[], spriteKey: string, matchedBy: "spriteKey" | "objectName",
  role: "background" | "object", file: string, root: string,
};

export function roomFiles(roots: string[]) {
  const sources: {file: string, template: boolean, root: string}[] = [];
  for (const root of roots) {
    const modules = join(root, "GameModules");
    for (const module of existsSync(modules) ? readdirSync(modules, { withFileTypes: true }) : []) {
      if (!module.isDirectory()) continue;
      const rooms = join(modules, module.name, "Room");
      if (!existsSync(rooms)) continue;
      for (const f of readdirSync(rooms)) if (/^.+\.txt$/.test(f)) sources.push({file: join(rooms, f), template: false, root});
    }
    const templates = join(root, "Game", "SceneTemplate");
    if (existsSync(templates)) for (const f of readdirSync(templates)) {
      if (/^.+[._]txt$/.test(f)) sources.push({file: join(templates, f), template: true, root});
    }
  }
  return sources;
}

export function scanRoomSources(assets: string, terms: string[], roomId?: string) {
  const roots = shippedConfigs(assets);
  const matches = (...values: unknown[]) => values.some(v => typeof v === "string" && terms.some(term => v.toLowerCase().includes(term)));
  let count = 0;
  const rows: Record<string, unknown>[] = [];
  const skipped: string[] = [];
  const templates = new Map<string, Layer[]>();
  const templateFiles = new Map<string, string>();
  const choices: RoomChoice[] = [];
  const roomRecords: Record<string, Record<string, any>> = {};
  const matchedFiles = new Set<string>();
  const groups: { name: string, root: string, branches: (string | undefined)[], layers: Layer[], whole: boolean }[] = [];
  function emit(file: string, row: Record<string, unknown>) {
    count++;
    if (rows.length < 100) rows.push({ file: relative(assets, file), ...row });
  }

  function inspect(file: string, template: boolean, root: string) {
    let data: Record<string, any> | undefined;
    try { data = parseCompatibleEs3(readFileSync(file, "utf8")); } catch { /* Report unreadable originals below. */ }
    if (!data) { skipped.push(relative(assets, file)); return; }
    const config = template ? data.Data?.value : data.Room?.value;
    if (!template && !config?.__type?.startsWith("ExploreRoomConfig,")) return;
    const name = template ? config?.TemplateName : config.RoomKey;
    const label = template ? config?.SceneTemName?.InputText : config.Localization_RoomName?.InputText;
    const branchConfig: { BranchId: number; BranchSceneKey?: string }[] | undefined = config?.ArtBranchConfig;
    const branches = branchConfig?.map(b => b.BranchSceneKey);
    const whole = matches(basename(file, ".txt"), name, label, ...(branches ?? []));
    const before = count;
    const layers: Layer[] = [];
    const artBranches = template || !branchConfig?.length ? [{ BranchId: 0 }] : branchConfig;
    if (template && name) templateFiles.set(root + ":" + name, file);
    if (whole) {
      emit(file, { kind: template ? "template" : "room", name, label, templates: branches });
    }
    function visit(node: RoomNode | undefined, path: string[], enabled: boolean, ancestors: RoomAncestors) {
      if (!node) return;
      const location = [...path, node.name];
      const components = node.components ?? [];
      const active = enabled && node.active !== false;
      const transform = components.find(c => c.__type?.split(",")[0] === "Transform");
      const localPosition = transform?.localPosition;
      const cfg = components.find(c => c.Config?.SpriteTexture)?.Config;
      const sprite = cfg?.SpriteTexture;
      const renderer = components.find(c => c.__type?.includes("SpriteRenderer"));
      const event = components.find(c => c.__type?.startsWith("MOD_Data_"));
      const scene = sceneSprite(sprite, renderer?.sprite?._ES3Ref, cfg?.EffectSetConfig);
      const typedKey = scene.resourceKey;
      const spriteKey = typedKey || (scene.spriteRef && node.name);
      if (active && spriteKey && renderer?.enabled !== false && !renderer?.forceRenderingOff) {
        const background = [node.name, spriteKey].some(s => /(?:^|[_\s-])(?:bg|background)(?:$|[_\s-])|背景/i.test(s));
        layers.push({ root, file: relative(assets, file), object: node.name, path: location, spriteKey, scene,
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
    if (!roomId) {
      for (const key of template ? ["SceneTemplate"] : ["Design", "Art"]) visit(data[key]?.value, [key], true, []);
    }
    if (count > before) matchedFiles.add(file);
    if (template && !roomId) templates.set(root + ":" + name, layers);
    for (const branch of artBranches) {
      const id = roomIdentity(assets, file, branch.BranchId);
      if (roomId && roomId !== id) continue;
      if (roomId) roomRecords[relative(assets, file)] = data;
      choices.push({ roomId: id, file, root, name: label || name, template, branch: branch.BranchId,
        scene: branchScene(branchConfig, branch.BranchId), exact: whole, matches: count - before });
    }
    if (count > before) groups.push({ name, root, branches: branches ?? [], layers, whole });
  }

  const sources = roomFiles(roots);
  const direct = roomId && sources.find(s => roomIdentity(assets, s.file, 0) === roomId);
  for (const s of direct ? [direct] : sources) inspect(s.file, s.template, s.root);
  if (direct && choices[0]?.scene) {
    for (const s of sources) if (s.template && (s.root === direct.root || s.root === assets)) inspect(s.file, true, s.root);
  }
  for (const choice of choices) {
    choice.sceneFile = templateFiles.get(choice.root + ":" + choice.scene) ?? templateFiles.get(assets + ":" + choice.scene);
  }
  const selectedChoices = roomId ? choices :
    choices.filter(c => c.matches || matchedFiles.has(c.sceneFile ?? "")).sort((a, b) =>
      Number(a.template) - Number(b.template) || Number(b.exact) - Number(a.exact) ||
      a.branch - b.branch || b.matches - a.matches);
  if (roomId && !selectedChoices.length) throw new Error("INVALID_ROOM_ID: Use a roomId returned by a room search.");
  return { selectedChoices, roots, matches, count, rows, skipped, templates, groups, roomRecords };
}

function detailObjects(result: Awaited<ReturnType<typeof buildRoomPreviews>>) {
  const room = result.rooms[0];
  return room && "objects" in room ? room.objects : [];
}

export async function findRoomContent(assets: string, terms: string[], roomId?: string, indexed?: RoomChoice) {
  if (indexed) {
    const result = await buildRoomPreviews(assets, [indexed], terms, true);
    const roomRecords: Record<string, Record<string, any>> = {};
    for (const file of [indexed.file, ...(indexed.sceneFile ? [indexed.sceneFile] : [])]) {
      const data = parseCompatibleEs3(readFileSync(file, "utf8"));
      if (!data) throw new Error("INVALID_ROOM: The room or its scene template cannot be read.");
      roomRecords[relative(assets, file)] = data;
    }
    return { source: assets, kind: "room", matches: 1, roomStructure: roomStructure(roomRecords, indexed.branch, detailObjects(result), true),
      roomRecords, ...result, unreadable: [] };
  }
  const { selectedChoices, roots, matches, count, rows, skipped, templates, groups, roomRecords } = scanRoomSources(assets, terms, roomId);
  const roomResult = await buildRoomPreviews(assets, selectedChoices, terms, !!roomId);
  if (roomId) {
    const choice = selectedChoices[0];
    if (choice.sceneFile) {
      const source = relative(assets, choice.sceneFile);
      const data = parseCompatibleEs3(readFileSync(choice.sceneFile, "utf8"));
      if (data) roomRecords[source] = data;
      else skipped.push(source);
    }
    const structure = roomStructure(roomRecords, choice.branch, detailObjects(roomResult), true);
    return { source: assets, kind: "room", matches: 1, roomStructure: structure, roomRecords, ...roomResult, unreadable: skipped };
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
    try { return parseCompatibleEs3(readFileSync(file, "utf8")); }
    catch { skipped.push(relative(assets, file)); }
  }, [...new Set(selected.map(c => c.layer.scene.resourceType ?? 1021))]);
  const candidates = selected.map(({room, layer}) => {
    const { root, ...object } = layer;
    const preview: Preview | null = catalog && layer.matchedBy === "spriteKey"
      ? catalog.find(root, { ReferenceType: layer.scene.resourceType ?? 1021, Key: layer.spriteKey }) ?? null : null;
    return { room, ...object, preview };
  });
  const native = candidates.filter(c => !c.preview?.source.toLowerCase().endsWith(".png"));
  await fillGamePreviews(assets, native.map(target => ({ key: target.spriteKey, scene: target.scene, target })), skipped);
  for (const target of native) if (!target.scene.resourceKey && target.preview?.sprite) target.spriteKey = target.preview.sprite;
  const previews = candidates.filter(c => c.preview);
  return { source: assets, kind: "room", matches: count, shown: rows.length, ...roomResult, previews, rows, unreadable: skipped };
}

import { readFileSync, realpathSync } from "node:fs";
import { dirname, join, relative, sep, basename } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import {
  previewCatalog,
  previewDirectory,
  cachePng,
} from "./asset-previews.ts";
import { findRecord } from "./project-room-preview.ts";
import { roomConfigRoots } from "./shipped-configs.ts";
import { branchScene, designBranches, roomLayers } from "./room-layout.ts";
import { roomStructure } from "./room-structure.ts";
import { npcModelResolver } from "./room-npc-model.ts";
import { placement, roomSprites, spriteIdentity } from "./room-preview.ts";

type Input = {
  assets?: string;
  root: string;
  file: string;
  branch: number;
  source?: string;
};
export async function editorScene({
  assets,
  root,
  file,
  branch,
  source,
}: Input) {
  const read = (f: string) => parseCompatibleEs3(readFileSync(f, "utf8"));
  const data = source === undefined ? read(file) : parseCompatibleEs3(source);
  const template = !!data?.SceneTemplate?.value && !data.Room;
  const room = template
    ? { RoomKey: data?.Data?.value?.TemplateName }
    : data?.Room?.value;
  if (
    !data ||
    (!template &&
      !["ExploreRoomConfig", "BattleRoomConfig"].includes(
        room?.__type?.split(",")[0],
      ))
  )
    return;
  const scene = branchScene(room.ArtBranchConfig, branch);
  const roots = assets ? roomConfigRoots(assets, root) : ["", root];
  let sceneFile: string | undefined,
    origin = "";
  if (scene)
    for (const dir of [root, ...roots.slice(0, -1).filter(Boolean)]) {
      const match = await findRecord(
        join(dir, "Game", "SceneTemplate"),
        "Data",
        "TemplateName",
        scene,
      );
      if (match) {
        if (
          !match.summaryOnly &&
          realpathSync(match.file).startsWith(realpathSync(dir) + sep)
        )
          sceneFile = match.file;
        origin =
          dir === root ? "当前 Mod" : dir === assets ? "游戏本体" : "DLC";
        break;
      }
    }
  // Inspect dormant groups in a private worker copy. Never activate individual
  // children or change the saved room, or the Agent's rendering rules.
  const disabledRoots = (sceneFile ? ["Design"] : ["Design", "Art"]).filter(
    (key) => data[key]?.value?.active === false,
  );
  for (const key of disabledRoots) data[key].value.active = true;
  const design = data.Design?.value?.components?.find(
    (c: { __type?: string }) => c.__type?.startsWith("MapRoomDesignRoot,"),
  );
  const branches = [
    ...new Set(
      [...designBranches(design, branch, new Map()).values()].map(
        (b) => b.index,
      ),
    ),
  ].filter(Number.isSafeInteger);
  const catalog = previewCatalog(
    roots,
    read,
    [1001, 1004, 1006, 1018, 1020, 1021, 10002],
  );
  const choice = {
    file,
    root,
    scene,
    sceneFile,
    branch,
    roomId: room.RoomKey,
    name: room.RoomKey,
    exact: true,
    matches: 0,
    template,
  };
  const models = assets
    ? npcModelResolver(assets, roots, catalog.effective)
    : undefined;
  let layout;
  try {
    layout = roomLayers(root, choice, models, [], {
      refs: new Set(),
      record: data,
    });
  } finally {
    models?.close();
  }
  const structure = roomStructure({ [relative(root, file)]: data }, branch, []);
  const npcs = structure.npcs.filter((n) => n.active && n.position);
  const sprites = await roomSprites(
    assets,
    [layout.layers],
    roots,
    layout.missing,
    catalog,
  );
  const images = new Map<string, string>();
  function imageKey(path: string) {
    if (!images.has(path)) {
      const actual = realpathSync(path);
      const resources = realpathSync(dirname(root));
      if (actual.startsWith(resources + sep))
        return (
          "Project_Depersonal/Assets/Resources/" +
          relative(resources, actual).split(sep).join("/")
        );
      if (dirname(path) === previewDirectory()) return basename(actual);
      if (!assets || !actual.startsWith(assets + sep)) return;
      images.set(path, basename(cachePng(readFileSync(path))));
    }
    return images.get(path);
  }
  const objectTrail = (n: { path: (number | string)[] }) =>
    [
      n.path[0],
      ...n.path.filter((v) => typeof v === "number").slice(0, -1),
    ].join("/");
  const npcIds = new Map<object, number>();
  const layers = layout.layers.map((l, i) => {
    const npc = npcs.find(
      (n) =>
        n.source === l.source &&
        (l.trail
          ? l.trail === objectTrail(n)
          : l.node === n.node || l.node.startsWith(n.node + "/")),
    );
    if (npc) npcIds.set(npc, i);
    const p =
      !l.masked && !l.drawMode
        ? placement(l, sprites.get(spriteIdentity(l)))
        : undefined;
    const group = npc
      ? "人物"
      : l.node.startsWith("SceneTemplate/")
        ? "共用布景"
        : l.node.startsWith("Design/")
          ? "房间物件"
          : "房间布景";
    const name = l.node.split("/").at(-1);
    return {
      id: i,
      trail:
        sceneFile && l.node.startsWith("SceneTemplate/") ? undefined : l.trail,
      name:
        npc?.roleKey ||
        (/^Art_Scene/i.test(name ?? "") ? l.key : name) ||
        l.key,
      group,
      npc,
      x: npc?.position.x ?? l.matrix[4],
      y: npc?.position.y ?? l.matrix[5],
      tint: l.tint,
      alpha: l.alpha,
      ...(p && {
        matrix: p.matrix,
        corners: p.corners,
        width: p.width,
        height: p.height,
        image: imageKey(p.image),
      }),
    };
  });
  for (const n of [
    ...npcs,
    ...structure.interactions.filter((n) => n.active && n.position),
  ]) {
    if (npcIds.has(n)) continue;
    layers.push({
      id: layers.length,
      trail: objectTrail(n),
      name: n.roleKey || n.key || n.node.split("/").at(-1),
      group: npcs.includes(n) ? "人物" : "交互点",
      npc: undefined,
      x: n.position.x,
      y: n.position.y,
      tint: [1, 1, 1],
      alpha: 1,
    });
  }
  return {
    scene,
    templateFile:
      sceneFile && origin === "当前 Mod"
        ? "Project_Depersonal/Assets/Resources/Config/" +
          relative(root, sceneFile).split(sep).join("/")
        : undefined,
    origin,
    missingScene: !!scene && !sceneFile,
    disabledRoots: disabledRoots.length > 0,
    branches,
    offline: !assets,
    layers: layers.map(({ npc, ...l }) => ({
      ...l,
      id: npc ? (npcIds.get(npc) ?? l.id) : l.id,
    })),
  };
}

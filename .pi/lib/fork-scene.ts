import { join, relative, sep } from "node:path";
import { readFile, realpath } from "node:fs/promises";
import {
  configDir,
  PROJECT_NAME,
  isSafeSegment,
  projectTree,
} from "./native-project";
import { es3Document } from "./es3-document";
import { recordedGame } from "./native-runtime";
import { applyWrites } from "./copy-room";
import { findRecord } from "../../tools/project-room-records";
import { shippedConfigs } from "../../tools/shipped-configs";
import { inheritedSceneBranches } from "./mod-index.ts";
import { backupLight, branchScene, sceneRef, type RoomNode } from "../../tools/room-layout";
import { draftScene } from "./edit-room";
import { newGameType } from "./editor-types";

// Use the old tailor shop's fallback settings. draftScene assigns fresh ES3 IDs and parents.
function newLightBranch(withRoot: boolean, assembly?: string) {
  const transform = () => ({
    __type: "Transform",
    localPosition: { x: 0, y: 0, z: 0 },
    localRotation: { x: 0, y: 0, z: 0, w: 1 },
    localScale: { x: 1, y: 1, z: 1 },
  });
  const light = {
    name: "DefaultGlobalLight", active: false, layer: 0, tag: "Untagged",
    components: [transform(), {
      __type: "UnityEngine.Rendering.Universal.Light2D,Unity.RenderPipelines.Universal.Runtime",
      m_LightType: 4,
      m_Color: { r: 0.9150943, g: 0.887546241, b: 0.8330811, a: 1 },
      m_Intensity: 1.3,
      m_ApplyToSortingLayers: [0, -311234991, -662981373, 1679819639],
    }],
    children: [],
  };
  if (!withRoot) return light;
  return {
    name: "LightRoot", active: true, layer: 0, tag: "Untagged",
    components: [transform(), { __type: newGameType("MapRoomLightRoot", assembly), Branchs: [], DefaultLight: null }],
    children: [light],
  };
}

export async function forkScene({
  cwd,
  modRoot,
  filePath,
  previous,
  content,
  params,
}: {
  cwd: string;
  modRoot: string;
  filePath: string;
  previous: string;
  content: string;
  params: { branch: number; name: string };
}) {
  const { name, branch } = params;
  const root = join(modRoot, PROJECT_NAME, configDir);
  if (
    previous !== content ||
    typeof name !== "string" ||
    !isSafeSegment(name) ||
    !Number.isSafeInteger(branch) ||
    !/^GameModules\/[^/]+\/Room\/[^/]*\.txt$/i.test(
      relative(await realpath(root), await realpath(filePath))
        .split(sep)
        .join("/"),
    )
  )
    throw Error("INVALID_SCENE");
  const doc = es3Document(previous, true),
    v = doc.data.Room.value,
    rows = v.ArtBranchConfig;
  const transfer = v.__type?.split(",")[0] === "TransferMapConfig";
  const key = branchScene(rows, branch, transfer);
  const implicit = inheritedSceneBranches(doc.data);
  if (
    !key ||
    key === name ||
    !(implicit.has(branch) || rows.some((b: any) => b.BranchId === branch))
  )
    throw Error("INVALID_BRANCH");
  const folder = join(root, "Game/SceneTemplate");
  await projectTree(modRoot, undefined, (p) =>
    (configDir + "/Game/SceneTemplate").startsWith(p),
  );
  if (await findRecord(folder, "Data", "TemplateName", name))
    throw Error("TEMPLATE_EXISTS");
  let match = await findRecord(folder, "Data", "TemplateName", key);
  if (!match) {
    const game = recordedGame(cwd);
    if (game.ok)
      for (const cfg of shippedConfigs(game.streamingAssets)) {
        match = await findRecord(
          join(cfg, "Game/SceneTemplate"),
          "Data",
          "TemplateName",
          key,
        );
        if (match) break;
      }
  }
  if (!match || match.summaryOnly) throw Error("MISSING_TEMPLATE");
  const template = es3Document(await readFile(match.file, "utf8"), true);
  if (!template.data.SceneTemplate?.value) throw Error("MISSING_TEMPLATE");
  const rename = (o: any) => template.revise(o, { TemplateName: name });
  const { Data, SceneTemplate } = template.data;
  const tree = SceneTemplate.value;
  const components = tree.components.map((c: any) =>
    c.__type?.startsWith("RTESceneTemplateConfig,") && c.Data
      ? template.revise(c, { Data: rename(c.Data) })
      : c,
  );
  let copy = template.encode(
    template.revise(template.data, {
      Data: template.revise(Data, { value: rename(Data.value) }),
      SceneTemplate: template.revise(SceneTemplate, {
        value: template.revise(tree, { components }),
      }),
    }),
  );
  const lights = tree.children?.find((n: RoomNode) => n.name === "LightRoot");
  // An unnumbered transform cannot own a new child. Keep such copies intact.
  const parent = lights ?? tree;
  const parentRef = sceneRef(parent);
  if (parentRef && parent.components?.some((c: any) => c.__type?.split(",")[0] === "Transform" && c._ES3Ref) &&
      (!lights || !backupLight(lights))) {
    const node = newLightBranch(!lights, components.find((c: any) => c.__type?.startsWith("RTESceneTemplateConfig,"))?.__type);
    const draft = await draftScene({
      cwd, modRoot, filePath,
      params: { source: copy, branch, operation: { op: "add", parentRef, node } },
    });
    if (!draft.source) throw Error("INVALID_SCENE");
    copy = draft.source;
  }
  // Keep the original template on exploration branches that inherit it.
  const next = rows.map((b: any) =>
    b.BranchId === branch
      ? doc.revise(b, { BranchSceneKey: name })
      : !transfer && rows[0].BranchId === branch && !b.BranchSceneKey
        ? doc.revise(b, { BranchSceneKey: key })
        : b,
  );
  for (const id of implicit)
    if (id === branch || rows[0].BranchId === branch)
      next.push({ BranchId: id, BranchSceneKey: id === branch ? name : key });
  const contentOut = doc.encode(
    doc.revise(doc.data, {
      Room: doc.revise(doc.data.Room, {
        value: doc.revise(v, { ArtBranchConfig: next }),
      }),
    }),
  );
  await applyWrites([
    { file: join(folder, name + ".txt"), bytes: Buffer.from(copy) },
    {
      file: filePath,
      previous: Buffer.from(previous),
      bytes: Buffer.from(contentOut),
    },
  ]);
  return contentOut;
}

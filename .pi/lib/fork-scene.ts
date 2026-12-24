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
import { findRecord } from "../../tools/project-room-preview";
import { shippedConfigs } from "../../tools/shipped-configs";
import { inheritedSceneBranches } from "./mod-index.ts";
import { branchScene } from "../../tools/room-layout";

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
  const key = branchScene(rows, branch);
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
  const copy = template.encode(
    template.revise(template.data, {
      Data: template.revise(Data, { value: rename(Data.value) }),
      SceneTemplate: template.revise(SceneTemplate, {
        value: template.revise(tree, { components }),
      }),
    }),
  );
  // Empty branches inherit the first template. Pin their previous choice when forking branch zero.
  const next = rows.map((b: any) =>
    b.BranchId === branch
      ? doc.revise(b, { BranchSceneKey: name })
      : rows[0].BranchId === branch && !b.BranchSceneKey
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

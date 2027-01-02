import { createHash, randomUUID } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { readFile, realpath, stat } from "node:fs/promises";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { applyFieldPage } from "../lib/dp-field-page";
import { saveDocument } from "../lib/sheet-save";
import { indexProject } from "../lib/mod-files";
import { mapTravel } from "../lib/mod-index";
import { animationCandidates } from "../lib/extra-uses";
import { storyFlow } from "../lib/story-flow";
import { roomProjectTree, roomTarget } from "../lib/project-room-preview";
import { taskUses } from "../lib/task-uses";
import { draftScene } from "../lib/edit-room";
import { sceneLayouts } from "../lib/asset-registration";
import { importFrames, importPicture } from "../lib/manage-mod-assets";
import { forkScene } from "../lib/fork-scene";
import { previewPicture } from "../lib/mod-asset-fit";
import { previewFrames, previewImage, sceneAnimation } from "../lib/editor-image";
import { join, relative } from "node:path";
import { recordedGame } from "../lib/native-runtime";
import { configDir, PROJECT_NAME } from "../lib/native-project";
import { runAssetWorker } from "../lib/asset-worker";
import { boundedFile } from "../lib/idle-animation-job";
import { previewDirectory } from "../../tools/asset-previews";
import type { editorScene } from "../../tools/editor-scene";

type ScenePreview = Awaited<ReturnType<typeof editorScene>>;

export default function (pi: ExtensionAPI) {
  // Keep one lookup per extension instance. Never accept a template path from the page.
  let previous: { filePath: string; assets?: string } & Pick<NonNullable<ScenePreview>, "templateHint" | "spriteNames" | "npcPrefabs"> | undefined;
  let jump: { filePath: string; focus: unknown } | undefined;
  pi.registerCommand("dp-apply-fields", {
    ...{
      editorActions: {
        // The normal text preview can stop before the editor write limit.
        // Only read the file already resolved by EditorHost, never a supplied path.
        read_document: {
          mode: "read",
          async run({ filePath }: { filePath: string }) {
            const limit = 8 * 1024 * 1024;
            if ((await stat(filePath)).size > limit) return null;
            const bytes = await readFile(filePath);
            if (bytes.length > limit) return null;
            const data = bytes.toString("utf8");
            if (!Buffer.from(data).equals(bytes)) return null;
            const revision = createHash("sha256")
              .update(bytes)
              .digest("hex")
              .slice(0, 32);
            return { data, revision, encoding: "utf8" };
          },
        },
        draft_scene: { mode: "read", run: draftScene },
        preview_picture: { mode: "read", run: previewPicture },
        import_picture: { mode: "write", run: importPicture },
        import_frames: { mode: "write", run: importFrames },
        fork_scene: { mode: "write", run: forkScene },
        scene_animation: { mode: "read", run: sceneAnimation },
        room_scene: {
          mode: "read",
          async run({
            cwd,
            modRoot,
            filePath,
            params,
          }: {
            cwd: string;
            modRoot: string;
            filePath: string;
            params: unknown;
          }) {
            const { branch, source, drafts } = params as {
              drafts?: { key: string; width: number; height: number }[];
              branch: number;
              source?: string;
            };
            if (
              !Number.isSafeInteger(branch) ||
              (source !== undefined &&
                (typeof source !== "string" ||
                  Buffer.byteLength(source) > 8 * 1024 * 1024))
            )
              return null;
            const game = recordedGame(cwd);
            const input = {
              kind: "editor-scene",
              root: join(modRoot, PROJECT_NAME, configDir),
              file: filePath,
              branch,
              source,
              drafts,
            };
            async function preview(assets?: string) {
              const prior = previous?.assets === assets ? previous : undefined;
              const same = prior?.filePath === filePath;
              // Only Model_Template is shared across rooms. The resolver still applies the current NPC's pose.
              const shared = !same && prior && [...prior.npcPrefabs].findLast(([, prefab]) => prefab.shared);
              const result = await runAssetWorker<ScenePreview>({
                ...input,
                assets,
                templateHint: same ? prior.templateHint : undefined,
                spriteNames: same ? prior.spriteNames : undefined,
                npcPrefabs: same ? prior.npcPrefabs : shared ? new Map([shared]) : undefined,
              });
              if (!result) return;
              const { templateHint, spriteNames, npcPrefabs, ...scene } = result;
              previous = { filePath, assets, templateHint, spriteNames, npcPrefabs };
              return scene;
            }
            if (game.ok) {
              try {
                return await preview(game.streamingAssets);
              } catch {
                /* Unavailable game assets must not hide local objects. */
              }
            }
            return preview();
          },
        },
        scene_images: {
          mode: "read",
          async run({ params }: { params: unknown }) {
            if (!Array.isArray(params) || params.length > 8) return {};
            const result: Record<string, string> = {};
            for (const name of params) {
              if (typeof name !== "string" || !/^[a-f0-9]{64}\.png$/.test(name))
                continue;
              const dir = previewDirectory();
              const bytes = await boundedFile(
                dir,
                join(dir, name),
                8 * 1024 * 1024,
              ).catch(() => undefined);
              if (
                bytes &&
                createHash("sha256").update(bytes).digest("hex") + ".png" ===
                  name
              )
                result[name] = bytes.toString("base64");
            }
            return result;
          },
        },
        // Carry a selection across EditorHost's file-only openFile operation.
        // No disk access. Only the destination editor can consume the hint.
        event_target: {
          mode: "read",
          run({ modRoot, params }: { modRoot: string; params: { file: string; focus: unknown } }) {
            jump = params?.file ? { filePath: join(modRoot, params.file), focus: params.focus } : undefined;
            return true;
          },
        },
        get_story_flow: { mode: "read", run: storyFlow },
        get_story_picture: {
          mode: "read",
          async run({ cwd, modRoot, params }: {
            cwd: string; modRoot: string; params: { file: string; branch: number };
          }) {
            if (!params?.file || !Number.isSafeInteger(params.branch)) return null;
            try {
              const file = roomTarget({ file: params.file })?.file;
              if (!file) return null;
              await roomProjectTree(modRoot, file);
              const game = recordedGame(cwd), root = join(modRoot, PROJECT_NAME, configDir);
              const { image } = await runAssetWorker<{ image?: string }>({
                kind: "project-room", assets: game.ok ? game.streamingAssets : undefined,
                file, root, branchId: params.branch,
              });
              return image ? { mime: "image/png", data: (await readFile(image)).toString("base64") } : null;
            } catch {
              return null;
            }
          },
        },
        get_candidates: {
          mode: "read",
          async run({ modRoot, filePath }: { modRoot: string; filePath: string }) {
            // EditorHost resolves the mod root, but the open file can still use a Windows short path.
            if (filePath && relative(modRoot, filePath).startsWith("..")) filePath = await realpath(filePath);
            const file = filePath && relative(modRoot, filePath).replaceAll("\\", "/");
            if (file && /\/Game\/ExtraAnim\//i.test(file)) return animationCandidates(modRoot);
            const moduleDir = file?.match(/^(.*\/GameModules\/[^/]+\/)ModuleForm[._]txt$/i)?.[1];
            const roomDir = file?.match(/^(.*\/GameModules\/[^/]+\/Room\/)[^/]+[._]txt$/i)?.[1];
            const travel = new Map<string, ReturnType<typeof mapTravel>>();
            const uses: (ReturnType<typeof taskUses>[number] & { file: string })[] = [];
            const focus = jump && filePath && !relative(jump.filePath, filePath) ? jump.focus : undefined;
            if (focus) jump = undefined;
            const { rows, unreadable } = await indexProject(modRoot, undefined, (path, data) => {
              if (roomDir && path !== file && path.startsWith(roomDir)) {
                const links = mapTravel(data.Design?.value);
                if (links.length) travel.set(path, links);
              }
              if (moduleDir && (path.startsWith(moduleDir + "Room/") || /\/Game\/(RoleModel|Buff|Item|Trait|ExploreInitiativeSkill|Magic|BattleSkill|MonsterBattleSkill|RelationSkill)\//.test(path)))
                for (const use of taskUses(data)) uses.push({ ...use, file: path });
            });
            if (travel.size) for (const row of rows)
              if (travel.has(row.file)) row.travel = travel.get(row.file);
            return { rows, unreadable, ...(moduleDir && { uses }), ...(focus && { focus }) };
          },
        },
        scene_library: {
          mode: "read",
          run({
            cwd,
            modRoot,
            params,
          }: {
            cwd: string;
            modRoot: string;
            params: { key?: string; height?: number; layouts?: boolean; previews?: string[] };
          }) {
            if (Array.isArray(params.previews)) {
              const game = recordedGame(cwd);
              if (!game.ok || !params.previews.length) return {};
              return runAssetWorker({ kind: "scene-library", assets: game.streamingAssets, keys: params.previews });
            }
            if (params.layouts) return sceneLayouts(modRoot).then(v => v.layouts);
            // Only UI preferences, outside the project. A cache miss is harmless.
            const dir = previewDirectory();
            const id = createHash("sha256").update(modRoot).digest("hex");
            const file = join(dir, "shelf-" + id + ".json");
            let recent: string[] = [],
              height = 204;
            try {
              const saved = JSON.parse(readFileSync(file, "utf8"));
              if (Array.isArray(saved.recent)) recent = saved.recent;
              if (Number.isFinite(saved.height)) height = saved.height;
            } catch {}
            const { key, height: next } = params;
            if (typeof key === "string" && key)
              recent = [key, ...recent.filter((k) => k !== key)].slice(0, 48);
            if (typeof next === "number" && Number.isFinite(next))
              height = next;
            if (key || next != null) {
              mkdirSync(dir, { recursive: true });
              const temp = join(dir, randomUUID() + ".tmp");
              writeFileSync(temp, JSON.stringify({ recent, height }), {
                flag: "wx",
              });
              renameSync(temp, file);
            }
            return { recent, height };
          },
        },
        get_image: {
          mode: "read",
          async run({
            cwd,
            modRoot,
            params,
          }: {
            cwd: string;
            modRoot: string;
            params: unknown;
          }) {
            function png(picture: Awaited<ReturnType<typeof previewImage>>) {
              const bytes = picture?.bytes;
              if (
                !bytes ||
                bytes.length > 8 * 1024 * 1024 ||
                !Buffer.from(bytes.subarray(0, 8)).equals(
                  Buffer.from("89504e470d0a1a0a", "hex"),
                )
              )
                return null;
              return {
                encoding: "base64",
                mime: "image/png",
                data: Buffer.from(bytes).toString("base64"),
                ...(picture?.geometry ? { geometry: picture.geometry } : {}),
              };
            }
            if (Array.isArray(params))
              return params.length <= 32
                ? (await previewFrames(cwd, modRoot, params)).map(png)
                : null;
            if (typeof params !== "string") return null;
            return png(await previewImage({ cwd, modRoot, reference: params }));
          },
        },
        save_document: { mode: "write", run: saveDocument },
      },
    },
    description:
      "Save supported fields in the current mod and synchronize bound display text with Chinese localization.",
    async handler(args, ctx) {
      await applyFieldPage(ctx.cwd, ctx.sessionManager.getEntries(), args);
    },
  });
}

import { copyFile, link, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { planInvestigatorFields } from "./apply-investigator-fields";
import { isPartnerUnlockField, planPartnerUnlocks } from "./apply-partner-unlocks";
import { planProfileFields, type ProfileFieldChange } from "./apply-profile-fields";
import { applyWrites, type Write } from "./copy-room";
import { readEndingWorkbook } from "./ending-xlsx";
import { readState } from "./game-paths";
import { boundProjectParent, isSafeSegment, PROJECT_NAME, projectParent, projectTree, validateProject, type ProjectEntry } from "./native-project";
import { recordedGame } from "./native-runtime";
import { object } from "./room-design";

const requestPattern = /^[A-Za-z0-9_-]{1,128}$/;
const pagePattern = /^your_mods\/([^/]+)\/\.preview\/([^/]+\.modpage\.html)$/;
const inProgress = new Map<string, Promise<void>>();

function readPageState(source: string, id: string) {
  const blocks = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(block =>
    /\s+id\s*=\s*(?:"pi-field-edits"|'pi-field-edits'|pi-field-edits(?=\s|$))/i.test(block[1]));
  if (blocks.length !== 1 || !/\s+type\s*=\s*(?:"application\/json"|'application\/json'|application\/json(?=\s|$))/i.test(blocks[0][1]))
    throw new Error("PAGE_FIELDS_INVALID");
  const block = blocks[0];
  let data: Record<string, unknown> | undefined;
  try {
    data = object(JSON.parse(block[2]));
  } catch {
    throw new Error("PAGE_FIELDS_INVALID");
  }
  if (data?.version !== 1) throw new Error("PAGE_FIELDS_INVALID");
  const saved = data.saved === undefined ? {} : object(data.saved);
  if (!saved || Object.values(saved).some(value => typeof value !== "string"))
    throw new Error("PAGE_FIELDS_INVALID");
  const result = object(data.result);
  if (result?.id === id && (result.status === "saved" || result.status === "error")) return;
  const request = object(data.request);
  if (request?.id !== id) throw new Error("PAGE_REQUEST_MISMATCH");
  const start = block.index! + block[0].indexOf(">") + 1;
  const end = start + block[2].length;
  function encode(next: Record<string, unknown>) {
    const json = JSON.stringify(next).replaceAll("<", "\\u003c");
    return Buffer.from(source.slice(0, start) + json + source.slice(end));
  }
  return { data, saved, encode, changes: request.changes as ProfileFieldChange[] };
}

async function stageProject(parent: string, lock: string, entries: ProjectEntry[], writes: Write[]) {
  const project = join(parent, PROJECT_NAME);
  const root = join(lock, PROJECT_NAME);
  await mkdir(root);
  const changes = new Map(writes.map(write => [relative(project, write.file), write.bytes]));
  for (const entry of entries) {
    const source = join(project, entry.path);
    const target = join(root, entry.path);
    if (entry.directory) {
      await mkdir(target);
    } else if (!changes.has(relative(project, source))) {
      try {
        await link(source, target);
      } catch (error) {
        if (!["ENOTSUP", "ENOSYS", "EPERM"].includes((error as NodeJS.ErrnoException).code ?? "")) throw error;
        await copyFile(source, target);
      }
    }
  }
  for (const [file, bytes] of changes) {
    const target = join(root, file);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, bytes, { flag: "wx" });
  }
  return root;
}

export async function applyFieldPage(cwd: string, entries: readonly unknown[], args: string) {
  const [, pagePath, id] = /^(.+?)\s+(\S+)$/u.exec(args.trim()) ?? [];
  const [, modName, pageName] = pagePattern.exec(pagePath ?? "") ?? [];
  if (!modName || !isSafeSegment(modName) || !isSafeSegment(pageName) || !requestPattern.test(id ?? ""))
    throw new Error("PAGE_ARGS_INVALID");
  const modDir = "your_mods/" + modName;
  const parent = await boundProjectParent(cwd, await projectParent(cwd, modDir), entries);
  const previous = inProgress.get(parent) ?? Promise.resolve();
  const current = previous.then(() => applyBoundFieldPage(cwd, parent, pageName, id),
    () => applyBoundFieldPage(cwd, parent, pageName, id));
  inProgress.set(parent, current);
  try {
    await current;
  } finally {
    if (inProgress.get(parent) === current) inProgress.delete(parent);
  }
}

async function applyBoundFieldPage(cwd: string, parent: string, pageName: string, id: string) {
  const preview = join(parent, ".preview");
  const file = join(preview, pageName);
  const lock = join(parent, ".npc-field-edit.lock");
  try {
    await mkdir(lock);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    throw new Error("NPC_FIELDS_BUSY");
  }
  try {
    if (!(await lstat(preview)).isDirectory() || !(await lstat(file)).isFile())
      throw new Error("PAGE_PATH_INVALID");
    const previous = await readFile(file);
    const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
    const state = readPageState(source, id);
    if (!state) return;
    try {
      const projectEntries = await projectTree(parent);
      const paths = new Set(projectEntries.filter(entry => !entry.directory).map(entry => entry.path));
      const game = readState(cwd).gameDir ? recordedGame(cwd) : undefined;
      const firstField = state.changes?.[0]?.field;
      const kind = typeof firstField === "string" && firstField.startsWith("partner.") ? "partner" : "npc";
      const plan = typeof firstField === "string" && firstField.startsWith("investigator.")
        ? await planInvestigatorFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : isPartnerUnlockField(firstField)
          ? await planPartnerUnlocks(parent, paths, state.changes, game?.ok ? game.managedDir : undefined)
          : await planProfileFields(parent, paths, state.changes, kind, game?.ok ? game.streamingAssets : undefined);
      const stage = await stageProject(parent, lock, projectEntries, plan.writes);
      for (const { file, rows } of plan.workbookChecks) {
        const actual = await readEndingWorkbook(join(stage, file));
        if (JSON.stringify(actual) !== JSON.stringify(rows))
          throw new Error(`${kind.toUpperCase()}_VALIDATION_FAILED: Profile localization does not round-trip.`);
      }
      const report = await validateProject(lock, await projectTree(lock), undefined,
        game?.ok ? game.streamingAssets : undefined, game?.ok ? game.managedDir : undefined);
      if (report.errors.length)
        throw new Error("NPC_VALIDATION_FAILED: " + report.errors.join("\n"));
      if (report.partial)
        throw new Error("NPC_VALIDATION_FAILED: PARTIAL\n" + report.warnings.join("\n"));
      const { request: _applied, ...data } = state.data;
      const saved = { ...state.saved, ...Object.fromEntries(plan.changes.map(change => [change.field, change.after])) };
      const bytes = state.encode({ ...data, saved, result: { id, status: "saved", overrides: plan.overrides } });
      await applyWrites([...plan.writes, { file, previous, bytes }]);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 32768) : "PAGE_APPLY_FAILED";
      const bytes = state.encode({ ...state.data, result: { id, status: "error", message } });
      await applyWrites([{ file, previous, bytes }]);
    }
  } finally {
    // The lock is freshly created beneath the canonical, session-bound parent.
    await rm(lock, { recursive: true, force: true });
  }
}

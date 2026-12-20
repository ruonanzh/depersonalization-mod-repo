import { copyFile, link, lstat, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { isAreaMapField, planAreaMapFields } from "./apply-area-map-fields";
import { isBattleField, planBattleFields } from "./apply-battle-fields";
import { isCareerField, planCareerFields } from "./apply-career-fields";
import { isCatalogTextField, planCatalogTextFields } from "./apply-catalog-text-fields";
import { isEventTextField, isGeneratedEventTextField, planEventTextFields } from "./apply-event-text-fields";
import { planInvestigatorFields } from "./apply-investigator-fields";
import { isItemField, planItemFields } from "./apply-item-fields";
import { isMagicField, planMagicFields } from "./apply-magic-fields";
import { isModuleField, planModuleFields } from "./apply-module-fields";
import { isPartnerUnlockField, planPartnerUnlocks } from "./apply-partner-unlocks";
import { planProfileFields, type ProfileFieldChange } from "./apply-profile-fields";
import { isRoleField, planCharacterBattleFields, planRoleFields } from "./apply-role-model-fields";
import { isQuestField, planQuestFields } from "./apply-quest-fields";
import { isShopField, planShopFields } from "./apply-shop-fields";
import { isGeneratedRoomTextField, isTextRoomField, planTextRoomFields } from "./apply-text-room-fields";
import { isTraitField, planTraitFields } from "./apply-trait-fields";
import { applyWrites, type Write } from "./copy-room";
import { readEndingWorkbook } from "./ending-xlsx";
import type { ModelLocation } from "./npc-model-check";
import { parseEs3 } from "./es3";
import { readState } from "./game-paths";
import { boundProjectParent, isSafeSegment, PROJECT_NAME, projectParent, projectTree, validateProject, type ProjectEntry } from "./native-project";
import { loadTextParserConfig } from "./native-text-parser";
import { recordedGame } from "./native-runtime";
import { object } from "./room-design";

const requestPattern = /^[A-Za-z0-9_-]{1,128}$/;
const pagePattern = /^your_mods\/([^/]+)\/\.preview\/([^/]+\.modpage\.html)$/;
const inProgress = new Map<string, Promise<void>>();

function fieldBlock(source: string) {
  const blocks = [...source.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)].filter(block =>
    /\s+id\s*=\s*(?:"pi-field-edits"|'pi-field-edits'|pi-field-edits(?=\s|$))/i.test(block[1]));
  if (!blocks.length) return undefined;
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
  const start = block.index! + block[0].indexOf(">") + 1;
  const end = start + block[2].length;
  function encode(next: Record<string, unknown>) {
    const json = JSON.stringify(next).replaceAll("<", "\\u003c");
    return Buffer.from(source.slice(0, start) + json + source.slice(end));
  }
  return { data, saved, encode };
}

function hasResult(data: Record<string, unknown>, id: unknown) {
  const result = object(data.result);
  return typeof id === "string" && result?.id === id && (result.status === "saved" || result.status === "error");
}

function readPageState(source: string, id: string) {
  const state = fieldBlock(source);
  if (!state) throw new Error("PAGE_FIELDS_INVALID");
  if (hasResult(state.data, id)) return;
  const request = object(state.data.request);
  if (request?.id !== id) throw new Error("PAGE_REQUEST_MISMATCH");
  return { ...state, legacyPage: request.sourcePage, changes: request.changes as ProfileFieldChange[] };
}

function savedFields(data: Record<string, unknown>, changes: Record<string, string>, staleField?: string) {
  const stale = Array.isArray(data.staleFields) ? data.staleFields : [];
  if (stale.some(field => Object.hasOwn(changes, field))) throw new Error("NPC_FIELD_CONFLICT");
  return {
    saved: { ...object(data.saved), ...changes },
    ...(staleField ? { staleFields: [...stale, staleField] } : {}),
  };
}

// Older editors queued a linked document's request on the entry page. Only the linked
// document owns those saved values. Leave the entry page a result for idempotent retries.
async function legacyReceipt(preview: string, name: string, changes: Record<string, string>, staleField?: string): Promise<Write> {
  const file = join(preview, name);
  if (!(await lstat(file)).isFile()) throw new Error("PAGE_PATH_INVALID");
  const previous = await readFile(file);
  const source = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(previous);
  const state = fieldBlock(source);
  const { request, ...prior } = state?.data ?? {};
  if (request && !hasResult(prior, object(request)?.id)) throw new Error("PAGE_REQUEST_MISMATCH");
  const data = { ...prior, version: 1, ...savedFields(prior, changes, staleField) };
  const insert = source.toLowerCase().lastIndexOf("</body>");
  const index = insert < 0 ? source.length : insert;
  const json = JSON.stringify(data).replaceAll("<", "\\u003c");
  const bytes = state ? state.encode(data) : Buffer.from(source.slice(0, index) +
    `<script type="application/json" id="pi-field-edits">${json}</script>` + source.slice(index));
  return { file, previous, bytes };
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

// Match validator locations against exact ES3 tokens, including array elements.
// Keep file-level diagnostics blocking when the edited file has no narrower location.
function fieldTokens(bytes: Buffer) {
  const text = bytes.toString("utf8");
  const fields = new Map<string, string | undefined>();
  function record(start: number, end: number, path: readonly (string | number)[]) {
    const key = path.map((part, i) => typeof part === "number" ? "[" + part + "]" : (i ? "." : "") + part).join("");
    fields.set(key, fields.has(key) ? undefined : text.slice(start, end));
  }
  for (const ascii of [false, true]) {
    if (parseEs3(text, undefined, undefined, undefined, ascii, undefined,
      (_key, _pos, start, end, _value, path) => record(start, end, path), record)) break;
    fields.clear();
  }
  return fields;
}

export function fieldBlockers(before: string[], after: string[], project: string, writes: Write[],
  locations?: ReadonlyMap<string, ModelLocation>) {
  const counts = new Map<string, number>();
  for (const message of before) counts.set(message, (counts.get(message) ?? 0) + 1);
  const files = writes.map(write => ({ path: relative(project, write.file).replaceAll("\\", "/"), write }));
  const cache = new Map<Buffer, ReturnType<typeof fieldTokens>>();
  function tokens(bytes: Buffer) {
    if (!cache.has(bytes)) cache.set(bytes, fieldTokens(bytes));
    return cache.get(bytes)!;
  }
  return after.filter(message => {
    const count = counts.get(message);
    if (!count) return true;
    counts.set(message, count - 1);
    const location = locations?.get(message);
    return files.some(({ path, write }) => {
      if (location) {
        if (location.file !== path) return false;
        if (!write.previous) return true;
        const old = tokens(write.previous), next = tokens(write.bytes);
        if (!old.get(location.field) || !next.get(location.field)) return true;
        // A dialogue may belong to the same NPC. Compare only the model inputs.
        return ["RoleConfigId", "Model", "ModelRes", "OverrideModelName"].some(key => {
          const field = location.field + "." + key;
          if (!old.has(field) && !next.has(field)) return false;
          return old.get(field) === undefined || old.get(field) !== next.get(field);
        });
      }
      if (!message.includes(path)) return false;
      if (!write.previous || !path.endsWith(".txt") || !message.startsWith(path + ": ")) return true;
      const field = message.slice(path.length + 2).split(": ", 1)[0];
      const old = tokens(write.previous).get(field);
      return old === undefined || old !== tokens(write.bytes).get(field);
    });
  });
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
    const { request: _request, ...data } = state.data;
    const firstField = state.changes?.[0]?.field;
    const receipt = { id, field: firstField, sourcePage: state.legacyPage };
    try {
      const projectEntries = await projectTree(parent);
      const paths = new Set(projectEntries.filter(entry => !entry.directory).map(entry => entry.path));
      const game = readState(cwd).gameDir ? recordedGame(cwd) : undefined;
      const textRoom = isTextRoomField(firstField);
      const areaMap = isAreaMapField(firstField);
      const quest = isQuestField(firstField);
      const module = isModuleField(firstField);
      const career = isCareerField(firstField);
      const catalogText = isCatalogTextField(firstField);
      const eventText = isEventTextField(firstField);
      const item = isItemField(firstField);
      const shop = isShopField(firstField);
      const battle = isBattleField(firstField);
      const trait = isTraitField(firstField);
      const magic = isMagicField(firstField);
      const role = isRoleField(firstField);
      if (state.legacyPage !== undefined) {
        const supported = role || textRoom || areaMap || quest || module || career || catalogText || eventText || item || shop || battle || trait || magic;
        if (!supported || typeof state.legacyPage !== "string" || !isSafeSegment(state.legacyPage) ||
            !state.legacyPage.endsWith(".modpage.html") || state.legacyPage.toLowerCase() === pageName.toLowerCase())
          throw new Error("PAGE_PATH_INVALID");
      }
      const kind = typeof firstField === "string" && firstField.startsWith("partner.") ? "partner" : "npc";
      const generated = (eventText || textRoom) && state.changes.some(change =>
        eventText ? isGeneratedEventTextField(change?.field) : isGeneratedRoomTextField(change?.field));
      const parser = game?.ok && generated
        ? await loadTextParserConfig(game.streamingAssets) : undefined;
      const plan = role ? await planRoleFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : typeof firstField === "string" && firstField.startsWith("characterBattle.") ? await planCharacterBattleFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : textRoom ? await planTextRoomFields(parent, paths, state.changes, parser)
        : areaMap ? await planAreaMapFields(parent, paths, state.changes, game?.ok ? game.managedDir : undefined)
        : quest ? await planQuestFields(parent, paths, state.changes)
        : module ? await planModuleFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : career ? await planCareerFields(parent, paths, state.changes)
        : catalogText ? await planCatalogTextFields(parent, paths, state.changes)
        : eventText ? await planEventTextFields(parent, paths, state.changes, parser)
        : item ? await planItemFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : shop ? await planShopFields(parent, paths, state.changes)
        : battle ? await planBattleFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : trait ? await planTraitFields(parent, paths, state.changes)
        : magic ? await planMagicFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : typeof firstField === "string" && firstField.startsWith("investigator.")
        ? await planInvestigatorFields(parent, paths, state.changes, game?.ok ? game.streamingAssets : undefined)
        : isPartnerUnlockField(firstField)
          ? await planPartnerUnlocks(parent, paths, state.changes, game?.ok ? game.managedDir : undefined)
          : await planProfileFields(parent, paths, state.changes, kind, game?.ok ? game.streamingAssets : undefined);
      const stage = await stageProject(parent, lock, projectEntries, plan.writes);
      const validation = textRoom ? "TEXT_ROOM_VALIDATION_FAILED" : areaMap ? "AREA_MAP_VALIDATION_FAILED"
        : quest ? "QUEST_VALIDATION_FAILED" : module ? "MODULE_VALIDATION_FAILED" : career ? "CAREER_VALIDATION_FAILED"
        : catalogText ? "CATALOG_TEXT_VALIDATION_FAILED" : eventText ? "EVENT_TEXT_VALIDATION_FAILED"
        : item ? "ITEM_VALIDATION_FAILED" : shop ? "SHOP_VALIDATION_FAILED" : battle ? "BATTLE_VALIDATION_FAILED"
        : trait ? "TRAIT_VALIDATION_FAILED" : magic ? "MAGIC_VALIDATION_FAILED" : "NPC_VALIDATION_FAILED";
      for (const { file, rows } of plan.workbookChecks) {
        const actual = await readEndingWorkbook(join(stage, file));
        if (JSON.stringify(actual) !== JSON.stringify(rows)) {
          if (catalogText || eventText)
            throw new Error(`${validation}: ${catalogText ? "Catalog text" : "Event text"} localization does not round-trip.`);
          if (areaMap) throw new Error(`${validation}: Room localization does not round-trip.`);
          throw new Error(textRoom || quest || module || career || item || trait || magic ? `${validation}: ${textRoom ? "Room" : quest ? "Quest" : module ? "Module" : career ? "Career" : item ? "Item" : trait ? "Trait or status" : "Spell"} localization does not round-trip.` :
            `${kind.toUpperCase()}_VALIDATION_FAILED: Profile localization does not round-trip.`);
        }
      }
      const inspect = (dir: string, entries: ProjectEntry[], gaps: string[]) =>
        validateProject(dir, entries, undefined, game?.ok ? game.streamingAssets : undefined,
          game?.ok ? game.managedDir : undefined, undefined, gaps);
      const gaps: string[] = [];
      const report = await inspect(lock, await projectTree(lock), gaps);
      if (report.errors.length || report.partial) {
        const priorGaps: string[] = [];
        const prior = await inspect(parent, projectEntries, priorGaps);
        const project = join(parent, PROJECT_NAME);
        const errors = fieldBlockers(prior.errors, report.errors, project, plan.writes, report.errorLocations);
        if (errors.length) throw new Error(validation + ": " + errors.join("\n"));
        const unresolved = fieldBlockers(priorGaps, gaps, project, plan.writes);
        if (report.partial && (!gaps.length || unresolved.length))
          throw new Error(validation + ": PARTIAL\n" + (gaps.length ? unresolved : report.warnings).join("\n"));
      }
      const updated = Object.fromEntries(plan.changes.map(change => [change.field, change.after]));
      const staleField = "stale" in plan && plan.stale ? firstField : undefined;
      if (state.legacyPage !== undefined)
        plan.writes.push(await legacyReceipt(preview, state.legacyPage, updated, staleField));
      const fields = state.legacyPage === undefined ? savedFields(data, updated, staleField) : { saved: state.saved };
      const result = { ...receipt, status: "saved", overrides: plan.overrides,
        ...(role ? { value: updated[firstField], stale: !!staleField } : {}) };
      const bytes = state.encode({ ...data, ...fields, result });
      await applyWrites([...plan.writes, { file, previous, bytes }]);
    } catch (error) {
      const message = error instanceof Error ? error.message.slice(0, 32768) : "PAGE_APPLY_FAILED";
      const bytes = state.encode({ ...data, saved: state.saved, result: { ...receipt, status: "error", message } });
      await applyWrites([{ file, previous, bytes }]);
    }
  } finally {
    // The lock is freshly created beneath the canonical, session-bound parent.
    await rm(lock, { recursive: true, force: true });
  }
}

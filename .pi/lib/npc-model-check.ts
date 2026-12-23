import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { shippedConfigs } from "../../tools/shipped-configs.ts";
import { resourceRows } from "./editor-assets";
import { candidateIndex } from "./candidate-index.ts";
import type { CharacterReference } from "./native-references";
import { editorTransliterates, toPinYin, type PinyinTableState } from "./pinyin";
import { defaultHead, defaultPortrait, characterModel, roomModel } from "./role-model";
import { object, parseEs3 } from "./room-design";

type Row = Record<string, unknown>;
type Sources = { name: string; prefab: string };
export type SceneNpc = { id: number; source: string; room: Sources | null };

// Build 21475384, MOD_Data_Npc.CreateModel, CreateModelByFactory and
// CreateModelByEditor. The factory tries the character's model name first.
// The last ordinary-NPC fallback can still use ModelPathReference as a prefab.
export function characterSources(record: Row): Sources {
  const { name, prefab } = characterModel(record);
  return { name: name || prefab, prefab };
}

export function roomSources(row: Row): Sources | null {
  const key = roomModel(row);
  // A non-zero serialized Model is supplied by the room itself. Its ES3
  // reference range is checked separately. OverrideModelName supersedes ModelRes.
  const embedded = object(row.Model);
  if (key === null || (embedded && !("_ES3Ref" in embedded))) return null;
  return row.OverrideModelName ? { name: key, prefab: "" } : { name: "", prefab: key };
}

export class NpcModelIndex {
  // Project data has already been parsed. Read installed model files only for
  // the distinct appearances whose portraits validate_mod needs to check.
  private readonly names = new Map<string, Row | string>();
  private readonly prefabs = new Set<string>();
  private incompleteModels = false;
  private incompletePrefabs = false;

  hasModel(key: string) {
    return this.names.has(key);
  }

  addModel(fileName: string, data: Row | undefined) {
    if (!data) { this.incompleteModels = true; return; }
    this.names.set(fileName, data);
    if (typeof data.ModelName === "string" && data.ModelName) this.names.set(data.ModelName, data);
  }

  addRegistry(registry: Row | undefined, unreadable = false) {
    if (unreadable) this.incompletePrefabs = true;
    for (const entry of resourceRows(registry, 10002)) {
      const row = object(entry);
      if (typeof row?.Key === "string" && row.Key && typeof row.Path === "string" && row.Path)
        this.prefabs.add(row.Key);
    }
  }

  // The runtime factory looks up files by basename. Index actual directory
  // entries rather than joining a player-provided model name to a filesystem path.
  private async readInstalled(assets: string, needModels: boolean, needPrefabs: boolean, signal?: AbortSignal) {
    for (const root of shippedConfigs(assets)) {
      signal?.throwIfAborted();
      if (needModels) {
        try {
          const folder = join(root, "Game", "RoleModel");
          for (const entry of await readdir(folder, { withFileTypes: true })) {
            if (!entry.isFile() || !entry.name.endsWith(".txt")) continue;
            const key = entry.name.slice(0, -4);
            if (!this.names.has(key)) this.names.set(key, join(folder, entry.name));
          }
        } catch (error) {
          if (root === assets || !absent(error)) this.incompleteModels = true;
        }
      }
      if (needPrefabs) {
        try {
          const doc = parseEs3(await readFile(join(root, "InternalConfigure.txt"), { encoding: "utf8", signal }));
          const registry = object(object(doc?.ResourceReferenceConfigure)?.value);
          this.addRegistry(registry, !doc || (root === assets && !registry));
        } catch (error) {
          signal?.throwIfAborted();
          if (root === assets || !absent(error)) this.incompletePrefabs = true;
        }
      }
    }
  }

  private async checkPortraits(keys: Set<string>, missing: Set<string>, getPinyin: () => Promise<PinyinTableState>, signal?: AbortSignal) {
    for (const key of keys) {
      signal?.throwIfAborted();
      const pinyin = !this.names.has(key) && editorTransliterates(key) ? await getPinyin() : undefined;
      const fileName = pinyin?.ok ? toPinYin(pinyin.first, key) : undefined;
      const source = this.names.get(key) ?? (fileName ? this.names.get(fileName) : undefined);
      if (!source) continue;
      let model: Row | undefined;
      if (typeof source === "string") {
        try {
          const doc = parseEs3(await readFile(source, { encoding: "utf8", signal }));
          model = object(object(doc?.Data)?.value);
        } catch {
          signal?.throwIfAborted();
          continue;
        }
      } else model = source;
      if (!model || typeof model.ModelName !== "string" || !model.ModelName ||
          !Array.isArray(model.HeadIcons) || defaultPortrait(model)) continue;
      const icon = defaultHead(model)?.Icon;
      if (icon && String(object(icon)?._ES3Ref) !== "0") continue;
      missing.add(model.ModelName);
    }
  }

  async check(npcs: SceneNpc[], refs: CharacterReference[], records: Map<string, Sources>,
    report: { warnings: string[]; errors: string[] }, assets: string | undefined, getPinyin: () => Promise<PinyinTableState>,
    signal?: AbortSignal, missingPortraits?: Set<string>) {
    if (!npcs.length) return;
    const targets = new Map(refs.map(ref => [ref.id, ref.target]));
    const pending = [];
    const portraitKeys = new Set<string>();
    const known = (names: string[], prefabs: string[]) =>
      names.some(key => this.names.has(key) || (!assets && candidateIndex().sources.some(c => c.model(key)))) ||
      prefabs.some(key => this.prefabs.has(key) || (!assets && candidateIndex().resource(10002, key)));
    for (const { id, source, room } of npcs) {
      if (!room) continue;
      const character = records.get(targets.get(id) ?? "");
      if (!character) continue; // The existing character check owns missing/unreadable records.
      if (missingPortraits) {
        const key = room.name || room.prefab || character.name;
        if (key) portraitKeys.add(key);
      }
      const names = [room.name, character.name].filter(Boolean);
      const prefabs = [room.prefab, character.prefab].filter(Boolean);
      if (known(names, prefabs)) continue;
      const keys = [...new Set([...names, ...prefabs])].map(key => JSON.stringify(key)).join(", ") || "[]";
      let uncertain = false;
      for (const key of [...names]) {
        if (!editorTransliterates(key)) continue;
        const pinyin = await getPinyin();
        const fileName = pinyin.ok && toPinYin(pinyin.first, key);
        if (fileName) names.push(fileName);
        else uncertain = true;
      }
      pending.push({ id, source, names, prefabs, keys, uncertain });
    }
    const needModels = pending.some(item => item.names.length > 0) ||
      [...portraitKeys].some(key => !this.names.has(key));
    const needPrefabs = pending.some(item => item.prefabs.length > 0);
    if (assets && (needModels || needPrefabs)) await this.readInstalled(assets, needModels, needPrefabs, signal);
    if (missingPortraits) await this.checkPortraits(portraitKeys, missingPortraits, getPinyin, signal);
    for (const { id, source, names, prefabs, keys, uncertain } of pending) {
      if (known(names, prefabs)) continue;
      const location = source.replace(/\.RoleConfigId$/, "");
      if (uncertain || (names.length && (!assets || this.incompleteModels)) || (prefabs.length && (!assets || this.incompletePrefabs))) {
        report.warnings.push(`NPC_MODEL_UNVERIFIED: ${location} (RoleConfigId ${id}) could not verify ${keys} against the available model sources.`);
      } else {
        const message = `NPC_MODEL_MISSING: ${location} (RoleConfigId ${id}) has no usable room or character model. Checked ${keys}. Set a room model or reference an existing RoleModel in the character record.`;
        report.errors.push(message);
      }
    }
  }
}

function absent(error: unknown) {
  return ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
}

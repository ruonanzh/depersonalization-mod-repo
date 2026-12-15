import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { shippedConfigs } from "../../tools/shipped-configs.ts";
import { resourceRows } from "./editor-assets";
import type { CharacterReference } from "./native-references";
import { editorTransliterates, toPinYin, type PinyinTableState } from "./pinyin";
import { modelKey, roomModel } from "./role-model";
import { object, parseEs3 } from "./room-design";

type Row = Record<string, unknown>;
type Sources = { name: string; prefab: string };
export type SceneNpc = { id: number; source: string; room: Sources | null };

function prefabKey(ref: unknown) {
  const key = object(ref)?.Key;
  return typeof key === "string" ? key : "";
}

// Build 21475384, MOD_Data_Npc.CreateModel, CreateModelByFactory and
// CreateModelByEditor. The factory tries the character's model name first.
// The last ordinary-NPC fallback can still use ModelPathReference as a prefab.
export function characterSources(record: Row): Sources {
  return { name: modelKey(record), prefab: prefabKey(record.ModelPathReference) };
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
  private readonly names = new Set<string>();
  private readonly prefabs = new Set<string>();
  private incompleteModels = false;
  private incompletePrefabs = false;

  addModel(fileName: string, data: Row | undefined) {
    if (!data) { this.incompleteModels = true; return; }
    this.names.add(fileName);
    if (typeof data.ModelName === "string" && data.ModelName) this.names.add(data.ModelName);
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
          for (const entry of await readdir(join(root, "Game", "RoleModel"), { withFileTypes: true }))
            if (entry.isFile() && entry.name.endsWith(".txt")) this.names.add(entry.name.slice(0, -4));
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

  async check(npcs: SceneNpc[], refs: CharacterReference[], records: Map<string, Sources>,
    report: { warnings: string[]; errors: string[] }, assets: string | undefined, pinyin: PinyinTableState, signal?: AbortSignal) {
    if (!npcs.length) return;
    const targets = new Map(refs.map(ref => [ref.id, ref.target]));
    const pending = [];
    const known = (names: string[], prefabs: string[]) =>
      names.some(key => this.names.has(key)) || prefabs.some(key => this.prefabs.has(key));
    for (const { id, source, room } of npcs) {
      if (!room) continue;
      const character = records.get(targets.get(id) ?? "");
      if (!character) continue; // The existing character check owns missing/unreadable records.
      const names = [room.name, character.name].filter(Boolean);
      const prefabs = [room.prefab, character.prefab].filter(Boolean);
      if (known(names, prefabs)) continue;
      const keys = [...new Set([...names, ...prefabs])].map(key => JSON.stringify(key)).join(", ") || "[]";
      let uncertain = false;
      for (const key of [...names]) {
        if (!editorTransliterates(key)) continue;
        const fileName = pinyin.ok && toPinYin(pinyin.first, key);
        if (fileName) names.push(fileName);
        else uncertain = true;
      }
      pending.push({ id, source, names, prefabs, keys, uncertain });
    }
    const needModels = pending.some(item => item.names.length > 0);
    const needPrefabs = pending.some(item => item.prefabs.length > 0);
    if (assets && (needModels || needPrefabs)) await this.readInstalled(assets, needModels, needPrefabs, signal);
    for (const { id, source, names, prefabs, keys, uncertain } of pending) {
      if (known(names, prefabs)) continue;
      const location = source.replace(/\.RoleConfigId$/, "");
      if (uncertain || (names.length && (!assets || this.incompleteModels)) || (prefabs.length && (!assets || this.incompletePrefabs))) {
        report.warnings.push(`NPC_MODEL_UNVERIFIED: ${location} (RoleConfigId ${id}) could not verify ${keys} against the available model sources.`);
      } else {
        report.errors.push(`NPC_MODEL_MISSING: ${location} (RoleConfigId ${id}) has no usable room or character model. Checked ${keys}. Set a room model or reference an existing RoleModel in the character record.`);
      }
    }
  }
}

function absent(error: unknown) {
  return ["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "");
}

import { itemEffectiveId } from "./item-id.ts";
import { sheetImage, battleAction } from "./sheet-image.ts";
import { skillSelectable } from "./candidate-index.ts";
import { parseCompatibleEs3 } from "./es3.ts";
import { resourceRows, legacyResourceLists } from "./editor-assets.ts";

type Row = Record<string, any>;
type Key = string | number;
type Entry = {
  table: string;
  key: Key;
  file: string;
  name: string;
  cover: boolean;
  declared?: Key;
  uniqueKey?: string;
  itemType?: number;
  path?: string;
  extension?: string;
  actionIcon?: number;
  icon?: { type: number; key: string };
  module?: string;
  battleRoom?: boolean;
  transferMap?: boolean;
  movePower?: number;
  travel?: ReturnType<typeof mapTravel>;
  doors?: string[];
  mesh?: ReturnType<typeof meshRoomMap>;
  scenes?: { branch: number; key: string }[];
};
export const configRoot = "Project_Depersonal/Assets/Resources/Config/";
export function modRecordKey(table: string, row: Row): Key | undefined {
  if (table === "Item") return itemEffectiveId(row);
  const field =
    (
      {
        SceneTemplate: "TemplateName",
        Charator: "CharacterId",
        RoleModel: "ModelName",
        PartnerData: "PartnerId",
        CharacterCreation: "Index",
        MythicalItem: "Index",
        ExtraAnim: "EffectName",
        Speaker: "RoleName",
        CommonShop: "ShopKey",
        ChatParam: "Key",
        TextModule: "ModuleKey",
        InterludeStudy: "VacatId",
        InterludeVacat: "VacatId",
      } as Record<string, string>
    )[table] ?? "Id";
  const key = row[field];
  if (typeof key === "string" || Number.isSafeInteger(key)) return key;
}
function label(row: Row) {
  for (const name of [
    row.CharacterName,
    row.Name,
    row.ItemName,
    row.Localization_Name,
    row.Speaker,
    row.RoleName,
    row.Localization_RoomName,
    row.ModuleName,
    row.RoomName,
    row.TitleTxt,
    row.BaseDesc,
    row.Localization_ModuleName,
    row.ShopKey,
  ]) {
    const text = name?.InputText ?? name;
    if (typeof text === "string" && text) return text;
  }
  return "";
}
export function inheritedSceneBranches(data: Row) {
  const ids = new Set<number>();
  if (data.Room?.value?.__type?.split(",")[0] === "TransferMapConfig") return ids;
  const rows = data.Room?.value?.ArtBranchConfig ?? [];
  const design = data.Design?.value?.components?.find?.(
    (c: Row) => c?.__type?.split(",")[0] === "MapRoomDesignRoot",
  );
  design?.Branchs?.forEach?.((v: Row, i: number) => {
    if (v?._ES3Ref) ids.add(i);
  });
  for (const b of design?.BranchDatas ?? [])
    if (b?.Node?._ES3Ref && Number.isSafeInteger(b.Index)) ids.add(b.Index);
  for (const b of rows) ids.delete(b?.BranchId);
  return ids;
}
// DoorKeys lists the exits, but only the design components pair them with destinations.
function meshRoomMap(room: Row, root?: Row) {
  const links: { SelfKey: string; TargetKey: string }[] = [];
  const nodes = [root];
  for (const node of nodes) {
    if (Array.isArray(node?.children)) nodes.push(...node.children);
    if (!Array.isArray(node?.components)) continue;
    for (const c of node.components)
      if (c?.__type?.split(",")[0] === "MOD_Data_Door")
        links.push({ SelfKey: c.SelfKey, TargetKey: c.TargetKey });
  }
  return { position: room.Position, hidden: room.InitHide, icon: room.ResTrigger?.DefaultIcon, links };
}
// Follow event steps on scene owners, not copies held in Trans_Nodes. A map
// hint (NextMapKey) or a branch switch alone does not take the player there.
export function mapTravel(root?: Row) {
  const links: { key: string; title: string; spawn?: string }[] = [];
  function add(step: Row, title: string) {
    const key = step.RoomKey, spawn = step.Target_Node?.TargetNodeKey || undefined;
    if (!key || step.Target_Role?.TargetNpcKey ||
        links.some(l => l.key === key && l.spawn === spawn && l.title === title)) return;
    links.push({ key, title, ...(spawn && { spawn }) });
  }
  function walk(row: Row, title: string) {
    if (!row || typeof row !== "object") return;
    const type = row.__type?.split?.(",")[0];
    if (type === "GamePlayEvent.Transfer.EnterRoomOption") return add(row, title);
    title = row.Localization_ButtonName?.InputText || row.TipTitle || title;
    for (const key in row) {
      if (key === "Options" && (row.NOptions || type === "GamePlayEvent.OptionsToCommandLine")) continue;
      if (typeof row[key] === "object") walk(row[key], title);
    }
  }
  const nodes = [root];
  for (const node of nodes) {
    if (Array.isArray(node?.children)) nodes.push(...node.children);
    if (!Array.isArray(node?.components)) continue;
    for (const c of node.components) {
      const title = c?.NodeName?.InputText || c?.Key || node.name || "";
      walk(c?.EventData, title);
      walk(c?.OptionsDatas, title);
      if (c?.EnterRoomOpt) add(c.EnterRoomOpt, title);
    }
  }
  return links;
}
export class ModIndex {
  rows: Entry[] = [];
  unreadable: string[] = [];
  tables = new Map<string, Map<Key, Entry[]>>();
  matches(table: string, key: Key): Entry[] {
    return this.tables.get(table)?.get(key) ?? [];
  }
  first(table: string, key: Key): Entry | undefined {
    return this.matches(table, key)[0];
  }
  selectable(table: string, key: Key) {
    const hit = this.first(table, key);
    if (!hit) return false;
    if (["MonsterBattleSkill", "Magic", "BattleSkill"].includes(table))
      return typeof key === "number" && skillSelectable(key, hit.cover);
    return true;
  }
  add(entry: Entry) {
    const { table, key } = entry;
    if (!this.tables.has(table)) this.tables.set(table, new Map());
    const bucket = this.tables.get(table)!;
    if (!bucket.has(key)) bucket.set(key, []);
    bucket.get(key)!.push(entry);
    this.rows.push(entry);
  }
  record(table: string, file: string, row: Row) {
    const stem = file
      .split(/[\\/]/)
      .at(-1)!
      .replace(/[._]txt$/i, "");
    const declared = modRecordKey(table, row);
    const icon = sheetImage(table, row);
    const actionIcon = battleAction(table, row);
    const key =
      table === "Charator"
        ? String(Number(stem)) === stem
          ? Number(stem)
          : stem
        : (declared ?? stem);
    this.add({
      table,
      file,
      key,
      declared,
      name: label(row),
      cover: row.IsCover === true,
      ...(icon ? { icon } : {}),
      ...(actionIcon ? { actionIcon } : {}),
      ...(table === "Item"
        ? { uniqueKey: row.UniqueKey, itemType: row.ItemType }
        : {}),
    });
  }
  ingest(file: string, source: string, visit?: (file: string, data: Row) => void) {
    const data = parseCompatibleEs3(source) as Row | undefined;
    if (!data) {
      this.unreadable.push(file);
      return;
    }
    visit?.(file, data);
    const relative = file.slice(configRoot.length);
    const [folder, table, section] = relative.split("/");
    if (folder === "Game" && section) {
      if (data.Data?.value && typeof data.Data.value === "object")
        this.record(table, file, data.Data.value);
      else this.record(table, file, {});
    } else if (relative === "InternalConfigure.txt") {
      const registry = data.ResourceReferenceConfigure?.value;
      const map = registry?.ResourceMap;
      for (const type of Object.keys(
        map && Object.keys(map).length ? map : legacyResourceLists,
      )) {
        for (const row of resourceRows(registry, Number(type))) {
          if (
            typeof row?.Key === "string" &&
            row.Key &&
            typeof row.Path === "string" &&
            row.Path
          )
            this.add({
              table: "resource:" + type,
              key: row.Key,
              name: row.Path,
              path: row.Path,
              extension: typeof row.Ext === "string" ? row.Ext : "",
              cover: false,
              file,
            });
        }
      }
    } else if (
      folder === "GameModules" &&
      section === "Room" &&
      typeof data.Room?.value?.RoomKey === "string" &&
      data.Room.value.RoomKey
    ) {
      const room = data.Room.value;
      const type = room.__type?.split(",")[0];
      this.add({
        table: "Room",
        key: room.RoomKey,
        declared: room.RoomKey,
        name: label(room),
        module: room.ModuleKey,
        ...(type === "TransferMapConfig" ? { transferMap: true } : {}),
        ...(type === "MeshRoomConfig"
          ? { mesh: meshRoomMap(room, data.Design?.value) }
          : {}),
        ...(Array.isArray(room.DoorKeys) && room.DoorKeys.length
          ? { doors: room.DoorKeys }
          : {}),
        ...(table.toUpperCase() === "ZHANDOUCHANGJING"
          ? { battleRoom: true }
          : {}),
        ...(Array.isArray(room.ArtBranchConfig) && room.ArtBranchConfig.length
          ? {
              scenes: [
                ...room.ArtBranchConfig,
                ...Array.from(inheritedSceneBranches(data), (BranchId) => ({
                  BranchId,
                })),
              ].filter(b => type !== "TransferMapConfig" || b?.BranchSceneKey).map((b: Row) => ({
                branch: b?.BranchId,
                key:
                  b?.BranchSceneKey || room.ArtBranchConfig[0]?.BranchSceneKey,
              })),
            }
          : {}),
        cover: false,
        file,
      });
    } else if (folder === "GameModules" && section === "ModuleForm.txt") {
      const rows = data.ModuleRecord?.value?.ChaptClueConfigs;
      this.add({
        table: "Module",
        key: data.Module?.value?.ModuleKey ?? table,
        ...(typeof data.Module?.value?.Map?.MovePower === "number" && {movePower:data.Module.value.Map.MovePower}),
        name: label(data.Module?.value ?? {}),
        module: table,
        cover: false,
        file,
      });
      if (Array.isArray(rows))
        for (const row of rows)
          if (typeof row?.ClueKey === "string" && row.ClueKey)
            this.add({
              table: "clue",
              key: row.ClueKey,
              name: label(row) || row.ClueKey,
              module: table,
              cover: false,
              file,
            });
    } else {
      this.add({
        table: folder === "GameModules" ? section : folder,
        key: relative
          .split("/")
          .at(-1)!
          .replace(/[._]txt$/i, ""),
        name: label(data.Data?.value ?? {}),
        cover: false,
        file,
      });
    }
  }
}
// The same traversal is used by the sandbox bridge and by the Node search worker.
export async function scanMod(
  list: (dir: string) => Promise<{ directories: string[]; files: string[] }>,
  read: (file: string) => Promise<string>,
  visit?: (file: string, data: Row) => void,
) {
  const idx = new ModIndex(),
    files: string[] = [];
  const dirs = [configRoot.slice(0, -1)];
  for (const dir of dirs) {
    try {
      const result = await list(dir);
      for (const sub of result.directories) dirs.push(dir + "/" + sub);
      for (const file of result.files)
        if (/[._]txt$/i.test(file)) files.push(dir + "/" + file);
    } catch {
      idx.unreadable.push(dir);
    }
  }
  files.sort();
  for (let start = 0; start < files.length; start += 8) {
    const batch = files.slice(start, start + 8);
    const results = await Promise.allSettled(batch.map(read));
    for (const [i, result] of results.entries()) {
      if (result.status === "rejected") idx.unreadable.push(batch[i]);
      else
        try {
          idx.ingest(batch[i], result.value, visit);
        } catch {
          idx.unreadable.push(batch[i]);
        }
    }
  }
  return idx;
}

import { basename, join } from "node:path";
import { candidateIndex } from "../.pi/lib/candidate-index.ts";
import { loadSearchPinyinTable } from "../.pi/lib/pinyin.ts";
import { AssetRank, assetKeywords, assetResults, rankAssetMatch } from "../.pi/lib/asset-search.ts";
import { findAudio } from "./find-audio.ts";
import { resolveMapping } from "./find-animation.ts";
import { findImage } from "./find-image.ts";
import { finishCombat } from "./combat-search.ts";
import { skillTables } from "./find-skill-buff.ts";
import { rankRooms } from "./room-search-index.ts";

export const categories: Record<string, [string[], number[]]> = {
  character: [["Charator"], [10002, 1001]],
  item: [["Item"], [1004]],
  magic: [["Magic"], [1008]],
  skill: [skillTables, [1006, 1010]],
  buff: [["Buff"], [1007]],
  mythicalItem: [["MythicalItem"], [1005]],
  animation: [["RoleModel", "ExtraAnim", "SpineAnim", "SkinAnimItem", "ArtSpineConfig"], []],
  effect: [
    ["ExtraAnim", "CommonBattleEffectShow"],
    [10001, 1023],
  ],
};

type Catalog = ReturnType<typeof candidateIndex>["base"];
function snapshotRooms(catalog: Catalog) {
  // rankRooms uses relative source paths and branch IDs to identify rooms.
  const root = join("snapshot", catalog.path(""), ".");
  const templateRows = catalog.records("SceneTemplate").flatMap((r) =>
    r.scene
      ? [
          {
            root,
            file: join(root, r.file),
            template: true,
            summaryOnly: true,
            key: String(r.key),
            label: r.name ?? "",
            ...r.scene,
          },
        ]
      : [],
  );
  const rooms = Object.entries(catalog.modules).flatMap(([folder, m]) =>
    m.rooms.flatMap((r) =>
      r.scene
        ? [
            {
              root,
              file: join(root, "GameModules", folder, "Room", r.file),
              template: false,
              summaryOnly: true,
              key: r.key ?? "",
              label: r.name,
              ...r.scene,
            },
          ]
        : [],
    ),
  );
  return [...rooms, ...templateRows];
}

function appearances(catalog: Catalog, kind: string) {
  const locations = new Map<number, string[]>();
  if (kind === "item" || kind === "character") {
    for (const [folder, m] of Object.entries(catalog.modules))
      for (const r of m.rooms) {
        for (const id of (kind === "item" ? r.items : r.npcs) ?? []) {
          if (!locations.has(id)) locations.set(id, []);
          locations.get(id)!.push(catalog.path("GameModules/" + folder + "/Room/" + r.file));
        }
      }
  }
  return locations;
}

async function search(kind: string, terms: string[]) {
  const index = candidateIndex();
  const readings = terms.some(term => /[a-z\p{Script=Han}]/iu.test(term)) ? loadSearchPinyinTable() : undefined;
  if (kind === "music" || kind === "sound") return findAudio(undefined, kind, terms, readings);
  if (kind === "image") return findImage(undefined, terms, readings);
  if (kind === "room")
    return rankRooms(
      "snapshot",
      {
        entries: index.sources.flatMap(snapshotRooms),
        unreadable: [],
        partialSources: [],
      },
      terms,
      readings,
    );
  const [tables, types] = categories[kind];
  const keywords = assetKeywords(terms, readings);
  const records = index.sources.flatMap((catalog) => {
    const sourceType = catalog.source === "base" ? ("base_game" as const) : ("bundled_project" as const);
    const rooms = appearances(catalog, kind);
    return tables.flatMap((table) =>
      catalog.records(table).flatMap((row) => {
        const {
          file,
          key,
          name,
          model,
          actions,
          mappings,
          references,
          effects,
          effectNames,
          buffIds,
          commonEffectIds,
        } = row;
        const identity =
          table === "MythicalItem" ? { index: key } : typeof key === "number" ? { id: key } : { key };
        const rank = rankAssetMatch(keywords, { ...identity, name });
        const modelKey = model?.name || model?.prefab;
        const portraitKey = modelKey
          ? (catalog.model(modelKey) ?? index.base.model(modelKey))?.portrait
          : undefined;
        rank.add(keywords, { portraitKey, iconPath: row.iconPath }, 0.8);
        const filename = basename(file, ".txt");
        if (filename !== String(key)) rank.add(keywords, { filename }, 0.8);
        rank.add(
          keywords,
          {
            model: model?.name,
            prefab: model?.prefab,
            spine: row.spine,
            path: row.path,
            atlas: row.atlas,
            itemId: row.itemId,
            mythicalId: row.mythicalId,
          },
          0.8,
        );
        for (const ref of references ?? []) rank.add(keywords, { key: ref.Key });
        const animation = kind === "animation" ? catalog.animation(row) : undefined;
        rank.add(keywords, { skin: row.skin, defaultAction: row.defaultAction, path: animation?.path });
        function sample<T>(
          list: T[] | undefined,
          field: string,
          weight: number,
          label: (item: T) => unknown = (v) => v,
        ) {
          return list
            ?.map((value) => ({ value, score: rank.add(keywords, { [field]: label(value) }, weight) }))
            .sort((a, b) => b.score - a.score)
            .slice(0, 10)
            .map((hit) => hit.value);
        }
        const paths = sample(row.paths, "path", 0.75);
        const spriteNames = sample(row.spriteNames, "spriteName", 0.75);
        const matchedActions = sample(actions, "action", 1);
        for (const [action, clip] of mappings ?? []) rank.add(keywords, { action, clip });
        const effectRefs = sample(effects, "effectKey", 0.8, (ref) => ref.Key);
        for (const effectName of effectNames ?? []) rank.add(keywords, { effectName }, 0.8);
        for (const id of buffIds ?? [])
          rank.add(
            keywords,
            { buff: (catalog.lookup("Buff", id) ?? index.base.lookup("Buff", id))?.name },
            0.6,
          );
        const linkedItem = row.itemId
          ? (catalog.lookup("Item", row.itemId) ?? index.base.lookup("Item", row.itemId))?.name
          : undefined;
        rank.add(keywords, { linkedItem }, 0.8);
        if (!rank.score) return [];
        const icon = references?.find((ref) =>
          ["IconPathReference", "SpritePathReference", "IconReference"].includes(ref.field ?? ""),
        );
        return [
          {
            rank,
            table,
            source: catalog.path(file),
            sourceType,
            ...identity,
            name,
            model,
            portraitKey,
            references,
            linkedItem,
            ...(kind === "item" || kind === "character"
              ? { definition: catalog.path(file), itemType: row.itemType }
              : {}),
            icon: icon && { ReferenceType: icon.ReferenceType, Key: icon.Key },
            legacyIconPath: row.iconPath,
            ...(animation
              ? {
                  type: table,
                  actions: matchedActions,
                  mappings: mappings?.map(([k, v]) => resolveMapping(k, v, animation.clips)).slice(0, 10),
                  spine: row.spine,
                  path: animation.path,
                  atlas: animation.atlas,
                  skin: row.skin,
                  defaultAction: row.defaultAction,
                }
              : {}),
            ...(kind === "effect" ? { actions: matchedActions, paths, spriteNames } : {}),
            ...(typeof key === "number" && rooms.has(key) ? { rooms: rooms.get(key)!.slice(0, 4) } : {}),
            itemId: row.itemId,
            mythicalId: row.mythicalId,
            cover: row.cover,
            effects: effectRefs,
            effectNames,
            buffIds,
            commonEffectIds,
          },
        ];
      }),
    );
  });
  if (kind !== "animation") {
    const linkedTypes = records.flatMap((record) => record.references?.map((ref) => ref.ReferenceType) ?? []);
    return finishCombat(
      undefined,
      kind,
      terms,
      readings,
      records,
      [...new Set([...types, ...linkedTypes])],
      [],
    );
  }
  const clips = index.sources.flatMap((catalog) =>
    catalog.clips.flatMap(({ file, actions }) =>
      actions.flatMap((key) => {
        const source = catalog.path(file),
          model = basename(file, ".json");
        const rank = rankAssetMatch(keywords, { key, model, path: file });
        for (const role of catalog.records("RoleModel")) {
          if (role.spine && "SpineAnims/" + catalog.animation(role).path === file)
            rank.add(keywords, { role: role.key, config: role.spine });
        }
        return rank.score ? [{ rank, type: "SpineClip", key, model, source }] : [];
      }),
    ),
  );
  const compare = (a: { rank: AssetRank }, b: { rank: AssetRank }) => AssetRank.compare(a.rank, b.rank);
  return assetResults("snapshot:" + index.build, kind, records.sort(compare), clips.sort(compare), []);
}

export async function findSnapshot(kind: string, terms: string[]) {
  return { ...(await search(kind, terms)), snapshotBuild: candidateIndex().build };
}

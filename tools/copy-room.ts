import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { configSource } from "./shipped-configs.ts";
import { roomReferenceErrors } from "../.pi/lib/room-design.ts";
import { es3Document } from "../.pi/lib/es3-document.ts";
import { newGameType } from "../.pi/lib/editor-types.ts";
import { scanRoomSources } from "./find-room-content.ts";
import { designBranches, positionInRoot, type RoomChoice } from "./room-layout.ts";

type RecordData = Record<string, any>;
const zero = { x: 0, y: 0, z: 0 };
const identity = { x: 0, y: 0, z: 0, w: 1 };
const unit = { x: 1, y: 1, z: 1 };
const typeOf = (component: RecordData) => component.__type?.split(",")[0] ?? "";
const localization = (name: string) => ({ TarKey: "", SheetKey: "", InputText: name });

function storyType(type: string) {
  return /^(MOD_Data_|MOD_Extend_|GamePlayEvent\.|GamePlayTag\.)/.test(type) || type.endsWith("Check");
}

function checkScenery(value: any) {
  if (!value || typeof value !== "object") return;
  if (storyType(typeOf(value)) || value.EventData || value.IsBornNode || value.Checks?.length || value.Triggers?.length)
    throw new Error("UNSUPPORTED_SCENERY: A scenery component still contains gameplay. Select another room.");
  for (const child of Object.values(value)) checkScenery(child);
}

function layoutNode(
  node: RecordData,
  branch: number,
  inherited = new Map<string, { index: number; selected: boolean }>(),
): RecordData | undefined {
  const parts: RecordData[] = node.components ?? [];
  const selected = inherited.get(node.transformID)?.selected;
  if (selected === false || parts.some((c) => storyType(typeOf(c)))) return;
  const design = parts.find((c) => typeOf(c) === "MapRoomDesignRoot");
  const active = selected === true || node.active;
  const branches = designBranches(design, branch, inherited);
  const children = (node.children ?? []).map((c: RecordData) => layoutNode(c, branch, branches)).filter(Boolean);
  const kept = design && {
    ...design,
    Branchs: [],
    BranchDatas: (design.BranchDatas ?? [])
      .filter((b: RecordData) => branches.get(b.Node?._ES3Ref)?.selected)
      .map((b: RecordData) => ({ ...b, Index: 0, Checks: [], IsJoinCheck: false, CanLoopActive: false })),
  };
  if (kept && !kept.BranchDatas.length)
    kept.Branchs = (design.Branchs ?? []).filter((r: RecordData) => branches.get(r._ES3Ref)?.selected);
  if (
    !design &&
    active === node.active &&
    children.length === (node.children?.length ?? 0) &&
    children.every((child: RecordData, i: number) => child === node.children[i])
  )
    return node;
  return { ...node, active, children, components: parts.map((c) => (c === design ? kept : c)) };
}

function entrance(root: RecordData | undefined, branch: number) {
  const points: { born: boolean; position: typeof zero; tag: unknown }[] = [];
  function walk(n: RecordData, ancestors: RecordData[], inherited: ReturnType<typeof designBranches>) {
    const parts = n.components ?? [];
    const transform = parts.find((c: RecordData) => typeOf(c) === "Transform");
    const state = inherited.get(n.transformID)?.selected;
    if (state === false || (state !== true && n.active === false)) return;
    const point = parts.find((c: RecordData) => c.IsBornNode || typeOf(c) === "MOD_Data_Door");
    if (point && transform) {
      const position = positionInRoot(transform.localPosition, ancestors);
      if (position) points.push({ born: !!point.IsBornNode, position, tag: point.__type });
    }
    const branches = designBranches(
      parts.find((c: RecordData) => typeOf(c) === "MapRoomDesignRoot"),
      branch,
      inherited,
    );
    for (const child of n.children ?? []) walk(child, [...ancestors, transform], branches);
  }
  if (root) walk(root, [], new Map());
  return points.find((p) => p.born) ?? points[0];
}

function addSpawn(design: RecordData | undefined, position: typeof zero, source: string, pointTag: unknown, roomTag: string) {
  const generated = new Set<string>();
  function id(): string {
    let value: string;
    do {
      value = (randomBytes(8).readBigUInt64LE() >> 1n).toString();
    } while (value === "0" || generated.has(value) || source.includes(value));
    generated.add(value);
    return value;
  }
  function node(name: string, parent: string | null, pos: typeof zero) {
    const goID = id(),
      transformID = id();
    return {
      name,
      _ES3Ref: goID,
      transformID,
      layer: 0,
      tag: "Untagged",
      hideFlags: 0,
      active: true,
      children: [] as RecordData[],
      components: [
        {
          __type: "Transform",
          _ES3Ref: transformID,
          goID,
          parent: parent ? { _ES3Ref: parent } : null,
          localPosition: pos,
          localRotation: identity,
          localScale: unit,
        },
      ] as RecordData[],
    };
  }
  const root = design ?? node("DesignRoot", null, zero);
  const rootConfig = root.components.find((c: RecordData) => typeOf(c) === "MapRoomDesignRoot");
  const common =
    root.children?.find((c: RecordData) => c.transformID === rootConfig?.Common?._ES3Ref) ??
    node("Common", root.transformID, zero);
  const transform = common.components.find((c: RecordData) => typeOf(c) === "Transform");
  const p = transform?.localPosition,
    q = transform?.localRotation,
    s = transform?.localScale;
  if (!p || !q || !s?.x || !s.y || !s.z) throw new Error("INVALID_ENTRY: The Common transform is not invertible.");
  // Invert the Common group's TRS to express the selected entrance in its coordinates.
  const inverse = { localPosition: zero, localScale: unit, localRotation: { x: -q.x, y: -q.y, z: -q.z, w: q.w } };
  const local = positionInRoot({ x: position.x - p.x, y: position.y - p.y, z: position.z - p.z }, [null, inverse])!;
  const spawn = node("SpawnPoint", common.transformID, { x: local.x / s.x, y: local.y / s.y, z: local.z / s.z });
  spawn.components.push({
    __type: newGameType("MOD_Data_Node", pointTag, rootConfig?.__type, roomTag),
    _ES3Ref: id(),
    goID: spawn._ES3Ref,
    Key: "SpawnPoint",
    IsBornNode: true,
    NodeName: localization("SpawnPoint"),
    SceneItems: [],
    Trans_Nodes: [],
    SeekerLayer: 1,
    PosData: { IsWorld: false, Pos: zero },
    InteractivePosDatas: [],
    EventData: {
      Scenario: null,
      Search: null,
      RelationEvent: null,
      Triggers: [],
      Tags: { Tags: [], BaseContent: null },
    },
  });
  const updated = { ...common, children: [...(common.children ?? []), spawn] };
  if (root.children?.includes(common))
    return { ...root, children: root.children.map((c: RecordData) => (c === common ? updated : c)) };
  const config = {
    ...rootConfig,
    __type: rootConfig?.__type ?? newGameType("MapRoomDesignRoot", roomTag),
    _ES3Ref: rootConfig?._ES3Ref ?? id(),
    goID: root._ES3Ref,
    Common: { _ES3Ref: common.transformID },
    Branchs: rootConfig?.Branchs ?? [],
    BranchDatas: rootConfig?.BranchDatas ?? [],
  };
  return {
    ...root,
    components: [...root.components.filter((c: RecordData) => c !== rootConfig), config],
    children: [...(root.children ?? []), updated],
  };
}

export function buildRoomCopy(assets: string, roomId: string, moduleKey: string, roomKey: string, indexed?: RoomChoice) {
  const choice = indexed ?? scanRoomSources(assets, [], roomId).selectedChoices[0];
  const source = readFileSync(choice.file, "utf8");
  const { data, encode } = es3Document(source, true);
  const old = data.Room?.value ?? {};
  const scene = choice.template ? data.Data.value.TemplateName : choice.scene;
  const template = choice.template ? choice.file : choice.sceneFile;
  if (scene && !template) throw new Error("MISSING_TEMPLATE: The selected branch's scene template cannot be resolved.");
  const point = entrance(data.Design?.value, choice.branch);
  const design = data.Design && layoutNode(data.Design.value, choice.branch);
  const roomTag = newGameType("ExploreRoomConfig", old.__type, data.Room?.__type, data.Data?.value?.__type, data.Data?.__type);
  const room: RecordData = {
    Room: {
      __type: newGameType("BaseRoomConfig", data.Room?.__type, roomTag),
      value: {
        __type: roomTag,
        ModuleKey: moduleKey,
        RoomKey: roomKey,
        Localization_RoomName: localization(roomKey),
        CameraSizeType: old.CameraSizeType ?? 0,
        CameraSize_PC: old.CameraSize_PC ?? 2.7,
        CameraSize_Phone: old.CameraSize_Phone ?? 2.7,
        ArtBranchConfig: scene ? [{ BranchId: 0, BranchSceneKey: scene }] : null,
        Auido: { DefaultAudio: old.Auido?.DefaultAudio ?? null, AudioTriggers: [] },
        BattleConfig: {
          IsNoise: false,
          CameraSize: old.BattleConfig?.CameraSize ?? 2.7,
          CameraOffset: old.BattleConfig?.CameraOffset ?? { x: 0, y: 0 },
          Auido: { DefaultAudio: old.BattleConfig?.Auido?.DefaultAudio ?? null, AudioTriggers: [] },
          SceneType: old.BattleConfig?.SceneType ?? 0,
        },
        NodeKeys: ["SpawnPoint"],
        NpcKeys: [],
        DoorKeys: [],
        WayKeys: [],
        PerformaceStatusKeys: [],
        IsActiveTransferMap: false,
      },
    },
  };
  for (const key of ["Art", "PathFind", "Light", "BattleLight", "BattleRoot"]) {
    if (!data[key]) continue;
    const value = layoutNode(data[key].value, choice.branch);
    if (!value) continue;
    checkScenery(value);
    room[key] = value === data[key].value ? data[key] : { ...data[key], value };
  }
  if (!choice.template && data.PathFindScript) room.PathFindScript = data.PathFindScript;
  if (design) checkScenery(design);
  room.Design = { __type: "GameObject", value: addSpawn(design, point?.position ?? zero, source, point?.tag, roomTag) };
  const sceneData = template && es3Document(readFileSync(template, "utf8")).data;
  if (sceneData) checkScenery(sceneData.SceneTemplate.value);
  const resources = new Map<string, { type: number; key: string }>();
  function refs(v: any) {
    if (!v || typeof v !== "object") return;
    if (Number.isInteger(v.ReferenceType) && v.Key)
      resources.set(v.ReferenceType + ":" + v.Key, { type: v.ReferenceType, key: v.Key });
    for (const child of Object.values(v)) refs(child);
  }
  refs(room);
  if (sceneData) refs(sceneData);
  const roomText = encode(room);
  const errors = roomReferenceErrors(es3Document(roomText).data);
  if (errors.length) throw new Error("INVALID_ROOM: " + errors[0]);
  return {
    roomText,
    roomTag,
    source: configSource(assets, choice.file),
    branch: choice.branch,
    spawn: { source: point ? (point.born ? "spawn" : "door") : "origin", position: point?.position ?? zero },
    template,
    root: choice.root,
    resourceRefs: [...resources.values()],
  };
}

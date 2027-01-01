import { Type } from "typebox";
import type { previewAfterSave } from "./project-room-preview";

export const roomTargetFields = {
  file: Type.Optional(Type.String({ description: "Room file relative to Config, or the file path returned by find_game_asset for the bound mod. Takes priority over both keys." })),
  moduleKey: Type.Optional(Type.String({ description: "Required with roomKey only when file is omitted. Use Module.value.ModuleKey from ModuleForm.txt." })),
  roomKey: Type.Optional(Type.String({ description: "Required with moduleKey only when file is omitted. Use Room.value.RoomKey from the room record." })),
};

const backgroundReference = { type: Type.Integer(), key: Type.String() };
const lightGroup = Type.Object({ global: Type.Integer(), local: Type.Integer() });
export const typedPreviewFields = {
  lightCounts: Type.Optional(Type.Object({ room: lightGroup, sceneTemplate: Type.Optional(lightGroup) })),
  previewKind: Type.Optional(Type.Union([Type.Literal("exploration-panorama"), Type.Literal("text-background"), Type.Literal("area-map"), Type.Literal("transfer-map")])),
  previewSource: Type.Optional(Type.Object({
    ...backgroundReference,
    source: Type.Union([Type.Literal("project"), Type.Literal("bundled"), Type.Literal("game")]),
  })),
  backgroundAlternatives: Type.Optional(Type.Array(Type.Object({index: Type.Integer(), reference: Type.Object(backgroundReference)}))),
  mapPreview: Type.Optional(Type.Object({
    legacyBackground: Type.Optional(Type.Boolean()),
    canvas: Type.Object({ width: Type.Number(), height: Type.Number() }),
    points: Type.Array(Type.Object({
      ref: Type.Optional(Type.String()), name: Type.Optional(Type.String()), key: Type.Optional(Type.String()),
      coordinates: Type.Optional(Type.Object({ x: Type.Optional(Type.Number()), y: Type.Optional(Type.Number()) })),
      previewPosition: Type.Optional(Type.Object({ leftPercent: Type.Number(), topPercent: Type.Number(), inside: Type.Boolean() })),
    })),
  })),
};

export const previewFields = {
  ...typedPreviewFields,
  path: Type.Optional(Type.String()),
  preview: Type.Optional(Type.Object({ type: Type.Literal("image"), mimeType: Type.Literal("image/png"), data: Type.String() })),
  missing: Type.Optional(Type.Array(Type.String())),
  rendered: Type.Optional(Type.Number()),
  inactiveNpcs: Type.Optional(Type.Array(Type.Record(Type.String(), Type.Unknown()))),
};

export function roomSaveResult(text: string, record: Record<string, unknown>, panorama?: Awaited<ReturnType<typeof previewAfterSave>>) {
  const {message, preview, roomStructure, ...fields} = panorama ?? {};
  const details = {...(roomStructure ? {roomStructure} : {}), ...record, ...fields};
  const summary = message ? text + "\n" + message : text;
  return {
    content: [{type:"text" as const, text}, ...(message ? [{type:"text" as const, text:message}] : []), ...(preview ? [preview] : [])],
    structuredContent: {text:summary, ...details, ...(preview ? {preview} : {})},
    details,
  };
}

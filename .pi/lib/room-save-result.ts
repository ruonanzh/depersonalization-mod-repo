import { Type } from "typebox";
import type { previewAfterSave } from "./project-room-preview";

export const previewFields = {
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

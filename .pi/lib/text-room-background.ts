import { object } from "./room-design.ts";

type BackgroundReference = { type: number; key: string };

function reference(value: unknown): BackgroundReference | undefined {
  const row = object(value);
  if (typeof row?.ReferenceType === "number" && Number.isSafeInteger(row.ReferenceType) &&
      typeof row.Key === "string" && row.Key.trim()) return { type: row.ReferenceType, key: row.Key };
}

export function textRoomBackground(room: Record<string, unknown>): BackgroundReference | undefined {
  return reference(object(room.ResTrigger)?.DefaultRoomCover);
}

export function textRoomBackgroundAlternatives(room: Record<string, unknown>): { index: number; reference: BackgroundReference }[] {
  const triggers = object(room.ResTrigger)?.TriggerDatas;
  // These are ordered conditions evaluated at runtime, not numbered scene branches.
  return Array.isArray(triggers) ? triggers.flatMap((trigger, index) => {
    const background = reference(object(trigger)?.RoomCoverRes);
    return background ? [{ index, reference: background }] : [];
  }) : [];
}

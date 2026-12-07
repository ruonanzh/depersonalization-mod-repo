import { createHash } from "node:crypto";

// Assembly-CSharp, build 21475384: GameHelper.UniqueKeyToInt writes the UTF-8
// key as Base64 text and hashes those UTF-8 bytes with MD5. BitConverter reads
// the first four bytes as a little-endian Int32. ItemData.GetUniqueId treats 0
// as a failed conversion.
export function uniqueKeyToInt(uniqueKey: string): number {
  const base64 = Buffer.from(uniqueKey, "utf8").toString("base64");
  return createHash("md5").update(Buffer.from(base64, "utf8")).digest().readInt32LE(0);
}

// Assembly-CSharp, build 21475384: MOD.ItemData.GetUniqueId returns the value
// for a non-empty UniqueKey and falls back to ItemId, both when the key is
// empty and when the conversion yields 0.
export function itemEffectiveId(record: Record<string, unknown> | undefined): number | undefined {
  const key = record?.UniqueKey;
  if (typeof key === "string" && key) {
    const converted = uniqueKeyToInt(key);
    if (converted !== 0) return converted;
  }
  const id = record?.ItemId;
  return typeof id === "number" ? id : undefined;
}

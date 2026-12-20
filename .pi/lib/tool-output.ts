export const MAX_BYTES = 50 * 1024;
export const MAX_LINES = 2000;
const TRUNCATED = "\n... (output truncated)";

export function boundedText(text: string, next?: string, lineLimit = MAX_LINES): string {
  const suffix = next ? "\n" + next : "";
  const lines = text.split("\n");
  const maxLines = Math.max(1, Math.min(lineLimit, MAX_LINES - 2));
  if (lines.length <= maxLines && Buffer.byteLength(text + suffix) <= MAX_BYTES) return text + suffix;
  const bytes = Buffer.from(lines.slice(0, maxLines).join("\n"));
  let end = Math.min(bytes.length, MAX_BYTES - Buffer.byteLength(suffix + TRUNCATED));
  while (end < bytes.length && (bytes[end] & 0xc0) === 0x80) end--;
  return bytes.subarray(0, end).toString("utf8") + TRUNCATED + suffix;
}

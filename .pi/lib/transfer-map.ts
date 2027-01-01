import { readFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { isDeepStrictEqual } from "node:util";
import type { Write } from "./copy-room";
import { es3Document } from "./es3-document.ts";
import { transferMapView } from "./room-text-fields.ts";

type Row = Record<string, any>;

export function transferRegistration(path: string, original: Row, saved: Row) {
  const before = transferMapView(original);
  if (!before) return;
  const after = transferMapView(saved);
  if (after && !isDeepStrictEqual(before, after))
    return { file: posix.join(posix.dirname(path), "../ModuleForm.txt"), before, after };
}

// Some registered hints and coordinates differ from their room counterparts.
// Leave those differences alone, including fields edited in ModuleForm meanwhile.
function copyChanges(doc: ReturnType<typeof es3Document>, target: Row, before: Row, after: Row): Row {
  const next: Row = Array.isArray(target) ? target.slice() : { ...target };
  for (const [key, value] of Object.entries(after)) {
    const old = before[key], current = target[key];
    if (value === undefined || isDeepStrictEqual(old, value)) continue;
    if (value && old && current && typeof value === "object" &&
        typeof old === "object" && typeof current === "object" &&
        value.__type === old.__type) {
      next[key] = copyChanges(doc, current, old, value);
    } else next[key] = value;
  }
  if (Array.isArray(target) && Array.isArray(next)) {
    if (after.length < before.length) next.splice(after.length, before.length - after.length);
    return doc.reviseArray(target, next);
  }
  return doc.revise(target, next);
}

// A text batch can change several rooms under the same ModuleForm. Keep the
// original revision for applyWrites and fold each map into the pending bytes.
export async function planTransferMap(writes: Write[], root: string,
  { file: path, before, after }: NonNullable<ReturnType<typeof transferRegistration>>) {
  const file = join(root, path);
  const pending = writes.find(w => w.file === file);
  const previous = pending?.bytes ?? await readFile(file);
  const source = previous.toString("utf8");
  const form = es3Document(source, true);
  const maps = form.data.Module?.value?.TransferMap?.List;
  const map = maps?.find((m: Row) => m.MapDataKey === before.MapDataKey);
  if (!map) return;
  const { NodeList, ...current } = after;
  const updated = copyChanges(form, map, before, current);
  const originals = new Map(before.NodeList.map(n => [n.NodeKey, n]));
  const nodes = map.NodeList?.slice() ?? [];
  for (const node of NodeList) {
    const original = originals.get(node.NodeKey);
    const index = nodes.findIndex((n: Row) => n.NodeKey === node.NodeKey);
    if (original && index !== -1 && !isDeepStrictEqual(original, node))
      nodes[index] = copyChanges(form, nodes[index], original, node);
    else if (!original && index === -1 && node.NodeKey && node.Name && node.Pos)
      nodes.push(node);
    originals.delete(node.NodeKey);
  }
  if (nodes.length || map.NodeList)
    updated.NodeList = nodes.filter((n: Row) => !originals.has(n.NodeKey));
  if (isDeepStrictEqual(updated, map)) return;
  const [start, end] = form.ranges.get(map)!;
  const bytes = Buffer.from(source.slice(0, start) + form.encode(updated) + source.slice(end));
  if (pending) pending.bytes = bytes;
  else if (!bytes.equals(previous)) writes.push({ file, bytes, previous });
}

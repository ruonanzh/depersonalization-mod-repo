import { parseCompatibleEs3, quoteEs3String, type Es3PropertyRanges } from "./es3.ts";
import { roomSections } from "./room-design.ts";

type Row = Record<string, any>;
type Path = (string | number)[];
type Owner = { row: Row; path: Path; parent?: Row };

// Unity serializes some links by value as well as by reference. Only the
// children/components tree defines owners, separately for each ES3 load key.
const sceneHeaders = new Set(["__type", "_ES3Ref", "goID", "transformID"]);
export function sceneReferences(data: Row) {
  const owners = new Map<string, Owner>();
  const copies = new Map<Row, Owner>();
  const embedded = new WeakSet<object>();
  for (const section of [...roomSections, "SceneTemplate"]) {
    const root = data[section]?.value;
    if (!root || typeof root !== "object") continue;
    const key = (o: Row) => section + ":" + o._ES3Ref;
    function define(row: Row, path: Path, parent?: Row) {
      if (!row?._ES3Ref || ["0", "-1"].includes(row._ES3Ref)) return;
      owners.set(key(row), {row, path, parent});
    }
    function tree(node: Row, path: Path, parent?: Row) {
      define(node, path, parent);
      if (Array.isArray(node?.components))
        node.components.forEach((c: Row, i: number) => define(c, [...path, "components", i], node));
      if (Array.isArray(node?.children))
        node.children.forEach((c: Row, i: number) => tree(c, [...path, "children", i], node));
    }
    tree(root, [section, "value"]);
    function visit(o: Row, nested: boolean) {
      if (!o || typeof o !== "object") return;
      const owner = o._ES3Ref && owners.get(key(o));
      if (owner && owner.row !== o && Object.keys(o).some(k => !sceneHeaders.has(k))) {
        copies.set(o, owner);
        nested = true;
      }
      if (nested) embedded.add(o);
      for (const k in o) if (typeof o[k] === "object") visit(o[k], nested);
    }
    visit(root, false);
  }
  function resolve(path: Path) {
    let row = data, target = path;
    for (let i = 0; i < path.length && row; i++) {
      row = row[path[i]];
      const owner = copies.get(row);
      if (owner) target = [...owner.path, ...path.slice(i + 1)];
    }
    return target;
  }
  return { owners, copies, resolve, isCopy: (row: object) => embedded.has(row) };
}

// Patch the changed payload fields in place. In particular, a NodeList entry
// can omit __type, a Transform can be a bare reference, and Trans_Nodes can
// contain a finite serialization of the very object that owns the list.
export function syncSceneCopies(source: string, before: ReturnType<typeof sceneReferences>,
                                fields: Es3PropertyRanges, edited: string) {
  if (source === edited || !before.copies.size) return edited;
  const spans: Es3PropertyRanges = new WeakMap();
  const data = parseCompatibleEs3(edited, undefined, undefined, spans);
  if (!data) return edited;
  const patches: [number, number, string][] = [];
  function mirror(original: Row, row: Row, copy: Row, section?: string | number) {
    const old = fields.get(original), current = spans.get(row), target = spans.get(copy);
    if (!old || !current || !target) return;
    const additions = [];
    for (const [key, [start, end]] of current) {
      if (sceneHeaders.has(key)) continue;
      const prior = old.get(key);
      const token = edited.slice(start, end);
      const previous = prior && source.slice(prior[0], prior[1]);
      if (token === previous) continue;
      // A child's own entry handles edits below an unchanged tree edge.
      const hierarchy = key === "children" || key === "components";
      if (section && hierarchy && Array.isArray(row[key]) &&
          row[key].length === fields.get(original[key])?.size &&
          row[key].every((child: Row, i: number) => {
            const owner = before.owners.get(section + ":" + child?._ES3Ref);
            return owner?.parent === original && owner.path.at(-1) === i;
          })) continue;
      const dest = target.get(key);
      if (dest) {
        const stored = edited.slice(dest[0], dest[1]);
        if (token === stored) continue;
        // A deep self-link can end in a partially serialized event. Keep
        // unrelated fields in that form instead of expanding the whole event.
        if (!hierarchy && stored !== previous && fields.has(original[key]) && spans.has(row[key]) && spans.get(copy[key])?.size &&
            row[key]?.__type === original[key]?.__type &&
            (!Array.isArray(row[key]) || (row[key].length === fields.get(original[key])?.size &&
              row[key].length === copy[key].length))) {
          mirror(original[key], row[key], copy[key]);
        } else patches.push([dest[0], dest[1], token]);
      } else if (!prior) additions.push(quoteEs3String(key) + ": " + token);
    }
    if (additions.length) {
      const at = [...target.values()].at(-1)![1];
      patches.push([at, at, ", " + additions.join(", ")]);
    }
  }
  for (const [copy, {row, path}] of sceneReferences(data).copies) {
    const original = before.owners.get(path[0] + ":" + row._ES3Ref);
    if (original) mirror(original.row, row, copy, path[0]);
  }
  if (!patches.length) return edited;
  let result = "", pos = 0;
  for (const [start, end, token] of patches.sort((a, b) => a[0] - b[0] || b[1] - a[1])) {
    if (start < pos) continue; // Already included in a replaced parent list.
    result += edited.slice(pos, start) + token;
    pos = end;
  }
  return result + edited.slice(pos);
}

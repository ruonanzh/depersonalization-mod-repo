import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { installedHotfix } from "../.pi/lib/game-hotfix.ts";

type Location = { internalId: string; bundles: string[] };
export type AddressableLocation = { internalId: string; bundle: string; dependencies: string[] };
type Catalog = (key: string, type: string) => Location | undefined;
const nil = 0xffffffff;

// Addressables binary catalog v2 (Steam 27670744 and hotfix #621).
// Offsets point past the byte count. String keys can share a chain of path
// segments. Only index string keys, and expand locations for requested keys.
function catalog(data: Buffer): Catalog {
  const word = (at: number) => data.readUInt32LE(at);
  if (word(0) !== 0x0de38942 || word(4) !== 2) throw new RangeError();
  function end(at: number, stride: number) {
    const length = word(at - 4);
    if (length % stride || at + length > data.length) throw new RangeError();
    return at + length;
  }
  function segment(offset: number) {
    const at = offset & 0x3fffffff;
    return data.toString(offset >>> 31 ? "utf16le" : "latin1", at, end(at, 1));
  }
  function string(offset: number, separator: string) {
    if (offset === nil) return "";
    if (!(offset & 0x40000000)) return segment(offset);
    const parts: string[] = [];
    while (offset !== nil) {
      if (parts.length >= 128) throw new RangeError();
      const at = offset & 0x3fffffff;
      parts.push(segment(word(at)));
      offset = word(at + 4);
    }
    return parts.reverse().join(separator);
  }
  // Decode only names of the requested type. In particular, a Sprite page
  // need not expand the game's 123,000+ audio paths.
  const classes = new Map<number, string>();
  function className(id: number) {
    if (!classes.has(id)) classes.set(id, string(word(id + 4), "."));
    return classes.get(id);
  }
  const byType = new Map<string, Map<string, number>>();
  function index(type: string) {
    const keys = new Map<string, number>();
    for (let i = word(8), stop = end(i, 8); i < stop; i += 8) {
      const key = word(i), value = word(key + 4);
      if (value === nil || className(word(key)) !== "System.String") continue;
      const set = word(i + 4);
      for (let j = set, last = end(j, 4); j < last; j += 4) {
        if (className(word(word(j) + 24)) !== type) continue;
        const name = string(word(value), String.fromCharCode(data.readUInt16LE(value + 4)));
        if (name.includes("/")) keys.set(name, set);
        break;
      }
    }
    byType.set(type, keys);
    return keys;
  }
  return (key, type) => {
    const set = (byType.get(type) ?? index(type)).get(key);
    if (set === undefined) return;
    for (let i = set, stop = end(i, 4); i < stop; i += 4) {
      const location = word(i);
      if (className(word(location + 24)) !== type) continue;
      const deps = word(location + 12);
      if (deps === nil) return;
      const bundles: string[] = [];
      for (let j = deps, last = end(deps, 4); j < last; j += 4) {
        const id = string(word(word(j) + 4), "/").replaceAll("\\", "/");
        bundles.push(id.replace(/^\{UnityEngine\.AddressableAssets\.Addressables\.RuntimePath\}\//, ""));
      }
      if (bundles.length) return { internalId: string(word(location + 4), "/"), bundles };
    }
  };
}

function relativeFile(path: string, suffix: string) {
  return path.endsWith(suffix) && path.split("/").every(part =>
    !!part && part !== "." && part !== ".." && !/[\\:\0]/.test(part));
}

function lazyCatalog(path?: string) {
  let get: Catalog | undefined;
  return (key: string, type: string) => {
    if (!path) return;
    try {
      get ??= catalog(readFileSync(path));
      return get(key, type);
    } catch {
      get = () => undefined;
    }
  };
}

// One lookup per preview batch. No recursive scans or filename-prefix guessing.
// A patched catalog can point to a bundle already shipped under aa/<target>.
export function addressableLookup(assets: string) {
  const aa = join(assets, "aa");
  const patch = installedHotfix(assets, false).hotfix;
  const root = patch?.bundleRoot;
  const active = lazyCatalog(patch?.catalogPath);
  const builtin = lazyCatalog(join(aa, "catalog.bin"));
  return (raw: string, type: string): AddressableLocation | undefined => {
    const key = raw.replaceAll("\\", "/").replace(/^\/+|\/+$/g, "");
    const hit = active(key, type);
    const location = hit ?? builtin(key, type);
    if (!location || !location.bundles.every(id => relativeFile(id, ".bundle"))) return;
    const dependencies = location.bundles.map(id => {
      if (hit && root) {
        const local = join(root, id.split("/").at(-1)!);
        if (statSync(local, { throwIfNoEntry: false })?.isFile()) return local;
      }
      return join(aa, id);
    });
    return { internalId: location.internalId, bundle: dependencies[0], dependencies };
  };
}

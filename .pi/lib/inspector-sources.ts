import { createHash, randomUUID } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { decompileRoot } from "../../vendor/csharp-game-inspector/lib/decompile.ts";
import type { ApiSelection } from "../../vendor/csharp-game-inspector/lib/host.ts";

function files(dir: string, pattern: RegExp) {
  return readdirSync(dir, { withFileTypes: true })
    .filter(f => f.isFile() && pattern.test(f.name)).map(f => f.name).sort();
}

// Separate from the replaceable source dump. A changed file set must not leave
// stale aliases visible to wildcards or dependency resolution.
export function managedAliases(managedDir: string, aotRoots = [join(managedDir, "aot_meta")], codeBuild = 0): string {
  const names = files(managedDir, /\.dll\.bytes$/i);
  if (!names.length) return managedDir;
  const entries = names.map(name => ({ name, source: join(managedDir, name) }));
  const dependencies = new Set<string>();
  for (const dir of aotRoots) {
    if (!existsSync(dir)) continue;
    for (const name of files(dir, /\.dll\.bytes$/i)) {
      if (dependencies.has(name.toLowerCase())) continue;
      dependencies.add(name.toLowerCase());
      entries.push({ name: join("aot_meta", name), source: join(dir, name) });
    }
  }
  // The dump manifest tracks DLL paths and content. Include the resolver inputs
  // in the alias path so dependency changes also invalidate the source dump.
  const paths = entries.map(entry => ({ ...entry, stat: statSync(entry.source, { bigint: true }) }));
  const inputs = paths.map(({ source, stat: s }) => [resolve(source), s.ino, s.size, s.mtimeNs, s.ctimeNs].join("|"));
  const key = createHash("sha256").update(JSON.stringify([codeBuild, inputs])).digest("hex");
  const root = join(decompileRoot(), ".dp-assemblies", key);
  mkdirSync(join(root, "aot_meta"), { recursive: true });
  for (const { name, source, stat } of paths) {
    const alias = join(root, name.replace(/\.bytes$/i, ""));
    const cached = statSync(alias, { bigint: true, throwIfNoEntry: false });
    if (cached?.size === stat.size && cached.mtimeMs === stat.mtimeMs) continue;
    const temp = alias + "." + randomUUID();
    try {
      copyFileSync(source, temp);
      utimesSync(temp, Number(stat.atimeNs) / 1e9, Number(stat.mtimeNs) / 1e9);
      renameSync(temp, alias);
    } finally {
      rmSync(temp, { force: true });
    }
  }
  return root;
}

interface View { root: string; managedDir: string; hotfix: boolean }

// Preserve the legacy bare-star scope. Explicit DLL names and narrower globs
// may still request framework assemblies on Mono.
const framework = /^(UnityEngine|Unity\.|UnityEditor|System|mscorlib|netstandard|Microsoft\.|Mono\.|nunit|JetBrains|Bee\.|PlayerConnection|Newtonsoft|com\.unity)/i;

export function selectAssemblies(view: View, query: { dll?: string; targetDll?: string }, role: "scan" | "definition"): ApiSelection {
  const { root, managedDir, hotfix } = view;
  const selector = (role === "definition" ? query.targetDll : undefined) ?? query.dll ?? (hotfix ? "*" : "Assembly-CSharp");
  const available = files(root, /\.dll$/i);
  const names = new Set<string>();
  const notes: string[] = [];
  for (const raw of selector.split(",")) {
    const part = raw.trim();
    if (!part || /[\0\r\n]/.test(part)) throw new Error("INVALID_ARGS: Invalid assembly name.");
    const absolute = isAbsolute(part);
    const stem = (absolute ? basename(part) : part).replace(/\.dll(?:\.bytes)?$/i, "");
    const pattern = stem.replace(/[.+^$()|[\]{}\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".");
    const matcher = new RegExp("^" + pattern + "\\.dll$", "i");
    const hits = absolute && resolve(dirname(part)) !== resolve(managedDir) ? [] :
      available.filter(name => matcher.test(name) && (part !== "*" ||
        (!framework.test(name) && !(hotfix && /^Project\.ModPatcher\.Runtime\.dll$/i.test(name)))));
    for (const hit of hits) names.add(hit);
    if (!hits.length) notes.push("Missing assembly: " + part);
  }
  return {
    sources: [...names].map(file => ({
      root, dllPath: join(root, file), label: "game", version: null, assembly: file.slice(0, -4),
    })),
    notes, requested: names.size + notes.length,
    resolverDirectories: hotfix ? [join(root, "aot_meta")] : [],
    next: ["NEXT: Verify the DLL name and the installed game build."],
  };
}

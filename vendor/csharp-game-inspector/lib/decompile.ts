/**
 * The decompiled dump for a Mono game: where it lives, whether it is current,
 * how to rebuild it, and how to read it.
 *
 * The dumper is the vendored `tools/api-probe` (ICSharpCode.Decompiler). It reads
 * the game's DLLs and writes one file per top-level type, so a question like
 * "who calls this" becomes a single grep instead of one type query per call.
 *
 * The dump is a cache: the evidence is `MANIFEST.json` (the sha256 of every DLL
 * it was built from, plus the tool that read them). It lives outside every
 * repository, under the product data root, in a folder named after this one.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join, relative, resolve, sep } from "node:path";
import { createHash } from "node:crypto";
import os from "node:os";
import { probeDll } from "./probe.ts";
import type { DumpHost } from "./host.ts";
import { maskLiterals, resolveDumpTypes } from "./type-resolution.ts";

// ── configuration ───────────────────────────────────────────────────────────

export interface DumpConfig {
  /**
   * What to dump: assembly names, globs, or keys of `paths`.
   * Names and globs without an explicit extension select DLLs.
   * An entry that matches nothing is reported, not silently dropped.
   */
  assemblies: string[];
  /** Assemblies that do not live in the game's Managed folder, keyed by name. */
  paths?: Record<string, string>;
  /** Nested types are already inside the enclosing type's file. */
  skipNestedTypes?: boolean;
  /** Compiler-generated `<>` types hold inlined lambdas. */
  skipCompilerGenerated?: boolean;
  /** Refuse a dump larger than this. */
  budgetBytes?: number;
}

export interface DecompileConfig {
  version: number;
  runtime: "mono";
  dump: DumpConfig;
}

export const configPath = (cwd: string): string => join(cwd, ".pi/lib/decompile.json");

export function loadConfig(cwd: string): DecompileConfig {
  const file = configPath(cwd);
  if (!existsSync(file)) {
    throw new Error(`DECOMPILE_CONFIG_MISSING: ${file} does not exist. This repository has no statement of what to dump.`);
  }
  const raw = JSON.parse(readFileSync(file, "utf8")) as DecompileConfig;
  if (raw?.runtime !== "mono") {
    throw new Error(`DECOMPILE_CONFIG_INVALID: runtime "${String(raw?.runtime)}" is not what this repository dumps.`);
  }
  if (!Array.isArray(raw?.dump?.assemblies) || raw.dump.assemblies.length === 0) {
    throw new Error("DECOMPILE_CONFIG_INVALID: .pi/lib/decompile.json needs a non-empty dump.assemblies array.");
  }
  return raw;
}

/** The parts of the config that decide the dump's shape (not its budget). */
export function configSignature(cfg: DecompileConfig): string {
  const paths = Object.entries(cfg.dump.paths ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify({
    assemblies: [...cfg.dump.assemblies].sort(),
    paths,
    skipNestedTypes: cfg.dump.skipNestedTypes !== false,
    skipCompilerGenerated: cfg.dump.skipCompilerGenerated !== false,
  });
}

// ── paths ───────────────────────────────────────────────────────────────────

export function decompileRoot(): string {
  if (process.env.DECOMPILED_ROOT) return process.env.DECOMPILED_ROOT;
  const data = process.env.PI_DESKTOP_DATA_DIR || join(os.homedir(), ".gamer-agent-pi");
  return join(data, "decompiled");
}

const repoName = (cwd: string): string => cwd.split(sep).filter(Boolean).pop() ?? "repo";

export const dumpDir = (cwd: string): string => join(decompileRoot(), repoName(cwd));

export const treeDir = (cwd: string): string => join(dumpDir(cwd), "cs");

// ── hashing and small fs helpers ────────────────────────────────────────────

const hashCache = new Map<string, { key: string; value: string }>();

export function sha256File(path: string): string {
  const st = statSync(path);
  const key = `${st.ino}:${st.size}:${st.mtimeMs}:${st.ctimeMs}`;
  const hit = hashCache.get(path);
  if (hit && hit.key === key) return hit.value;
  const value = createHash("sha256").update(readFileSync(path)).digest("hex");
  hashCache.set(path, { key, value });
  return value;
}

const dirBytes = (dir: string): number => {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) total += dirBytes(p);
    else if (entry.isFile()) total += statSync(p).size;
  }
  return total;
};

const countFiles = (dir: string, ext: string): number => {
  let n = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) n += countFiles(p, ext);
    else if (entry.name.endsWith(ext)) n += 1;
  }
  return n;
};

export const folderBytes = (dir: string): number => (existsSync(dir) ? dirBytes(dir) : 0);

// ── the probe and the game's DLLs ───────────────────────────────────────────

export interface Probe {
  dotnetPath: string;
  projectDir: string;
  dll: string;
}

export interface ResolvedAssembly {
  /** The name we asked for (may be a glob or a paths key). */
  request: string;
  /** The assembly name written to the dump (DLL stem). */
  name: string;
  dllPath: string;
}

/** Expand the config's assembly list against the game's Managed folder. */
export function resolveAssemblies(cwd: string, cfg: DecompileConfig, managedDir: string, expandHome: DumpHost["expandHome"]): { resolved: ResolvedAssembly[]; missing: string[] } {
  const resolved: ResolvedAssembly[] = [];
  const missing: string[] = [];
  const seen = new Set<string>();
  const push = (request: string, dllPath: string) => {
    // Keep DLL cache paths stable and separate executables with the same stem.
    const name = basename(dllPath).replace(/\.dll$/i, "");
    if (seen.has(name.toLowerCase())) return;
    seen.add(name.toLowerCase());
    resolved.push({ request, name, dllPath });
  };
  const entries = (() => {
    try {
      return readdirSync(managedDir).filter(n => /\.(dll|exe)$/i.test(n)).sort();
    } catch {
      return [];
    }
  })();

  for (const request of cfg.dump.assemblies) {
    const explicit = cfg.dump.paths?.[request];
    if (explicit) {
      const p = resolve(cwd, expandHome(explicit));
      if (existsSync(p)) push(request, p);
      else missing.push(`${request} (expected ${p})`);
      continue;
    }
    const selector = /\.(dll|exe)$/i.test(request) ? request : `${request}.dll`;
    if (selector.includes("*")) {
      const rx = new RegExp(`^${selector.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*")}$`, "i");
      const hits = entries.filter((n) => rx.test(n));
      if (hits.length === 0) missing.push(request);
      for (const hit of hits) push(request, join(managedDir, hit));
      continue;
    }
    const p = join(managedDir, selector);
    if (existsSync(p)) push(request, p);
    else missing.push(request);
  }
  return { resolved, missing };
}

// ── manifest and freshness ──────────────────────────────────────────────────

export interface AssemblyRecord {
  name: string;
  request: string;
  dllPath: string;
  sha256: string;
  files: number;
  bytes: number;
  skipped: number;
  failed: number;
}

export interface Manifest {
  game?: { name?: string; engine?: string; state?: string };
  build?: { label?: string; createdAt?: string };
  tools?: Record<string, { path: string; sha256: string; version: string }>;
  config?: { signature?: string; assemblies?: string[]; extra?: string[] };
  assemblies?: AssemblyRecord[];
  partial?: { missing: string[]; inputs: string; extra: string[] };
  contents?: { typeFiles?: number; totalBytes?: number };
}

export const manifestPath = (dir: string): string => join(dir, "MANIFEST.json");

export function readManifest(dir: string): Manifest | null {
  try {
    return JSON.parse(readFileSync(manifestPath(dir), "utf8")) as Manifest;
  } catch {
    return null;
  }
}

export type FreshState = "missing" | "stale" | "fresh";

export interface Freshness {
  state: FreshState;
  dir: string;
  reasons: string[];
  manifest: Manifest | null;
}

export function dumpExtras(manifest: Manifest | null): string[] {
  return manifest?.config?.extra ?? manifest?.partial?.extra ?? [];
}

// Include unreadable assemblies so replacing a damaged DLL invalidates the partial dump.
function inputSignature(resolved: (ResolvedAssembly | AssemblyRecord)[], missing: string[]): string {
  const files = resolved.map(a => [a.dllPath, "sha256" in a ? a.sha256 : sha256File(a.dllPath)]);
  files.sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify({ files, missing: [...missing].sort() });
}

function withExtras(cfg: DecompileConfig, extra: string[]): DecompileConfig {
  return { ...cfg, dump: { ...cfg.dump, assemblies: [...cfg.dump.assemblies, ...extra] } };
}

export function checkFreshness(cwd: string, cfg: DecompileConfig, managedDir: string | null, expandHome: DumpHost["expandHome"]): Freshness {
  const dir = dumpDir(cwd);
  const manifest = readManifest(dir);
  if (!manifest) {
    return { state: "missing", dir, reasons: ["no MANIFEST.json in the dump folder"], manifest: null };
  }
  const records = manifest.assemblies ?? [];
  let changed = manifest.config?.signature !== configSignature(cfg) || !records.length || !existsSync(treeDir(cwd));
  // Without a game directory we can still read the last local snapshot.
  if (!changed && managedDir) {
    const extra = dumpExtras(manifest);
    const current = resolveAssemblies(cwd, withExtras(cfg, extra), managedDir, expandHome);
    const recorded = manifest.partial?.inputs ?? inputSignature(records, []);
    const dumper = manifest.tools?.dumper;
    const probe = probeDll(cwd);
    // Standalone hosts may use their own probe location.
    const path = !existsSync(probe) && dumper?.path ? resolve(cwd, dumper.path) : probe;
    changed = inputSignature(current.resolved, current.missing) !== recorded ||
      (existsSync(path) && sha256File(path) !== dumper?.sha256);
  }
  return { state: changed ? "stale" : "fresh", dir, reasons: changed ? ["dump inputs changed"] : [], manifest };
}

// ── building the dump ───────────────────────────────────────────────────────

export interface BuildResult {
  dir: string;
  seconds: number;
  manifest: Manifest;
  missing: string[];
}

const today = (): string => new Date().toISOString().slice(0, 10);

/** A budget of 1000 bytes is 0 MB; say KB below one megabyte. */
const size = (bytes: number): string =>
  bytes >= 1048576 ? `${Math.round(bytes / 1048576)} MB` : `${Math.round(bytes / 1024)} KB`;

interface DumpSummary {
  assembly: string;
  files: number;
  bytes: number;
  skipped: number;
  failed: number;
  sha256: string;
}

function parseSummaries(stdout: string): DumpSummary[] {
  const out: DumpSummary[] = [];
  for (const line of stdout.split("\n")) {
    if (!line.startsWith("# summary ")) continue;
    for (const part of line.slice("# summary ".length).trim().split(/\s+(?=\{)/)) {
      try {
        out.push(JSON.parse(part) as DumpSummary);
      } catch {
        // a truncated line is not fatal: the counts are also in the manifest we write
      }
    }
  }
  return out;
}

/**
 * Rebuild into a temporary folder and swap it in. A failure leaves the previous
 * dump untouched: the agent may be reading it.
 */
export async function buildDump(
  host: DumpHost,
  cwd: string,
  cfg: DecompileConfig,
  extraAssemblies: string[] = [],
  onProgress: (message: string) => void = () => undefined,
): Promise<BuildResult> {
  const started = Date.now();
  const { gameDir, managedDir } = host.requireManagedDir(cwd);
  const probe = await host.ensureProbe(cwd, onProgress);

  const requested: ResolvedAssembly[] = [];
  const missing: string[] = [];
  const selection = withExtras(cfg, extraAssemblies);
  const { resolved, missing: absent } = resolveAssemblies(cwd, selection, managedDir, host.expandHome);
  const inputs = inputSignature(resolved, absent);
  requested.push(...resolved);
  missing.push(...absent);
  if (requested.length === 0) {
    throw new Error(`NO_ASSEMBLIES_FOUND: none of [${selection.dump.assemblies.join(", ")}] exist under ${managedDir}.\nNEXT: Restore the configured assemblies, then rerun inspect_game_code action=dump.`);
  }

  const dir = dumpDir(cwd);
  const parent = join(dir, "..");
  mkdirSync(parent, { recursive: true });
  const tmp = join(parent, `.tmp-${repoName(cwd)}-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });

  try {
    const budget = cfg.dump.budgetBytes ?? 0;
    onProgress(`Dumping ${requested.length} assembly(ies) with the probe`);
    const args = [
      probe.dll,
      "--managed",
      managedDir,
      "--dll",
      requested.map((r) => r.dllPath).join(","),
      "--action",
      "dump",
      "--out",
      join(tmp, "cs"),
    ];
    if (budget > 0) args.push("--budget", String(budget));
    const run = await host.runAsync(probe.dotnetPath, args, { timeoutMs: 900_000 }).catch(
      (error: { stderr?: string; stdout?: string; message?: string }) => {
        const detail = [error.stderr, error.stdout].filter((s) => s && s.trim()).join("\n").trim();
        const over = detail.match(/dump is already (\d+) bytes and --budget is (\d+)/);
        if (over) {
          throw new Error(
            `DUMP_OVER_BUDGET: the dump reached ${size(Number(over[1]))} and .pi/lib/decompile.json allows ${size(Number(over[2]))}. The previous dump is untouched.\nNEXT: raise dump.budgetBytes, or narrow dump.assemblies.`,
          );
        }
        throw new Error(`PROBE_DUMP_FAILED: ${(detail || error.message || "no output").slice(0, 600)}`);
      },
    );
    const summaries = parseSummaries(run.stdout);
    const firstFailure = run.stdout.split("\n").find(line => line.startsWith("# FAIL "));
    const tree = join(tmp, "cs");
    if (!existsSync(tree)) {
      throw new Error(`PROBE_DUMP_FAILED: ${firstFailure || run.stderr.slice(-400) || tree + " was not produced."}`);
    }

    const records: AssemblyRecord[] = requested.filter(r => {
      if (summaries.some(s => s.assembly.toLowerCase() === r.name.toLowerCase())) return true;
      const failure = run.stderr.split("\n").find(line => line.startsWith("api-probe: cannot read " + r.dllPath + ":"));
      if (!failure) throw new Error("PROBE_DUMP_FAILED: Missing summary for " + r.name);
      // Only discard files from the failed assembly in this temporary build.
      const incomplete = join(tree, r.name);
      if (resolve(incomplete, "..") === resolve(tree)) rmSync(incomplete, { recursive: true, force: true });
      missing.push(failure);
      return false;
    }).map((r) => {
      const s = summaries.find(x => x.assembly.toLowerCase() === r.name.toLowerCase())!;
      return {
        name: r.name,
        request: r.request,
        dllPath: r.dllPath,
        sha256: sha256File(r.dllPath),
        files: s?.files ?? 0,
        bytes: s?.bytes ?? 0,
        skipped: s?.skipped ?? 0,
        failed: s?.failed ?? 0,
      };
    });

    const typeFiles = countFiles(tree, ".cs");
    const failedTypes = records.some(a => a.failed > 0);
    if (!records.length || (!typeFiles && failedTypes)) {
      throw new Error(`PROBE_DUMP_FAILED: ${firstFailure || run.stderr.slice(-400) || "No types were decompiled."}`);
    }
    const bytes = dirBytes(tmp);
    if (budget > 0 && bytes > budget) {
      throw new Error(
        `DUMP_OVER_BUDGET: this dump is ${size(bytes)} and the config allows ${size(budget)}. The previous dump is untouched.\nNEXT: raise dump.budgetBytes, or narrow dump.assemblies.`,
      );
    }
    mkdirSync(join(tmp, "logs"), { recursive: true });
    writeFileSync(join(tmp, "logs/api-probe.log"), `${run.stdout}\n${run.stderr}`);

    const manifest: Manifest = {
      game: { name: host.gameName(cwd), state: gameDir },
      build: {
        label: (() => {
          const previous = readManifest(dir);
          const same =
            previous?.assemblies?.length === records.length &&
            records.every((r) => previous?.assemblies?.some((p) => p.name === r.name && p.sha256 === r.sha256));
          return same ? (previous?.build?.label ?? today()) : today();
        })(),
        createdAt: new Date().toISOString(),
      },
      tools: {
        dumper: {
          path: relative(cwd, probe.dll),
          sha256: sha256File(probe.dll),
          version: (/^# tool (.+)$/m.exec(run.stdout) ?? [])[1] ?? "",
        },
      },
      config: { signature: configSignature(cfg), assemblies: [...cfg.dump.assemblies], extra: extraAssemblies },
      assemblies: records,
      partial: missing.length || failedTypes ? { missing, inputs, extra: extraAssemblies } : undefined,
      contents: { typeFiles, totalBytes: bytes },
    };
    writeFileSync(manifestPath(tmp), `${JSON.stringify(manifest, null, 2)}\n`);

    const old = join(parent, `.old-${repoName(cwd)}-${process.pid}`);
    rmSync(old, { recursive: true, force: true });
    if (existsSync(dir)) renameSync(dir, old);
    try {
      renameSync(tmp, dir);
    } catch (error) {
      if (existsSync(old)) renameSync(old, dir);
      throw error;
    }
    rmSync(old, { recursive: true, force: true });

    return { dir, seconds: (Date.now() - started) / 1000, manifest, missing };
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

// ── reading the dump ────────────────────────────────────────────────────────

export function truncate(text: string, maxLines = 200, maxBytes = 48 * 1024): string {
  let out = text;
  const lines = out.split("\n");
  if (lines.length > maxLines) out = `${lines.slice(0, maxLines).join("\n")}\n... (${lines.length - maxLines} more lines truncated)`;
  if (Buffer.byteLength(out) > maxBytes) {
    const notice = `\n... (output truncated at ${maxBytes} bytes)`;
    const available = maxBytes - Buffer.byteLength(notice);
    if (available <= 0) return notice.slice(0, maxBytes);
    const bytes = Buffer.from(out);
    let end = available;
    while ((bytes[end] & 0xc0) === 0x80) end--;
    out = bytes.toString("utf8", 0, end) + notice;
  }
  return out;
}

/** Keep complete lines together. Only a line larger than a page needs clipping. */
export function codeLinesPage(source: string, offset: number, limit: number, maxBytes = 48 * 1024) {
  const lines = source.split(/\r?\n/);
  if (lines.at(-1) === "") lines.pop();
  const rows: string[] = [];
  let bytes = 0;
  for (const line of lines.slice(offset, offset + limit)) {
    const size = Buffer.byteLength(line) + (rows.length ? 1 : 0);
    if (bytes + size > maxBytes) {
      if (!rows.length) rows.push(truncate(line, 1, maxBytes));
      break;
    }
    rows.push(line);
    bytes += size;
  }
  const end = offset + rows.length;
  return { text: rows.join("\n"), returned: rows.length, next: end < lines.length ? end : null };
}

/** Every `.cs` file under the dump, as paths relative to it. */
export function listTree(dir: string, depth = 0, prefix = ""): string[] {
  if (depth > 12 || !existsSync(dir)) return [];
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) out.push(...listTree(join(dir, entry.name), depth + 1, rel));
    else if (entry.name.endsWith(".cs")) out.push(rel);
  }
  return out;
}

export interface TreeHit {
  file: string;
  line: number;
  text: string;
  nearby?: { first: number; lines: string[] };
}

/** Search the tree for a name: file paths first, then lines. */
export function searchTree(dir: string, query: string, limit = 50, context = 0, offset = 0): TreeHit[] {
  const needle = query.toLowerCase();
  const hits: TreeHit[] = [];
  const files = listTree(dir);
  for (const rel of files) {
    if (rel.toLowerCase().includes(needle)) {
      if (offset > 0) {
        offset--;
        continue;
      }
      hits.push({ file: rel, line: 0, text: "" });
      if (hits.length >= limit) return hits;
    }
  }
  for (const rel of files) {
    const lines = readFileSync(join(dir, rel), "utf8").split(/\r?\n/);
    if (lines.at(-1) === "") lines.pop();
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].toLowerCase().includes(needle)) continue;
      if (offset > 0) {
        offset--;
        continue;
      }
      const hit: TreeHit = { file: rel, line: i + 1, text: lines[i] };
      if (context > 0) {
        const start = Math.max(0, i - context);
        hit.nearby = { first: start + 1, lines: lines.slice(start, i + context + 1) };
      }
      hits.push(hit);
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}

/** Group by file after capping hits. A matching line takes precedence over nearby context. */
export function formatSearchHits(dir: string, hits: TreeHit[]): string {
  const files = new Map<string, Map<number, string>>();
  for (const hit of hits) {
    let rows = files.get(hit.file);
    if (!rows) {
      rows = new Map();
      files.set(hit.file, rows);
    }
    if (!hit.line) continue;
    if (hit.nearby) {
      const { first, lines } = hit.nearby;
      for (let i = 0; i < lines.length; i++) {
        const n = first + i;
        if (!rows.has(n)) rows.set(n, `${n}- ${lines[i]}`);
      }
    }
    rows.set(hit.line, `${hit.line}: ${hit.text}`);
  }
  const output: string[] = [];
  for (const [file, rows] of files) {
    output.push("Path: " + resolve(dir, file), ...rows.values());
  }
  return output.join("\n");
}

/**
 * Ask a search for one hit more than you show. A list that ended and a list that
 * was cut then differ, and the header can say which one it is.
 */
export function takeCapped<T>(hits: T[], limit: number): { hits: T[]; capped: boolean } {
  return { hits: hits.slice(0, limit), capped: hits.length > limit };
}

export type SourceSearchRow = {
  path: string;
  line: number;
  text: string;
};

function searchContext(dir: string, hits: TreeHit[]) {
  const files = new Map<string, Map<number, string>>();
  for (const hit of hits) {
    const nearby = hit.nearby;
    if (!nearby) continue;
    let lines = files.get(hit.file);
    if (!lines) {
      lines = new Map();
      files.set(hit.file, lines);
    }
    nearby.lines.forEach((text, i) => lines.set(nearby.first + i, text));
  }
  for (const hit of hits) files.get(hit.file)?.delete(hit.line);

  const ranges: { path: string; first: number; lines: string[] }[] = [];
  for (const [file, lines] of files) {
    const path = resolve(dir, file);
    for (const [number, text] of [...lines].sort(([a], [b]) => a - b)) {
      const last = ranges.at(-1);
      if (last?.path === path && last.first + last.lines.length === number) last.lines.push(text);
      else ranges.push({ path, first: number, lines: [text] });
    }
  }
  return ranges;
}

/** Fit whole matches after overlapping context has been merged. */
export function searchPage(dir: string, target: string, offset: number, limit: number, context = 0, maxBytes = 48 * 1024) {
  // Even the shortest numbered match needs "1: " and a matching character.
  const hits = searchTree(dir, target, Math.min(limit, Math.floor(maxBytes / 4)) + 1, context, offset);
  let high = Math.min(limit, hits.length);
  let returned = 0;
  let text = "";
  while (returned < high) {
    const count = Math.ceil((returned + high) / 2);
    const candidate = formatSearchHits(dir, hits.slice(0, count));
    if (Buffer.byteLength(candidate) > maxBytes) {
      high = count - 1;
    } else {
      returned = count;
      text = candidate;
    }
  }
  const rows: SourceSearchRow[] = hits.slice(0, returned).map(hit => ({
    path: resolve(dir, hit.file),
    line: hit.line,
    text: hit.text,
  }));
  const nearby = context ? searchContext(dir, hits.slice(0, returned)) : [];
  // One large context window may not fit. Keep the actual match visible.
  if (!returned && hits.length) {
    const hit = hits[0];
    text = truncate(formatSearchHits(dir, [{ ...hit, nearby: undefined }]), Infinity, maxBytes);
    const path = resolve(dir, hit.file);
    const prefixBytes = Buffer.byteLength(`Path: ${path}\n${hit.line}: `);
    rows.push({ path, line: hit.line, text: truncate(hit.text, Infinity, Math.max(0, maxBytes - prefixBytes)) });
    returned = 1;
  }
  const files = new Set(hits.slice(0, returned).map(hit => hit.file)).size;
  return { text, rows, nearby, returned, files, next: returned < hits.length ? offset + returned : null };
}

export function searchHeader(target: string, matches: number, files: number): string {
  return `# search "${target}": ${matches} match(es) in ${files} file(s)`;
}

/** First line of one member's bodies. */
export function bodyHeader(
  rel: string,
  member: string | undefined,
  blocks: number,
): string {
  return `# ${rel}${member ? ` :: ${member}` : ""}: ${blocks} block(s)`;
}

/** Heading of the member list a failed body lookup returns. */
export function memberListHeader(members: number, capped: boolean, limit = 60): string {
  const cut = capped ? ` - capped at ${limit} members; search for the member instead` : "";
  return `# members in this file: ${members} listed${cut}`;
}

/** Only a unique declaration identifies a file. */
export function findTypeFile(dir: string, typeName: string): string | null {
  const types = resolveDumpTypes(dir, typeName, () => listTree(dir));
  return types.length === 1 ? types[0].file : null;
}

/** Declaration-shaped lines: what a reader can ask for by name. */
export function listMembers(source: string, limit = 60): string[] {
  const out: string[] = [];
  for (const line of source.split("\n")) {
    const t = line.trim();
    if (!/^(public|private|protected|internal|static|sealed|abstract|override|virtual|async|readonly|event|partial)\b/.test(t)) continue;
    if (!/[(=>]/.test(t)) continue;
    if (/\b(class|struct|interface|enum|delegate)\b/.test(t)) continue;
    out.push(`  ${t}`);
    if (out.length >= limit) break;
  }
  return out;
}

export interface MethodBlock {
  signature: string;
  text: string;
}

const DECL_START = /^(public|private|protected|internal|static|sealed|abstract|override|virtual|async|readonly|event|partial|extern|unsafe|new|const)\b/;

/**
 * Cut one member out of a decompiled file: the declaration through its matching
 * brace. Only declarations are matched, never call sites, so asking for a method
 * name does not return the places that call it. Overloads all come back.
 */
export function extractMethod(source: string, member: string, limit = Infinity): MethodBlock[] {
  const lines = source.split("\n");
  const masked = maskLiterals(source).split("\n");
  const needle = member.toLowerCase();
  // A plain identifier must match as a word, so "Capacity" does not match
  // "CapacityHash". Anything with spaces or punctuation stays a substring test.
  const matcher = /^[a-z0-9_.<>$]+$/.test(needle)
    ? new RegExp(`\\b${needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`)
    : null;
  const matches = (text: string): boolean => (matcher ? matcher.test(text.toLowerCase()) : text.toLowerCase().includes(needle));
  const blocks: MethodBlock[] = [];
  for (let i = 0; i < lines.length && blocks.length < limit; i++) {
    if (!DECL_START.test(masked[i].trim())) continue;
    // A signature may wrap; look a few lines ahead for the name before giving up.
    let head = "";
    let last = i;
    for (; last < Math.min(i + 5, lines.length); last++) {
      head += `${masked[last]} `;
      if (/[{(;]|=>/.test(masked[last])) break;
    }
    // Only the part before the body counts: a name that appears after `=>`, `=`
    // or `(` is a reference (a property that returns PortraitPath is not
    // PortraitPath). String literals are stripped for the same reason.
    const declarator = head.split(/=>|[({;=]/)[0].replace(/"(?:[^"\\]|\\.)*"/g, '""');
    if (!matches(declarator)) {
      i = last;
      continue;
    }
    const body: string[] = [];
    let depth = 0;
    let opened = false;
    for (let k = i; k < lines.length; k++) {
      body.push(lines[k]);
      for (const ch of masked[k]) {
        if (ch === "{") {
          depth += 1;
          opened = true;
        } else if (ch === "}") {
          depth -= 1;
        }
      }
      if (opened && depth === 0) break;
      if (!opened && (masked[k].trimEnd().endsWith(";") || masked[k].includes("=>"))) break;
    }
    blocks.push({ signature: lines[i].trim(), text: body.join("\n") });
    i += body.length - 1;
  }
  return blocks;
}

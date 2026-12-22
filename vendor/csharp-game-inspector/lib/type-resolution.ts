import { existsSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

export interface DumpType {
  file: string;
  assembly: string;
  full: string;
  local: string;
  start: number;
  open: number;
  end: number;
  children: DumpType[];
}

// The dump contains one outer type per file. Keep offsets into the original
// text so page boundaries, comments and indentation survive selection.
const declaration = /^([ \t]*)(?:(?:public|internal|private|protected|abstract|sealed|static|unsafe|readonly|partial|ref|new|file)\s+)*(?:class|struct|interface|enum|record(?:\s+(?:class|struct))?)\s+@?([\p{L}_][\p{L}\p{N}_]*)(?:<([^>{}\n]+)>)?/gmu;

export function maskLiterals(source: string): string {
  return source.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\/|"{3,}[\s\S]*?"{3,}|@"(?:[^"]|"")*"|"(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*'/g,
    value => value.replace(/[^\n]/g, " "));
}

function declarations(file: string, source: string): DumpType[] {
  const assembly = file.split("/")[0];
  const masked = maskLiterals(source);
  const space = masked.match(/^\s*namespace\s+([\w.\p{L}]+)/mu)?.[1];
  const result: DumpType[] = [];
  const parents: DumpType[] = [];
  const braces = /[{}]/g;
  const ends = new Map<number, number>();
  const stack: number[] = [];
  for (const token of masked.matchAll(braces)) {
    if (token[0] === "{") stack.push(token.index);
    else {
      const open = stack.pop();
      if (open !== undefined) ends.set(open, token.index + 1);
    }
  }
  for (const match of masked.matchAll(declaration)) {
    while (parents.length && parents.at(-1)!.end <= match.index) parents.pop();
    const parent = parents.at(-1);
    const open = masked.indexOf("{", match.index + match[0].length);
    const end = ends.get(open);
    if (!end || masked.slice(match.index, open).includes(";")) continue;
    const name = match[2] + (match[3] ? "`" + match[3].split(",").length : "");
    const local = parent ? parent.local + "+" + name : name;
    const full = space ? space + "." + local : local;
    const entry = { file, assembly, full, local, start: match.index, open, end, children: [] };
    parent?.children.push(entry);
    parents.push(entry);
    result.push(entry);
  }
  return result;
}

// A successful dump swaps the whole tree. Reuse only its declaration index.
const indexes = new Map<string, { stamp: string; types: DumpType[] }>();
function index(dir: string, files: () => string[]): DumpType[] {
  const manifest = join(dir, "..", "MANIFEST.json");
  const stat = existsSync(manifest) ? statSync(manifest) : null;
  const stamp = stat && [stat.ino, stat.mtimeMs, stat.size, statSync(dir).ino].join(":");
  const cached = indexes.get(dir);
  if (stamp && cached?.stamp === stamp) return cached.types;
  const types = files().flatMap(file => declarations(file, readFileSync(join(dir, file), "utf8")));
  if (stamp) indexes.set(dir, { stamp, types });
  return types;
}

function normalize(name: string): string {
  let key = "", depth = 0, arity = 0, argument = false;
  for (const ch of name) {
    if (ch === "<") {
      if (depth++ === 0) { arity = 1; argument = false; }
    } else if (ch === ">") {
      if (--depth < 0 || !argument) return name;
      if (!depth) key += "`" + arity;
    } else if (!depth) key += ch;
    else if (depth === 1 && ch === ",") {
      if (!argument) return name;
      arity++;
      argument = false;
    } else if (ch.trim()) argument = true;
  }
  return depth ? name : key;
}

export function resolveDumpTypes(dir: string, target: string, files: () => string[]): DumpType[] {
  const types = index(dir, files);
  const [assembly, ...path] = target.trim().split("/");
  const key = normalize(path.length ? path.join(".") : assembly);
  const matches = (name: string) => {
    if (!key.includes("`")) name = name.replace(/`\d+/g, "");
    return (key.includes("+") ? name : name.replaceAll("+", ".")) === key;
  };
  const selected = path.length ? types.filter(t => t.assembly === assembly) : types;
  const exact = selected.filter(t => matches(t.full));
  if (exact.length || path.length) return exact;
  const local = selected.filter(t => t.local.includes("+") && matches(t.local));
  if (local.length) return local;
  return selected.filter(t => matches(t.local.split("+").at(-1)!));
}

export function typeSource(source: string, type: DumpType, membersOnly: boolean): string {
  if (!membersOnly && !type.local.includes("+")) return source;
  if (!membersOnly) return source.slice(type.start, type.end);
  const parts = [];
  let start = type.open + 1;
  for (const child of type.children) {
    parts.push(source.slice(start, child.start));
    start = child.end;
  }
  parts.push(source.slice(start, type.end - 1));
  return parts.join("");
}

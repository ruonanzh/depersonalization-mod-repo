import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { es3Sources, type DataSource } from "./es3-sources.ts";
import { searchText } from "./data-search.ts";
import { tableNames, tableRecordPaths, recordPath } from "./native-data";
import { configSourceLine } from "./game-config-files.ts";
import { boundedText, MAX_BYTES, MAX_LINES } from "./tool-output";

type Search = Parameters<typeof searchText>[1] & {
  source?: DataSource; file?: string; directory?: string;
  table?: string; id?: string; limit?: number; context?: number;
};

function excerpt(line: string, column = 0) {
  const width = 480;
  if (line.length <= width) return line;
  let start = Math.max(0, Math.min(column - 120, line.length - width));
  let end = start + width;
  if (/[\uDC00-\uDFFF]/.test(line[start])) start--;
  if (/[\uD800-\uDBFF]/.test(line[end - 1])) end++;
  return (start ? "..." : "") + line.slice(start, end) + (end < line.length ? "..." : "");
}

export async function searchGameData(assets: string | undefined, params: Search, signal?: AbortSignal, modParent?: string) {
  const { source, file, directory, table, id, query, field, value, offset = 0, limit = 20, context = 2 } = params;
  let skip = offset;
  const unreadable: string[] = [];
  let shown = 0, files = 0, checked = 0, more = false, shortened = false;
  function response(text: string, ok: boolean, reason?: string) {
    return {
      content: [{ type: "text" as const, text }],
      details: { ok, reason, action: "search", shown, files, more, next_offset: more ? offset + shown : undefined, unreadable },
    };
  }

  const scope = source ? [source, file ?? directory].filter(Boolean).join(" ")
    : table ? "table=" + table + (id ? ", id=" + id : "") : "all original game tables";
  const header = ["Scope: " + scope, query !== undefined ? "Query: " + query : "Field: " + field];
  const config = assets && (!source || source === "game" || source === "hotfix") ? configSourceLine(assets) : "";
  if (config) header.push(config);
  if (value !== undefined) header.push("Value: " + JSON.stringify(value));
  const rows: string[] = [];
  // Reserve space for status, notes and diagnostics. Only count complete excerpts.
  let remaining = MAX_BYTES - 1024 - Buffer.byteLength(header.join("\n"));

  async function scanFile(path: string, read: () => Promise<string>, info: string[]) {
    signal?.throwIfAborted();
    let text: string;
    try {
      text = await read();
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof RangeError) throw error;
      unreadable.push(path);
      return;
    }
    const { lines, hits, complete, skipped } = searchText(text, {
      ...params, offset: skip, locateOwner: file !== undefined,
    }, limit - shown + 1);
    if (!complete) {
      unreadable.push(path);
      return;
    }
    skip -= skipped;
    checked++;
    const columns = new Map(hits.map(hit => [hit.line, hit.column]));
    const owners = new Set<string>();
    let last = 0;
    for (const hit of hits) {
      if (shown === limit) {
        more = true;
        return;
      }
      const block = last ? [] : ["", ...info];
      const first = Math.max(last + 1, hit.line - context);
      let end = Math.min(lines.length, hit.line + context);
      if (last && first > last + 1) block.push("");
      const contextStart = block.length;
      // Previously inserted paths are all before this hit. The trailing
      // context after its source line still consists only of source rows.
      let index = rows.length - 1 - (last - hit.line);
      let clipped = false;
      for (let i = first; i <= end; i++) {
        const raw = lines[i - 1];
        const part = excerpt(raw, columns.get(i));
        if (part !== raw) clipped = true;
        if (i === hit.line) index = rows.length + block.length;
        block.push("  " + i + " | " + part);
      }
      const indent = " ".repeat(String(hit.line).length + 5);
      const paths = hit.paths.length ? hit.paths : ["unavailable"];
      // One compact ES3 line can contain more paths than fit in the entire
      // response. Keep the first hit and let boundedText mark that truncation.
      const labels = paths.slice(0, MAX_LINES).map(path => indent + "Path: " + path);
      for (const owner of hit.ownerPaths ?? []) {
        const path = JSON.stringify(owner);
        if (!owners.has(path)) labels.push(indent + "Owner path: " + path);
        owners.add(path);
      }
      let cost = Buffer.byteLength([...block, ...labels].join("\n")) + 1;
      const lineBudget = MAX_LINES - 16 - rows.length - labels.length;
      if (shown && (cost > remaining || block.length > lineBudget)) {
        more = true;
        return;
      }
      // The first hit cannot move to the next page. Drop distant context first.
      while (!shown && block.length > contextStart + 1 && (cost > remaining || block.length > lineBudget)) {
        const trimBefore = index - contextStart > end - hit.line;
        const [removed] = block.splice(trimBefore ? contextStart : block.length - 1, 1);
        cost -= Buffer.byteLength(removed) + 1;
        if (trimBefore) index--;
        else end--;
      }
      if (!last) files++;
      remaining -= cost;
      shortened ||= clipped;
      rows.push(...block);
      rows[index] = ">" + rows[index].slice(1);
      rows.splice(index + 1, 0, ...labels);
      last = end;
      shown++;
    }
  }

  if (source) {
    try {
      for await (const entry of es3Sources(assets, modParent, { source, file, directory }, signal)) {
        const info = ["Source: " + entry.source, "File: " + entry.file];
        if (file) header.push(...info);
        await scanFile(entry.file, entry.read, file ? [] : info);
        if (more) break;
      }
    } catch (error) {
      signal?.throwIfAborted();
      if (error instanceof RangeError)
        throw new Error("INVALID_ES3_PATH: Use a relative ES3 file or directory in the selected source.");
      unreadable.push(scope);
    }
  } else if (assets) {
    let tables: string[];
    try {
      tables = tableNames(assets);
    } catch {
      tables = [];
    }
    if (!tables.length) {
      unreadable.push(join(assets, "Game"));
      return response("FAIL: No files could be searched in the selected scope.\nUnreadable: " + unreadable[0]
        + "\nNEXT: Verify the game installation and file access, then repeat the search.", false);
    }
    if (table && !tables.includes(table)) {
      return response("WARN: table was not found in installed game data: " + table + (config ? "\n" + config : ""), false, "TABLE_NOT_FOUND");
    }
    scan: for (const name of table ? [table] : tables) {
      let paths: string[];
      try {
        if (id) {
          const file = recordPath(assets, name, id);
          paths = file ? [file] : [];
        } else paths = tableRecordPaths(assets, name);
      } catch {
        unreadable.push(join(assets, "Game", name));
        continue;
      }
      if (id && !paths.length) return response("WARN: no record in installed game data for table=" + name + " id=" + id + (config ? "\n" + config : ""), false, "GAME_DATA_NOT_FOUND");
      for (const path of paths) {
        await scanFile(path, () => readFile(path, { encoding: "utf8", signal }),
          ["Source: " + path, "Table: " + name, "ID: " + basename(path, ".txt")]);
        if (more) break scan;
      }
    }
  }

  const failed = unreadable.length > 0 && !checked;
  const summary = shown || (checked && offset) ? `Showing ${shown} matching line${shown === 1 ? "" : "s"} in ${files} file${files === 1 ? "" : "s"}.` : "No matches in the checked files.";
  const status = failed ? "FAIL: No files could be searched in the selected scope."
    : unreadable.length ? "PARTIAL: " + summary + " Some files could not be searched." : "PASS: " + summary;
  if (more) header.push("next_offset: " + (offset + shown));
  if (shortened) rows.push("NOTE: Long lines were shortened around the matching text.");
  const next = failed && source ? "NEXT: Check the selected source, path and file access."
    : failed ? "NEXT: Verify the game installation and file access, then repeat the search."
    : !unreadable.length ? undefined : shown ? "NEXT: Verify the listed files before treating the search as complete."
    : "NEXT: Verify the listed files before concluding that no matches exist.";
  const text = boundedText([status, ...header, ...rows, ...unreadable.map(file => "Unreadable: " + file)].join("\n"), next);
  return response(text, !unreadable.length);
}

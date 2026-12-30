import { readFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { searchText } from "./data-search.ts";
import { tableNames, tableRecordPaths, recordPath } from "./native-data";
import { configSourceLine } from "./game-config-files.ts";
import { boundedText, MAX_BYTES, MAX_LINES } from "./tool-output";

type Search = Parameters<typeof searchText>[1] & {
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

export async function searchGameData(assets: string, params: Search, signal?: AbortSignal) {
  const { table, id, query, field, value, limit = 20, context = 2 } = params;
  const unreadable: string[] = [];
  let shown = 0, files = 0, checked = 0, more = false, shortened = false;
  function response(text: string, ok: boolean, reason?: string) {
    return {
      content: [{ type: "text" as const, text }],
      details: { ok, reason, action: "search", shown, files, more, unreadable },
    };
  }

  const scope = table ? "table=" + table + (id ? ", id=" + id : "") : "all original game tables";
  const header = ["Scope: " + scope, query !== undefined ? "Query: " + query : "Field: " + field];
  const config = configSourceLine(assets);
  if (config) header.push(config);
  if (value !== undefined) header.push("Value: " + JSON.stringify(value));
  const rows: string[] = [];
  // Reserve space for status, notes and diagnostics. Only count complete excerpts.
  let remaining = MAX_BYTES - 1024 - Buffer.byteLength(header.join("\n"));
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
    for (const file of paths) {
      signal?.throwIfAborted();
      let text: string;
      try {
        text = await readFile(file, "utf8");
      } catch {
        unreadable.push(file);
        continue;
      }
      const { lines, hits, complete } = searchText(text, params, limit - shown + 1);
      if (!complete) {
        unreadable.push(file);
        continue;
      }
      checked++;
      const columns = new Map(hits.map(hit => [hit.line, hit.column]));
      let last = 0;
      for (const hit of hits) {
        if (shown === limit) {
          more = true;
          break scan;
        }
        const block = last ? [] : ["", "Source: " + file, "Table: " + name, "ID: " + basename(file, ".txt")];
        const first = Math.max(last + 1, hit.line - context);
        const end = Math.min(lines.length, hit.line + context);
        if (last && first > last + 1) block.push("");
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
        const cost = Buffer.byteLength([...block, ...labels].join("\n")) + 1;
        if (shown && (cost > remaining || rows.length + block.length + labels.length > MAX_LINES - 16)) {
          more = true;
          break scan;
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
  }

  const failed = unreadable.length > 0 && !checked;
  const summary = shown ? `Showing ${shown} matching line${shown === 1 ? "" : "s"} in ${files} file${files === 1 ? "" : "s"}.` : "No matches in the checked files.";
  const status = failed ? "FAIL: No files could be searched in the selected scope."
    : unreadable.length ? "PARTIAL: " + summary + " Some files could not be searched." : "PASS: " + summary;
  if (more) rows.push("NOTE: More matching lines are available. Narrow the search with table, id, field, or value, or increase limit.");
  if (shortened) rows.push("NOTE: Long lines were shortened around the matching text. Use action=record to inspect the source record.");
  const next = failed ? "NEXT: Verify the game installation and file access, then repeat the search."
    : !unreadable.length ? undefined : shown ? "NEXT: Verify the listed files before treating the search as complete."
    : "NEXT: Verify the listed files before concluding that no matches exist.";
  const text = boundedText([status, ...header, ...rows, ...unreadable.map(file => "Unreadable: " + file)].join("\n"), next);
  return response(text, !unreadable.length);
}

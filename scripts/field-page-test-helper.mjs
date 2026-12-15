import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const block = /<script type="application\/json" id="pi-field-edits">([^<]+)<\/script>/;

// Submit the current document just as the editor does, including its previous saved fields.
export async function saveOnPage(applyFieldPage, cwd, entries, page, id, changes) {
  const file = join(cwd, page);
  const before = await readFile(file, "utf8");
  const previous = before.match(block);
  const { result: _result, ...state } = previous ? JSON.parse(previous[1]) : { version: 1, saved: {} };
  const json = JSON.stringify({ ...state, request: { id, changes } }).replaceAll("<", "\\u003c");
  const script = '<script type="application/json" id="pi-field-edits">' + json + '</script>';
  const html = before.replace(block, "");
  await writeFile(file, html.includes("</body>") ? html.replace("</body>", () => script + "</body>") : html + script);
  await applyFieldPage(cwd, entries, page + " " + id);
  const after = await readFile(file, "utf8");
  assert.equal(after.replace(block, ""), html);
  const { result, ...next } = JSON.parse(after.match(block)[1]);
  assert.equal(result.id, id);
  assert.equal(result.sourcePage, undefined);
  assert.equal(next.request, undefined);
  if (result.status === "error") assert.deepEqual(next, state);
  return { ...next, result };
}

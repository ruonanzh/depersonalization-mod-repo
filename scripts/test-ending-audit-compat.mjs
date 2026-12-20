import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

const clear = "GamePlayEvent.ModuleClearOption";
const oldTag = clear + ",Assembly-CSharp";
const newTag = clear + ",Project.Scripts.Runtime";

function audit(t, source, details = false) {
  const root = mkdtempSync(join(tmpdir(), "dp-ending-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const modules = join(root, "GameModules");
  mkdirSync(join(modules, "M"), { recursive: true });
  writeFileSync(join(modules, "M", "ModuleForm.txt"), source);
  const result = spawnSync(process.execPath, [join(import.meta.dirname, "../tools/audit-module-endings.mjs"),
    modules, ...(details ? ["--details"] : [])], { encoding: "utf8" });
  assert.equal(result.stderr, "");
  return { status: result.status, ...JSON.parse(result.stdout) };
}

test("ending audit counts mixed assemblies independently and ignores marker text in dialogue", t => {
  const source = JSON.stringify({
    title: '“__type”:“' + newTag + '” and "__type":"' + oldTag + '"',
    events: [oldTag, newTag, clear + ", Project.Scripts.Runtime", clear + ", Assembly-CSharp"].map(__type => ({ __type })),
  });
  const report = audit(t, source, true);
  assert.equal(report.status, 0, JSON.stringify(report.issues));
  assert.equal(report.totals.rawClearMarkers, 4);
  assert.equal(report.byModule.M.endings.length, 4);
});

test("ending audit supports legacy curly delimiters", t => {
  const report = audit(t, '{“events”:[{“__type”:“' + oldTag + '”}]}');
  assert.equal(report.status, 0, JSON.stringify(report.issues));
  assert.equal(report.totals.rawClearMarkers, 1);
  assert.equal(report.totals.outsideInteraction, 1);
});

test("duplicate declarations retain independent marker counts and report the file", t => {
  const report = audit(t, '{"__type":"' + oldTag + '","__type":"' + newTag + '"}');
  assert.equal(report.status, 1);
  assert.deepEqual(report.issues, [{ file: "M/ModuleForm.txt",
    error: "Ending action count mismatch. Found 2 type markers and 1 parsed actions. Check the __type values and ES3 structure in this file." }]);
});

test("unreadable files still report raw markers", t => {
  const report = audit(t, '{"__type":"' + newTag + '",');
  assert.equal(report.status, 1);
  assert.equal(report.totals.parsed, 0);
  assert.equal(report.issues[0].markers, 1);
});

import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

test("probe CLI paginates complete body lines and preserves unpaged IL fingerprints", async t => {
  const major = parseInt(spawnSync("dotnet", ["--version"], { encoding: "utf8" }).stdout, 10);
  if (!(major >= 8)) return t.skip("requires .NET SDK 8+");
  const cwd = mkdtempSync(join(tmpdir(), "dp-line-pages-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const framework = "net" + major + ".0";
  cpSync(new URL("../tools/api-probe", import.meta.url), cwd, { recursive: true, filter: p => !/[\\/](bin|obj)$/.test(p) });
  execFileSync("dotnet", ["build", "-c", "Release", "-p:ApiProbeTargetFramework=" + framework, "-p:RestoreSources=" + join(cwd, "lib")], { cwd });
  const dir = join(cwd, "bin/Release", framework);
  const inspect = (action, ...args) => spawnSync("dotnet", [join(dir, "api-probe.dll"), "--managed", dir,
    "--dll", "api-probe", "--action", action, "--target", "ApiProbe", ...(action === "members" ? [] : ["--member", "DllStem"]), ...args], { encoding: "utf8" });
  for (const action of ["members", "decompile", "il"]) await t.test(action, () => {
    const plain = inspect(action);
    assert.equal(plain.status, 0, plain.stderr);
    const [header, ...body] = plain.stdout.replaceAll("\r", "").trimEnd().split("\n");
    assert.match(header, /^## api-probe.dll/);
    assert.ok(body.length > 2);
    for (const offset of [0, 1, body.length, 2147483647]) {
      const result = inspect(action, "--offset", String(offset), "--limit", offset ? "2000" : "1");
      assert.equal(result.status, 0, result.stderr);
      const expected = body.slice(offset, offset ? undefined : 1);
      const next = offset ? "none" : "1";
      assert.deepEqual(result.stdout.replaceAll("\r", "").split("\n"), [
        `# Page: returned=${expected.length}, total=${body.length}, offset=${offset}, next_offset=${next}`,
        ...(expected.length ? [header, ...expected] : []), ...(offset ? [] : ["Next page: offset=1."]), "",
      ]);
    }
  });
  await t.test("too small for one line", () => {
    const result = inspect("members", "--page-bytes", "40");
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /A single body line exceeds the output limit/);
    assert.doesNotMatch(result.stdout, /Next page/);
  });
  await t.test("scope and continuation fit within the physical line limit", () => {
    const result = inspect("members", "--result-codes", "detailed", "--page-lines", "7");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trimEnd().split("\n").length, 7);
    assert.match(result.stdout, /Next page: offset=1\./);
  });
});

import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import test from "node:test";

test("bundled probe CLI paginates body lines without counting headers", async t => {
  const dir = join(import.meta.dirname, "../tools/api-probe");
  const runtime = process.env.PI_DESKTOP_DOTNET || "dotnet";
  const inspect = (action, ...args) => execFileSync(runtime, [join(dir, "api-probe.dll"), "--managed", dir,
    "--dll", "api-probe", "--action", action, "--target", "ApiProbe", ...(action === "members" ? [] : ["--member", "IsFrameworkDll"]), ...args],
    { encoding: "utf8" }).replaceAll("\r", "").trimEnd().split("\n").map(line => line.trimEnd());
  for (const action of ["members", "decompile", "il"]) await t.test(action, () => {
    const [header, ...body] = inspect(action);
    assert.match(header, /^## api-probe.dll/);
    assert.ok(body.length > 2);
    for (const offset of [0, 1, body.length, 2147483647]) {
      const result = inspect(action, "--offset", String(offset), "--limit", offset ? "2000" : "1");
      assert.deepEqual(result.slice(1), body.slice(offset, offset ? undefined : 1));
    }
  });
});

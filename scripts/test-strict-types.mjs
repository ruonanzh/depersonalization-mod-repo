import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import test from "node:test";

const root = resolve(import.meta.dirname, "..");
const product = resolve(process.env.PI_DESKTOP_DIR ?? join(root, "../pi-desktop"));
const require = createRequire(join(product, "package.json"));

test("NPC field saving and room previews compile under strict TypeScript", () => {
  const typeRoots = dirname(dirname(require.resolve("@types/node/package.json")));
  const result = spawnSync(process.execPath, [
    require.resolve("typescript/bin/tsc"), "--noEmit", "--strict", "--pretty", "false",
    "--module", "esnext", "--target", "esnext", "--moduleResolution", "bundler",
    "--allowImportingTsExtensions", "--types", "node", "--typeRoots", typeRoots,
    ".pi/lib/apply-role-model-fields.ts", ".pi/lib/dp-field-page.ts",
    "tools/find-room-content.ts", "tools/project-room-preview.ts", "tools/find-snapshot.ts",
  ], { cwd: root, encoding: "utf8", windowsHide: true });
  if (result.error) throw result.error;
  assert.equal(result.status, 0, result.stdout + result.stderr);
});

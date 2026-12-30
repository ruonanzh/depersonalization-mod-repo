import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

// Supply a per-test Unity profile without redirecting the real installation.
export function hotfixFixture(t, assets) {
  const home = mkdtempSync(join(tmpdir(), "dp-home-"));
  const variable = process.platform === "win32" ? "USERPROFILE" : "HOME";
  const previous = process.env[variable];
  process.env[variable] = home;
  function restore() {
    if (previous === undefined) delete process.env[variable];
    else process.env[variable] = previous;
  }
  t.after(() => { restore(); rmSync(home, { recursive: true, force: true }); });
  const root = join(home, process.platform === "darwin" ? "Library/Application Support" : "AppData/LocalLow",
    "MeowNature", "Depersonalization-Release");
  const codeRoot = join(root, "HotfixUpdate/code/pc"), configRoot = join(root, "Assets");
  for (const dir of [configRoot, codeRoot, join(assets, "aa")]) mkdirSync(dir, { recursive: true });
  writeFileSync(join(dirname(assets), "app.info"), "MeowNature\nDepersonalization-Release");
  writeFileSync(join(assets, "aa/aa_builtin_manifest.json"), JSON.stringify({ appVersion: "4.0.2", platform: "pc" }));
  return { root, configRoot, codeRoot, statePath: join(root, "HotfixUpdate/hotfix_state.json"), restore };
}

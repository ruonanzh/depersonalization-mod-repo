import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveDotnet } from "./dotnet.ts";
import { ensureProbe } from "./probe.ts";
import { runAsync } from "./proc.ts";

// Preverified GameHelper implementations (27439983, 27502592) also work without
// an SDK. An unfamiliar assembly is checked by method, independent of ES3.
const verified = new Set([
  "6590a4f06de4755749b2161dd2a1502238ed435ea1c2e8d3fb4c14ef4f9ee36a",
  "41152dec7284983953061d33709a5aa36df831ed441cc12ecbb9e41b7dcf412e",
]);

async function fingerprint(file: string) {
  return createHash("sha256").update(await readFile(file)).digest("hex");
}

export async function verifiedPinyinRules(dir: string): Promise<boolean> {
  try {
    const file = join(dir, "Project.Scripts.Runtime.dll.bytes");
    const before = await fingerprint(file);
    if (verified.has(before)) return true;
    const root = fileURLToPath(new URL("../../", import.meta.url));
    const dotnet = resolveDotnet(root);
    const major = Number((await runAsync(dotnet, ["--version"])).stdout.split(".")[0]);
    if (!Number.isInteger(major) || major < 8) return false;
    const probe = await ensureProbe(dotnet, join(root, "tools", "api-probe"), major);
    const rules = createHash("sha256");
    for (const member of ["CheckStrExitCN", "ToPinYin", "ConvertChineseCharactersToPinYin"]) {
      const { stdout } = await runAsync(dotnet, [probe, "--managed", dir, "--dll", "Project.Scripts.Runtime",
        "--action", "il", "--target", "GameHelper", "--member", member]);
      // Exclude location comments (RVA changes when other methods move).
      rules.update(stdout.replaceAll("\r", "").replace(/^[ \t]*\/\/.*$/gm, "").trim());
    }
    if (rules.digest("hex") !== "c469a193fb2763a3ecf41370e36476e60552d9b3a748fd896daf7e7694b7381c"
        || await fingerprint(file) !== before) return false;
    verified.add(before);
    return true;
  } catch {
    return false;
  }
}

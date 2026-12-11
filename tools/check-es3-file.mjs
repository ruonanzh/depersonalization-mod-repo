import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { resolve } from "node:path";

const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { checkEs3File, configDir, es3ConfigRelativePath, es3FileReportText } = await import("../.pi/lib/native-project.ts");
hooks.deregister();

async function main() {
  const args = process.argv.slice(2);
  const [input, flag, target] = args;
  const filename = input && resolve(input);
  const marker = "/" + configDir + "/";
  const normalized = filename?.replaceAll("\\", "/") ?? "";
  const start = normalized.lastIndexOf(marker);
  const inferred = start < 0 ? undefined : normalized.slice(start + marker.length);
  const relative = es3ConfigRelativePath(flag === "--as" ? target : inferred);
  if (!filename || (args.length !== 1 && (args.length !== 3 || flag !== "--as")) ||
      !relative) {
    console.error("Usage: node tools/check-es3-file.mjs <file> [--as <Config-relative path>]");
    process.exitCode = 1;
    return;
  }
  const report = checkEs3File(configDir + "/" + relative, await readFile(filename, "utf8"));
  console.log(es3FileReportText(report));
  if (report.errors.length) process.exitCode = 1;
  else if (report.partial) process.exitCode = 2;
}

main().catch(error => {
  console.error(error.message);
  process.exitCode = 1;
});

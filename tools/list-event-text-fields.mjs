import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { resolve } from "node:path";

const [file, ...args] = process.argv.slice(2);
const path = file && resolve(file).replaceAll("\\", "/");
const match = path && /\/Assets\/Resources\/Config\/(.+\.txt)$/u.exec(path);
const gameFlag = args.indexOf("--game");
const assets = gameFlag < 0 ? undefined : args[gameFlag + 1];
const filters = gameFlag < 0 ? args : args.filter((_, index) => index !== gameFlag && index !== gameFlag + 1);
if (!match || filters.length > 1 || (gameFlag >= 0 && !assets)) {
  console.error("Usage: node tools/list-event-text-fields.mjs <Config/.../record.txt> [text or location] [--game <StreamingAssets>]");
  process.exitCode = 1;
} else {
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
  } });
  const { eventTextFields } = await import("../.pi/lib/apply-event-text-fields.ts");
  const { parseCompatibleEs3 } = await import("../.pi/lib/es3.ts");
  const { loadTextParserConfig } = await import("../.pi/lib/native-text-parser.ts");
  hooks.deregister();
  const data = parseCompatibleEs3(await readFile(path, "utf8"));
  const parser = assets ? await loadTextParserConfig(resolve(assets)) : undefined;
  const query = filters[0] ?? "";
  const fields = [...eventTextFields(data ?? {}, match[1], parser).values()].flatMap(({ field, text, location, sourceLine }) =>
    text.includes(query) || location.includes(query) ? [{ field, text, location, sourceLine }] : []);
  console.log(JSON.stringify(fields, null, 2));
}

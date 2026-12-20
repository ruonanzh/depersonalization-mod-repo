import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { resolve } from "node:path";

const [file, ...args] = process.argv.slice(2);
const match = file && /\/GameModules\/([^/]+)\/Room\/([^/]+)\.txt$/.exec(resolve(file).replaceAll("\\", "/"));
const gameFlag = args.indexOf("--game");
const assets = gameFlag < 0 ? undefined : args[gameFlag + 1];
const filters = gameFlag < 0 ? args : args.filter((_, index) => index !== gameFlag && index !== gameFlag + 1);
if (!match || filters.length > 1 || (gameFlag >= 0 && !assets)) {
  console.error("Usage: node tools/list-text-room-fields.mjs <GameModules/.../Room/...txt> [text or location] [--game <StreamingAssets>]");
  process.exitCode = 1;
} else {
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
  } });
  const { textRoomFields } = await import("../.pi/lib/apply-text-room-fields.ts");
  const { parseCompatibleEs3 } = await import("../.pi/lib/es3.ts");
  const { loadTextParserConfig } = await import("../.pi/lib/native-text-parser.ts");
  hooks.deregister();
  const room = parseCompatibleEs3(await readFile(file, "utf8"));
  const query = filters[0] ?? "";
  const parser = assets ? await loadTextParserConfig(resolve(assets)) : undefined;
  const fields = [...textRoomFields(room ?? {}, match[1], match[2], parser)].flatMap(([field, { text, kind, location, speaker, generated }]) =>
    text.includes(query) || location.includes(query) ? [{ field, text, kind, location, speaker, sourceLine: generated?.line }] : []);
  console.log(JSON.stringify(fields, null, 2));
}

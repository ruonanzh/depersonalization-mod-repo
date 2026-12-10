import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { resolve } from "node:path";

const file = process.argv[2];
const match = file && /\/GameModules\/([^/]+)\/Room\/([^/]+)\.txt$/.exec(resolve(file).replaceAll("\\", "/"));
if (!match) {
  console.error("Usage: node tools/list-text-room-fields.mjs <GameModules/.../Room/...txt> [text or location]");
  process.exitCode = 1;
} else {
  const hooks = registerHooks({ resolve(specifier, context, next) {
    return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
  } });
  const { textRoomFields } = await import("../.pi/lib/apply-text-room-fields.ts");
  const { parseEs3 } = await import("../.pi/lib/es3.ts");
  hooks.deregister();
  const room = parseEs3(await readFile(file, "utf8"));
  const query = process.argv[3] ?? "";
  const fields = [...textRoomFields(room ?? {}, match[1], match[2])].flatMap(([field, { text, kind, location, speaker }]) =>
    text.includes(query) || location.includes(query) ? [{ field, text, kind, location, speaker }] : []);
  console.log(JSON.stringify(fields, null, 2));
}

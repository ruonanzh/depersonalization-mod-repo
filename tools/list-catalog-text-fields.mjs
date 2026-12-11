import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { basename, dirname, extname, resolve } from "node:path";

const [filename] = process.argv.slice(2);
const file = filename && resolve(filename);
const table = file && basename(dirname(file));
const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { catalogTextFields, isCatalogTextTable } = await import("../.pi/lib/apply-catalog-text-fields.ts");
hooks.deregister();

if (!file || extname(file) !== ".txt" || basename(dirname(dirname(file))) !== "Game" || !isCatalogTextTable(table)) {
  console.error("Usage: node tools/list-catalog-text-fields.mjs <Game/table/record.txt>");
  process.exitCode = 1;
} else {
  console.log(JSON.stringify(catalogTextFields(await readFile(file, "utf8"), table), null, 2));
}

import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { dirname, resolve } from "node:path";

const [filename, ...args] = process.argv.slice(2);
const file = filename && resolve(filename);
const match = file && /\/GameModules\/([^/]+)\/Room\/([^/]+)\.txt$/.exec(file.replaceAll("\\", "/"));
if (!match) {
  console.error("Usage: node tools/list-battle-fields.mjs <GameModules/.../Room/...txt> [filter] [--game <StreamingAssets>] [character-id ...]");
  process.exit(1);
}
const hooks = registerHooks({ resolve(specifier, context, next) {
  return next(context.parentURL?.includes("/.pi/") && specifier.startsWith(".") && !specifier.endsWith(".ts") ? specifier + ".ts" : specifier, context);
} });
const { battleCharacter, battleDefinitions } = await import("../.pi/lib/apply-battle-fields.ts");
const { readEs3Int32 } = await import("../.pi/lib/es3.ts");
hooks.deregister();

let filter = "", game;
const ids = new Set();
for (let index = 0; index < args.length; index++) {
  const arg = args[index];
  if (arg === "--game") {
    const value = args[++index];
    if (!value || game) throw new Error("BATTLE_GAME_PATH_INVALID: Provide one StreamingAssets directory.");
    game = resolve(value);
    continue;
  }
  const id = readEs3Int32(arg);
  if (id.ok && id.value > 0) ids.add(id.value);
  else if (!filter) filter = arg;
  else throw new Error(`BATTLE_ARGUMENT_INVALID: ${arg}.`);
}

const { roomKey, encounters } = battleDefinitions(await readFile(file, "utf8"), match[1], match[2]);
const selected = encounters.filter(row => row.location.includes(filter) || row.label.includes(filter));
for (const encounter of selected) for (const enemy of encounter.enemies) ids.add(enemy.id);
const project = resolve(dirname(file), "../../../../../..");
const characters = await Promise.all([...ids].map(async id => await battleCharacter(project, undefined, id, game) ?? { id, source: null }));
console.log(JSON.stringify({ roomKey, encounters: selected, characters }, null, 2));

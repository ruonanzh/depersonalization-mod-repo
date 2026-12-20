import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import { buildInConfigs, tableFiles } from "./shipped-configs.ts";

export type StrategyReference = {
  key: string;
  source: "game" | "project";
  file: string;
  path: string;
  action: "switch" | "check";
  target: "character" | "all" | "dynamic";
};

const setters = new Set([
  "GamePlayEvent.Battle.SetAIStrategyKeyOption",
  "BattleSkillEvent.ChangeAIStrategyOption",
  "MOD.Buff_ChangeAIStrategyOption",
]);

function* moduleFiles(dir: string): Generator<string> {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const file = join(dir, entry.name);
    if (entry.isDirectory()) yield* moduleFiles(file);
    else if (entry.isFile() && entry.name.endsWith(".txt")) yield file;
  }
}

function* sources(root: string) {
  for (const table of ["Buff","BattleSkill","MonsterBattleSkill","Magic","Item","Trait"])
    yield* tableFiles(join(root,"Game",table));
  yield* moduleFiles(join(root,"GameModules"));
}

export function battleStrategyReferences(project: string, game: string | undefined, id: number, keys: string[]) {
  const wanted = new Set(keys.filter(Boolean));
  const refs: StrategyReference[] = [];
  if (!wanted.size) return refs;
  const originals = new Set(game ? buildInConfigs(resolve(game)) : []);
  for (const root of new Set([resolve(project), ...originals])) {
    for (const filename of sources(root)) {
      let record;
      try {
        const text = readFileSync(filename,"utf8");
        if (!/AIStrategy|Buff_AICheck/.test(text)) continue;
        record = parseCompatibleEs3(text);
      } catch { continue; }
      const file = relative(root, filename).split(sep).join("/");
      function emit(key: unknown, path: string, action: StrategyReference["action"], target: StrategyReference["target"]) {
        if (typeof key === "string" && wanted.has(key))
          refs.push({key, file, path, action, target, source: originals.has(root) ? "game" : "project"});
      }
      function visit(value: unknown, path: string) {
        if (!value || typeof value !== "object") return;
        if (Array.isArray(value)) {
          value.forEach((child,i)=>visit(child, path+"["+i+"]"));
          return;
        }
        const row = value as Record<string,unknown>;
        const type = String(row.__type).split(",")[0];
        if (setters.has(type)) {
          if (row.UseSameKey === true) emit(row.StrategyKey, path+".StrategyKey", "switch", "all");
          else if (Array.isArray(row.BindingElements)) row.BindingElements.forEach((entry,i)=>{
            if (Array.isArray(entry?.CharacterIds) && entry.CharacterIds.includes(id))
              emit(entry.StrategyKey, path+".BindingElements["+i+"].StrategyKey","switch","character");
          });
        } else if (type === "BattleSkillEvent.AIStrategyKeyCheck" && row.CharacterId === id && Array.isArray(row.StrategyKeys)) {
          row.StrategyKeys.forEach((key,i)=>emit(key,path+".StrategyKeys["+i+"]","check","character"));
        } else if (type === "MOD.Buff_AICheck") {
          emit(row.AIKey,path+".AIKey","check","dynamic");
        }
        for (const [key,child] of Object.entries(row)) visit(child,path ? path+"."+key : key);
      }
      visit(record,"");
    }
  }
  return refs;
}

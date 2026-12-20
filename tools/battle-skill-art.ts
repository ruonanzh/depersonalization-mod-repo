import { readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { object } from "../.pi/lib/room-design.ts";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import type { Skill } from "../.pi/lib/character-battle-skills.ts";
import { readAssetConfig, resourceRows } from "../.pi/lib/editor-assets.ts";
import { fillEditorTexturePreviews } from "./editor-texture-previews.ts";
import { buildInConfigs } from "./shipped-configs.ts";

type Art = { description:string; icon?:string };
type Texture = { type:number; key:string; source?:string; previewFile?:string|null; targets:Art[] };

function plain(value: unknown) {
  const text = object(value)?.InputText;
  return typeof text === "string" ? text.replace(/<br\s*\/?>/gi,"\n")
    .replace(/<\/?(?:color|size|b|i|u|s|sprite|link|voffset|mark|font|align|alpha|style|material|nobr|space|line-height)\b[^>]*>/gi,"").trim() : "";
}

// BattleSkillData.GetIcon uses the presence of the reference object, not its key.
// Do not guess a resource name for the shared BattleConfig.ActionType fallback.
export async function battleSkillArt(skills:readonly Skill[], project:string, game?:string) {
  const result = new Map<string,Art>();
  const textures = new Map<string,Texture>();
  for (const skill of skills) {
    const id = skill.kind + ":" + skill.id;
    if (result.has(id)) continue;
    const art:Art = {description:""};
    result.set(id,art);
    if (!skill.file) continue;
    let row;
    try { row = object(object(parseCompatibleEs3(readFileSync(skill.file,"utf8"))?.Data)?.value); }
    catch { continue; }
    if (!row || row.Id !== skill.id) continue;
    const magic = skill.kind === "magic";
    art.description = [...new Set([plain(magic ? row.MagicDesc : row.Description),plain(row.EffectDesc)].filter(Boolean))].join("\n");
    const ref = object(magic ? row.SpritePathReference :
      skill.kind === "monster" && row.MonsterSkillIconReference != null ? row.MonsterSkillIconReference :
      row.UseCustomIcon === true ? row.BattleSkillIconReference : undefined);
    if (!ref || typeof ref.Key !== "string" || !ref.Key || !Number.isInteger(ref.ReferenceType)) continue;
    const type = Number(ref.ReferenceType), key = ref.Key, textureId = type + ":" + key;
    const request = textures.get(textureId) ?? {type,key,targets:[] as Art[]};
    request.targets.push(art);
    textures.set(textureId,request);
  }
  const requests = [...textures.values()];
  // Each registry is parsed once even for a dropdown with hundreds of skills.
  const types = new Set(requests.map(request => request.type));
  const base = game ? resolve(game) : undefined;
  for (const root of new Set([resolve(project), ...(base ? buildInConfigs(base) : [])])) {
    if (requests.every(r => r.source)) break;
    const data = await readAssetConfig(join(root,"InternalConfigure.txt"));
    const registry = object(object(data?.ResourceReferenceConfigure)?.value);
    for (const type of types) {
      const entries = resourceRows(registry,type);
      for (let i=entries.length-1; i>=0; i--) {
        const entry = object(entries[i]);
        if (!entry || typeof entry.Path !== "string" || !entry.Path) continue;
        const request = textures.get(type+":"+entry.Key);
        if (!request || request.source) continue;
        request.source = root === base ? "game" : "project";
        if (root === base || typeof entry.Ext !== "string" || !/^\.png$/i.test(entry.Ext)) continue;
        const parts = entry.Path.split(/[/\\]/);
        if (parts.shift() !== "Resources" || parts.some(p => !p || p === "." || p === ".." || /[:\x00-\x1f]/.test(p))) continue;
        request.previewFile = join(dirname(root),...parts) + entry.Ext;
      }
    }
  }
  await fillEditorTexturePreviews(game,requests);
  for (const request of requests) {
    if (!request.previewFile) continue;
    let bytes;
    try { bytes = readFileSync(request.previewFile); } catch { continue; }
    if (!bytes.subarray(0,8).equals(Buffer.from("89504e470d0a1a0a","hex"))) continue;
    const icon = "data:image/png;base64,"+bytes.toString("base64");
    for (const art of request.targets) art.icon = icon;
  }
  return result;
}

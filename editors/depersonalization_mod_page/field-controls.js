const ROLE_PORTRAIT = /^roleModel\.[^/\\\s]+\.portrait$/u;
const BOUND_FIELD = /^(?:npc\.(?:0|[1-9]\d{0,9})\.(?:name|description|model)|investigator\.(?:0|[1-9]\d{0,9})\.(?:name|portrait|model)|partner\.(?:0|[1-9]\d{0,9})\.(?:name|description|portrait|defaultUnlock|endings))$/;
const TEXT_ROOM_FIELD = /^textroom\/[^/\\]+\/[^/\\]+\/(?:Room\.value\.Localization_RoomName|Design\.value(?:\.[A-Za-z_][A-Za-z_0-9]*|\[\d+\])+)$/u;
const MAP_FIELD = /^map\/[^/\\]+\/[^/\\]+\/\d{1,20}\/(x|y|target|description|(?:DisplayChecks|TriggerChecks)\/(?:0|[1-9]\d*))$/u;
const QUEST_FIELD = /^quest\/[^/\\]+\/(?:chain\/[^/\\]+\/name|node\/[^/\\]+\/[^/\\]+\/(?:name|description|guide\/(?:0|[1-9]\d*))|clue\/[^/\\]+\/(?:name|description)|category\/[^/\\]+\/name)$/u;
const MODULE_FIELD = /^module\/[^/\\]+\/(?:name|description|cover|ending\/[^/\\]+\/(?:name|body\/(?:0|[1-9]\d*)))$/u;
const CAREER_FIELD = /^career\.(?:0|[1-9]\d{0,9})\.(?:name|description|baseItems|focus[1-3](?:Condition|Effect|AdvancedEffect))$/u;
const ITEM_FIELD = /^item\.(?:0|-?[1-9]\d{0,9})\.(?:name|description|icon|effectDescription|equipConfirm|throwDescription|useDescription\.(?:0|[1-9]\d*))$/u;
const SHOP_FIELD = /^shop\/[^/\\]+\/[^/\\]+\/(?:money|item\/(?:0|[1-9]\d*)\/(?:0|-?[1-9]\d{0,9})\/(?:price|count))$/u;
const BATTLE_FIELD = /^battle\/[^/\\]+\/[^/\\]+\/Design\.value(?:\.[A-Za-z_][A-Za-z_0-9]*|\[\d+\])+\/(?:escape|enemy\/(?:0|[1-9]\d*))$/u;
const TRAIT_FIELD = /^(?:trait\.(?:0|[1-9]\d{0,9})\.(?:name|description|canCreate|createDescription|wakeDescription|sleepDescription)|buff\.(?:0|[1-9]\d{0,9})\.(?:name|description|duration|deathClear))$/u;
const MAGIC_FIELD = /^magic\.(?:0|[1-9]\d{0,9})\.(?:name|description|effectDescription|icon)$/u;
const CATALOG_TEXT_FIELD = /^catalogtext\/(?:BattleSkill|MonsterBattleSkill|ExploreInitiativeSkill|MythicalItem)\/(?:0|-?[1-9]\d{0,9})\/(?:name|description|effectDescription)$/u;
const EVENT_TEXT_FIELD = /^eventtext\/(?:Game\/[^/\\]+|GameModules\/[^/\\]+(?:\/Room)?)\/[^/\\]+\.txt\/[A-Za-z_][A-Za-z_0-9]*(?:\.[A-Za-z_0-9-]+|\[\d+\])+$/u;

function isSupportedFieldControl(type, field) {
  const action = /^characterBattle\.(?:0|[1-9]\d{0,9})\.(ai\.(?:mode|reserve|(?:0|[1-9]\d{0,9})\.(?:skill|priority|preference))|skills\.(?:monster|character|magic)\.(?:0|[1-9]\d{0,9}))$/.exec(field);
  if (action) return type === (action[1].endsWith(".priority") ? "number" : "select-one");
  const combat = /^characterBattle\.(?:0|[1-9]\d{0,9})\.([A-Za-z_]+)$/.exec(field);
  if (combat) {
    const key = combat[1];
    if (key === "CharacterType" || key === "CanControlInBattle") return type === "select-one";
    if (key === "DB_Extra") return type === "text";
    return type === "number" && ["Strength", "Dexterity", "Intelligence", "WillPower", "Constitution", "Luck",
      "HP_Extra", "MP_Extra", "Dodge_Extra", "Speed_Extra", "Armor", "AutoRecoverHp", "AutoRecoverMp"].includes(key);
  }
  if (MODULE_FIELD.test(field) && field.endsWith("/cover")) return type === "select-one";
  if (TEXT_ROOM_FIELD.test(field) || QUEST_FIELD.test(field) || MODULE_FIELD.test(field) || CATALOG_TEXT_FIELD.test(field) || EVENT_TEXT_FIELD.test(field))
    return type === "textarea" || type === "text";
  if (CAREER_FIELD.test(field)) return field.endsWith(".baseItems") ? type === "select-multiple" || type === "select-one"
    : type === "textarea" || type === "text";
  if (ITEM_FIELD.test(field) || MAGIC_FIELD.test(field)) return field.endsWith(".icon") ? type === "select-one" : type === "textarea" || type === "text";
  if (SHOP_FIELD.test(field)) return type === "number" || type === "text";
  if (BATTLE_FIELD.test(field)) return type === "select-one";
  if (TRAIT_FIELD.test(field)) {
    if (field.endsWith(".canCreate") || field.endsWith(".deathClear")) return type === "select-one";
    if (field.endsWith(".duration")) return type === "number" || type === "text";
    return type === "textarea" || type === "text";
  }
  if (MAP_FIELD.test(field)) {
    if (field.endsWith("/description")) return type === "textarea" || type === "text";
    return /\/[xy]$/.test(field) ? type === "number" || type === "text" : type === "select-one";
  }
  if (ROLE_PORTRAIT.test(field)) return type === "select-one";
  if (!BOUND_FIELD.test(field)) return false;
  if (field.startsWith("npc.") && field.endsWith(".model")) return type === "select-one";
  if (field.endsWith(".endings")) return type === "select-multiple" || type === "select-one";
  if (field.endsWith(".defaultUnlock")) return type === "select-one";
  return type === "textarea" || type === "text" || type === "select-one";
}

if (typeof module !== "undefined") module.exports = { isSupportedFieldControl };

import { candidateIndex } from "./candidate-index.ts";
import { localRegistration } from "./editor-assets.ts";
import { itemEffectiveId } from "./item-id.ts";
import { characterModel, roomModel } from "./role-model.ts";
import { object } from "./room-design.ts";

type Row = Record<string, unknown>;
const lists = {
  CharacterSkillList: "BattleSkill",
  Magiclist: "Magic",
  Bufflist: "Buff",
  ItemBagList: "Item",
  ItemEquipmentList: "Item",
  ItemWeaponList: "Item",
};

// Collect evidence only. A snapshot miss must not turn into a new game rule.
// Resolve after the entire Mod is read, including its registry and any overrides.
export class SnapshotDependencies {
  private index = candidateIndex();
  private models = new Set<string>();
  private resources = new Map<number, Set<string>>();
  private ids = new Set<string>();
  private local = new Set<string>();

  table(table: string, row: Row) {
    if (table === "Charator" || table === "PartnerData") {
      const name = characterModel(row).name;
      if (name) this.models.add(name);
      for (const [field, target] of Object.entries(lists)) {
        const ids = object(row[field])?.Ids;
        if (!Array.isArray(ids)) continue;
        for (const id of ids) {
          if (typeof id === "number" && this.index.lookup(target, id)?.catalog === this.index.MDJX)
            this.ids.add(target + ":" + id);
        }
      }
    } else if (table === "Item" || table === "BattleSkill" || table === "Magic" || table === "Buff") {
      const id = table === "Item" ? itemEffectiveId(row) : row.Id;
      if (typeof id === "number") this.local.add(table + ":" + id);
    }
  }

  reference(row: Row) {
    const { ReferenceType: type, Key: key } = row;
    if (typeof type === "number" && typeof key === "string" && this.index.MDJX.registered(type, key)) {
      if (!this.resources.has(type)) this.resources.set(type, new Set());
      this.resources.get(type)!.add(key);
    }
    if (typeof row.__type === "string" && row.__type.split(",")[0] === "MOD_Data_Npc") {
      const name = roomModel(row);
      if (name) this.models.add(name);
    }
  }

  usesMDJX(
    references: { target?: string }[],
    hasModel: (name: string) => boolean,
    registry: Row | undefined,
    opaque: boolean,
  ) {
    const prefix = this.index.MDJX.target("");
    return (
      references.some((ref) => ref.target?.startsWith(prefix)) ||
      [...this.ids].some((id) => !this.local.has(id)) ||
      [...this.models].some(
        (name) => !hasModel(name) && !this.index.base.model(name) && this.index.MDJX.model(name),
      ) ||
      (!opaque &&
        [...this.resources].some(([type, keys]) =>
          [...keys].some((key) => !localRegistration(registry, type, key)),
        ))
    );
  }
}

import { es3ReadMode, parseEs3, quoteEs3String } from "./es3.ts";
import { sceneReferences, syncSceneCopies } from "./es3-objects.ts";
import { int32 } from "./character-battle-fields.ts";
import { buffEventTextSlots } from "./buff-event-text.ts";
import { hiddenStoryFields, storyEventRoots, storyTextReader } from "./story-event-text.ts";

// Both the browser and the save command use this list. Keep bindings supplied
// explicitly in source mode, and do not re-key rows moved within a list.
export function sheetTextChanges(kind, before, after, rules) {
  const changes = [];
  function slot(field, previous, current, event = false) {
    if (
      !current ||
      !Object.hasOwn(current, "InputText") ||
      (current.InputText != null && typeof current.InputText !== "string")
    )
      return;
    if ((previous?.InputText ?? "") === (current.InputText ?? "")) return;
    const manual =
      current.SheetKey ||
      current.Characteristic ||
      ((current.TarKey || previous?.TarKey) &&
        current.TarKey !== previous?.TarKey);
    changes.push({ field, previous, current, manual: !!manual, event });
  }
  function list(property, child, prefix) {
    const old = Array.isArray(before?.[property]) ? before[property] : [];
    const rows = after[property];
    if (!Array.isArray(rows)) return;
    const get = (row) => (child ? row?.[child] : row);
    const prior = old.map(get);
    const unchanged = new Set(
      prior.map((x) => JSON.stringify([x?.TarKey, x?.InputText])),
    );
    rows.forEach((row, i) => {
      const next = get(row);
      if (!next || unchanged.has(JSON.stringify([next.TarKey, next.InputText])))
        return;
      const prev = next.TarKey
        ? prior.find((x) => x?.TarKey === next.TarKey)
        : prior[i];
      slot(prefix + "." + i, prev, next);
    });
  }
  const story = typeof storyEventRoots !== "undefined" && storyEventRoots[kind],
    events = !!story || kind === "room";
  if (rules || events) {
    const roomEvents = kind === "room" && new Set(after.EventLines?.map(x => x.slot));
    // Only registered localization slots. A story jump also uses TarKey.
    function collect(root) {
      const slots = new Map();
      const add = (p, v) => {
        if (v) slots.set(p, v);
      };
      const reader = story && storyTextReader(add);
      function walk(x, path) {
        if (!x || typeof x !== "object") return;
        if (story) buffEventTextSlots(x, path, add);
        if (reader && (x.__type || x.TriggerLoc)) reader.story(x, path);
        if (
          rules &&
          Object.hasOwn(x, "InputText") &&
          rules.field(path + ".InputText")?.control
        ) {
          slots.set(path, x);
          return;
        }
        const hidden = story ? hiddenStoryFields(x, path) : undefined;
        for (const [k, v] of Object.entries(x)) {
          if (hidden?.includes(k)) continue;
          walk(
            v,
            Array.isArray(x) ? path + "[" + k + "]" : path ? path + "." + k : k,
          );
        }
      }
      if (kind === "room") {
        for (const { location, slot } of root.Lines) add(location, slot);
        for (const { location, slot } of root.EventLines ?? []) add(location, slot);
      } else if (story) {
        const module = kind === "module";
        for (const key of story)
          walk(key.split(".").reduce((v, k) => v?.[k], root),
            (module ? "Module.value." : "Data.value.") + key);
        if (module) {
          for (const chain of root.Records?.TaskChainConfigs ?? []) {
            const key = encodeURIComponent(chain.ChainKey);
            add("quest/chain/" + key + "/name", chain.ChainName);
            for (const node of chain.Nodes ?? []) {
              const base = "quest/node/" + key + "/" + encodeURIComponent(node.NodeKey);
              add(base + "/name", node.NodeName);
              add(base + "/description", node.Description);
              node.GuideRooms?.forEach((guide, i) =>
                add(base + "/guide/" + i, guide?.Localization_Tip));
            }
          }
        }
      } else walk(root, "");
      return slots;
    }
    const old = collect(before),
      byKey = new Map(
        [...old.values()].filter((s) => s.TarKey).map((s) => [s.TarKey, s]),
      );
    // Match moved, unkeyed lines once each. Several effects can say the same thing.
    const unbound = new Map();
    if (events)
      for (const { TarKey, InputText } of old.values())
        if (!TarKey) unbound.set(InputText, (unbound.get(InputText) ?? 0) + 1);
    for (const [path, x] of collect(after)) {
      if (!x.TarKey && unbound.get(x.InputText)) {
        unbound.set(x.InputText, unbound.get(x.InputText) - 1);
        continue;
      }
      const prev = byKey.get(x.TarKey) ?? old.get(path);
      // An inserted event can take the former position of a translated event.
      const event = roomEvents ? roomEvents.has(x) : events && !path.startsWith("quest/");
      slot(path, events && !x.TarKey && prev?.TarKey ? undefined : prev, x, event);
    }
    if (!events) return changes;
  }
  if (kind === "module") {
    for (const [prop, key] of [
      ["Localization_Name", "name"],
      ["Localization_Des", "description"],
    ])
      slot(key, before.IntroduceConfig?.[prop], after.IntroduceConfig?.[prop]);
  } else if (kind === "room") {
    slot(
      "Room.value.Localization_RoomName",
      before.Localization_RoomName,
      after.Localization_RoomName,
    );
    for (const node of after.Nodes) {
      // Removing one place shifts the ES3 paths of the remaining siblings.
      const old = before.Nodes.find((n) =>
        node._ES3Ref ? n._ES3Ref === node._ES3Ref : n.location === node.location);
      for (const key of ["NodeName", "AddExtraTips"])
        slot(node.location + "." + key, old?.[key], node[key]);
      node.ExtraDesList?.forEach((x, i) =>
        slot(
          node.location + ".ExtraDesList[" + i + "].Des",
          old?.ExtraDesList?.[i]?.Des,
          x?.Des,
        ),
      );
    }
    after.MapLevelData?.forEach((x, i) =>
      slot(
        "Room.value.MapLevelData[" + i + "].Des",
        before.MapLevelData?.[i]?.Des,
        x?.Des,
      ),
    );
  } else if (kind === "character" || kind === "partner") {
    for (const key of ["CharacterName", "CharacterDes"])
      slot(key, before?.[key], after[key]);
    for (const key of ["BattleTips", "CharacterNamePool"]) list(key, null, key);
  } else if (kind === "buff" || kind === "career") {
    slot("name", before?.Name, after.Name);
    slot("description", before?.Des, after.Des);
    if (kind === "career")
      for (let i = 1; i <= 3; i++) {
        const check = "FocusSkillCheckData" + i,
          effect = "FocusSkillEffectData" + i;
        slot(
          "focus" + i + "Condition",
          before?.[check]?.CheckData?.Loc,
          after[check]?.CheckData?.Loc,
        );
        slot("focus" + i + "Effect", before?.[effect]?.Loc, after[effect]?.Loc);
        slot(
          "focus" + i + "AdvancedEffect",
          before?.[effect]?.AdvanceLoc,
          after[effect]?.AdvanceLoc,
        );
      }
  } else if (kind === "trait") {
    slot("name", before?.Localization_Name, after.Localization_Name);
    slot("description", before?.Localization_Des, after.Localization_Des);
    for (const [key, field] of [
      ["CreateEvent", "createDescription"],
      ["WakeEvent", "wakeDescription"],
      ["SleepyEvent", "sleepDescription"],
    ])
      slot(
        field,
        before?.[key]?.Localization_Functin,
        after[key]?.Localization_Functin,
      );
  } else if (kind === "item_process") {
    slot("processDescription", before?.ProcessDes, after.ProcessDes);
  } else if (
    kind === "magic" ||
    kind === "battle_skill" ||
    kind === "monster_battle_skill" ||
    kind === "explore_skill" ||
    kind === "mythical_item"
  ) {
    const myth = kind === "mythical_item";
    const name = myth ? "Localization_Name" : "Name",
      desc = myth
        ? "Localization_Des"
        : kind === "magic"
          ? "MagicDesc"
          : kind === "explore_skill"
            ? "Des"
            : "Description",
      effect = myth ? "Localization_Effct" : "EffectDesc";
    slot("name", before?.[name], after[name]);
    slot("description", before?.[desc], after[desc]);
    if (kind !== "explore_skill")
      slot("effectDescription", before?.[effect], after[effect]);
  } else if (kind === "item") {
    for (const [key, name] of [
      ["ItemName", "name"],
      ["ItemDes", "description"],
      ["ItemEffectDes", "itemEffect"],
      ["EquipmentConfigData.OverrideDesc", "effectDescription"],
      ["EquipmentConfigData.ConfirmEquipDesc", "equipConfirm"],
      ["ThrowConfigData.OverrideDesc", "throwDescription"],
    ]) {
      const get = (row) => key.split(".").reduce((v, k) => v?.[k], row);
      slot(name, get(before), get(after));
    }
    list("ConfigData", "OverrideDesc", "useDescription");
  }
  return changes;
}

export function checkSheetChanges(data, previous, rules) {
  function visit(value, before, path, owner) {
    if (Object.is(value, before)) return;
    const r = rules.field(path);
    if (
      r &&
      !r.readOnly &&
      (!r.variant ||
        [r.variant].flat().includes(owner?.__type?.split?.(",")[0]))
    ) {
      const shape = Array.isArray(value)
        ? "array"
        : value === null
          ? "null"
          : typeof value;
      if (!r.type.split("|").includes(shape))
        throw Error(r.name + "（" + path + "）的类型不正确。");
      if (
        shape === "number" &&
        !(r.control === "decimal" ? Number.isFinite(value) : int32(value))
      )
        throw Error(r.name + "（" + path + "）的数值格式不正确。");
    }
    if (value && typeof value === "object")
      for (const [key, child] of Object.entries(value))
        visit(
          child,
          before?.[key],
          Array.isArray(value) ? path + "[" + key + "]" : path + "." + key,
          value,
        );
  }
  visit(data.Data.value, previous?.Data?.value, "Data.value");
}

// Patch values in their original spans. A moved object carries its own source
// and scalar tokens, including unsafe integers and ES3-only literals.
export function openSheet(source, identify, checkChanges, project, scene = false) {
  const dialect = es3ReadMode(source);
  if (dialect === undefined)
    throw Error("无法解析 ES3，请在源码中检查引号和括号。");
  const spans = new WeakMap(),
    properties = new WeakMap(),
    originals = new WeakMap();
  const seen = new Set(),
    duplicates = new Set();
  const data = parseEs3(
    source,
    undefined,
    spans,
    properties,
    dialect,
    undefined,
    (_k, _p, _a, _b, _v, path) => {
      const key = JSON.stringify(path);
      if (seen.has(key)) duplicates.add(key);
      seen.add(key);
    },
  );
  const value = data?.Data?.value;
  identify(value, data?.Data);
  spans.set(data, [0, source.length]);
  function remember(v, path) {
    if (!v || typeof v !== "object") return;
    originals.set(v, { values: { ...v }, path });
    for (const [k, child] of Object.entries(v))
      remember(child, [...path, Array.isArray(v) ? Number(k) : k]);
  }
  remember(data, []);
  const refs = scene && sceneReferences(data);
  const mirrored = refs && new Set(Array.from(refs.copies.values(), owner => owner.path[0]));
  let syncNeeded = false;
  const view = project ? { Data: { value: project(data, refs) } } : data;
  const baseline = structuredClone(view);
  function encodeKey(field, key) {
    return field === "ResultFuncs" && /^\d+$/.test(key) ? key : quoteEs3String(key);
  }
  function encode(v, field) {
    if (v === null || typeof v !== "object")
      return typeof v === "string" ? quoteEs3String(v) : JSON.stringify(v);
    const old = originals.get(v),
      array = Array.isArray(v);
    if (!old)
      return array
        ? "[" + v.map((x) => encode(x)).join(", ") + "]"
        : "{" +
            Object.entries(v)
              .map(([k, x]) => encodeKey(field, k) + ": " + encode(x, k))
              .join(", ") +
            "}";
    const fields = properties.get(v);
    const edits = [];
    const additions = [];
    for (const [k, x] of Object.entries(v)) {
      const span = fields.get(k);
      if (!span) {
        if (!array) {
          const numeric =
            old.path.at(-1) === "ResourceMap" &&
            /^\d+$/.test(k) &&
            /^\{\s*\d+\s*:/.test(
              source.slice(spans.get(v)[0], spans.get(v)[1]),
            );
          additions.push((numeric ? k : encodeKey(old.path.at(-1), k)) + ": " + encode(x, k));
        }
        continue;
      }
      const [start, end] = span;
      const token = source.slice(start, end);
      if (Object.is(x, old.values[k]) && (x === null || typeof x !== "object"))
        continue;
      const next = encode(x, k);
      if (next === token) continue;
      // Settings such as music or camera size don't touch any scene load key.
      if (v === data && mirrored && mirrored.has(k)) syncNeeded = true;
      if (!array && duplicates.has(JSON.stringify([...old.path, k])))
        throw Error("重复字段 " + k + "，请改用源码。");
      edits.push([start, end, next]);
    }
    if (array && v.length !== fields.size) {
      return (
        "[" +
        v
          .map((x, i) => {
            const span = fields.get(String(i));
            if (
              span &&
              Object.is(x, old.values[i]) &&
              (x === null || typeof x !== "object")
            )
              return source.slice(span[0], span[1]);
            return encode(x);
          })
          .join(", ") +
        "]"
      );
    }
    const [start, end] = spans.get(v);
    if (additions.length) {
      const close = (v === data ? source.trimEnd().length : end) - 1;
      edits.push([
        close,
        close,
        (fields.size ? ", " : "") + additions.join(", "),
      ]);
    }
    let result = "",
      cursor = start;
    for (const [a, b, text] of edits.sort((a, b) => a[0] - b[0])) {
      result += source.slice(cursor, a) + text;
      cursor = b;
    }
    return result + source.slice(cursor, end);
  }
  return {
    data: view,
    encode: () => {
      checkChanges(view, baseline);
      syncNeeded = false;
      const text = encode(data);
      return syncNeeded ? syncSceneCopies(source, refs, properties, text) : text;
    },
  };
}

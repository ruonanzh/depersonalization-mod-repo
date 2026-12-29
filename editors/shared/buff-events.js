"use strict";

// Register only in the Buff editor, before profileBook creates its lists.
actionTemplates.buffCheck.push([
  "MOD.Buff_ConvertToGameBranchCheck",
  "检查剧情条件",
  { Check: null },
]);
actionTemplates.buffAction.push([
  "MOD.Buff_ConvertToGameOption",
  "执行剧情操作",
  { ModuleKey: null, Opts: [], SourceKey: null },
]);

function buffEventRow(event, i = 0, fields = new Map()) {
  const root = "Data.value.Events[" + i + "]";
  const { enums } = sheetBook;
  const title = enums.trigger[event.EBuffTrigger] || "触发事件 " + (i + 1);
  const retained = "保留原有配置。点「源码」可查看完整内容。";
  const status = (id) => index.matches("buff", id)[0]?.title || "状态 " + id;
  const node = (kind, path, raw, label, detail) => ({
    kind,
    path,
    raw,
    label,
    detail,
    fields: fields.get(path),
  });
  function list(parent, key, path, make) {
    const rows = parent?.[key];
    return Array.isArray(rows)
      ? rows.map((raw, j) => make(raw, path + "." + key + "[" + j + "]"))
      : [];
  }
  function condition(raw, path) {
    const type = gameTypeName(raw?.__type);
    const label = sheetBook.field("Events[].Checks").templates[type];
    if (type === "MOD.Buff_ConvertToGameBranchCheck")
      return { ...node("cond", path, raw, "检查剧情条件"), scenario: "check" };
    let detail;
    if (type === "MOD.Buff_InSceneCheck")
      detail = raw.IsInBattle ? "战斗中" : "战斗外";
    if (type === "MOD.Buff_LayerCheck" || type === "MOD.Buff_BattleRoundCheck")
      detail = (enums.buffCheckCompareType[raw.CompareType] || "") + raw.Value;
    if (type === "MOD.Buff_SelfBuffCheck")
      detail = (raw.Not ? "未携带" : "携带") + "「" + status(raw.BuffId) + "」";
    return node(
      "cond",
      path,
      raw,
      label || "其他条件",
      label ? detail : retained,
    );
  }
  function effect(raw, path) {
    const type = gameTypeName(raw?.__type);
    const step = (label, detail) => node("action", path, raw, label, detail);
    switch (type) {
      case "MOD.Buff_ConvertToGameOption":
        return {
          ...node("group", path, raw, "执行剧情操作", raw.ModuleKey),
          scenario: "steps",
        };
      case "MOD.Buff_CheckOption":
        return {
          ...node(
            "test",
            path,
            raw,
            "检查条件",
            raw.SatisfyAny ? "满足任一项" : "满足全部",
          ),
          checks: list(raw, "CheckList", path, condition),
          branches: [
            ["SuccessList", "满足"],
            ["FailList", "不满足"],
          ].map(([key, label]) => ({
            ...node("branch", path + "." + key, raw[key], label),
            children: list(raw, key, path, effect),
          })),
        };
      case "MOD.Buff_BuffChangeOption":
        return step(
          (enums.buffActionChangeType[raw.ChangeType] || "修改状态") +
            "「" +
            (raw.ChangeType === 2 && raw.IsSelf
              ? "当前状态"
              : status(raw.BuffId)) +
            "」",
          enums.buffActionTargetType[raw.TargetType],
        );
      case "MOD.Buff_DamageOption":
      case "MOD.Buff_MultiSourceDamageOption":
        return step(
          raw.Damage?.IsDirectDeath
            ? "直接死亡"
            : "造成伤害" +
                (raw.Damage?.Value != null ? " · " + raw.Damage.Value : ""),
          [
            raw.TargetType === 8
              ? raw.TargetAddData?.CharacterIds?.map(
                  (id) => index.matches("person", id)[0]?.title || "人物 " + id,
                ).join("、")
              : enums.buffActionTargetType[raw.TargetType],
            raw.UseBuffLayer && "受层数影响",
          ]
            .filter(Boolean)
            .join(" · "),
        );
      case "MOD.Buff_ClearDeathRoleImmediately":
        return step("立即清除死亡角色");
      case "MOD.Buff_SetRoleLifeState":
        return step(raw.State === 3 ? "自身倒下" : "设置生命状态");
      case "MOD.Buff_BuffLayerOption":
        return step(
          raw.ChangeToSpecLayer
            ? "设置层数 · " + raw.SpecLayer
            : "调整层数 · " + raw.LayerCount?.Value,
          raw.IsSelf ? "当前状态" : status(raw.BuffId),
        );
      case "MOD.Buff_PlaySoundOption":
        return step("播放音效", raw.Data?.AudioReference?.Key);
      default: {
        const label = sheetBook.field("Events[].Funcs").templates[type];
        return label ? step(label) : step("其他效果", retained);
      }
    }
  }
  return {
    root,
    title,
    node: {
      ...node("root", root, event, title),
      checks: [
        ...list(event, "Checks", root, condition),
        ...list(event, "DiceCheckElements", root, (raw, path) =>
          node(
            "cond",
            path,
            raw,
            "检定结果",
            enums.diceCheckResult[raw?.CheckResult],
          ),
        ),
      ],
      children: list(event, "Funcs", root, effect),
    },
  };
}

// Move the original fields into their event slots. The sheet still owns the
// controls, including validation, array order, undo and reference lookups.
function buffEventFields(trigger, root) {
  const fields = new Map();
  function assign(path, el) {
    if (!fields.has(path)) fields.set(path, []);
    fields.get(path).push(el);
  }
  function collect(field, parent) {
    const key = field.dataset.path.split(".").pop();
    const path = parent + "." + key;
    assign(["SuccessList", "FailList"].includes(key) ? path : parent, field);
    const entries = field.querySelectorAll(":scope > section.list > .entry");
    entries.forEach((entry, j) => {
      const child = path + "[" + j + "]";
      assign(child, entry);
      for (const part of entry.querySelectorAll(
        ":scope > [data-path] > fieldset > [data-path]",
      ))
        if (/\.(CheckList|SuccessList|FailList)$/.test(part.dataset.path))
          collect(part, child);
    });
  }
  for (const el of trigger.parentElement.children)
    if (el.dataset.path && el !== trigger) collect(el, root);
  return fields;
}

function createBuffPanel(panel) {
  // Both results of Buff_CheckOption hold another list of BaseBuffOption.
  // Resolve controls through Funcs while keeping each actual ES3 path intact.
  for (const method of ["field", "entryRule", "newEntry"]) {
    const lookup = sheetBook[method];
    sheetBook[method] = (path, ...args) =>
      lookup(path.replace(/\[\d*\]\.(?:SuccessList|FailList)\b/g, ""), ...args);
  }
  const viewByEvent = new WeakMap();
  return {
    ...panel,
    mount() {
      panel.mount();
      const buff = doc.Data?.value;
      const entries = main.querySelectorAll(
        '[data-path="Events"] > section.list > .entry',
      );
      entries.forEach((entry, i) => {
        const trigger = entry.querySelector(
          '[data-path="Events[].EBuffTrigger"]',
        );
        if (!trigger) return;
        const fields = buffEventFields(trigger, "Data.value.Events[" + i + "]");
        const host = document.createElement("div");
        const event = buff.Events[i];
        if (!viewByEvent.has(event))
          viewByEvent.set(event, { opened: new Set(), pick: {} });
        trigger.after(host);
        function refresh() {
          if (!host.isConnected) return;
          mountEventCard(host, {
            name: buff.Name?.InputText || "状态 " + buff.Id,
            rows: [buffEventRow(event, i, fields)],
            ...viewByEvent.get(event),
            edit(change) {
              change();
              sync();
              render();
            },
          });
        }
        entry.addEventListener("change", refresh);
        entry.addEventListener("click", (e) => {
          if (e.target.closest("[data-action]")) queueMicrotask(refresh);
        });
        refresh();
      });
    },
  };
}

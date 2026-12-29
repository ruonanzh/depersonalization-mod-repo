export function emptyCheckSelection() {
  return { BestChecks: [], GenerallyChecks: [], BadChecks: [], PassSelects: [] };
}

// CheckSelectOperationData.GetAllSelect and MOD.ExtraDiceValueData.GetValue.
export function checkSelectFields(ui, path, name, help, process = false) {
  const { add, block, choice, list, refs, explore, heroAttrs, extraAttrs, typedEntries } = ui;
  const root = block(path, name, help);
  root.initial = emptyCheckSelection();
  const select = (p, n, h, values) => choice(p, n, h, p, values);
  const skills = { 0: "无", ...explore };
  for (const [key, label] of [
    ["BestChecks", "最佳"],
    ["GenerallyChecks", "普通"],
    ["BadChecks", "不利"],
  ]) {
    const band = path + "." + key;
    list(
      band,
      label + "检定",
      "每项是一种可选做法。按这组的难度计算检定加值，也可单独调整。",
      "",
      () => ({
        UseCheck: {
          CheckAttr: 0,
          CheckSkillId: 0,
          CheckExtraId: 0,
          ExtraDiceValue: { IsCover: false, Value: 0, OverrideValue: 0, DiceCount: 0 },
        },
      }),
    );
    const use = band + "[].UseCheck";
    block(use, "检定内容", "每项只选一种。游戏依次查看基础属性、技能、额外属性，使用第一个不为“无”的选项。");
    select(use + ".CheckAttr", "基础属性", "例如选择力量，就按力量检定。按技能检定时选“无”。", heroAttrs);
    select(use + ".CheckSkillId", "检定技能", "基础属性选“无”时，使用这里的技能。", skills);
    select(use + ".CheckExtraId", "额外属性", "基础属性和技能都选“无”时，才使用这里的属性，例如幸运。", extraAttrs);
    const dice = use + ".ExtraDiceValue";
    block(dice, "难度调整", "想用这组的默认难度时，关闭固定加值，把其余数值填为 0。");
    add(dice + ".IsCover", "固定加值", "开启后始终使用指定加值，填 0 也会生效。", "toggle");
    add(dice + ".Value", "检定加值", "关闭固定加值时使用。填 0 沿用这组的默认加值，其他数值会替代默认加值。", "integer");
    add(dice + ".OverrideValue", "指定加值", "开启固定加值时使用。正数更容易成功，负数更难。", "integer");
    add(dice + ".DiceCount", "奖惩骰调整", "正数减少惩罚骰，负数增加惩罚骰。填 0 时不调整。", "integer");
  }

  const pass = path + ".PassSelects";
  const type = process ? "ItemProcessItemAttrSelectPassSelectData" : "ItemAttrSelectPassSelectData";
  const row = typedEntries(list, pass, "直接通过", [
    [type, "消耗物品或资源", {
      IsConsumeItem: false, Items: { Type: 0, Ids: [] },
      IsConsumeAttr: false, Attrs: [],
    }],
  ]);
  row.help = "玩家可以选择其中一项，付出该项列出的全部物品和资源，直接通过检定。";
  const p = pass + "[].";
  add(p + "IsConsumeItem", "消耗物品", "关闭后也要清空物品清单，否则游戏仍会扣除这些物品。", "toggle").variant = type;
  block(p + "Items", "物品清单", "玩家需要拥有清单上的每件物品。").variant = type;
  refs(p + "Items.Ids", "所需物品", "每项消耗一件。", "item");
  add(p + "IsConsumeAttr", "消耗资源", "关闭后也要清空资源清单，否则游戏仍会扣除这些资源。", "toggle").variant = type;
  list(p + "Attrs", "资源清单", "列出直接通过需要支付的资源。", "", () => ({
    AttrType: process ? 117 : 106, IsRandomVaule: false, ChangeValue: 1, ConfigStr: null,
  })).variant = type;
  const a = p + "Attrs[].";
  select(a + "AttrType", "消耗资源", "选择要扣除的资源，例如金币或零件。", extraAttrs);
  add(a + "IsRandomVaule", "随机数量", "开启后用掷骰结果决定消耗数量。", "toggle");
  add(a + "ChangeValue", "固定数量", "关闭随机数量时，每次扣除这么多。", "integer");
  add(a + "ConfigStr", "掷骰方式", "开启随机数量时使用。例如 1d6 表示掷一次六面骰。", "dice", "", "string|null");
  return root;
}

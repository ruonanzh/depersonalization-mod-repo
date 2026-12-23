"use strict";
function characterOptions(characterBook) {
  const { fields: book, groupNames } = characterBook;
  const refs = {
    角色: "MOD.CharacterData、LocalizationCharacterKeyData.GetSheetKey、LocalizationKeyData.GetTarKey、LocalizationHandler.BuildRuntimeData / GetValue、GameHelper.GetTarSheet；.pi/lib/role-model.ts 与 tools/list-character-art.mjs",
    属性: "MOD.CharacterData、RoleData.LoadConfigData；.pi/lib/character-battle-fields.ts 与 tools/character-battle-data.ts",
    道具: "MOD.CharacterData、RoleData.InitBagItems、RoleData.LoadConfigData；.pi/lib/native-references.ts 的 recordId、.pi/lib/apply-item-fields.ts",
    技能: "MOD.CharacterData、RoleData.LoadConfigData、EExploreSkill；.pi/lib/character-battle-skills.ts 与 native-references.ts",
    AI: "MOD.AI.NpcAI、NpcActionData、RolePreferSelectData；.pi/lib/character-battle-ai.ts、tools/battle-target-preference.ts",
    线索: "MOD.CharacterData.BattleClueOption、GamePlayEvent.Record.SetClueStateOption；.pi/skills/quest-design/SKILL.md",
    预设: "MOD.CharacterPreset、CharacterPresetBasicConfigGroup、CharacterPresetFunctionConfigGroup 及其子组；.pi/lib/role-model.ts。预设下 AI 沿用 AI 结构。",
    格式: "MOD.CharacterData、BaseSheetData 及观察到的 ES3 键。同步、快照和未确认的内部标志只保留。",
  };
  const groups = [
    [
      "资料与外观",
      [
        "CharacterName",
        "CharacterDes",
        "CharacterId",
        "CharacterType",
        "RoleModeName",
        "ModelPathReference",
        "CharacterIconReference",
        "Career",
        "UseNamePool",
        "CharacterNamePool",
        "CharacterTags",
        "CustomTags",
      ],
    ],
    [
      "属性与资源",
      book
        .filter(
          (r) =>
            r.group === groupNames[1] &&
            !r.short.includes(".") &&
            !["AlarmDistance", "CanControlInBattle"].includes(r.short),
        )
        .map((r) => r.short),
    ],
    [
      "背包与装备",
      [
        "BaseWeapon",
        "ItemBagList",
        "ItemEquipmentList",
        "ItemWeaponList",
        "ItemBagBindList",
        "ItemEquipmentBindList",
        "ItemWeaponBindList",
        "ItemPoolList",
        "MinItemCount",
        "MaxItemCount",
      ],
    ],
    [
      "技能与状态",
      [
        "MonsterSkillList",
        "CharacterSkillList",
        "Magiclist",
        "Bufflist",
        "Specialist",
        "SkillSets",
      ],
    ],
    ["战斗与 AI", ["CanControlInBattle", "AlarmDistance", "BattleTips", "AI"]],
    ["线索与格式", ["BattleClueOption", "EditorSheetKey", "__type"]],
  ];
  const removedClues = new WeakMap();
  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }
  return {
    table: "Charator",
    label: "人物编辑",
    groups,
    refs,
    counts: true,
    openGroups: [0, 3],
    manualReferences: ["skill", "model"],
    intro: (
      badge,
    ) => ` <h2>字段清单 <small>Windows Steam · 27502592</small></h2>
 <div class="numbers"><div><strong>54 / 64</strong>Mod / 合并后的一级字段</div><div><strong>171 / 355</strong>Mod / 合并后的全部路径</div><div><strong>445</strong>扫描的角色文件</div></div>
 <p>点击一行查看八项说明。可定位到表单中首个对应字段。路径中的 [] 表示任一数组元素。Mod 样本包含随包 DLC，出现次数按文件计，含相同副本。出现范围和允许引用的范围分别统计。</p>
 <details class="guide"><summary>怎样读引用范围和候选来源</summary>
 <p>${badge("游戏本体")} 游戏定义的枚举或固定键。 ${badge("Mod")} 当前 Mod，必要时限所属模块。 ${badge("Both")} 游戏本体和当前 Mod 均可提供目标。 ${badge("无")} 直接填写、定义或结构字段。 ${badge("待核")} 证据不足，保留原值。</p>
 <p>表名相对 Assets/Resources/Config。游戏本体候选用相同表名查游戏数据。随包和 DLC 需确认可用性，单独标识来源，不把任意第三方 Mod 混入。角色的行动先按本人已配置的招式过滤，再显示来源。列表内 Type 是表类别，不能用它代替 Id。</p>
 <p>游戏本体和 MDJX 的候选来自 DP 仓离线快照。面板不读取游戏安装目录。目标不在索引时保留原始键，不能推断来源。</p>
 <p>样本组成　开发仓 reference 3、your_mods 5、DLCUGCProject 74、工坊 158、本体 Game/Charator 205。统计每份文本中实际出现的路径，容器、类型键、数组元素分开计，空数组不推断元素。保留 FullConfigData 的字节串，不展开字节内容。未把界面估算的 HP 等当作已存字段。</p>
 <p>八项说明与表单共用 DP 仓的字段规则。格式错误时离开输入框或按回车可恢复上次有效值。找不到引用时给出提示。预设、快照和联机字段暂只读，缺失的字段不自动补齐。</p></details>`,
    custom({ r, path, v, parent, k, locked, hint, optionList, listOptions }) {
      if (path === "BattleClueOption" && v === null && !locked) {
        const values = listOptions("clue");
        const apply = (value) => {
          parent[k] = value;
          removedClues.delete(parent);
          sync();
          render();
        };
        const act = actions.push((el) => {
          const hit = characterBook.select(
            characterBook.field(path + ".ClueKey"),
            el.value,
            {
              catalog: index,
              character: parent,
            },
          );
          if (hit)
            apply({
              ClueKey: hit.value,
              SetMultiple: false,
              data: [],
              _baseKey: null,
            });
        });
        return (
          "<fieldset><legend>战斗解锁线索" +
          hint(r) +
          "</legend><small>尚未设置。选择后添加一条线索，可再开启多条模式。</small>" +
          (values.length
            ? '<div class="picker"><input type="search" aria-label="筛选战斗线索" placeholder="搜索线索键或名称"><select aria-label="新增战斗线索" data-field="' +
              act +
              '"><option value="">选择当前模块的线索</option>' +
              optionList(values) +
              "</select></div>"
            : "<small>请先选择有线索的模块，或在当前 Mod 中添加线索。</small>") +
          (removedClues.has(parent)
            ? btn("撤销移除", () => apply(removedClues.get(parent)))
            : "") +
          "</fieldset>"
        );
      }
    },
    groupAction({ path, locked, v, parent, k, clearErrors }) {
      return path === "BattleClueOption" && !locked
        ? btn(
            "移除战斗线索",
            () => {
              removedClues.set(parent, v);
              clearErrors(v);
              parent[k] = null;
              sync();
              render();
            },
            "del",
          )
        : "";
    },
    mode(parent, v) {
      let control;
      {
        const act = actions.push((el) => {
          parent.FixedOrderAction = el.value === "fixed";
          parent.RandomAction = el.value === "random";
          sync();
          render();
        });
        control =
          '<select aria-label="行动模式" data-field="' +
          act +
          '">' +
          [
            ["priority", "按优先权重"],
            ["fixed", "固定顺序"],
            ["random", "随机选招"],
          ]
            .map(
              ([x, n]) =>
                '<option value="' +
                x +
                '" ' +
                ((parent.RandomAction ? "random" : v ? "fixed" : "priority") ===
                x
                  ? "selected"
                  : "") +
                ">" +
                n +
                "</option>",
            )
            .join("") +
          "</select>";
      }
      return control;
    },
    warnings(v, notes, listOptions) {
      const own = listOptions("own");
      if (v.UseNamePool && !v.CharacterNamePool?.length)
        notes.push(
          "你开启了随机选择姓名。请在姓名列表中添加名字，或关闭随机选择。",
        );
      if (v.MinItemCount > v.MaxItemCount && v.MaxItemCount > 0)
        notes.push("道具抽取下限大于上限，请核对数量。");
      const available = own.map((a) => a[0]);
      for (const group of [
        asArray(v.AI?.CommonActions),
        ...asArray(v.AI?.Strategys).map((s) => asArray(s?.Actions)),
      ])
        for (let action of group || []) {
          if (!action || action.IsThrowItem || action.IsItemUsage) continue;
          const kind = action.IsMagic
            ? "magic"
            : action.IsMonster
              ? "skill"
              : "battle";
          if (!available.includes(kind + ":" + action.Id))
            notes.push(
              "行动「" +
                action.Name +
                "」引用的 " +
                action.Id +
                " 未在角色的可用招式中找到。请核对战斗与 AI。",
            );
        }
    },
  };
}
const characterPanel =
  typeof sheetDefinition !== "undefined" && sheetDefinition.id === "partner"
    ? createSheetPanel(
        sheetBook,
        sheetSnapshot,
        profileOptions(characterOptions(sheetBook)),
      )
    : createSheetPanel(
        characterBook,
        characterCandidates,
        characterOptions(characterBook),
      );
const sheetPanel = characterPanel;

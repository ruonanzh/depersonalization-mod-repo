---
name: character-battle-design
description: 配置 NPC、怪物或首领的角色类型、战斗属性，查看角色战技、魔法和战斗 AI，或制作角色战斗能力页时使用。
---

# 角色战斗能力

从人物卡或遭遇的敌人 ID 找到工程里的 `Game/Charator/<角色ID>.txt`，核对 `Data.value.CharacterId` 和角色名。同一条记录的修改会影响所有引用它的场景。只查看时不改工程。房间里的敌人安排和战斗结果按 [战斗遭遇](../battle-design/SKILL.md) 处理。

## 配置属性

按角色规则选择 `CharacterType`。人类也能当敌人。改类型会影响可用战技，先核对玩家意图和技能引用。调整力量、敏捷、智力、意志、体质、幸运及对应加值。额外生命和速度等加值可以为负数。`DB_Extra` 覆盖徒手伤害公式，留空时按力量计算。只展示基础估算，战斗中还会受到状态等因素影响。不要把 HP、MP、SV、DB、Dodge、Speed 写入角色文件。

技能和 AI 在本页只读。区分配置的技能与 AI 会选的行动。固定顺序选第一个可用行动，优先级模式先选高值，随机模式从可用行动中抽取。策略由战斗事件等切换。保留原来的策略键、顺序、重复项和空值。没有 AI 配置与已有空行动列表的行为不同。

## 制作页面

在工作区根目录用 Node 导入生成器。用工程角色文件、游戏 StreamingAssets 和实际总页文件名替换示例占位符。已有外观页时在选项中加 `rolePage`，值为同目录外观页文件名。

~~~js
import { characterBattlePage } from "./tools/character-battle-page.mjs";
const { html, filename } = await characterBattlePage("<角色文件>", "<StreamingAssets>", { entry: "<总页文件名>" });
~~~

把 `html` 写入成品总页同目录的 `filename`。从总页对应人物卡链接「战斗能力」。已有战斗遭遇页时，从相关敌人卡链接同一页。重建前等保存结束，保留未处理的反馈和批注。页面按 [mod-page](../mod-page/SKILL.md) 的「检查并保存」写回单个角色。保存后核对工程字段，按需重建页面更新估算，核对技能和 AI 未被改动。

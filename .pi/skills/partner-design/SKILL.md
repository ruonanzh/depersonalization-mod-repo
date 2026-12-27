---
name: partner-design
description: 查看或制作伙伴资料，编辑伙伴名字、简介和头像时使用。
---

# 伙伴资料

设置伙伴档案、解锁和结局关联。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/PartnerData/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 例如调用 `inspect_game_data({"action":"record","table":"PartnerData","id":"1"})`，读原版艾咪的 `CharacterName`、`HeadCoverIcon` 和 `EndingKeys`。

## 重点字段

伙伴编号和角色编号用途不同。结局引用要同时保留模块、结局和列表位置。

- `PartnerId`　伙伴编号。
- `CharacterId`　角色。
- `EndingKeys`　模块与结局。
- `ExItems`　附加物品。
- `HeadCoverIcon`　伙伴头像。选择伙伴列表中的头像。人物资料中的头像可以不同。
- `DefaultUnLock`　默认解锁。开启后无需达成指定结局就能解锁这名伙伴。关闭后请检查下方的解锁条件。
- `MythicalItemList`　神话投影。选择投影和对应档位。
- `MagicUnlockList`　法术解锁。按等级设置可解锁的法术。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 头像 · 1001　`find_game_asset({"kind":"image","keywords":["icon_head_feilipu_diff_01"]})`
- 人物外观参考　`find_game_asset({"kind":"character","keywords":["亚南"]})`

## 写入与检查

保留已有列表位置，按模块键和结局键成对更新。

涉及其他文件时，按改动选择[人物与敌人](../character-design/SKILL.md)、[模块入口与结局](../module-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)。

改解锁时核对对应结局。改资料时不重排奖励列表。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

## 编写伙伴

在 `Game/PartnerData/<伙伴ID>.txt` 新建或修改伙伴，按 `Data.value.PartnerId` 定位资料、头像、初始解锁和结局引用。做结局解锁时，同时核对目标 `ModuleForm.txt` 中的结局键和对应房间的实际解锁动作。房间招募和入队按 `room-design` 处理。

**按需求找样例。** 改资料时按伙伴名或 ID 找 `PartnerData`。需要默认解锁时查 `DefaultUnLock`。需要由结局解锁时查非空的 `EndingKeys`，沿模块和结局键找出实际含 `UnlockPartnerOption` 的结算路线，再核对动作里的伙伴 ID。

默认解锁写 `DefaultUnLock`，关闭后已解锁的存档仍保留伙伴。

生成头像或直接用玩家图片换头像时，按 [character-art-design](../character-art-design/SKILL.md) 处理。登记新键后只更新目标头像引用。

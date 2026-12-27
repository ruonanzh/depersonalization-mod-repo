---
name: character-design
description: 制作或修改房间 NPC、选择人物记录和外观时使用。
---

# 选择和制作房间 NPC

创建人物或修改默认姓名、外观、装备。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Charator/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

**查例示范。** 参考《旧裁缝铺》的 `Game/Charator/900301.txt`。例如调用 `inspect_game_data({"action":"record","table":"Charator","id":"101"})` 读亚南的记录，核对 `CharacterId`、`CharacterName`、`CharacterDes` 和 `ModelPathReference`。

## 重点字段

启用随机姓名后要区分候选池和固定姓名。头像和场内外观分开，房间覆盖优先查实例。

- `CharacterId`　角色编号。
- `UseNamePool` / `CharacterNamePool`　随机姓名。
- `RoleModeName`　外观。
- `ModelPathReference.Key`　模型引用。
- `CharacterIconReference`　人物头像。选择这名角色的头像。某些场景会另外指定头像。
- `ItemBagList`　背包物品。选择开局就放进角色背包的东西。
- `ItemEquipmentList`　装备。角色携带的装备，与锁定装备分开。
- `BaseWeapon`　基础武器。选择角色默认使用的武器。想让角色另外带一把武器，请在“武器”列表里添加。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 头像 · 1001　`find_game_asset({"kind":"image","keywords":["icon_head_feilipu_diff_01"]})`
- 人物外观参考　`find_game_asset({"kind":"character","keywords":["亚南"]})`

## 写入与检查

房间称呼和位置只改实例。全局人物配置留在 `Charator`，保留游戏拼写。

涉及其他文件时，按改动选择[角色外观配置](../role-model-design/SKILL.md)、[人物战斗配置](../character-battle-design/SKILL.md)、[物品与装备](../item-design/SKILL.md)、[探索房](../room-design/SKILL.md)。

改姓名检查展示文本及翻译。换模型确认目标实例没有覆盖。装备按有效物品编号定位。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

配置默认头像或修改角色外观时，按 [role-model-design](../role-model-design/SKILL.md) 处理。单独画图或更换静态立绘时，按 [character-art-design](../character-art-design/SKILL.md) 处理。

## 查角色和模型

已有角色沿用当前素材。需要选用已有模型或头像时，先找用途和外形最接近的原版素材，找不到时再查随包资料。

制作或修改房间 NPC 时，调用 `find_game_asset`，将 `kind` 设为 `character`，在 `keywords` 中填写关键词。用身份、外观、近义词或模型键查候选，读取角色条目和出场房间。

## 核对外观

查看场内模型预览，头像单独核对。缺图时记录可试玩的房间。

## 编写角色条目

在 `Game/Charator/<角色ID>.txt` 新建或修改角色条目，按 `Data.value.CharacterId` 定位。名字和简介按实际记录写。用 `RoleModeName` 引用外观。它为空时核对 `ModelPathReference.Key`。修改头像前，确认当前界面使用 `CharacterIconReference` 还是外观的默认表情。只改一人且默认头像由多个人物共用时，再考虑独立外观。共用外观和头像时可引用已有配置。实例位置和称呼覆盖写在所属房间的 `Design` 中，按 `room-design` 处理，并核对实例的 `RoleConfigId`。新实例默认沿用人物外观，保留剧情需要的房间覆盖。

**按需求找样例。** 按角色身份、外观或模型键用 `find_game_asset` 找候选，再读匹配的 `Charator` 条目。需要参考角色在房间里的表现时，用 `RoleConfigId` 和该角色 ID 找出场实例，确认模型和称呼是否被房间覆盖。

## 接入房间并试玩

复制合适角色，核对角色 ID、房间模型和互动对象。试玩确认外观和交谈对象。

---
name: character-design
description: 制作或修改房间 NPC、选择人物记录和外观、制作总页人物区并链接角色外观页时使用。
---

# 选择和制作房间 NPC

人物资料和外观引用在总页编辑。配置默认头像或制作外观页时，按 [role-model-design](../role-model-design/SKILL.md) 处理。单独画图或更换静态立绘时，按 [character-art-design](../character-art-design/SKILL.md) 处理。

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 查角色和模型

已有角色沿用当前素材。需要选用已有模型或头像时，先找用途和外形最接近的原版素材，找不到时再查随包资料。

制作或修改房间 NPC 时，调用 `find_game_asset`，将 `kind` 设为 `character`，在 `keywords` 中填写关键词。用身份、外观、近义词或模型键查候选，读取角色条目和出场房间。

## 核对外观

查看场内模型预览，头像单独核对。缺图时记录可试玩的房间。

## 编写角色条目

在 `Game/Charator/<角色ID>.txt` 新建或修改角色条目，按 `Data.value.CharacterId` 定位。名字和简介按实际记录写。用 `RoleModeName` 引用外观。它为空时核对 `ModelPathReference.Key`。需要独立头像时，为人物创建独立外观。共用外观和头像时可引用已有配置。实例位置和称呼覆盖写在所属房间的 `Design` 中，按 `room-design` 处理，并核对实例的 `RoleConfigId`。新实例默认沿用人物外观，保留剧情需要的房间覆盖。

**查例示范。** 参考《旧裁缝铺》的 `Game/Charator/900301.txt`。例如调用 `inspect_game_data({"action":"record","table":"Charator","id":"101"})` 读亚南的记录，核对 `CharacterId`、`CharacterName`、`CharacterDes` 和 `ModelPathReference`。

**按需求找样例。** 按角色身份、外观或模型键用 `find_game_asset` 找候选，再读匹配的 `Charator` 条目。需要参考角色在房间里的表现时，用 `RoleConfigId` 和该角色 ID 找出场实例，确认模型和称呼是否被房间覆盖。

## 接入房间并试玩

复制合适角色，核对角色 ID、房间模型和互动对象。试玩确认外观和交谈对象。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作总页人物区

交付新增或修改的 NPC 时，在成品总页生成或更新这些角色的人物编辑区。

人物区沿用 [mod-page](../mod-page/SKILL.md) 的通用页面规则。方案页按当前设计稿预填名字和简介，沿用方案页反馈流程。已有工程时，从 `Game/Charator/<角色ID>.txt` 读取 `CharacterName.InputText` 和 `CharacterDes.InputText`。

每张 NPC 卡展示默认头像和场内形象。按 [角色外观页](../role-model-design/SKILL.md#制作角色外观页) 插入 `card`，用 `npc.<角色ID>.model` 保存外观选择。用「编辑角色外观」链接同目录的独立页。只在外观页编辑默认头像。

需要配置人物战斗属性或展示战斗 AI 时，按 [角色战斗能力](../character-battle-design/SKILL.md) 制作独立页，从对应人物卡链接。

房间有模型覆盖时，给 `tools/list-character-art.mjs` 加 `--room <房间.txt>` 读取 `roomInstances`。在房间页展示实例外观。人物卡保留角色记录的外观，并说明哪些房间另有设置。

可编辑的静态立绘按 [素材控件](../mod-page/SKILL.md#素材控件) 添加「生成提示词」，用角色 ID 和实际立绘字段定位。

总页人物区还提供名字和简介两个文本字段。分别使用 `name="npc.<角色ID>.name"` 和 `name="npc.<角色ID>.description"`，并加 `data-field-binding`。预填工程原文。简介字段存在而 `InputText` 为 `null` 时，预填为空白，仍提供「检查并保存」。面板为每个字段提供「检查并保存」。收到保存回执后，才能报告角色条目和中文本地化已更新。

已有 `TarKey` 时仍用同一控件。保存改动会为该字段登记独立翻译键，保留原翻译行及其他引用。

核对房间实例的 `Localization_OverrideName`。有显示名覆盖时，在名字字段旁用普通文字说明房间里显示的称呼。修改房间称呼请通过聊天发送。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对人物区的名字、简介和简体中文本地化。保存外观后重开总页，核对 `RoleModeName`、预览和外观页链接。若外观页仍指向旧外观，按 [角色外观页](../role-model-design/SKILL.md#制作角色外观页) 更新后再编辑头像。房间另有设置时，核对模型和称呼。

创建人物或修改默认姓名、外观、装备。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/Charator/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"Charator","id":"1"})`。按本次用途换用同类记录。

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

直接编辑后，对改动的文件运行 `check_es3_file`。按 [mod-creator 的单文件校验](../mod-creator/SKILL.md#单文件校验) 填写路径。全部改动完成后统一运行 `validate_mod`。

---
name: character-design
description: 制作或修改房间 NPC、选用已有角色条目、场内模型或头像，或制作模组总页的人物编辑区时使用。
---

# 选择和制作房间 NPC

新画、重画或直接使用玩家图片更换头像、静态立绘时，按 [character-art-design](../character-art-design/SKILL.md) 处理。只预览或待确认时保留原引用。登记新头像后，将新键写入目标 NPC 的 `CharacterIconReference`，核对人物区。

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 查角色和模型

已有角色沿用当前素材。需要选用已有模型或头像时，先找用途和外形最接近的原版素材，找不到时再查随包资料。

制作或修改房间 NPC 时，调用 `find_game_asset`，将 `kind` 设为 `character`，在 `keywords` 中填写关键词。用身份、外观、近义词或模型键查候选，读取角色条目和出场房间。

## 核对外观

查看场内模型预览，头像单独核对。缺图时记录可试玩的房间。

## 编写角色条目

在 `Game/Charator/<角色ID>.txt` 新建或修改角色条目，按 `Data.value.CharacterId` 定位。名字、简介和角色的头像、模型字段按实际记录写。实例位置和称呼覆盖写在所属房间的 `Design` 中，按 `room-design` 处理，并核对实例的 `RoleConfigId`。

**查例示范。** 参考《旧裁缝铺》的 `Game/Charator/900301.txt`。例如调用 `inspect_game_data({"action":"record","table":"Charator","id":"101"})` 读亚南的记录，核对 `CharacterId`、`CharacterName`、`CharacterDes` 和 `ModelPathReference`。

**按需求找样例。** 按角色身份、外观或模型键用 `find_game_asset` 找候选，再读匹配的 `Charator` 条目。需要参考角色在房间里的表现时，用 `RoleConfigId` 和该角色 ID 找出场实例，确认模型和称呼是否被房间覆盖。

## 接入房间并试玩

复制合适角色，核对角色 ID、房间模型和互动对象。试玩确认外观和交谈对象。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作总页人物区

交付新增或修改的 NPC 时，在成品总页生成或更新这些角色的人物编辑区。

人物区沿用 [mod-page](../mod-page/SKILL.md) 的通用页面规则。方案页按当前设计稿预填名字和简介，沿用方案页反馈流程。已有工程时，从 `Game/Charator/<角色ID>.txt` 读取 `CharacterName.InputText` 和 `CharacterDes.InputText`。

每张 NPC 卡展示当前头像和可核实的模型预览。用 `node tools/list-character-art.mjs <人物记录.txt> [StreamingAssets] [--room <房间.txt>]` 读取 `portrait` 和 `model`，内嵌 `previewFile`。没有头像时可展示模型。房间有模型覆盖时，传 `--room` 读取 `roomInstances`，在房间页展示实际使用的外观，人物资料卡按角色记录。无法核实当前模型时，按 [asset-design](../asset-design/SKILL.md) 查可用的参考图，并标明现有资源键和参考图来源。

成品总页为每个 NPC 提供头像下拉框。从工程或原版选外形相近的已有头像。给 `list-character-art.mjs` 加 `--portrait <候选键>`，可重复传入。用 `portraitOptions` 中能核实的头像，按 [素材控件](../mod-page/SKILL.md#素材控件) 绑定 `npc.<角色ID>.portrait`。预选当前头像。未配置头像时，保留预览位置，使用 `<option value="" disabled selected>未配置</option>`。只用预览图和下拉框的选中项表示当前头像。不要在说明、图片替代文本或选项名称中写死当前选择。场内模型只展示预览。

编辑器在头像下拉框旁自动提供「生成提示词」和「生成候选图」。可编辑的静态立绘按 [素材控件](../mod-page/SKILL.md#素材控件) 添加「生成提示词」，用角色 ID 和实际立绘字段定位。

总页人物区还提供名字和简介两个文本字段。分别使用 `name="npc.<角色ID>.name"` 和 `name="npc.<角色ID>.description"`，并加 `data-field-binding`。预填工程原文。简介字段存在而 `InputText` 为 `null` 时，预填为空白，仍提供「检查并保存」。面板为每个字段提供「检查并保存」。收到保存回执后，才能报告角色条目和中文本地化已更新。

已有 `TarKey` 时仍用同一控件。保存改动会为该字段登记独立翻译键，保留原翻译行及其他引用。

核对房间实例的 `Localization_OverrideName`。有显示名覆盖时，在名字字段旁用普通文字说明房间里显示的称呼。修改房间称呼请通过聊天发送。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对总页人物区的头像、名字、简介和简体中文本地化。保存头像后，重开总页，核对头像预览和 `CharacterIconReference`。房间有称呼覆盖时，检查页面上的说明。

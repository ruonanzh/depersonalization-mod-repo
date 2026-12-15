---
name: character-design
description: 制作或修改房间 NPC、选择角色条目、场内模型或头像，或制作模组总页的人物编辑区时使用。
---

# 选择和制作房间 NPC

调用前按 [占位符索引](../asset-design/SKILL.md#调用示例的占位符索引) 替换尖括号中的值。

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 查角色和模型

按 [asset-design 的「默认素材」](../asset-design/SKILL.md#默认素材) 先找用途和外形最接近的原版模型及头像。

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

总页人物区为每个 NPC 提供名字和简介两个写回字段。分别使用 `name="npc.<角色ID>.name"` 和 `name="npc.<角色ID>.description"`，并加 `data-field-binding`。预填工程原文。简介字段存在而 `InputText` 为 `null` 时，预填为空白，仍提供「检查并保存」。面板为每个字段提供「检查并保存」。收到保存回执后，才能报告角色条目和中文本地化已更新。

已有 `TarKey` 时仍用同一控件。保存改动会为该字段登记独立翻译键，保留原翻译行及其他引用。

核对房间实例的 `Localization_OverrideName`。有显示名覆盖时，在名字字段旁用普通文字说明房间里显示的称呼。修改房间称呼请通过聊天发送。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。核对总页人物区的名字、简介和简体中文本地化。房间有称呼覆盖时，检查页面上的说明。

## 人物美术提示词示例

调用 `generate_2d_asset` 时，`modDir` 填当前会话绑定的模组目录。

| 参数 | 静态立绘 | 头像 |
| --- | --- | --- |
| `type` | `npc` | `npc-icon` |
| 新图默认 `size` | `336x505` | `64x64` |

`size` 填最终在游戏中使用的 PNG 像素宽高。替换已有图片时，读取原图尺寸。工具按满足 Seedream 最低像素面积的最小整数倍率放大生成，再用 Unfake 缩小并像素化到指定尺寸。

**提示词组成**

1. **玩家的提示词**。逐字复制玩家的绘图要求。只有参考图时省略。
2. **玩家的参考图**。用 `playerReference` 传入，作为图二。没有玩家图时省略。
3. **有玩家参考图时增加的提示词**。有图二时，原样附上下面这段。

   ~~~text
   以图二的人物为主体。保留其五官、发型、服装、配饰和配色。玩家明确要求修改的部分按玩家要求绘制。
   ~~~

4. **游戏内风格参考图**。工具自动读取同类型的原版图作为图一。指定其他原版图时，用 `gameReference` 传入。
5. **固定提示词**。按立绘或头像选择下面的固定段。有无玩家图都使用同一段。

将第 1、3、5 项的文字依次拼成 `prompt`，各段之间空一行。第 2、4 项的图片路径只放在对应参数中。

### 静态立绘

~~~text
仅参考图一的绘画风格。使用清晰的轮廓线、大块平涂和硬边阴影绘制人物。简化五官、衣褶和材质细节。按玩家要求取景。只保留人物及其随身物件，背景透明。
~~~

**示例 · 玩家提供角色图，使用默认原版立绘**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "npc",
  "size": "336x505",
  "playerReference": "<player_reference_path>",
  "prompt": "用我这张图画女仆站立的全身，包括鞋。保留发带和腰间的钥匙串。\n\n以图二的人物为主体。保留其五官、发型、服装、配饰和配色。玩家明确要求修改的部分按玩家要求绘制。\n\n仅参考图一的绘画风格。使用清晰的轮廓线、大块平涂和硬边阴影绘制人物。简化五官、衣褶和材质细节。按玩家要求取景。只保留人物及其随身物件，背景透明。"
}
~~~

### 头像

~~~text
仅参考图一的绘画风格。使用清晰的轮廓线、大块平涂和硬边阴影绘制人物。采用头肩构图，突出五官和发型，头顶保留少量空间，背景透明。
~~~

**示例 · 玩家只提供文字，使用默认原版头像**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "npc-icon",
  "size": "64x64",
  "prompt": "画一位年轻的夜班调查员。他留着深色短卷发，衣领是橄榄绿。让脸略微转向一侧，露出左耳唯一的黄铜耳环。\n\n仅参考图一的绘画风格。使用清晰的轮廓线、大块平涂和硬边阴影绘制人物。采用头肩构图，突出五官和发型，头顶保留少量空间，背景透明。"
}
~~~

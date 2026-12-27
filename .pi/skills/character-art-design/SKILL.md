---
name: character-art-design
description: 绘制、重绘、预览或更换 NPC、调查员、伙伴的头像和人物静态立绘时使用。可直接采用玩家的成品图，也可单独交付图片。
---

# 制作人物头像和静态立绘

## 占位符

调用 `generate_2d_asset` 前，替换示例中尖括号内的值。

- `<mod_directory_name>`：当前会话绑定的模组目录名。例如目录为 `your_mods/night_train` 时，只填 `night_train`，保留示例中的 `your_mods/` 前缀。
- `<player_reference_path>`：玩家参考图的实际路径。使用相对工作区根目录的路径或本机绝对路径。没有玩家参考图时，省略 `playerReference`。
- 按请求中的人物和字段核对当前图。NPC 默认头像只改指定人物。共用外观在确认应用时自动分离，其他人物保持原样。

## 确定用途

按玩家要求确定头像或静态立绘。用头像作参考也能画全身立绘。
- 要求创作、重画或按参考图修改时，按下方提示词生成图片。
- 玩家说「直接使用原图」或「不要重绘」时，按「使用玩家的成品图」处理。本轮展示预览和影响范围后停下，等玩家在后续回复中确认再写入。

沿用会话绑定的模组目录。只画图或只预览时，未绑定就用 `create_mod_folder` 绑定目录，无需创建工程或人物记录。生成图片前，游戏路径未知时用 `try_set_game_dir` 核实。

## 人物美术提示词示例

收到 Editor 图片请求时，先读[静态图片候选](../static-art.md)，按其中的流程生成图片、制作 Mod Page 对照页并等待玩家确认。只按指定范围应用。下文的成品图和直接应用流程仅用于其他请求。

调用 `generate_2d_asset`。保留玩家原话，固定段由工具添加。

头像与全身立绘分别选择对应类型。只生成立绘时先展示，未指定写入目标不要更改人物。

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "npc-icon",
  "prompt": "画一位皱眉的夜班调查员，短卷发，戴黄铜耳环。"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "npc",
  "prompt": "穿深绿风衣的年轻调查员，手提旧皮箱。"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "npc-icon",
  "playerReference": "<player_reference_path>"
}
~~~

## 核对生成图

每次请求生成一张。回读 `rawPath` 和 `previewPath`，核对 `processing` 为 `unfake`、成图尺寸和透明背景。按玩家要求核对外形和构图。头像检查面部占比，立绘默认检查头顶和鞋子是否完整。生成或处理失败时说明原因，保留已有文件。玩家要求重画时再生成。

- 只画图或只看效果时，直接展示 `generate_2d_asset` 返回的 `previewPath` 成图，到此结束。跳过 `manage_mod_assets`。
- 玩家要求生成候选图或先确认再应用时，用 `manage_mod_assets` 的 `preview` 取得候选图，展示后等玩家确认。
- 玩家要求直接应用，或把绘图作为新建、修改人物的一部分时，核对成图后直接用 `generate_2d_asset` 返回的 `previewPath` 登记或替换，跳过 `preview` 和再次确认。
- 玩家后来要用已交付的单图时，直接用该图的 `previewPath` 登记或替换，跳过生图和 `preview`。

## 使用玩家的成品图

从聊天附件或批注取得本机路径或公开图片直链。跳过生图。用 `manage_mod_assets` 的 `preview` 准备成品图，头像传 `assetType: "npc-icon"`，静态立绘传 `assetType: "npc"`。玩家明确要求保留原尺寸时省略 `assetType`。展示最终预览，说明尺寸变化、目标人物和共用范围。成图无透明背景时说明背景会保留。

保留当前图。展示预览。说明要换哪些人物，等玩家确认这张图和范围。取消时保留原状。改选图片时重新预览。

## 登记或替换

写入前核对目标人物、字段和工程。工程尚未建立时，先由人物任务准备工程。预览失败、目标不明或只要求预览时保留原状。登记或替换时，把成图路径填入 `sourcePath`。玩家已确认预览时，填入 `preview` 返回的 `previewPath`，跳过生图和再次预览。

更换工程图片前，用 `manage_mod_assets` 的 `list` 核对使用者和共用文件的其他键。头像用类型 `1001`。静态立绘按目标字段核实类型。
- 只改一个 NPC 的默认头像时，用 `register` 登记新键，传 `type: 1001` 和 `npcPortrait`。其中 `characterId` 填人物 ID 数字，`modelName` 填当前外观名，`expectedKey` 填当前默认头像键，未配置填空字符串。工具同时写回头像并按需分离外观。按返回的 `modelName` 核对人物外观和保存回执，跳过手改工程引用。
- 其他原版素材、新增素材或只换部分使用者时，用 `register` 登记新键。
- 其他已有工程图片的全部使用者都要换图时，用 `replace` 沿用原键。登记有歧义时先查清。

回读工程中的 PNG 和登记。NPC 默认头像按 [role-model-design](../role-model-design/SKILL.md) 核对使用者并写回对应外观。其他图片将类型和资源键交回所属人物任务更新引用。

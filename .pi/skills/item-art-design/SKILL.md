---
name: item-art-design
description: 绘制、重绘、预览或更换物品图标时使用。可单独交付图片，也可直接采用玩家的成品图。
---

# 制作物品图标

## 占位符

调用 `generate_2d_asset` 前替换示例中的占位符。

- `<mod_directory_name>` 填当前模组目录名，保留 `your_mods/` 前缀。
- `<player_reference_path>` 填玩家参考图的工作区相对路径或本机绝对路径。
- `<目标>` 按来源页控件名 `item.<物品ID>.icon` 读取，核对目标记录和 `Data.value.IconPathReference`。

## 确定用途

只咨询时说明做法。画图或预览时沿用会话绑定的模组目录。未绑定时用 `create_mod_folder` 绑定，无需创建工程或记录。

玩家要直接使用原图时，转到「使用玩家的成品图」。要求创作或重画时，从聊天或来源页 `pi-page-feedback.controls` 的 `assetPrompt.<目标>` 读取绘图要求。游戏路径未知时，生成前用 `try_set_game_dir` 核实。

## 物品图标提示词示例

收到 Editor 指定字段的图片请求时，按[静态图片候选](../static-art.md)生成、展示和确认。只按指定范围应用。下文的成品图、直接应用和页面反馈流程仅用于其他请求。

调用 `generate_2d_asset`。保留玩家原话，固定段由工具添加。

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "item",
  "prompt": "画一支深红色旧钢笔，笔帽镶一圈黄铜。"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "item",
  "contentReference": "<player_reference_path>"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "item",
  "contentReference": "<当前图片路径>",
  "editCurrent": true,
  "prompt": "只把钢笔笔帽上的黄铜环加宽一点，笔杆还是原来的深红色。\n沿原铜环边缘向两侧略微加宽，接续原有金属高光。保留笔尖、笔夹、磨损痕迹和钢笔倾角。"
}
~~~

## 核对生成图

每次请求生成一张。回读 `rawPath` 和 `previewPath`，核对成图尺寸和玩家要求。需要缩小时核对 `processing` 为 `unfake`。检查透明背景和单个物件的轮廓。缩到背包尺寸后核对形状、材质和识别特征。生成或处理失败时说明原因，保留已有文件。玩家要求重画时再生成。

- 聊天里只要求画图时，展示 `generate_2d_asset` 返回的 `previewPath` 后结束。跳过 `manage_mod_assets`。
- 从页面点「生成候选图」或要求先确认时，把生成图的 `previewPath` 作为 `sourcePath` 交给 `manage_mod_assets` 的 `preview`，省略 `assetType` 以保留成图尺寸。展示候选图和影响范围，等玩家后续确认。
- 玩家要求直接应用、随制作任务配图或采用已交付的单图时，直接用生成图的 `previewPath` 登记或替换，跳过再次生成和预览。

## 使用玩家的成品图

从 `assetSource.<目标>`、聊天附件或批注取得本机路径或公开图片直链。跳过生图。用 `manage_mod_assets` 的 `preview` 传入 `sourcePath` 和 `assetType: "item"`。玩家明确要求保留原尺寸时省略 `assetType`。原图不透明时，说明背景会保留。展示最终预览，说明尺寸变化、目标和共用范围。本轮停下，等玩家在后续回复中确认图片和范围。取消或预览失败时保留原状。改选图片时重新预览。

## 登记或替换

页面请求在确认后重读当前页。目标、提示词或图片来源已变，或反馈已清除时，停止应用旧图。核对目标工程和记录。缺工程或目标不明时，保留成图并说明还缺什么。用 `manage_mod_assets` 的 `list` 查 `uses`、`sharedWith` 和 `hash`，在展示影响范围前核对共用文件的所有使用者。

`sourcePath` 填最终成图路径。已确认预览时，使用 `preview` 返回的 `previewPath`，跳过再次预览。物品图标默认类型为 `1004`，已有引用先核对实际类型。

- 新增图片、改用自制图替代原版或只改部分使用者时，用 `register` 登记新键。只更新目标记录 `Data.value.IconPathReference` 中的 `ReferenceType` 和 `Key`。
- 已有工程图片的全部使用者都要换图时，用 `replace` 沿用原键，`expectedHash` 填查到的哈希值。

回读工程 PNG、登记和引用。只改部分使用者时，核对其他使用者保持原状。按工程值更新目标页面的预览和候选，保留无关草稿。校验工程后，只清除本次已处理的反馈，保留生成提示词。

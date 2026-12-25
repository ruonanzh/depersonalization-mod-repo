---
name: module-art-design
description: 绘制、重绘、预览或更换模块封面时使用。可单独交付图片，也可直接采用玩家的成品图。
---

# 制作模块封面

## 占位符

调用 `generate_2d_asset` 前替换示例中的占位符。

- `<mod_directory_name>` 填当前模组目录名，保留 `your_mods/` 前缀。
- `<player_reference_path>` 填玩家参考图的工作区相对路径或本机绝对路径。
- `<目标>` 按来源页控件名 `module/<模块键>/cover` 读取，核对目标记录和 `Module.value.IntroduceConfig.ModuleCoverReference`。

## 确定用途

只咨询时说明做法。画图或预览时沿用会话绑定的模组目录。未绑定时用 `create_mod_folder` 绑定，无需创建工程或记录。

玩家要直接使用原图时，转到「使用玩家的成品图」。要求创作或重画时，从聊天或来源页 `pi-page-feedback.controls` 的 `assetPrompt.<目标>` 读取绘图要求。游戏路径未知时，生成前用 `try_set_game_dir` 核实。

## 模块封面提示词示例

收到 Editor 指定字段的图片请求时，按[静态图片候选](../static-art.md)生成、展示和确认。只按指定范围应用。下文的成品图、直接应用和页面反馈流程仅用于其他请求。

调用 `generate_2d_asset`。保留玩家原话，固定段由工具添加。

替换已有封面时，给 `size` 传入原图宽高。需要文字时明确写出内容和位置。

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "cover",
  "prompt": "风暴里的孤岛灯塔，窗里透出暖光。"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "cover",
  "contentReference": "<player_reference_path>"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "cover",
  "contentReference": "<当前图片路径>",
  "editCurrent": true,
  "prompt": "把灯塔窗口的冷光调成暖黄，天空还是现在的颜色。\n仅修改窗格透出的光和相邻墙面的微弱反光。保持塔身轮廓、云层、海浪和原有标题位置。"
}
~~~

## 核对生成图

每次请求生成一张。回读 `rawPath` 和 `previewPath`，核对成图尺寸和玩家要求。需要缩小时核对 `processing` 为 `unfake`。检查竖版插画是否铺满画布。缩成小图后核对主体是否清晰。生成或处理失败时说明原因，保留已有文件。玩家要求重画时再生成。

- 聊天里只要求画图时，展示 `generate_2d_asset` 返回的 `previewPath` 后结束。跳过 `manage_mod_assets`。
- 从页面点「生成候选图」或要求先确认时，把生成图的 `previewPath` 作为 `sourcePath` 交给 `manage_mod_assets` 的 `preview`，省略 `assetType` 以保留成图尺寸。展示候选图和影响范围，等玩家后续确认。
- 玩家要求直接应用、随制作任务配图或采用已交付的单图时，直接用生成图的 `previewPath` 登记或替换，跳过再次生成和预览。

## 使用玩家的成品图

从 `assetSource.<目标>`、聊天附件或批注取得本机路径或公开图片直链。跳过生图。用 `manage_mod_assets` 的 `preview` 传入 `sourcePath` 和 `assetType: "cover"`。玩家明确要求保留原尺寸时省略 `assetType`。展示最终预览，说明尺寸变化、目标和共用范围。本轮停下，等玩家在后续回复中确认图片和范围。取消或预览失败时保留原状。改选图片时重新预览。

## 登记或替换

页面请求在确认后重读当前页。目标、提示词或图片来源已变，或反馈已清除时，停止应用旧图。核对目标工程和记录。缺工程或目标不明时，保留成图并说明还缺什么。用 `manage_mod_assets` 的 `list` 查 `uses`、`sharedWith` 和 `hash`，在展示影响范围前核对共用文件的所有使用者。

`sourcePath` 填最终成图路径。已确认预览时，使用 `preview` 返回的 `previewPath`，跳过再次预览。模块封面默认类型为 `1009`，已有引用先核对实际类型。

- 新增图片、改用自制图替代原版或只改部分使用者时，用 `register` 登记新键。只更新目标记录 `Module.value.IntroduceConfig.ModuleCoverReference` 中的 `ReferenceType` 和 `Key`。
- 已有工程图片的全部使用者都要换图时，用 `replace` 沿用原键，`expectedHash` 填查到的哈希值。

回读工程 PNG、登记和引用。只改部分使用者时，核对其他使用者保持原状。按工程值更新目标页面的预览和候选，保留无关草稿。校验工程后，只清除本次已处理的反馈，保留生成提示词。

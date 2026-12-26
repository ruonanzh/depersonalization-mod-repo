---
name: room-art-design
description: 绘制、重绘、预览或更换探索房间整景和物件贴图时使用。可单独交付图片，也可直接采用玩家的成品图。
---

# 制作探索房间整景和物件贴图

## 制作整景

制作整景时先建议游戏尺寸。小房间 288×320，标准房间 416×352，横向街道 672×416，大型场景 1056×608，也可自定。室外用 `room-exterior`。

`generate_2d_asset`

~~~json
{"modDir":"your_mods/示例","type":"room-interior","size":"416x352","prompt":"海边诊所，一张病床和一把木椅。"}
~~~

~~~json
{"modDir":"your_mods/示例","type":"room-exterior","size":"672x416","prompt":"海港旧货店外的石板路，左边一盏路灯，右边两个分开放的木箱。"}
~~~

用 Mod Page 并排展示原图和处理图。看图列出适合独立移动、替换或互动的物件。同类物件按位置分别列出，墙面、地面等保留在底图。告诉玩家最多输出几张图（含底图），按输出计费。玩家可以增减清单。等玩家后续明确同意，再用该版原图和确认的清单拆分入库。取消就停止。入库后告诉玩家，在场景模板的素材库中选择『整套场景』，点击『按原图摆放』，检查后保存。不要直接修改模板。

`split_room_art({modDir:"your_mods/示例",sourcePath:"<rawPath>",objects:["病床","木椅"]})`

`split_room_art({modDir:"your_mods/示例",sourcePath:"<rawPath>",objects:["左侧轿车","墙上邮筒","左下角路灯","右下角左边的木箱","右下角右边的木箱"]})`

## 占位符

调用 `generate_2d_asset` 前替换示例中的占位符。

- `<mod_directory_name>` 填当前模组目录名，保留 `your_mods/` 前缀。
- `<player_reference_path>` 填玩家参考图路径。使用工作区相对路径或本机绝对路径。
- `<width>x<height>` 填目标原图的像素宽高。
- `<目标>` 从来源页控件名读取，格式为 `room/<模块目录>/<房间键>/<组件_ES3Ref>/SpriteTexture`。核对房间文件和实际引用的 `Game/SceneTemplate/<模板>.txt`。按渲染组件的 `_ES3Ref` 原字符串查 `Config.SpriteTexture`。不要转成数字或使用物件节点的编号。没有唯一匹配时停止。只处理独立静态图。跳过图集、动画和全景。仅在 `EffectSetConfig` 未启用、`Config.SpriteTexture.Key` 非空且已核实实际显示该图时提供替换控件和写回。遇到预制件覆盖或引用未确认时只展示。模板共用时先列出受影响的房间。只改本房时先核实已分开引用的模板，否则停止写入。

## 确定用途

只咨询时说明做法。画图或预览时沿用会话绑定的模组目录。未绑定时用 `create_mod_folder` 绑定，无需创建工程或记录。

玩家要直接使用原图时，转到「使用玩家的成品图」。要求创作或重画时，从聊天或来源页 `pi-page-feedback.controls` 的 `assetPrompt.<目标>` 读取绘图要求。

已有记录沿用现图。需要选图时，用 `find_game_asset` 的 `kind=room` 查同视角、同用途的探索房间或物件。查看详情和可用预览时，只传 `kind="room"` 和返回的 `roomId`。按 `roomStructure` 在 `roomRecords` 中定位物件和渲染组件。检查 `Config.SpriteTexture`、`sprite._ES3Ref` 或预制件的贴图来源。取得实际键后，用 `find_game_asset({"kind":"image","keywords":["flower_shelf_1"]})` 这类查询核对贴图登记（`1021`）。不能把对象引用编号当作资源键。未核实可写字段和键时不替换。用 `preview_mod_room` 核对当前布局。

先查原版，缺图时查随包工程。复用前核对 `ReferenceType`、`Key`、目标字段和工程内同键登记。`fileAvailable=false` 只表示未找到独立文件。关键词搜索只返回文字。展示时用可读取的图片或预览。取不到时说明缺项。

## 探索房间物件贴图提示词示例

收到 Editor 图片请求时，先读[静态图片候选](../static-art.md)，按其中的流程生成图片、制作 Mod Page 对照页并等待玩家确认。只按指定范围应用。下文的成品图、直接应用和页面反馈流程仅用于其他请求。

调用 `generate_2d_asset`。保留玩家原话，固定段由工具添加。

按目标画幅替换示例尺寸。

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "room-object",
  "size": "40x21",
  "prompt": "旧木箱，铜锁生锈，左上方受光。"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "room-object",
  "size": "40x21",
  "playerReference": "<player_reference_path>"
}
~~~

## 核对生成图

每次请求生成一张。回读 `rawPath` 和 `previewPath`，核对成图尺寸和玩家要求。需要缩小时核对 `processing` 为 `unfake`。检查实际透明通道、透明边界和底部对齐。背景不透明、轮廓裁切或位置偏移时指出问题，暂停应用。生成或处理失败时说明原因，保留已有文件。玩家要求重画时再生成。

- 聊天里只要求画图时，展示 `generate_2d_asset` 返回的 `previewPath` 后结束。跳过 `manage_mod_assets`。
- 从页面点「生成候选图」或要求先确认时，把生成图的 `previewPath` 作为 `sourcePath` 交给 `manage_mod_assets` 的 `preview`，省略 `assetType` 以保留成图尺寸。展示候选图和影响范围，等玩家后续确认。
- 玩家要求直接应用、随制作任务配图或采用已交付的单图时，直接用生成图的 `previewPath` 登记或替换，跳过再次生成和预览。

## 使用玩家的成品图

从 `assetSource.<目标>`、聊天附件或批注取得本机路径或公开图片直链。跳过生图。用 `manage_mod_assets` 的 `preview` 传入 `sourcePath`，省略 `assetType`。展示最终预览，说明尺寸变化、目标和共用范围。本轮停下，等玩家在后续回复中确认图片和范围。取消或预览失败时保留原状。改选图片时重新预览。

## 登记或替换

页面请求在确认后重读当前页。目标、提示词或图片来源已变，或反馈已清除时，停止应用旧图。核对目标工程和记录。缺工程或目标不明时，保留成图并说明还缺什么。用 `manage_mod_assets` 的 `list` 查 `uses`、`sharedWith` 和 `hash`，在展示影响范围前核对共用文件的所有使用者。

`sourcePath` 填最终成图路径。已确认预览时，使用 `preview` 返回的 `previewPath`，跳过再次预览。按原引用或同类原版记录核对实际类型，不能从生成类型推断资源类型。原引用或共用范围已变时停止并重新确认。

- 新增图片、改用自制图替代原版或只改部分使用者时，用 `register` 登记新键。只更新 `Config.SpriteTexture` 中的 `ReferenceType` 和 `Key`。
- 已有工程图片的全部使用者都要换图时，用 `replace` 沿用原键，`expectedHash` 填查到的哈希值。

回读工程 PNG、登记和引用。只改部分使用者时，核对其他使用者保持原状。运行 `validate_mod`。用 `preview_mod_room` 重建预览，从全景核对物件边界、落脚位置及互动点，保留原变换。按工程值更新目标页面的预览。

页面应用成功后，把生成提示词原话保存在对应的 `textarea` 正文中，按 HTML 文本转义。从 `pi-page-feedback.controls` 删除仍与本次请求匹配的 `assetPrompt.<目标>` 或 `assetSource.<目标>`。保留其他草稿和批注。重读页面，核对提示词仍在文本框里，本次请求已清除。

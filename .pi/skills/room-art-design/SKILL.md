---
name: room-art-design
description: 绘制、重绘、预览或更换探索房间物件贴图时使用。可单独交付图片，也可直接采用玩家的成品图。
---

# 制作探索房间物件贴图

## 占位符

调用 `generate_2d_asset` 前替换示例中的占位符。

- `<mod_directory_name>` 填当前模组目录名，保留 `your_mods/` 前缀。
- `<player_reference_path>` 填玩家参考图路径。`<style_reference_path>` 填已核实的原版参考图路径。使用工作区相对路径或本机绝对路径。
- `<width>x<height>` 填目标原图的像素宽高。
- `<目标>` 从来源页控件名读取，格式为 `room/<模块目录>/<房间键>/<组件_ES3Ref>/SpriteTexture`。核对房间文件和实际引用的 `Game/SceneTemplate/<模板>.txt`。按渲染组件的 `_ES3Ref` 原字符串查 `Config.SpriteTexture`。不要转成数字或使用物件节点的编号。没有唯一匹配时停止。只处理独立静态图。跳过图集、动画和全景。仅在 `EffectSetConfig` 未启用、`Config.SpriteTexture.Key` 非空且已核实实际显示该图时提供替换控件和写回。遇到预制件覆盖或引用未确认时只展示。模板共用时先列出受影响的房间。只改本房时先核实已分开引用的模板，否则停止写入。

## 确定用途

只咨询时说明做法。画图或预览时沿用会话绑定的模组目录。未绑定时用 `create_mod_folder` 绑定，无需创建工程或记录。

玩家要直接使用原图时，转到「使用玩家的成品图」。要求创作或重画时，从聊天或来源页 `pi-page-feedback.controls` 的 `assetPrompt.<目标>` 读取绘图要求。

已有记录沿用现图。需要选图时，用 `find_game_asset` 的 `kind=room` 查同视角、同用途的探索房间或物件。查看详情和可用预览时，只传 `kind="room"` 和返回的 `roomId`。按 `roomStructure` 在 `roomRecords` 中定位物件和渲染组件。检查 `Config.SpriteTexture`、`sprite._ES3Ref` 或预制件的贴图来源。取得实际键后，用 `find_game_asset({"kind":"image","keywords":["flower_shelf_1"]})` 这类查询核对贴图登记（`1021`）。不能把对象引用编号当作资源键。未核实可写字段和键时不替换。用 `preview_mod_room` 核对当前布局。

先查原版，缺图时查随包工程。复用前核对 `ReferenceType`、`Key`、目标字段和工程内同键登记。`fileAvailable=false` 只表示未找到独立文件。关键词搜索只返回文字。展示时用可读取的图片或预览，重绘时先核实参考图文件的内容和尺寸。取不到时说明缺项。

## 探索房间物件贴图提示词示例

生成类型用 `general`。用 `size` 指定最终画幅。默认将 `background` 设为 `transparent`。新图按已核实的同用途原图确定画幅。未确认尺寸时先核实，不能用放大预览代替原图。没有默认风格参考图。纯文字时不写图序。玩家要求保留原布局或对齐时，优先用已核实的现图作参考。用原始底图或独立贴图，跳过带标记的叠加图和整房全景。

1. **玩家的提示词**。逐字复制玩家的绘图要求。只有参考图时省略。
2. **玩家的参考图**。用 `playerReference` 传入。只传玩家图时是图一。同时传原版图和玩家图时，玩家图是图二。
3. **有玩家参考图时增加的提示词**。没有玩家图时省略。玩家图是图一时用「以图一的玩家参考图为主，按玩家提示保留或修改画面内容。」玩家图是图二时用下段。

   ~~~text
   取图二的主体和画面内容，按图一的画风重绘。按玩家原话修改指定的部分。
   ~~~

4. **游戏内风格参考图**。按需用 `gameReference` 传原版图作为图一。省略时工具不自动添加原版图。
5. **固定提示词**。有无玩家图都使用下方固定段。

按第 1、3、5 项的顺序拼成 `prompt`，各段之间空一行。图片路径只放在对应参数中。第 3、5 项与玩家明确要求冲突时，以玩家要求为准，只省略冲突的内容。

~~~text
以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。
未指定画风时，用像素风绘制单个场景物件。保持原物件的观察角度、占画比例、四周透明边界和底部对齐位置。轮廓完整，背景透明。不要画地板、其他摆设、互动标记或棋盘格。
~~~

**示例 · 只提供文字**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "background": "transparent",
  "size": "<width>x<height>",
  "prompt": "画一只落地木箱。左上方受光，黄铜锁扣泛着绿锈。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用像素风绘制单个场景物件。保持原物件的观察角度、占画比例、四周透明边界和底部对齐位置。轮廓完整，背景透明。不要画地板、其他摆设、互动标记或棋盘格。"
}
~~~

**示例 · 只传原版参考图**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "background": "transparent",
  "size": "<width>x<height>",
  "gameReference": "<style_reference_path>",
  "prompt": "画一只医药箱。参考图一的箱盖透视和金属包角，把提手改成皮带。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用像素风绘制单个场景物件。保持原物件的观察角度、占画比例、四周透明边界和底部对齐位置。轮廓完整，背景透明。不要画地板、其他摆设、互动标记或棋盘格。"
}
~~~

**示例 · 玩家参考图和修改要求**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "background": "transparent",
  "size": "<width>x<height>",
  "playerReference": "<player_reference_path>",
  "prompt": "把我图中的工具箱改成褪色的蓝色，保留右下角的凹痕。\n\n以图一的玩家参考图为主，按玩家提示保留或修改画面内容。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用像素风绘制单个场景物件。保持原物件的观察角度、占画比例、四周透明边界和底部对齐位置。轮廓完整，背景透明。不要画地板、其他摆设、互动标记或棋盘格。"
}
~~~

**示例 · 同时提供原版和玩家参考图**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "background": "transparent",
  "size": "<width>x<height>",
  "playerReference": "<player_reference_path>",
  "prompt": "照我的草图画一只旧旅行箱，箱盖上贴两张磨损的车票。\n\n取图二的主体和画面内容，按图一的画风重绘。按玩家原话修改指定的部分。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用像素风绘制单个场景物件。保持原物件的观察角度、占画比例、四周透明边界和底部对齐位置。轮廓完整，背景透明。不要画地板、其他摆设、互动标记或棋盘格。",
  "gameReference": "<style_reference_path>"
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

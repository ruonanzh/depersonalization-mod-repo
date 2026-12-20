---
name: text-room-art-design
description: 绘制、重绘、预览或更换文字房背景时使用。可单独交付图片，也可直接采用玩家的成品图。
---

# 制作文字房背景

## 占位符

调用 `generate_2d_asset` 前替换示例中的占位符。

- `<mod_directory_name>` 填当前模组目录名，保留 `your_mods/` 前缀。
- `<player_reference_path>` 填玩家参考图路径。`<style_reference_path>` 填已核实的原版参考图路径。使用工作区相对路径或本机绝对路径。
- `<width>x<height>` 填目标原图的像素宽高。
- `<目标>` 从来源页控件名读取。默认背景用 `text-room/<模块目录>/<房间键>/DefaultRoomCover`，条件背景用 `text-room/<模块目录>/<房间键>/TriggerDatas/<下标>/RoomCoverRes`。下标从零开始，保留原数组位置，跳过空项时不重排。核对 `Room.value.ResTrigger.DefaultRoomCover` 或 `Room.value.ResTrigger.TriggerDatas[下标].RoomCoverRes`。

## 确定用途

只咨询时说明做法。画图或预览时沿用会话绑定的模组目录。未绑定时用 `create_mod_folder` 绑定，无需创建工程或记录。

玩家要直接使用原图时，转到「使用玩家的成品图」。要求创作或重画时，从聊天或来源页 `pi-page-feedback.controls` 的 `assetPrompt.<目标>` 读取绘图要求。

已有记录沿用现图。需要选图时，用 `inspect_game_data` 的 `samples` 定位模块，查地点、视角和氛围相近的文字房。读取 `Room.value.ResTrigger.DefaultRoomCover` 或 `Room.value.ResTrigger.TriggerDatas[下标].RoomCoverRes`。例如用 `find_game_asset({"kind":"image","keywords":["cg_syht_scene_cangchuqu"]})` 查《朔月黑塔》`Room/CANGCHUOU.txt` 的背景登记（`1013`）。`kind=room` 用于探索房间。用 `preview_mod_room` 核对当前工程的默认背景和条件背景。

先查原版，缺图时查随包工程。复用前核对 `ReferenceType`、`Key`、目标字段和工程内同键登记。`fileAvailable=false` 只表示未找到独立文件。关键词搜索只返回文字。展示时用可读取的图片或预览，重绘时先核实参考图文件的内容和尺寸。取不到时说明缺项。

## 文字房背景提示词示例

生成类型用 `general`。用 `size` 指定最终画幅。新图按已核实的同用途原图确定画幅。未确认尺寸时先核实，不能用放大预览代替原图。没有默认风格参考图。纯文字时不写图序。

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
未指定画风时，用低饱和的像素风绘制背景。保持视角一致，让场景连续铺满画布直到最底边。对白区域延续场景的颜色、光影和纹理，减少细节和对比度。不要添加白条、纯色面板、人物、文字、边框或界面元素。
~~~

**示例 · 只提供文字，灯务所，原图为 202 × 360 像素**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "size": "202x360",
  "prompt": "画一间狭长的灯务所。雨水打在窗上，桌上有一盏暖黄色的灯。画面下方三分之一少画锐利细节，给对白留出位置。用水彩绘制背景，保留柔和的晕染和可见的纸纹。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用低饱和的像素风绘制背景。保持视角一致，让场景连续铺满画布直到最底边。对白区域延续场景的颜色、光影和纹理，减少细节和对比度。不要添加白条、纯色面板、人物、文字、边框或界面元素。"
}
~~~

**示例 · 只传原版参考，旅店走廊**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "size": "<width>x<height>",
  "gameReference": "<style_reference_path>",
  "prompt": "画一条停电的旅店走廊。走廊远端只有一盏小应急灯。参考图一的视角高度、透视和房门比例。画面下方少画细节。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用低饱和的像素风绘制背景。保持视角一致，让场景连续铺满画布直到最底边。对白区域延续场景的颜色、光影和纹理，减少细节和对比度。不要添加白条、纯色面板、人物、文字、边框或界面元素。"
}
~~~

**示例 · 玩家参考图和修改要求，配电室**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "size": "<width>x<height>",
  "playerReference": "<player_reference_path>",
  "prompt": "用这张配电室背景，只把时间改到黎明前。让一道狭窄的冷光从门缝照进来。\n\n以图一的玩家参考图为主，按玩家提示保留或修改画面内容。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用低饱和的像素风绘制背景。保持视角一致，让场景连续铺满画布直到最底边。对白区域延续场景的颜色、光影和纹理，减少细节和对比度。不要添加白条、纯色面板、人物、文字、边框或界面元素。"
}
~~~

**示例 · 同时提供原版和玩家参考图，候船厅**

~~~json
{
  "modDir": "your_mods/<mod_directory_name>",
  "type": "general",
  "size": "<width>x<height>",
  "playerReference": "<player_reference_path>",
  "prompt": "照着我的草图画候船厅，保留靠窗的长椅。\n\n取图二的主体和画面内容，按图一的画风重绘。按玩家原话修改指定的部分。\n\n以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用低饱和的像素风绘制背景。保持视角一致，让场景连续铺满画布直到最底边。对白区域延续场景的颜色、光影和纹理，减少细节和对比度。不要添加白条、纯色面板、人物、文字、边框或界面元素。",
  "gameReference": "<style_reference_path>"
}
~~~

## 核对生成图

每次请求生成一张。回读 `rawPath` 和 `previewPath`，核对成图尺寸和玩家要求。需要缩小时核对 `processing` 为 `unfake`。核对视角和取景，检查背景是否延伸到底边。若有白条或面板，展示时指出问题。生成或处理失败时说明原因，保留已有文件。玩家要求重画时再生成。

- 聊天里只要求画图时，展示 `generate_2d_asset` 返回的 `previewPath` 后结束。跳过 `manage_mod_assets`。
- 从页面点「生成候选图」或要求先确认时，把生成图的 `previewPath` 作为 `sourcePath` 交给 `manage_mod_assets` 的 `preview`，省略 `assetType` 以保留成图尺寸。展示候选图和影响范围，等玩家后续确认。
- 玩家要求直接应用、随制作任务配图或采用已交付的单图时，直接用生成图的 `previewPath` 登记或替换，跳过再次生成和预览。

## 使用玩家的成品图

从 `assetSource.<目标>`、聊天附件或批注取得本机路径或公开图片直链。跳过生图。用 `manage_mod_assets` 的 `preview` 传入 `sourcePath`，省略 `assetType`。展示最终预览，说明尺寸变化、目标和共用范围。本轮停下，等玩家在后续回复中确认图片和范围。取消或预览失败时保留原状。改选图片时重新预览。

## 登记或替换

页面请求在确认后重读当前页。目标、提示词或图片来源已变，或反馈已清除时，停止应用旧图。核对目标工程和记录。缺工程或目标不明时，保留成图并说明还缺什么。用 `manage_mod_assets` 的 `list` 查 `uses`、`sharedWith` 和 `hash`，在展示影响范围前核对共用文件的所有使用者。

`sourcePath` 填最终成图路径。已确认预览时，使用 `preview` 返回的 `previewPath`，跳过再次预览。按原引用或同类原版记录核对实际类型，不能从生成类型推断资源类型。条件或下标已变时停止并重新定位。

- 新增图片、改用自制图替代原版或只改部分使用者时，用 `register` 登记新键。只更新 `Room.value.ResTrigger.DefaultRoomCover` 或 `Room.value.ResTrigger.TriggerDatas[下标].RoomCoverRes` 中的 `ReferenceType` 和 `Key`。
- 已有工程图片的全部使用者都要换图时，用 `replace` 沿用原键，`expectedHash` 填查到的哈希值。

回读工程 PNG、登记和引用。只改部分使用者时，核对其他使用者保持原状。校验工程，按工程值更新目标页面的预览。

页面应用成功后，把生成提示词原话保存在对应的 `textarea` 正文中，按 HTML 文本转义。从 `pi-page-feedback.controls` 删除仍与本次请求匹配的 `assetPrompt.<目标>` 或 `assetSource.<目标>`。保留其他草稿和批注。重读页面，核对提示词仍在文本框里，本次请求已清除。

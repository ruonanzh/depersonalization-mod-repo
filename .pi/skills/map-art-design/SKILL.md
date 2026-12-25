---
name: map-art-design
description: 绘制、重绘、预览或更换区域地图底图时使用。可单独交付图片，也可直接采用玩家的成品图。
---

# 制作区域地图底图

## 占位符

调用 `generate_2d_asset` 前替换示例中的占位符。

- `<mod_directory_name>` 填当前模组目录名，保留 `your_mods/` 前缀。
- `<player_reference_path>` 填玩家参考图路径。`<style_reference_path>` 填已核实的原版参考图路径。使用工作区相对路径或本机绝对路径。
- `<width>x<height>` 填目标原图的像素宽高。
- `<目标>` 从来源页控件名读取，格式为 `map/<模块目录>/<房间键>/DefaultMapBg`。核对地图房的 `Room.value.MapBgTrigger.DefaultMapBg`。用 `node tools/list-map-fields.mjs <地图房文件>` 查画布和点位。只处理默认底图，保留条件底图。

## 确定用途

只咨询时说明做法。画图或预览时沿用会话绑定的模组目录。未绑定时用 `create_mod_folder` 绑定，无需创建工程或记录。

玩家要直接使用原图时，转到「使用玩家的成品图」。要求创作或重画时，从聊天或来源页 `pi-page-feedback.controls` 的 `assetPrompt.<目标>` 读取绘图要求。

已有记录沿用现图。需要选图时，从布局和画幅相近的原版地图房读取 `Room.value.MapBgTrigger.DefaultMapBg`。例如对照 `MOWUGUIYIZHE/Room/PULUOWEISIDENGCHENGOU.txt`，用 `find_game_asset({"kind":"image","keywords":["mapPanel_map_1"]})` 查底图登记（`1020`）。用 `preview_mod_room` 核对当前工程的布局。

先查原版，缺图时查随包工程。复用前核对 `ReferenceType`、`Key`、目标字段和工程内同键登记。`fileAvailable=false` 只表示未找到独立文件。关键词搜索只返回文字。展示时用可读取的图片或预览，重绘时先核实参考图文件的内容和尺寸。取不到时说明缺项。

## 区域地图底图提示词示例

收到 Editor 指定字段的图片请求时，按[静态图片候选](../static-art.md)生成、展示和确认。只按指定范围应用。下文的成品图、直接应用和页面反馈流程仅用于其他请求。

调用 `generate_2d_asset`。保留玩家原话，固定段由工具添加。

核对地图方向、视角和道路密度。不要照搬其他地图的街区。 用 `find_game_asset` 查询本体，核对登记和预览。下例的 `gameReference` 仅示范已选的原版资源。换成目标对应的类型和键，或已提取的同类游戏图片路径。

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "map",
  "gameReference": "1020:mapPanel_map_1",
  "prompt": "画一张雨夜港口地图，沿海岸布置道路。"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "map",
  "gameReference": "1020:mapPanel_map_1",
  "contentReference": "<player_reference_path>"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "map",
  "gameReference": "1020:mapPanel_map_1",
  "contentReference": "<当前图片路径>",
  "editCurrent": true,
  "prompt": "把这张海港地图改成雨夜，所有路口和建筑都要对得上。\n只调整夜色、湿润路面的反光和已有灯光。保持海岸线、道路中心线、交叉口、桥梁、建筑和各节点落点完全对齐，不把节点画入底图。"
}
~~~

## 核对生成图

每次请求生成一张。回读 `rawPath` 和 `previewPath`，核对成图尺寸和玩家要求。需要缩小时核对 `processing` 为 `unfake`。对照点位叠加图，核对道路与地标。底图内不得重复绘制点位。生成或处理失败时说明原因，保留已有文件。玩家要求重画时再生成。

- 聊天里只要求画图时，展示 `generate_2d_asset` 返回的 `previewPath` 后结束。跳过 `manage_mod_assets`。
- 从页面点「生成候选图」或要求先确认时，把生成图的 `previewPath` 作为 `sourcePath` 交给 `manage_mod_assets` 的 `preview`，省略 `assetType` 以保留成图尺寸。展示候选图和影响范围，等玩家后续确认。
- 玩家要求直接应用、随制作任务配图或采用已交付的单图时，直接用生成图的 `previewPath` 登记或替换，跳过再次生成和预览。

## 使用玩家的成品图

从 `assetSource.<目标>`、聊天附件或批注取得本机路径或公开图片直链。跳过生图。用 `manage_mod_assets` 的 `preview` 传入 `sourcePath`，省略 `assetType`。展示最终预览，说明尺寸变化、目标和共用范围。本轮停下，等玩家在后续回复中确认图片和范围。取消或预览失败时保留原状。改选图片时重新预览。

## 登记或替换

页面请求在确认后重读当前页。目标、提示词或图片来源已变，或反馈已清除时，停止应用旧图。核对目标工程和记录。缺工程或目标不明时，保留成图并说明还缺什么。用 `manage_mod_assets` 的 `list` 查 `uses`、`sharedWith` 和 `hash`，在展示影响范围前核对共用文件的所有使用者。

`sourcePath` 填最终成图路径。已确认预览时，使用 `preview` 返回的 `previewPath`，跳过再次预览。按原引用或同类原版记录核对实际类型，不能从生成类型推断资源类型。原引用或共用范围已变时停止并重新确认。

- 新增图片、改用自制图替代原版或只改部分使用者时，用 `register` 登记新键。只更新 `Room.value.MapBgTrigger.DefaultMapBg` 中的 `ReferenceType` 和 `Key`。
- 已有工程图片的全部使用者都要换图时，用 `replace` 沿用原键，`expectedHash` 填查到的哈希值。

回读工程 PNG、登记和引用。只改部分使用者时，核对其他使用者保持原状。运行 `validate_mod`。用 `preview_mod_room` 重建预览，核对点位、点击位置和跳转保持不变。按工程值更新目标页面的预览。

页面应用成功后，把生成提示词原话保存在对应的 `textarea` 正文中，按 HTML 文本转义。从 `pi-page-feedback.controls` 删除仍与本次请求匹配的 `assetPrompt.<目标>` 或 `assetSource.<目标>`。保留其他草稿和批注。重读页面，核对提示词仍在文本框里，本次请求已清除。

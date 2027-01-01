---
name: map-art-design
description: 绘制、重绘、预览或更换区域地图和传送地图底图时使用。可单独交付图片，也可直接采用玩家的成品图。
---

# 制作区域地图和传送地图底图

传送地图按 Editor 指定的文件、图层和尺寸处理。使用场景模板时，先说明影响范围。按原图层的实际引用换图。新增底图用地图背景（1020），保留其他图层、地点和事件。没有指定尺寸时，先看目标原图。下文的 `MapBgTrigger` 只用于区域地图。传送地图用 `preview_mod_room` 预览目标分支，核对底图和地点的相对位置。

## 占位符

调用 `generate_2d_asset` 前替换示例中的占位符。

- `<mod_directory_name>` 填当前模组目录名，保留 `your_mods/` 前缀。
- `<player_reference_path>` 填玩家参考图路径。使用工作区相对路径或本机绝对路径。
- `<width>x<height>` 填目标原图的像素宽高。
- 核对地图房的 `Room.value.MapBgTrigger.DefaultMapBg`。用 `node tools/list-map-fields.mjs <地图房文件>` 查画布和点位。只处理默认底图，保留条件底图。

## 确定用途

只咨询时说明做法。画图或预览时沿用会话绑定的模组目录。未绑定时用 `create_mod_folder` 绑定，无需创建工程或记录。

玩家要直接使用原图时，转到「使用玩家的成品图」。要求创作或重画时，按玩家原话绘图。

已有记录沿用现图。需要选图时，从布局和画幅相近的原版地图房读取 `Room.value.MapBgTrigger.DefaultMapBg`。例如对照 `MOWUGUIYIZHE/Room/PULUOWEISIDENGCHENGOU.txt`，用 `find_game_asset({"kind":"image","keywords":["mapPanel_map_1"]})` 查底图登记（`1020`）。用 `preview_mod_room` 核对当前工程的布局。

先查原版，缺图时查随包工程。复用前核对 `ReferenceType`、`Key`、目标字段和工程内同键登记。`fileAvailable=false` 只表示未找到独立文件。关键词搜索只返回文字。展示时用可读取的图片或预览。取不到时说明缺项。

## 区域地图底图提示词示例

收到 Editor 或聊天中的图片请求时，先读[静态图片候选](../static-art.md)。只预览时不写入。玩家指定成品图原样替换时，直接应用。生成或加工后，先用 Mod Page 对照页展示最终效果。等待玩家确认后再写入。

调用 `generate_2d_asset`。保留玩家原话，固定段由工具添加。

核对地图方向、视角和道路密度。不要照搬其他地图的街区。按目标画幅替换示例尺寸。

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "map",
  "size": "640x360",
  "prompt": "画一张雨夜港口地图，沿海岸布置道路。"
}
~~~

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "map",
  "size": "640x360",
  "playerReference": "<player_reference_path>"
}
~~~

## 核对生成图

每次请求生成一张。回读 `rawPath` 和 `previewPath`，核对成图尺寸和玩家要求。需要缩小时核对 `processing` 为 `unfake`。对照点位叠加图，核对道路与地标。底图内不得重复绘制点位。生成或处理失败时说明原因，保留已有文件。玩家要求重画时再生成。

- 聊天里只要求画图时，展示 `generate_2d_asset` 返回的 `previewPath` 后结束。跳过 `manage_mod_assets`。
- 生成或加工后，按[静态图片候选](../static-art.md)展示最终图片和影响范围。等玩家确认后再写入。
- 玩家指定已交付的成品时，直接使用该版本。无需重新生成或确认。

## 使用玩家的成品图

从聊天附件或批注取得本机路径或公开图片直链。按[静态图片候选](../static-art.md)原样替换。省略 `assetType`，无需再次确认。

## 登记或替换

写入前重读目标记录。目标、原引用或图片来源已变时，停止应用旧图。核对目标工程和记录。缺工程或目标不明时，保留成图并说明还缺什么。用 `manage_mod_assets` 的 `list` 查 `uses`、`sharedWith` 和 `hash`，在展示影响范围前核对共用文件的所有使用者。

`sourcePath` 填最终成图路径。已确认预览时，使用 `preview` 返回的 `previewPath`，跳过再次预览。按原引用或同类原版记录核对实际类型，不能从生成类型推断资源类型。原引用或共用范围已变时，停止写入。重新核对目标。无法确定范围时再问玩家。

- 新增图片、改用自制图替代原版或只改部分使用者时，用 `register` 登记新键。区域地图只更新 `Room.value.MapBgTrigger.DefaultMapBg` 中的 `ReferenceType` 和 `Key`。传送地图只修改指定图层，原来用路径或 Sprite 时改用新登记的图片，移除该图层的旧图片来源。
- 已有工程图片的全部使用者都要换图时，用 `replace` 沿用原键，`expectedHash` 填查到的哈希值。

回读工程 PNG、登记和引用。只改部分使用者时，核对其他使用者保持原状。运行 `validate_mod`。用 `preview_mod_room` 重建预览，核对点位、点击位置和跳转保持不变。

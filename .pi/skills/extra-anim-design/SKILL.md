---
name: extra-anim-design
description: 制作或修改《人格解体》的贴图动画配置时使用。说明 ES3 已有贴图序列的引用、播放和排序字段。
---

# 贴图动画配置

说明 ES3 已有贴图序列的引用、播放和排序字段。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/ExtraAnim/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"ExtraAnim","id":"church_bloodpool_wave"})`。按本次用途换用同类记录。

## 重点字段

序列引用、播放参数和层级分别说明。生成整段特效或动态背景时，按 [贴图动画制作](../extra-animation-art-design/SKILL.md) 处理。

- `EffectName`　名称。
- `AnimationList`　序列。
- `AnimSpeed`　播放倍速。1 为原速，2 为两倍速。
- `ShowCount`　单帧停留时长系数。原速时，1 表示 0.1 秒，0.8 表示 0.08 秒。计算实际秒数时，用 `ShowCount` 除以 10，再除以播放倍速的绝对值。
- `SortName` / `SortOrder`　层级与顺序。
- `DefaultPlayAnim`　默认动作。从下方的动作中选择要先播放的动作。

源码位置：`ExtraAnimSpriteConfigData.ShowCount`、`RTECustomAnimConfig.PlayTarAnim` 和 `RTECustomAnimConfig.PlayUpdateCurAnim`。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 贴图动画帧 · 1023　`find_game_asset({"kind":"image","keywords":["fx_chain_Hit_10_70"]})`

## 写入与检查

涉及其他文件时，按改动选择[资源登记](../registry-design/SKILL.md)、[场景模板](../scene-template-design/SKILL.md)。

改帧序时核对播放结果。改 `SortOrder` 时核对同层物件的遮挡。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

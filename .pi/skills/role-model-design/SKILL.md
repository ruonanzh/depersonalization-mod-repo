---
name: role-model-design
description: 配置 NPC 的场内形象和默认头像、复用或分离角色外观时使用。
---

# 配置角色外观

调整模型引用、默认头像、说话人及动作映射。文件路径相对于 `Project_Depersonal/Assets/Resources/Config/`。

- `Game/RoleModel/<记录>.txt`

按 [mod-creator](../mod-creator/SKILL.md) 核对工作区。只写当前会话绑定的模组。先读目标记录。已有字段足以完成修改时，跳过查例。

## 查同类写法

`inspect_game_data({"action":"record","table":"RoleModel","id":"Model_Custom_000"})`。按本次用途换用同类记录。

## 重点字段

默认头像、动作映射和对象树分开。先查哪些人物共用外观，再决定是否拆分外观。

- `Data.value.ModelName`　外观名。
- `HeadIcons`　头像组。
- `MoveStates`　移动状态。
- `Speaker`　说话人。
- `PointPosDatas`　动作位置。为一组动作单独调整定位点、阴影和碰撞框。多个动作共用这一组时，改一次都会生效。
- `AnimationList`　动画列表。每个动作由按顺序播放的图片组成。更名后请检查引用。
- `AnimSpeed`　播放倍速。1 为原速，2 为两倍速。
- `ShowCount`　单帧停留时长系数。原速时，1 表示 0.1 秒，0.8 表示 0.08 秒。计算实际秒数时，用 `ShowCount` 除以 10，再除以播放倍速的绝对值。
- `ShadowSize`　阴影大小。调整阴影大小，数值以原文件的坐标为准。

源码位置：`SpriteConfigData.ShowCount`、`PlaySpriteAnimation.Play` 和 `PlaySpriteAnimation._PlayNewModeAnim`。

用 `AnimType` 对照同类动作。改动作映射时保留 `ModelScale`。

## 选用现有素材

需要素材时，先用 `find_game_asset` 查游戏本体。没有完全相符的素材时，选用途和外观或声音最接近的同类素材。核对类型、键和来源。使用 MDJX 时说明依赖。玩家后续可从编辑器要求更换或生成。按需选用下列示例。

- 头像 · 1001　`find_game_asset({"kind":"image","keywords":["icon_head_feilipu_diff_01"]})`
- 已有动作　`find_game_asset({"kind":"animation","keywords":["Model_NPC_744_SP_2"]})`
- 人物动作帧 · 1018　`find_game_asset({"kind":"image","keywords":["luoli_idle"]})`

## 写入与检查

在 `HeadIcons` 中按表情类型 `Default` 找默认头像，不按列表位置选。先查哪些人物共用这份外观。只改一人时检查是否需独立外观。制作图片或动画转现有美术流程。

涉及其他文件时，按改动选择[人物与敌人](../character-design/SKILL.md)、[说话人](../speaker-design/SKILL.md)、[资源登记](../registry-design/SKILL.md)。

换头像核对引用和受影响人物。只调位置不重写动画序列。

按 [mod-creator](../mod-creator/SKILL.md#单文件校验) 用 `check_es3_file` 检查改动的文件。交付前统一运行一次 `validate_mod`。

只查外观时读取工程，不写文件。制作前按 [mod-creator](../mod-creator/SKILL.md) 确定当前会话绑定的工程。调查员和伙伴沿用各自的配置。

## 确认影响范围

用 `node tools/list-character-art.mjs <人物记录.txt> <StreamingAssets>` 读取人物默认外观。可重复加 `--model <模型名>` 和 `--portrait <头像键>` 选取已有候选。查看房间时加 `--room <房间.txt>`。按 `Game/RoleModel` 中的 `Data.value.ModelName` 核实外观。文件名可能与模型名不同。

核对引用此外观的人物和房间。玩家指定外观文件时，说明共用范围。玩家只改一人时，核对该人物的引用。原版、随包或共用外观在保存头像时自动分离，沿用原动画图片。已有独立外观时直接编辑。预览和取消时保留原引用。保留剧情专用的模型、事件头像、表情和对白覆盖。

查已有模型的动画时，用 `find_game_asset({"kind":"animation","keywords":["Model_NPC_744_SP_2"]})`。按 `SpineAnimConfigName` 核对骨骼配置，对照 `SpineAnimationList` 和骨骼 JSON 中的实际动作名。注意大小写差异。找到配置或动作名不能证明动画可以播放。

## 保存头像

画图或采用玩家图片时按 [character-art-design](../character-art-design/SKILL.md) 处理。只生成候选图时保留原引用。

保存默认头像时，核对 `HeadIcons` 中 `Type` 为 `0` 的 `IconResference`。头像类型用 `1001`。缺少默认记录时补一条，保留其他表情。旧工程的 `CharacterIconReference` 只作迁移候选。不要用它判断当前头像。

切换外观或保存头像后，先核对工程。交付前运行 `validate_mod`。游戏内验收时进目标房间，核对场内形象、普通对白头像和保留的特殊表情。

## 动画制作

从人物外观编辑器收到请求时，读取指定文件和动作键。起始帧按 [起始帧设计](../animation-art-design/SKILL.md) 制作。动作按 [场内动画](../2d-animation-design/SKILL.md) 制作。共用文件和单个 NPC 的修改范围不同。按玩家指定的范围应用。

自定义动作保留原键。玩家添加动作时，编辑器优先复用待机定位点组。替换动作时保留原组。新增动作不会自动播放。玩家要求触发时，按 [探索房](../room-design/SKILL.md) 在 NPC 初始动作或剧情事件中引用实际动作键。

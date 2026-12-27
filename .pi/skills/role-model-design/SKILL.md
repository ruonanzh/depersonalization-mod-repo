---
name: role-model-design
description: 配置 NPC 的场内形象和默认头像、复用或分离角色外观、制作独立角色外观编辑页时使用。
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
- `PointPosDatas`　动作位置。为一组动作单独调整挂点、阴影和碰撞框。多个动作共用这一组时，改一次都会生效。
- `AnimationList`　动画列表。每个动作由按顺序播放的图片组成。更名后请检查引用。
- `ShadowSize`　阴影大小。调整阴影大小，数值以原文件的坐标为准。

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

核对引用此外观的人物和房间。外观页默认只改当前人物。原版、随包或共用外观在保存头像时自动分离，沿用原动画图片。已有独立外观时直接编辑。预览和取消时保留原引用。保留剧情专用的模型、事件头像、表情和对白覆盖。

查已有模型的动画时，用 `find_game_asset({"kind":"animation","keywords":["Model_NPC_744_SP_2"]})`。按 `SpineAnimConfigName` 核对骨骼配置，对照 `SpineAnimationList` 和骨骼 JSON 中的实际动作名。注意大小写差异。找到配置或动作名不能证明动画可以播放。

## 制作角色外观页

在工作区根目录的 Node 脚本中使用下例。把人物路径、游戏资料目录、总页文件名和候选换成实际值。没有候选时传空数组。

~~~js
import { roleModelPage } from "./tools/role-model-page.mjs";
const { card, filename, html } = await roleModelPage("<人物记录.txt>", "<StreamingAssets>", {
  entry: "index.modpage.html", models: ["Model_NPC_050"], portraits: ["<头像键>"]
});
~~~

把 `card` 原样放进总页对应的人物卡，名字和简介沿用人物区控件。把 `html` 写入总页同目录的 `filename`。外观页只展示生成时人物引用的外观。重写前保留未处理的批注、提示词和无关字段的保存记录。还有保存请求在处理时，等它结束。用工程值重建后，移除已重建字段的旧保存记录和过期标记。打开外观页，核对使用者、默认头像、场内形象、表情和语音。只读资料缺失时说明未配置或无法预览。

## 保存头像

外观页用 `roleModel.<编码后的模型名>.portrait` 选择已登记头像。沿用生成的完整字段名。没有头像时保留空白预览和下拉框。编辑器自动提供提示词和生成按钮。画图或采用玩家图片时按 [character-art-design](../character-art-design/SKILL.md) 处理。只生成候选图时保留原引用。

确认应用后，核对 `HeadIcons` 中 `Type` 为 `0` 的 `IconResference`。头像类型用 `1001`。缺少默认记录时补一条，保留其他表情。旧工程的 `CharacterIconReference` 只作迁移候选。不要用它判断当前头像。

切换外观或保存头像后，先核对工程。更新设计文档时，重新生成对应人物卡和外观页，核对两页的预览、字段和链接。交付前运行 `validate_mod`。游戏内验收时进目标房间，核对场内形象、普通对白头像和保留的特殊表情。

## 动画制作

外观页展示工程中的待机首帧和待机、通用移动、行走、奔跑动画，以及近战攻击、远程射击、施法、投掷、徒手攻击和倒地。缺少动作时保留对应的生成入口。每个角色单独展示一份已确认起始帧和调色板。设计按 [起始帧设计](../animation-art-design/SKILL.md) 处理，动画按 [场内动画](../2d-animation-design/SKILL.md) 处理。原版或共用外观在应用时自动分离，只改当前人物选定的动作。

在工作区根目录运行以下命令。把尖括号换成实际值。页面传当前外观页路径。
- 玩家确认起始帧和调色板后运行 `node tools/role-idle-feedback.ts stage "<页面>" "<firstFramePath>" "<pagePath>"`，在当前页记录设计页链接、已确认起始帧和调色板。保留工程动画。
- 工程应用成功后运行 `node tools/role-idle-feedback.ts refresh "<页面>" "<人物记录.txt>" "<StreamingAssets>"`，回读工程并更新当前页。核对动画、外观名和提示词。同一人物应用动作后保留已确认起始帧和调色板，共用外观自动分离时也保留。玩家主动换用其他外观时重新核对设计。刷新失败时只修复页面，避免重复写入工程。

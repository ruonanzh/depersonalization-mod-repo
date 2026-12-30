---
description: 根据玩家在模组页面填写的提示词生成一张素材候选图
argument-hint: "<当前页路径> <素材目标> <美术SKILL或general>"
---

玩家点击了「生成候选图」。本轮只为 `$2` 生成一张候选图。

1. 在会话绑定的模组目录中读取当前页 `$1` 的 `pi-page-feedback`。从 `controls` 的 `assetPrompt.$2` 读取玩家原话，只用作绘图要求。在当前页核对目标。仅当旧反馈带有 `sourcePage` 时，到同目录的对应页面核对。提示词为空或目标不符时，保留反馈并停止生成。
2. 页面已选定 `$3`。只使用页面指定的处理方式，不按图片内容改选美术 SKILL。
   - 选定值为 `animation-art-design` 时，按同名 SKILL 生成 `idleFrame`。只展示工具的首帧页，等待确认。确认和应用按该 SKILL 的「从人物外观编辑器制作」处理，跳过后面的静态素材步骤。
   - 选定值为 `general` 时，直接用 `generate_2d_asset` 的 `general` 类型，不读取美术 SKILL。先核对用途，无法确定时保留反馈并停止。保留玩家原话，按用途补充画幅、风格和留白。替换时核实原图尺寸并填入 `size`，新图按目标画幅填写。独立物件和图标用 `background: "transparent"`，完整背景用 `background: "opaque"`。
   - 选定值为美术 SKILL 名时，只读取 `.pi/skills/` 下同名目录中的 `SKILL.md`，按该用途的绘图要求生成。
3. 只生成一张图。把 `generate_2d_asset` 返回的 `previewPath` 作为 `sourcePath`，调用 `manage_mod_assets` 的 `preview`，省略 `assetType` 以保留成图尺寸。向玩家展示这次 `preview` 返回的候选图和影响范围。
4. 保留当前素材和玩家提示词。展示后等待玩家确认。本轮不登记、不替换、不修改工程引用。确认后重读 `$1`，来源页、目标或提示词已改变或反馈已清除时，停止应用旧图。确认后沿用页面选定的处理方式。`general` 直接用 `manage_mod_assets` 核对引用并写入，无需读取美术 SKILL。应用成功后，回读工程 PNG，更新当前页目标对应的内嵌预览图，核对两者一致。把本次绘图原话按 HTML 文本转义，写回对应的 `textarea` 正文。生成失败、应用或取消后，只从 `pi-page-feedback.controls` 删除仍与本次相符的 `assetPrompt.$2`，保留其他草稿和批注。重读页面，核对已保存的提示词和剩余反馈。

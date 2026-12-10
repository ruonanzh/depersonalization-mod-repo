---
name: magic-design
description: 制作或查看法术配置，或从法术页编辑名称、法术说明、效果说明和图标时使用。
---

# 法术编辑页

从成品总页进入独立法术页。页面放在同一 `.preview` 目录，用相对链接返回总页。用 `node tools/list-magic-fields.mjs <法术文件> [StreamingAssets] [候选图标键...]` 读取字段、图标候选和战斗配置。记录位于 `Game/Magic` 下，按 `Data.value.Id` 定位。

按清单的 `field` 作控件名，预填 `value` 并加 `data-field-binding`。名称用文本框，法术说明和效果说明用多行文本域。用「检查并保存」写回工程，三项文字同时写入简体中文本地化。页头和总页入口用固定的法术 ID，当前值只在控件里显示。

图标用单选下拉框，选项的 `value` 为已核对的资源键，保留记录的资源类型。有 `previewFile` 时，从 PNG 文件生成 data URL，写入选项的 `data-magic-preview`。用带 `data-magic-icon` 的 `img` 显示选中图标，属性值用图标字段的 `field`。没有可核实的预览时，显示资源键。页面布局样式用本页容器类限定作用范围。

施法目标、消耗、检定和实际效果只展示。根据 `dice`、`effects.damage` 和 `effects.rows` 说明检定与各触发时机执行的动作，把它们和可编辑的效果说明分开。详情关联读 `detailLinks`，实际施加的状态从执行的动作里核对。已有相关状态页时提供相对链接。修改战斗配置通过「发送给 Agent」。

保存后回读法术记录和本地化，再从总页重开，核对新值与图标预览。

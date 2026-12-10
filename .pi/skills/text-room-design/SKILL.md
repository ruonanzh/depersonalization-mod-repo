---
name: text-room-design
description: 制作以按钮和文字推进的房间，或编辑文字房里的按钮、对白和旁白时使用。
---

# 文字房编辑页

制作文字房时，从成品总页链接到同目录的独立房间页，并提供返回总页的链接。按分场和分支显示按钮、对白和旁白。

用 `node tools/list-text-room-fields.mjs <房间文件>` 取得可保存字段。把返回的 `field` 用作控件 `name`，预填 `text`，加 `data-field-binding`。玩家在字段旁点「检查并保存」，同步工程和简体中文本地化。

检定条件、跳转和文本命令生成的对白通过「发送给 Agent」处理。改文本命令时核对 `Content`、`List` 和执行用的 `OptLines`。

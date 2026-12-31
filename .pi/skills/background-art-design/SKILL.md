---
name: background-art-design
description: 为静态图片 Editor 生成或修改文字房默认背景、条件背景或幕间背景时使用。
---

# 文字房默认背景、条件背景或幕间背景

收到 Editor 或聊天中的图片请求时，先读[静态图片候选](../static-art.md)。只预览时不写入。玩家指定成品图原样替换时，直接应用。生成或加工后，先用 Mod Page 对照页展示最终效果。等待玩家确认后再写入。

核对默认背景或条件分支。幕间内置路径只预览。

## 文字房背景

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "story-bg",
  "prompt": "雾中海港，远处亮着几盏路灯。"
}
~~~

## 幕间背景

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "interlude-bg",
  "prompt": "雾中海港，远处亮着几盏路灯。"
}
~~~

## 玩家参考图

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "story-bg",
  "playerReference": "<玩家图片路径>"
}
~~~

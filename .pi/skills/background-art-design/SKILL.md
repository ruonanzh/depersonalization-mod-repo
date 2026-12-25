---
name: background-art-design
description: 为静态图片 Editor 生成或修改文字房默认背景、条件背景或幕间背景时使用。
---

# 文字房默认背景、条件背景或幕间背景

按[静态图片候选](../static-art.md)处理。调用 `generate_2d_asset`。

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

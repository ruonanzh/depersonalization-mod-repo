---
name: background-art-design
description: 为静态图片 Editor 生成或修改文字房默认背景、条件背景或幕间背景时使用。
---

# 文字房默认背景、条件背景或幕间背景

收到 Editor 图片请求时，先读[静态图片候选](../static-art.md)，按其中的流程生成图片、制作 Mod Page 对照页并等待玩家确认。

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

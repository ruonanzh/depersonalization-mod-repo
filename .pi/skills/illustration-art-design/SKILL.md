---
name: illustration-art-design
description: 为静态图片 Editor 生成或修改神话条目、投影、法术、封面、商店、成就或特写插画时使用。
---

# 神话条目、投影、法术、封面、商店、成就或特写插画

按[静态图片候选](../static-art.md)处理。调用 `generate_2d_asset`。

成就图和使用内置路径的幕间图片只提供预览。商店按商店键核对目标。

## 神话条目图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "myth-entry",
  "prompt": "被海藻缠绕的蓝绿色眼睛，金色瞳孔。"
}
~~~

## 神话投影图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "myth-projection",
  "prompt": "金色瞳孔的眼睛，海藻沿两边舒展。"
}
~~~

## 法术插画

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "magic",
  "prompt": "一道紫色闪电劈开海面上的低雾。"
}
~~~

## 模组封面

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "cover",
  "prompt": "风暴里的孤岛灯塔，窗里透出暖光。"
}
~~~

## 通用商店立绘

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "shop",
  "prompt": "暖色的钟表铺，店主站在木柜台后面。"
}
~~~

## 幕间封面

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "interlude-cover",
  "prompt": "海岸公路上，一辆黑车驶过月光。"
}
~~~

## 特写路径

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "close-up",
  "prompt": "月光落在海边的蓝图上。"
}
~~~

## 成就图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "achievement",
  "prompt": "深蓝海面上孤独的灯塔，金色光束。"
}
~~~

## 玩家参考图

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "myth-entry",
  "contentReference": "<玩家图片路径>"
}
~~~

## 修改当前图片

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "myth-entry",
  "contentReference": "<当前图片路径>",
  "editCurrent": true,
  "prompt": "只把瞳孔改成金色，海藻和竖图构图不变。"
}
~~~

---
name: icon-art-design
description: 为静态图片 Editor 生成或修改状态、技能、行动、选项或地点图标时使用。
---

# 状态、技能、行动、选项或地点图标

按[静态图片候选](../static-art.md)处理。调用 `generate_2d_asset`。

## 状态图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "buff",
  "prompt": "画一枚浅蓝色的冰晶，表达冻伤。"
}
~~~

## 敌方专用图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "battle",
  "prompt": "三道迅速向右掠过的红色爪痕。"
}
~~~

## 行动图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "action-icon",
  "prompt": "用一枚星芒表示这次行动消耗。"
}
~~~

## 探索技能图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "explore-skill",
  "prompt": "一只睁开的金色眼睛，表示洞察。"
}
~~~

## 传送地点图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "location-icon",
  "prompt": "红色港口标记，中间是一座钟楼。"
}
~~~

## 关系技能图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "relation-skill",
  "prompt": "一只戴手套的手伸向一枚金币。"
}
~~~

## 选项提示图标

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "option-tip",
  "prompt": "小星标，表示这个选项有新线索。"
}
~~~

## 玩家参考图

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "buff",
  "contentReference": "<玩家图片路径>"
}
~~~

## 修改当前图片

~~~json
{
  "modDir": "your_mods/<目录名>",
  "type": "buff",
  "contentReference": "<当前图片路径>",
  "editCurrent": true,
  "prompt": "只把冰晶中央提亮，保留轮廓。"
}
~~~

---
name: icon-art-design
description: 为静态图片 Editor 生成或修改状态、技能、行动、选项或地点图标时使用。
---

# 状态、技能、行动、选项或地点图标

收到 Editor 或聊天中的图片请求时，先读[静态图片候选](../static-art.md)。只预览时不写入。玩家指定成品图原样替换时，直接应用。生成或加工后，先用 Mod Page 对照页展示最终效果。等待玩家确认后再写入。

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

修改传送地图时，用 `edit_mod_room` 把目标地点的 `NodeReference` 设置为地点图标（1012）和新键。回读地点和模组登记，核对两处图标一致。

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
  "playerReference": "<玩家图片路径>"
}
~~~

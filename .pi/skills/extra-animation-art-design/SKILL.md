---
name: extra-animation-art-design
description: 为《人格解体》生成贴图动画特效或动态背景、替换成品帧、处理已有视频、查询任务或应用动画时使用。人物动作用 2d-animation-design。
---

# 制作贴图动画

先按 [mod-creator](../mod-creator/SKILL.md) 核对当前模组。读取玩家指定的 [贴图动画配置](../extra-anim-design/SKILL.md)。核对 `EffectName`、动画段序号和 `AnimName`。从第 1 段开始数。已有准确路径时直接使用。

## 设计动画

只改一帧时，按 [只改一帧](../2d-animation-design/SKILL.md#只改一帧) 处理。整段使用成品帧时，按[原样替换](../2d-animation-design/SKILL.md#原样替换)执行。已有视频必须先抽帧。

整段生成时，分别核对画面类型和播放方式。完整背景用 `background`，沿用当前段的 `IsLoop`。透明特效循环播放用 `loop`，只播放一次用 `once`。玩家让 AI 判断时，按画面内容选择类型。

优先使用玩家指定的类型、尺寸、帧数和每帧时长。未指定尺寸时，先看原帧的图片尺寸。新动画可参考游戏中用途相近的贴图。未指定帧数和时长时，沿用当前段的节奏。各帧时长不同时，不要用统一秒数覆盖。新段按效果选择合适的节奏。

把玩家要求写成具体的画面和运动过程。描述主体的形状、颜色、运动方向和变化。工具补充像素画风、取景、播放方式和幕布。直接用文字生成视频，跳过人物起始帧和调色板确认。

独立特效默认用品红幕。主体或发光边缘含有紫色、粉色或品红色时，优先用绿幕。选择和主体差异较大的幕布。动态背景保留整幅画面。

循环燃烧的蓝色火焰

`generate_2d_animation`
~~~json
{"modDir":"your_mods/港口","action":"generate","file":"Game/ExtraAnim/BlueFire.txt","segment":1,"type":"loop","size":"64x64","frameCount":12,"frameDuration":0.08,"chromaKey":"#FF00FF","prompt":"一团幽蓝色的火焰，蓝白色明亮焰心，青蓝色中层和深蓝色外缘。三四个高低不同的火舌向上翻卷，左右交替摇曳。根部固定，偶尔有一两颗蓝色火星向上飘起并消散。"}
~~~

单次放电

`generate_2d_animation`
~~~json
{"modDir":"your_mods/港口","action":"generate","file":"Game/ExtraAnim/Lightning.txt","segment":1,"type":"once","size":"140x188","chromaKey":"#FF00FF","prompt":"一道自然放电的蓝白色闪电。开始时画面空白，细小电弧从上方向下不规则地生长，形成树枝状的分叉。主电弧突然爆亮，随后支叉逐渐断裂、熄灭，最后完全消失。不要绘制闪电符号或图标。"}
~~~

绿幕上的紫色烟雾

`generate_2d_animation`
~~~json
{"modDir":"your_mods/港口","action":"generate","file":"Game/ExtraAnim/Smoke.txt","segment":2,"type":"loop","size":"128x128","chromaKey":"#00FF00","prompt":"一团轻盈的紫色烟雾从下方缓慢升起。深紫色烟团相互翻滚，淡紫色的细烟向两侧飘散，边缘逐渐变薄。底部持续补入新的烟雾。烟团形状自然松散，不形成圆环或明显的旋涡。"}
~~~

林间道路

`generate_2d_animation`
~~~json
{"modDir":"your_mods/港口","action":"generate","file":"Game/ExtraAnim/Road.txt","segment":1,"type":"background","size":"427x240","prompt":"从行驶的车辆侧窗向外平视森林道路。浅赭色碎石路横贯画面下方，远处是蓝绿色山影，中景是清晨阳光下的松林，近景有快速掠过的树干和蕨草。景物持续从右向左匀速移动。只显示窗外景色。"}
~~~

任务仍在运行时，用返回的 `job` 和原 `type` 查询。已有视频需要重新处理时，用 `process`。不要重复提交付费请求。玩家取消时停止。

`generate_2d_animation`
~~~json
{"modDir":"your_mods/港口","action":"check","type":"loop","job":"<job_path>"}
~~~

`generate_2d_animation`
~~~json
{"modDir":"your_mods/港口","action":"process","file":"Game/ExtraAnim/BlueFire.txt","segment":1,"type":"loop","size":"64x64","chromaKey":"#FF00FF","videoPath":"your_mods/港口/原片.mp4"}
~~~

## 预览和应用

发送工具返回的 `pagePath` 链接，让玩家查看处理后的动画。说明要替换的文件和动画段，以及共用这段动画的场景也会变化。检查残色、截断和循环接缝。单次特效可以有完全透明的帧。无法确认的效果如实说明。

付费确认只授权生成。生成或加工后，展示最终动画。等玩家确认后再应用。玩家明确选用已展示的版本时，无需再次确认。写入前重读目标段，核对名称和原有帧。目标已变时先核实。沿用原 `file`、`type` 和该候选的 `manifestPath`。

`apply_2d_animation`
~~~json
{"modDir":"your_mods/港口","file":"Game/ExtraAnim/BlueFire.txt","type":"loop","manifestPath":"<manifest_path>"}
~~~

回读该段的帧引用和播放设置。按 [贴图动画配置](../extra-anim-design/SKILL.md) 检查，按 [mod-creator](../mod-creator/SKILL.md) 交付动画预览、配置文件和成品小结。

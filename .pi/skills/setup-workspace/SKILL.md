---
name: setup-workspace
description: 首次进入制作会话、换电脑、找不到游戏或玩家询问能否开始制作时，检查原生模组所需环境。
---

# 准备工作区

1. 运行 `check_runtime`。如果本机已记录游戏目录，核对游戏是否可供制作。若工具提示还缺游戏目录，继续下一步。
2. 运行 `try_set_game_dir` 查找玩家的 Steam 安装。找不到时才请玩家选择游戏安装文件夹，用 `set_game_dir` 记录该路径。首次记录后重跑 `check_runtime`。要了解组件要求时，读 `install_runtime` 的说明。
3. 运行 `check_game_paths` 核对实际目录。需要工坊参考时再查对应条目，按工具给出的证据说明下载状态。
4. 用 `inspect_game_data` 读取这次需求涉及的原版表。只有需要确认游戏代码的读取行为时才使用 `inspect_game_api`。

能读到原版文件就可以开始研究工程。玩家的安装尚未下载某个工坊作品时，可以先用随游戏提供的作品核对。

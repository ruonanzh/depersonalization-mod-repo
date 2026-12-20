---
name: setup-workspace
description: 《人格解体》的环境与路径准备。定位游戏目录与 Steam 创意工坊内容目录，并核实开发工具所需的 .NET SDK。当路径未知或记错、需要验证玩家给的路径、检查运行环境，或准备在全新机器上开始做模组时读取。
---

# 准备工作区（人格解体）

把「游戏在哪、工坊目录在哪」弄清楚并记录。核实开发工具所需的 .NET SDK。**这一步只产出事实**，不产出模组。
加载技能不等于获得写权限。咨询可以只解释方法。

## 状态文件里有什么（本工作区的约定）

`.gamer-agent.local.json`（**本工作区目录下**）是路径记录的唯一来源，由 `.pi/extensions/` 的工具读写。字段：

| 键 | 含义 | 来源 | 谁用 |
|---|---|---|---|
| `gameDir` | 游戏目录（例如 Steam 库里的 `steamapps/common/Depersonalization`）| 玩家给的，或 `try_set_game_dir` 自动发现 | 检查游戏安装、查询原版资料 |
| `workshopDir` | Steam 创意工坊内容目录（`steamapps/workshop/content/1477070`）| **由 `gameDir` 自动派生**，同一安装路径已有有效工坊目录时也可沿用（可以省略）| **只读参考**，用于核对 Steam 工坊内容 |
| `runtime.dotnet`、`runtime.dotnetVersion` | .NET SDK 可执行文件路径和版本 | `check_runtime` 检测后记录 | 查询游戏 API、核对类型和拼音规则 |
| `managedDir` | 游戏的托管程序集目录 | 核对 `gameDir` 时算出并记录 | 路径检查、查询原版 API |
| `modInstallDir` | 本地模组安装根目录 | 在查到的 `StreamingAssets` 下取 `ExtraUGCProject` | `install_mod` 安装当前模组 |

用 `try_set_game_dir` 或 `set_game_dir` 记录游戏路径时，工具会算出并记录 `managedDir` 和 `modInstallDir`。有可用的 `workshopDir` 时也会记录。

**必填与附加**。核对 `gameDir` 时，路径缺失或不正确就返回 `FAIL`。
`workshopDir` 只是**只读参考**，**永不产 FAIL**（最多 `WARN`）。
本游戏 `mod-repo.json` 里 `workshop.supported = true`。

## 完成标准

准备开发环境时，分别核对游戏路径和 .NET SDK 8 或更高版本。游戏自带原生模组运行环境，游玩模组无需安装 SDK。`workshopDir` 要么可用，要么明说「没找到工坊目录」。它只读，不影响原生工程制作。
派生路径由工具处理。**不得设完 `gameDir` 就收工。**

## 工具分工

| 工具 | 做什么 | 副作用 |
|---|---|---|
| `try_set_game_dir` | **确保游戏目录已就绪**（无参、幂等）。已就绪时只回报。没就绪或过期时自己找，并记录游戏目录、托管程序集目录和可用的创意工坊目录。| 写路径记录（只在真的记录了时）|
| `set_game_dir` | **记录一个具体的游戏目录**（玩家给的，或你自己找到的）。先过判据再落库。玩家给的路径校验失败时，尝试自动查找。| 写路径记录 |
| `check_game_paths` | **只验**（只读）。核对玩家给的或已记住的路径对不对。不写记录。| 无 |
| `check_runtime` | 用 .NET SDK 8 或更高版本编译并运行 api-probe。 | 成功时记录 SDK 路径和版本 |
| `install_runtime` | 编译并运行 api-probe。SDK 缺失或过旧时推荐安装 .NET SDK 10 LTS。 | 可生成探针构建文件，不下载或安装软件 |

## 怎么用

- **需要使用原版资料或内置编辑器，而环境未知或已变化**。路径用 `try_set_game_dir`（无参，确保就绪）。需要查询游戏 API 或核对程序集时，用 `check_runtime` 检查 SDK。已有仍有效的结果就不必每轮重复检查。
- **SDK 缺失或版本过低**。用 `install_runtime` 获取安装说明。玩家安装后，再用 `check_runtime` 核对。
- **找不到游戏目录**。`try_set_game_dir` 自己会找。它按平台找 Steam 根（Windows 读注册表与默认路径，macOS 读 `~/Library/Application Support/Steam`），再查 `libraryfolders.vdf` 中列出的库。用各库的 `appmanifest_1477070.acf` 定位 `steamapps/common/<安装目录名>`。
  **它失败时，自己接着想办法，不得停在失败上**：
  ① 把玩家的模糊线索（「装在 D 盘」「Steam 里」「下的那个」）变成候选目录。用 `check_game_paths` 逐个只读验证。挑中后用 `set_game_dir` 记录。
  ② 这样都不行时，才问玩家。问的时候**先说清你已经试过什么**（找过哪些库、验过哪些候选），并给可照做的入口（Steam 的库、右键游戏、管理、浏览本地文件，或让玩家直接贴路径）。
  **不得**猜路径或自己建目录。
- **玩家给了路径**。用 `set_game_dir`。它会先校验再记录。若返回 `WARN`，告知玩家实际记录的路径。

## 相关技能

- 做模组本身（原生工程格式、静态校验）时，用 `mod-creator`。
- 安装 mod 时，用 `mod-installer`。

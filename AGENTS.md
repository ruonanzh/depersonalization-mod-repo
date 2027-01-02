# 《人格解体》原生模组工作区

这里制作《人格解体》能直接加载的 `Project_Depersonal` 原生模组。通过编写或修改 ES3 配置文件制作剧情、房间、角色、物品和玩法。

玩家作品写在本会话绑定的 `your_mods/<目录名>/`。`install_mod` 将该工程安装到游戏的 `StreamingAssets/ExtraUGCProject/<实际安装目录>/Project_Depersonal/`。工坊缓存、随包模组和原版资源只读。

制作或修改模组时，先读 [mod-creator](.pi/skills/mod-creator/SKILL.md)。按玩家需求选择对应的制作 SKILL。

- 查找当前模组的房间、地图和其他记录，或查找可复用的原版资源，用 `find_game_asset`。
- 查询当前模组的 ES3 文件、原版数据和 MDJX 样例，用 `inspect_game_data`。
- 查制作说明和参考工程，见 [本地资料索引](docs/INDEX.md)。

`editors/` 放制作面板，`.pi/extensions/` 放工具。

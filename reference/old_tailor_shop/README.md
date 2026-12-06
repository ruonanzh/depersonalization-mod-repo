# 《旧裁缝铺》完整探索团样例

这是一个单房间探索团。老太太丢了一枚银顶针。玩家在针线篮里找到它，交还后可以再和老太太交谈，也可以出门进入正式结算。[原生工程](Project_Depersonal/)

2026 年 12 月 6 日，玩家在 Windows Steam 构建 `21475384` 的普通游戏里跑完了这一版，确认交还后的对白正常，也走到了《旧裁缝铺》的结算画面。仓内工程的 10 个文件与这次试玩的安装件逐个核对过 SHA-256。

## 从开场到结算

下表按房间文件里的互动名称列出条件和动作。「找到银顶针」和「银顶针已归还」是这部作品的两个世界记录。[房间事件原件](Project_Depersonal/Assets/Resources/Config/GameModules/OldTailorShop/Room/TailorShop.txt)

| 互动 | 何时可用 | 结果 |
|---|---|---|
| 与老太太说话 | 尚未归还银顶针 | 老太太说顶针丢了，提到针线篮。玩家也可以先翻篮子。 |
| 翻找针线篮 | 尚未找到顶针 | 玩家获得一枚银顶针，写入「找到银顶针」，之后不能再次领取。 |
| 把银顶针还给她 | 已找到、尚未归还，且持有顶针 | 扣除物品 `906001`，写入「银顶针已归还」。交付只能发生一次。 |
| 和老太太再聊聊 | 已归还顶针 | 老太太说「谢谢你。这屋里剩下的东西，就它还认得我。」原来的寻物对白关闭。 |
| 离开裁缝铺 | 已归还顶针 | 门铃响起，`GamePlayEvent.ModuleClearOption` 触发《旧裁缝铺》结算。结局正文写到银顶针已经戴在老太太手上。 |

## 工程里的对应文件

| 内容 | 文件与定位 |
|---|---|
| 游戏内标题和首房 | [模块配置](Project_Depersonal/Assets/Resources/Config/GameModules/OldTailorShop/ModuleForm.txt) 的 `ModuleKey` 是 `OldTailorShop`，出生房间是 `TailorShop`。 |
| 老太太和交谈对象 | [角色表](Project_Depersonal/Assets/Resources/Config/Game/Charator/900301.txt) 的角色 ID 是 `900301`。房间实例键是 `OldLady`，交谈节点是 `TalkToOldLady`。 |
| 背包里的银顶针 | [物品表](Project_Depersonal/Assets/Resources/Config/Game/Item/906001.txt) 定义物品 `906001`。房间里的领取和交还动作引用同一 ID。 |
| 针线篮图片 | [资源登记](Project_Depersonal/Assets/Resources/Config/InternalConfigure.txt) 用键 `OTS_SewingBasket` 指向[针线篮 PNG](Project_Depersonal/Assets/Resources/Texture/SceneTexture/OTS_SewingBasket.png)。 |

---
name: asset-design
description: 在模组编辑页预览、替换或登记图片时使用，包括地图底图、房间贴图、头像和图标。新建模块需要默认封面时也使用。
---

# 编辑页中的素材

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 登记或替换资源

工程资源登记在 `InternalConfigure.txt` 的 `ResourceReferenceConfigure.value`，图片文件在该登记的 `Path` 所指位置。用 `manage_mod_assets` 查登记、真实文件和使用位置。同键替换沿用当前路径和引用。新登记后由所属编辑页修改目标引用。手改资源登记时按单文件流程检查；PNG 用素材工具核对格式、尺寸和预览。

**查例示范。** 参考《旧裁缝铺》的 `InternalConfigure.txt`，沿 `OTS_SewingBasket` 找到 `Assets/Resources/Texture/SceneTexture/OTS_SewingBasket.png`。例如调用 `inspect_game_data({"action":"resources","query":"icon_item_luosidao","limit":5})` 核对已登记的图标键，按输出 `Source` 打开原版资源登记。

**按需求找样例。** 从所属对象的头像、底图、场景贴图或图标引用拿资源键，到登记里按键查类型和路径。没有候选键时，按同用途的游戏对象找相似素材，再核对被引用的资源类型与可用预览。替换现有资源时用 `manage_mod_assets` 查使用位置，据此决定保留原键还是为单一对象登记新键。

### 默认素材

新建模块且玩家未指定封面时，用 `manage_mod_assets` 的 `default-cover`。它复用资料索引中的黑底绿色 Mod Agent 标志，尺寸 126 × 177。已有模块沿用原封面。其他素材优先查游戏本体或随包工程。房间、角色和物品图标用 `find_game_asset`。其他类别可以从同类配置记录查登记和用途。只在玩家明确要求替换时改现有图片。

### 替换

从 Mod Page 换图时，在对应素材的批注里填写图片的本机路径，再点「发送给 Agent」。从聊天换图时，可上传图片附件或提供本机路径。把实际可读的图片路径交给 `manage_mod_assets` 的 `preview`。工具检查真实格式。遇到能转换的静态图片时，工具在可用的 Python 与 Pillow 环境中转成 PNG。

核对 `previewPath` 指向的 PNG 与原编辑页位于同一 `.preview/` 目录。在当前素材旁添加「查看待确认图片」链接，`href` 只用 PNG 的相对文件名。保留当前素材预览。说明受影响的位置，等玩家确认再保存。

- 全部使用者都换图时，调用 `replace`。传入当前资源的类型和键。`expectedHash` 用 `list` 给该素材返回的 `hash`，`candidate` 用这次预览的返回值。保持资源键和各引用。
- 只有一个对象换图时，调用 `register`，登记同类型的新键。然后按目标编辑页的 SKILL 改该对象的引用。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作素材预览

交付换图或登记素材的工程时，在素材所属的编辑页更新预览和替换入口。

在所属编辑页的对象旁内嵌当前素材。用 `manage_mod_assets` 的 `list` 读取工程 PNG 的类型、资源键、预览路径和使用位置。需要时按类型或键筛选。标出同一文件使用的其他资源键和关联位置。缺文件时显示资源键和缺失路径。

整包盘点或需要集中查看跨页引用时，从成品总页链接同目录的独立素材页。独立页用相对链接返回总页，并链接到已有的相关编辑页。

从工程回读写入的 PNG 和登记，再刷新原编辑页及受影响的内嵌预览，核对从总页重开原编辑页能看到新图。玩家确认并核对保存成功后，再清理本次反馈。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。在所属页核对当前图、待确认 PNG 链接，以及原页和受影响页面重开后的图片。

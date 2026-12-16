---
name: asset-design
description: 盘点工程图片、查共享引用，或处理没有专用美术指导的静态图片时使用。
---

# 编辑页中的素材

人物头像和静态立绘用 [character-art-design](../character-art-design/SKILL.md)，物品图标用 [item-art-design](../item-art-design/SKILL.md)，法术图标用 [magic-art-design](../magic-art-design/SKILL.md)，模组封面用 [module-art-design](../module-art-design/SKILL.md)，商店插画用 [shop-art-design](../shop-art-design/SKILL.md)，文字房背景用 [text-room-art-design](../text-room-art-design/SKILL.md)。地图底图用 [map-art-design](../map-art-design/SKILL.md)，探索房物件贴图用 [room-art-design](../room-art-design/SKILL.md)，状态图标用 [trait-art-design](../trait-art-design/SKILL.md)，战技图标用 [battle-art-design](../battle-art-design/SKILL.md)。遇到这些用途时，直接按对应美术 SKILL 处理。以下绘图和换图步骤用于其他图片。

制作或修改模组时，会话尚未绑定目录的，先按 [setup-workspace](../setup-workspace/SKILL.md) 核实游戏环境。写工程前先读 [mod-creator](../mod-creator/SKILL.md)，按「确定工程」定位或绑定目录。查例时只读参考文件，写入时使用当前会话绑定的工程。

## 登记或替换资源

工程资源登记在 `InternalConfigure.txt` 的 `ResourceReferenceConfigure.value`，图片文件在该登记的 `Path` 所指位置。用 `manage_mod_assets` 查登记、真实文件和使用位置。同键替换沿用当前路径和引用。新登记后由所属编辑页修改目标引用。手改资源登记时按单文件流程检查；PNG 用素材工具核对格式、尺寸和预览。

**查例示范。** 参考《旧裁缝铺》的 `InternalConfigure.txt`，沿 `OTS_SewingBasket` 找到 `Assets/Resources/Texture/SceneTexture/OTS_SewingBasket.png`。例如调用 `inspect_game_data({"action":"resources","query":"icon_item_luosidao","limit":5})` 核对已登记的图标键，按输出 `Source` 打开原版资源登记。

**按需求找样例。** 从所属对象的头像、底图、场景贴图或图标引用拿资源键，到登记里按键查类型和路径。没有候选键时，按同用途的游戏对象找相似素材，再核对被引用的资源类型与可用预览。替换现有资源时用 `manage_mod_assets` 查使用位置，据此决定保留原键还是为单一对象登记新键。

### 默认素材

新建模块且玩家未指定封面时，用 `manage_mod_assets` 的 `default-cover`。它复用资料索引中的黑底绿色 Mod Agent 标志，尺寸 126 × 177。已有模块沿用原封面。

任何需要新选的美术素材，缺图或只需要临时替代时，先找游戏本体里最接近的同类素材。场景和底图对照地点用途、布局和氛围。模型、立绘、头像和图标对照对象外形、用途和显示位置。探索房、角色和物品图标可用 `find_game_asset`。其他类别先从相似的原版记录找到引用，再用 `inspect_game_data` 的 `resources` 核对资源类型、键和可用预览。选用已核实的原版键。原版查不到可用项时，查随包资料中的可用素材，仍缺图就说明缺的是哪项。

已有记录沿用现有素材。玩家给了图片、指定了素材或明确要求自制时，按玩家要求处理。


只画图时，展示成图后结束。直接应用时，把成图的 `previewPath` 作为 `sourcePath` 登记或替换。页面点「生成候选图」或玩家要求先确认时，用 `manage_mod_assets` 的 `preview` 预览成图，按「替换」的规则展示并等玩家确认。处理完页面生成反馈后，清除本次反馈，保留提示词。

### 替换

玩家提供成品图时，从页面的 `assetSource.<目标>`、聊天附件或批注取得本机路径或公开图片直链。跳过生图。用 `manage_mod_assets` 的 `preview` 准备最终预览。通用图片省略 `assetType`，保留原尺寸。说明尺寸变化。需要透明背景但成图不透明时说明背景会保留。

核对 `previewPath` 指向的 PNG 与原编辑页位于同一 `.preview/` 目录。在当前素材旁添加「查看待确认图片」链接，`href` 只用 PNG 的相对文件名。保留当前素材预览。说明受影响的位置，等玩家确认后，把 `preview` 返回的 `previewPath` 作为 `sourcePath` 登记或替换。

- 所有共用该工程图片的对象都换图时，用 `replace` 保持资源键和各引用。
- 使用原版图片、增加图片或只换部分使用者时，用 `register` 登记同类型的新键。只改目标对象的引用。

直接编辑 ES3 `.txt` 后，按 [mod-creator 的「单文件校验」](../mod-creator/SKILL.md#单文件校验)逐个检查改动。新文件可先检查候选稿。交付前对当前工程运行 `validate_mod`，核对新增记录和跨文件引用。

## 制作素材预览

交付换图或登记素材的工程时，在素材所属的编辑页更新预览和替换入口。

在所属编辑页的对象旁内嵌当前素材。用 `manage_mod_assets` 的 `list` 读取工程 PNG 的类型、资源键、预览路径和使用位置。原版素材用所属 SKILL 的读取工具取得预览。能解析引用但无法生成预览时，显示资源键和原因。记录没有引用时显示「未配置」。原版预览只放在 `.preview/` 的制作页使用，工程引用使用原版的资源键。

封面、头像、调查员模型和图标已有可直接保存的字段时，按 [mod-page 的素材控件](../mod-page/SKILL.md#素材控件) 绑定当前图和候选。替换本机图片仍按上面的确认步骤处理。

整包盘点或需要集中查看跨页引用时，从成品总页链接同目录的独立素材页。独立页用相对链接返回总页，并链接到已有的相关编辑页。

从工程回读写入的 PNG 和登记，再刷新原编辑页及受影响的内嵌预览，核对从总页重开原编辑页能看到新图。玩家确认并核对保存成功后，再清理本次反馈。

按 [mod-page 的成品编辑页检查](../mod-page/SKILL.md#检查成品编辑页)验收。在所属页核对当前图、待确认 PNG 链接，以及原页和受影响页面重开后的图片。

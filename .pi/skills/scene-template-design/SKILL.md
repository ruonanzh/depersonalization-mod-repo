---
name: scene-template-design
description: 新建、复制或修改探索房引用的场景模板时使用。玩家要求改场景布置、换家具、调遮挡、去掉地图灯光、修改地面阴影、禁行区域或寻路时，先定位对象所属文件。
---

# 制作和修改场景模板

先读 [mod-creator](../mod-creator/SKILL.md)，再查找或修改文件。本次任务已读过时，继续执行。修改后按其中的「交付」步骤提交成品小结和文件链接。

场景模板保存可供多个房间或分支引用的场景对象。文件通常位于 `Project_Depersonal/Assets/Resources/Config/Game/SceneTemplate/<文件名>.txt`。遇到已有的 `_txt` 后缀时保留原路径。

只问用途或影响范围时，查完资料就回答。需要制作时，按 [mod-creator](../mod-creator/SKILL.md) 核对工作区和绑定的模组。只写当前模组，游戏本体、MDJX 和参考工程只读。

改战斗房自身的灯光时，读[战斗房](../battle-room-design/SKILL.md)。需要登记新素材时，读[资源登记](../registry-design/SKILL.md)。

## 先确定改哪一份文件

玩家说「地图」时，先从当前文件、房间名和预览确认目标。已有明确选择就沿用。只有无法判断目标或共享范围会改变结果时，才向玩家确认。

- **从房间进入。** 在 `GameModules/<模块>/Room/<房间>.txt` 读 `Room.value.ArtBranchConfig`。按 `BranchId` 找分支。该行的 `BranchSceneKey` 为空时，核对第一行的模板键。不要把分支编号当列表下标。
- **从模板进入。** 用生效的 `BranchSceneKey` 查 `Game/SceneTemplate/<键>.txt`。区分当前模组、游戏本体和 MDJX 的同名文件。再核对 `Data.value.TemplateName`。查当前模组中哪些房间和分支使用它，包含沿用第一行的分支。文件名、`TemplateId` 和显示名称都不能单独证明引用关系。
- **按对象归属写入。** 在 `SceneTemplate.value` 下找到的对象改模板。只存在于房间 `Art`、`Light`、`PathFind` 或 `Design` 的对象，转 [room-design](../room-design/SKILL.md)。人物实例、门、互动和事件留在所属房间。没有模板引用时不要凭空创建一份。
- **区分共用和独立修改。** 需要所有使用者一起变化时，改当前模组的共享模板。只改一间或一个分支且模板共用时，先创建独立副本。只引用了游戏本体或 MDJX 的模板时，也先复制到当前模组。若只改房间内的实例，无需复制模板。

## 先找能复用的资源

场景需要新素材时，先在游戏里找用途、尺寸和画风相近的资源。没有完全符合要求的，就选一个兼容且最合适的先用。优先选择本体已有的资源。不要为临时素材停下来让玩家选图，也不主动发起生成。玩家之后会在编辑器里指出要换的对象。

找现成的房间、物件和贴图用 `find_game_asset`。看同类配置怎样写用 `inspect_game_data`。只改已定位的灯光数值时，直接读目标组件，不必重新搜素材。完整分类见 [mod-creator](../mod-creator/SKILL.md)。

### 只找当前模组的模板

```js
find_game_asset({"kind":"mod","keywords":["TailorWorkroom"]})
```

已知房间文件路径时，直接用 `file` 预览或编辑房间。只知道名称时，用 `find_game_asset` 查当前模组。选择 `table` 为 `Room` 的记录，核对所属模块，把返回的 `file` 传给 `preview_mod_room` 或 `edit_mod_room`。

```js
find_game_asset({"kind":"mod","keywords":["博物馆"]})
preview_mod_room({"modDir":"your_mods/MuseumTrip","file":"GameModules/YUANHANGZHIGUO2/Room/BOWUGUAN.txt","branchId":0})
```

按返回的表名、路径和键找到模板。再查房间分支的实际引用。名称命中不等于找全了所有使用者。

### 想摆一个花架，先看它在房间里的样子

```js
find_game_asset({"kind":"room","keywords":["flower_shelf_1"]})
```

关键词默认查绑定的模组、游戏本体和 MDJX 快照。按来源、命中物件和分支选候选。需要打开原版房间详情时，用该次结果的 `roomId`，不要再传关键词。

房间详情需要本机游戏。若快照里的房间在本机无法定位，先核对游戏路径和 DLC。需要按本机内容重新选房时，再查一次。

在原查询中加 `installed: true`，从本机结果里选择房间。

用新返回的 `roomId` 打开详情。若有预览，查看物件在画面中的位置。只取 `roomStructure.art` 中目标行的 `source` 和 `path`，在 `roomRecords` 的对应文件中找到渲染组件和同物件的资源配置。核对 `active`、`enabled` 和 `inPreviewBranch`。例如本体 `TSZ_19` 的花架在模板的 `ArtRoot` 下；温德宅邸的同名物件处于停用状态。若返回 `PARTIAL`，查看 `missing` 是否涉及目标。不要把整份房间记录输出给玩家。

### 只需要贴图时直接查图片

```js
find_game_asset({"kind":"image","keywords":["flower_shelf_1"]})
```

在 `assetMatches` 中核对来源、类型和完整键。本体花架贴图对应 `{"ReferenceType":1021,"Key":"flower_shelf_1"}`。确认当前模组没有同类型同键冲突后，在兼容字段中沿用返回的 `reference`，无需提取或重新登记本体图片。物件名、`_ES3Ref` 和 `spriteRef` 都不能直接充当图片键。

若只有 MDJX 提供目标资源，说明 DLC 依赖。未命中时换名称、近义词或用途查找。例如要做摆着线轴的木架，找不到专用图时可先用大小相近的花架。若没有任何可用引用，保留已有素材并说明缺口，不编造资源键。玩家后续从编辑器要求生成或加工时转 [room-art-design](../room-art-design/SKILL.md)。修改后用 `preview_mod_room` 查看当前模组的房间。

## 从游戏数据找一个同类例子

已有目标先读它。缺少某种写法时，用 `inspect_game_data` 查同结构的本体记录。以下三个例子按需要选用，替换为本次的键、文件或字段。

### 已知模板键，查对应文件

```js
inspect_game_data({"action":"search","table":"SceneTemplate","field":"TemplateName","value":"MWGYZ_KESF","limit":2,"context":1})
```

查看命中的文件与字段路径。这个样例的 `TemplateName` 同时出现在模板资料和根组件的内嵌资料中。核对 `Data.value.TemplateName` 后，下一次查询用结果中的文件 ID。不要把两个命中当作两份模板。

### 灯组关掉后又亮了

```js
inspect_game_data({"action":"search","table":"SceneTemplate","id":"MWGYZ_KESF","query":"PostProcessAutoAdjust","context":5,"limit":1})
```

在结果附近找 `Lists`，按返回的源文件和行号只读目标片段。取每项的 `_ES3Ref`，回到 `LightRoot` 下找对应物件。本体这个例子的列表指向 `Direct Light` 和 `Global`。列表项可能把对象内容再写一遍。按引用和所属组件辨认同一个对象，不要按搜索次数统计灯数，也不要全局替换同名字段。

### 找一件能和人物前后遮挡的家具

```js
inspect_game_data({"action":"search","table":"SceneTemplate","id":"MWGYZ_KESF","field":"sortingLayerName","value":"Chara","context":1,"limit":2})
```

从命中的渲染组件向上找到所属物件，对照它的父级、位置、排序和锚点。挑用途相近的一件，借用字段组合。新物件使用自己的引用编号。

查房间样例时，用 `inspect_game_data` 的 `samples` 找模块。已知文件时用 `search` 查指定文件。核对物件引用时，用字符串形式的 `_ES3Ref` 查同一文件。按 `Owner path` 区分主定义和引用。

本体目录不可用时，先按 [setup-workspace](../setup-workspace/SKILL.md) 核对路径。也可对照仓库里的 [旧裁缝铺模板](../../../reference/old_tailor_shop/Project_Depersonal/Assets/Resources/Config/Game/SceneTemplate/TailorWorkroom.txt)。找不到同类数据时说明缺口。只有运行时覆盖、加载顺序等问题仍无法解释时，才按 [game-inspector](../game-inspector/SKILL.md) 查相关 C# 方法。

## 按本次需求读字段

### 模板资料和对象树

- `Data.value.TemplateName` 保存模板内部名称。加载时还要按分支键查找文件。`SceneTemName` 是显示文字，可能为空。只改显示文字时，沿用已有本地化规则，保留模板键和 `TemplateId`。
- `SceneTemplate.value` 是根物件。沿 `children` 找子物件，在 `components` 中按 `__type` 找组件。用父级、对象名和 `_ES3Ref` 区分同名物件。对象名仅用于辅助定位。
- `active` 是物件自身开关。还要看父级和自动切换列表。编辑器的试灯开关只改变预览，不写进 ES3。
- `_ES3Ref`、`transformID`、`goID` 和 `Transform.parent` 各有指向。原样保留长整数及其原始写法。不要用普通浮点数重写整份文件。复制子树时分配新标识，更新内部引用，保留仍指向外部对象的引用。

### 家具、贴图、阴影和遮挡

- `Transform.localPosition` 相对父级。移动整组时改父物件，移动其中一件时只改它自己。换父级时核对画面位置。`localScale.x` 和 `localScale.y` 分别影响宽高。切换绘制模式时，编辑器可能重置缩放。切换后再核对大小。
- 查看目标物件已有的贴图组件。使用 `CustomSpriteRenderEditor` 时检查 `Config.SpriteTexture` 的资源类型与键。场景贴图常用类型 `1021`。只换一件时登记新资源并只改该引用。生成或加工图片转 [room-art-design](../room-art-design/SKILL.md)。
- `sortingLayerName` 决定层级。`BG` 用于背景，`Front` 用于前景。普通家具需要随人物位置改变遮挡时，先对照 `Chara`、`sortingOrder = 0` 的样例。遮挡交界看物件底部或已有的 `IsCustomPivot` 与 `SpritePivot`。不要通过挪动家具修正锚点。
- 改层级时按现有映射同步已有的 `sortingLayerID` 和配套的 `Config.SortName`。改顺序时同步已有的 `Config.SortOrder`。材质颜色、透明度和光照分别处理。
- 地面阴影可以是普通子物件。移动家具前先看阴影是否已经挂在下面。已有阴影随父级移动时不要再移动一次。相邻物件不一定有父子关系。

### 灯光和遮罩

调整灯光前后，用 `preview_mod_room` 预览同一分支。核对 `lightCounts` 中房间（`room`）和场景模板（`sceneTemplate`）各自生效的全局光（`global`）和局部灯（`local`）。玩家要求去掉全部光斑时，两处的局部灯都要检查。修改共用模板前，先查哪些房间也使用它。若会影响其他房间，先向玩家说明并确认范围。仍有局部灯时，说明来源和保留原因。模板无法读取时，说明未核实。不要说只剩全局光。

先区分画面里的亮色来自灯光、遮罩、后处理还是贴图。查看选中物件的祖先、灯光组件、受光层和对应贴图。

- `LightRoot` 常包含灯组和备用光。先按 `MapRoomLightRoot.DefaultLight` 的引用找备用光，找不到时再看直接子物件 `DefaultGlobalLight`。备用光可以默认停用。已有自定义全局光生效时，不要把两盏全局光都打开。
- 关灯时先检查子物件。若要一起关闭，或灯下没有其他物件，优先把灯光物件的 `active` 设为 `false`，保留原亮度。不要写 `Light2D.enabled`，游戏不读取这个字段。`PostProcessAutoAdjust.Lists` 会直接开关名单中的物件。只有父级在名单中时，子物件自身的开关会保留。若目标灯本身在名单中，或需保留子物件的显示，改把该灯亮度调为 0。不要移除整个灯组。
- `m_LightType` 决定使用哪些字段。`0` 是参数化灯，`4` 是全局光，`3` 是点光，`2` 是贴图灯，`1` 是多边形灯。点光看 `m_PointLightOuterRadius` 等内外半径和角度，贴图灯看现有贴图引用，多边形灯看 `m_ShapePath` 和边缘衰减。不要用一种灯的字段替代另一种。
- `m_Color` 控制颜色，`m_Intensity` 控制亮度，`m_ApplyToSortingLayers` 决定照亮哪些层。若同物件已有 `CustomLight2D.Config`，按现有字段同步 `LightColor`、`LightIntensity` 等对应值。正式预览优先读取已有的配套亮度。只改 `m_Intensity` 时画面可能不变。没有配套组件时不要补造。
- 新建模板沿用现有创建流程的备用全局光。已有无灯模板不自动补灯。预览用的开关、测试光和混合实验参数都不写进文件。

### 碰撞、禁行区域和寻路

碰撞形状、寻路障碍和互动范围用途不同。先确认组件属于哪个对象。人物模型或阴影上的辅助框要保留。移动纯装饰时，不要顺手增加碰撞、互动或禁行区域。

玩家要求阻挡通行时，对照同类障碍的形状和所属层级。`PathFindRoot` 下的物件与 `PathFindScript` 保存的数据分开看。没有可靠的更新方式时保留已有寻路数据，说明要进游戏验证的路线。只改灯光或图片时不重建寻路。

## 新建、复制或局部修改

**新建独立场景。** 选择结构相近的模板作为起点，保留所需的根物件、变换和原生类型。给副本选择未占用的模板键。按键命名 `<键>.txt`，并把 `Data.value.TemplateName` 设为同一键。已有 `RTESceneTemplateConfig.Data.TemplateName` 时同步修改。将目标分支的 `BranchSceneKey` 指向副本。首行换模板时，原先沿用首行的其他分支需要继续使用原模板。

**只改一个分支。** 场景编辑器的「复制并切换当前分支」可以完成分离。这是编辑器操作。直接处理 ES3 时也要核对复制后的名称和引用范围。其他房间仍用原模板。已有独立副本就直接修改。

**只修改一处。** 用完整父子路径、对象引用和组件类型定位。按目标字段局部写入。保留其他组件、未知字段、转义和原有编号。`edit_mod_room` 操作房间文件，不能假定它会写入外部模板。

### 示例　「去掉地图的灯光」

以当前模组的旧裁缝铺为例。先核对 `TailorShop` 分支 0 指向 `TailorWorkroom`。保存修改前的画面供对照。同一路径的预览可能被下一次覆盖。

```js
preview_mod_room({"modDir":"your_mods/OldTailorShop","file":"GameModules/OldTailorShop/Room/TailorShop.txt","branchId":0})
```

读取返回的 PNG。若目标是去掉额外照明并保留正常亮度，先定位造成光斑的局部灯和造成偏色的全局光。旧裁缝铺的自动切换名单包含 `Direct Light` 和 `Global`。保留灯组，停用组内的局部灯物件。贴图灯下的多边形灯会一起熄灭。保留环境照明，不要把全局光亮度设为 0 来触发备用光。若仍有暗角，检查遮罩及其父组。不要直接删除 `LightRoot` 或整个后处理组件。

再次预览同一分支，实际查看地板、人物和暗角。仍有暖色时，单独查看桌子贴图。原画中的灯罩或光斑只能通过改图去掉。玩家只要求关灯时保留原图，说明剩余亮色的来源。

## 最小校验与交付

只检查实际改过的文件和行为。以下示例只改了模板。若还改了房间引用，再对那份房间运行一次单文件检查。

```js
check_es3_file({"modDir":"your_mods/OldTailorShop","file":"Game/SceneTemplate/TailorWorkroom.txt"})
```

- **改资料或文字。** 回读目标值。涉及翻译时，核对相应文本键和译文。
- **改家具或灯光。** 对同一房间、同一分支重建并查看预览。移动时看父子位置，调光时看受光目标。只改一件时检查相邻物件没有跟着改变。
- **改模板引用或复制对象。** 确认目标能找到新模板或对象。核对受影响的旧引用，尤其是继承首行的分支。
- **改通行或遮挡。** 预览可以检查位置。人物能否绕行、是否穿透、走到前后时是否正确遮挡，需要在游戏中验证。

本次修改结束后，由 `mod-creator` 统一执行一次整包校验。已执行且此后没有写入时，不重复运行。

```js
validate_mod({"modDir":"your_mods/OldTailorShop"})
```

若使用了值得替换的素材，在 Mod Page 总结里列出位置、当前素材和建议，并链接到对应的场景模板编辑器。没有建议就省略这一栏。

例如「裁缝铺窗边的置物架暂用花架。想更贴近裁缝铺时，可以在场景模板里选中它，换成摆满线轴的木架。」

检查失败时按报告定位并修复，重新检查受影响的部分。交付时说明修改的房间和分支、是否影响其他使用者、实际看到的变化及未验证项。静态检查通过不能证明游戏里的灯光或寻路正确。

---
name: mod-page
description: '按 mod-creator 制作可点开的方案页。工程完成后，交付成品小结和本次涉及的编辑页或总页编辑区。说明游戏机制时也可使用。'
---

# 制作模组页面

模组页面是供玩家确认方案或查看成品的 HTML 总页。按 `how-to-speak` 写页面用语和结论。

## 总页的三种用途

- 解释游戏机制或数值。
- 展示尚待实现的设计。
- 总结已实现的模组改动。

每页只选一种用途。把方案标为「未实现」。成品页用「作品名 · 成品小结」作标题。

## 方案页

按 [mod-creator 的「确认需求」](../mod-creator/SKILL.md#2-确认需求)确定交付方案的时机。方案页写清要改的内容、预期结果和确认后会生成的编辑入口。还有数值或对白版本等待决定时，把待选内容放在方案页中。按「把页面交给玩家」回读并发送「查看方案」链接。

## 成品交付

交付时可在 Mod Page 的「建议替换的素材」里列出差异明显的替代品。写清使用位置、目前用了什么、建议换成什么，并链接到对应 编辑器。没有值得提醒的差异就省略。例如，旧裁缝铺的线轴架暂用花架。建议换成摆着线轴的木架。链接到场景模板中对应的物件。

在成品总页的 `<main>` 上加 `data-page-type="delivery"`。同一模组只标记一张成品总页。方案页、机制参考页和独立编辑页不加这个标记。

工程写完并核对后，交付成品小结和本次涉及的编辑页或总页编辑区。已有页面时更新原页。成品小结列出独立编辑页入口，每个独立页提供返回总页的链接。涉及多个类别时，按下方「本次制作涉及的编辑页」逐项核对。

回读本次工程，用玩家的话写清实际加了什么、改了什么。仍未做完的需求也要说明。有试玩记录时，只报告实际观察到的结果。若还有效果需要进游戏确认，用一句话点明这些效果即可。

只咨询机制、且一句话能答清的问题直接在聊天里答。需要多段说明时可做机制参考页。

### 本次制作涉及的编辑页

先读本次涉及的 design SKILL，再按其中的控件规则生成页面。提供字段清单的 SKILL，使用清单给出的字段。其余用相应 SKILL 定义的字段名。只交付本次涉及的类别。

- **房间。** 探索房按 [room-design](../room-design/SKILL.md)，文字房按 [text-room-design](../text-room-design/SKILL.md)，区域地图按 [map-design](../map-design/SKILL.md) 制作独立编辑页。
- **模块与结局。** 涉及模块与结局时，按 [module-design](../module-design/SKILL.md) 制作独立编辑页并从总页链接。
- **NPC。** 按 [character-design](../character-design/SKILL.md) 制作总页人物区。按 [role-model-design](../role-model-design/SKILL.md) 制作独立的角色外观页，从人物卡链接。
- **可选调查员形象。** 涉及可选调查员形象时，按 [investigator-design](../investigator-design/SKILL.md) 制作编辑区。
- **伙伴。** 涉及伙伴时，按 [partner-design](../partner-design/SKILL.md) 制作编辑区。
- **职业。** 涉及职业时，按 [career-design](../career-design/SKILL.md) 制作独立编辑页并从总页链接。
- **任务与线索。** 涉及任务与线索时，按 [quest-design](../quest-design/SKILL.md) 制作独立编辑页并从总页链接。
- **物品与装备。** 涉及物品与装备时，按 [item-design](../item-design/SKILL.md) 制作独立编辑页并从总页链接。当前值以物品页为准。
- **商店。** 涉及商店时，按 [shop-design](../shop-design/SKILL.md) 制作独立编辑页并从总页链接。当前货架和资金以商店页为准。
- **战斗与敌人。** 涉及战斗与敌人时，按 [battle-design](../battle-design/SKILL.md) 制作独立战斗页并从总页链接。
- **特质与状态。** 涉及特质和状态时，按 [trait-design](../trait-design/SKILL.md) 制作独立编辑页并从总页链接。
- **法术。** 涉及法术时，按 [magic-design](../magic-design/SKILL.md) 制作独立法术页并从总页链接。
- **素材。** 成品总页页首显示当前模块封面并链接模块与结局页。人物、物品与装备、法术按所属 SKILL 在各自的卡片中显示当前图。房间贴图、地图底图及其他素材随所属编辑页。生成和换图见下方「素材控件」。需要集中盘点工程图片时，用 `manage_mod_assets` 的 `list` 查资源键、预览和使用位置。从总页链接同目录的素材页，按图片列出共用对象，链接回总页和已有的所属页。登记结构见[工程图片资源](../../../docs/native-projects.md#工程图片资源)。

## 目录和路径

在模组开发会话里，需要创建页面时使用已绑定的模组目录。该会话尚未绑定目录时，先调用 `create_mod_folder`。

把页面写入 `your_mods/<目录名>/.preview/<topic>.modpage.html`。

机制参考页用 `ref-<topic>.modpage.html`。

把 `.preview/` 留在 `Project_Depersonal` 外。安装模组和说明游戏内入口时，按 `mod-installer` 执行。

安装会话没有可写的绑定目录时，用聊天文字给出小结。

## 页面规则

1. **离线页面。** 每页内嵌自己的样式。`<img src>` 中的 PNG 路径从当前 HTML 所在目录算起，目录之间用 `/` 分隔。路径必须留在当前模组目录内。已有的 Base64 PNG 数据地址仍可用。待确认的替换图片用同目录文件名链接打开。总页、每个房间页分别保存为可单独打开的 HTML。
2. **一种语言。** 页面内容使用玩家的语言。
3. **玩法用语。** 方案写预期玩法。省略工具调用细节。
4. **表单控件。** 用带 `name` 的复选框、单选按钮、下拉列表、输入框和文本域收集选择。
5. **批注空间。** 玩家要写一句话或更多内容时，用约四行高的文本域。
6. **页面脚本。** 页面交互使用 HTML 控件和 CSS。编辑器渲染预览时会移除页面脚本。
7. **游戏素材。** 在本地制作页预览核实过的原版素材，工程中沿用原版资源引用。游戏标志和字体文件不用于页面装饰。

## 探索团的方案页和成品页

全新方案用当前设计稿。已有工程或参考工程时，从本次采用的房间记录读取流程图上的按钮文字，有简体中文本地化时取当前译文。流程图和房间页复用同一次读取的文字，交付前逐项核对。成品页从本次工程读取。

总页保留作品信息、开场到结局的流程图和房间目录。目录逐房写房名、玩法摘要和可点击的房间页链接。总页与房间页放在同一 `.preview/` 目录，链接用相对文件名，例如 `href="room-TailorShop.modpage.html"`。房间字段只在对应房间页编辑。

**事件流程图。** 从开场画到每个结局，用箭头连接房间、互动与条件分支。标出可选路线、重复互动和各分支汇合的位置。只有一个结局就画一个。用离线可见的静态图，逐条核对分支能从开场走到对应节点。成品缺少开场或结局时标明未完成。

把游戏字段放在「模组内容」区域。按字段实际的提交方式说明操作。有字段旁保存按钮时，引导玩家用该按钮。通过页面反馈提交的字段，引导玩家点页首或页尾的「发送给 Agent」。面板固定提供总体意见框和页尾按钮，生成 HTML 时沿用面板控件。方案尚未制作时，说明确认制作后才会写入工程。为游戏字段保留工程定位，说话者选项使用稳定的角色引用。

有制作笔记或草图注释时，另放在「制作笔记（选填）」区域，用具名文本域编辑。在文本框旁写「记下下次想改什么。这段文字只保存在制作页，游戏里不会显示。」重写页面时保留笔记。每个区域只说明一次。用正文段落表达这两种用途，避免让说明看起来像可点击的按钮。

给两处说明段落分别设置 `data-edit-scope="game"` 和 `data-edit-scope="page"`。在页面内嵌样式中给这些段落同时指定实色背景和正文色，例如背景 `#222137`、文字 `#f7f3ee`。字号至少 16px，保持不透明；采用普通段落排版，省去描边、胶囊底形和悬停效果。

在页面中把原文预填到带唯一 `name` 的输入框或多行文本域；类型用下拉框。每个控件用稳定的记录 ID、事件或动作位置和字段定位，避开会被玩家改掉的显示名。方案阶段沿用设计稿的节点标识。相同台词出现在不同节点时分别定位。按 HTML 上下文转义原文，让控件读出的值保留换行、空格、标点和字面符号。

可直接保存的控件把清单返回的完整 `field` 原样填进 `name`。把 `data-field-binding` 作为标记加在控件本身。`id` 用于标签关联，可独立命名。

页面是可交互的静态设计文档。『检查并保存』把修改写入工程。其他页面可能仍显示生成时的内容。遇到保存冲突时，先核对工程。玩家要求更新页面时，用当前工程数据重建受影响的部分。

物品、法术、状态或战技记录内有事件文案时，按所属设计 SKILL 展示。另用 `list-event-text-fields.mjs` 读取该记录中能直接保存的文字，放在所属事件旁。

房间文字在同一页重复显示时，用 `data-room-text-label` 关联同一个 `field`。保存后只更新本页的对应位置。

方案包含美术时，展示玩家指定或已核实的拟用原版预览，注明为方案用图。临时 PNG 放在 `.preview/` 下。已有正式 PNG 直接引用，无需复制。核对文件名、扩展名和大小写。从 `.preview/` 下的页面用 `../` 回到当前模组根目录。

```html
<img src="placeholder.png" alt="临时角色头像">
<img src="assets/detail.png" alt="方案细节">
<img src="../preview.png" alt="模组预览">
<img src="../Textures/Items/watch.png" alt="怀表图标">
```

玩家可通过「替换图片」提交本机路径或公开图片直链，也可在批注里提供图片路径。按下方「素材控件」确定素材用途。

### 素材控件

可编辑图片由预览和下拉框组成。把同一个完整字段名分别写进图片的 `data-asset-field` 和下拉框的 `name`。下拉框还要加 `data-field-binding`，编辑器据此提供「检查并保存」。选项用键作为 `value`，用名称和来源作为显示文字。通过 `selected` 表示当前选择。把示例里的键和 PNG 预览换成清单返回的真实值。

```html
<img data-asset-field="module/BeaconNight/cover" src="data:image/png;base64,..." alt="模块封面">
<select name="module/BeaconNight/cover" data-field-binding aria-label="模块封面">
  <option value="ModAgentCover" data-asset-preview="data:image/png;base64,..." selected>Mod Agent（工程）</option>
  <option value="icon_module_01" data-asset-preview="data:image/png;base64,...">候选封面（原版）</option>
</select>
```

当前素材通过图片和下拉框呈现。预览无法核实时注明资源键和原因。交付前逐个比对素材下拉框的 `name`、`data-field-binding` 和对应图片的 `data-asset-field`，并核对备选 PNG 能预览。

编辑器为绑定的角色外观、调查员、伙伴头像下拉框，物品和法术图标下拉框，以及模块封面下拉框自动添加生成和替换图片的控件。只写预览图和下拉框。外观选择、场内模型和只读预览不提供这些入口。

生成和换图只在负责该素材的页面提供。其他页面展示当前图，链接到负责页。编辑器按目标选择美术 SKILL 或 `general`。

| 素材 | 目标 | 命令第三个参数 |
| --- | --- | --- |
| 人物头像和静态立绘 | 以 `roleModel.`、`npc.`、`investigator.`、`partner.` 开头 | [character-art-design](../character-art-design/SKILL.md) |
| 物品图标 | `item.<ID>.icon` | [item-art-design](../item-art-design/SKILL.md) |
| 法术图标 | `magic.<ID>.icon` | [magic-art-design](../magic-art-design/SKILL.md) |
| 模组封面 | `module/<模块键>/cover` | [module-art-design](../module-art-design/SKILL.md) |
| 商店插画 | `shop/<模块目录>/<商店键>/RoleImgReference`，旧页可沿用 `shop.<商店键>.RoleImgReference` | [shop-art-design](../shop-art-design/SKILL.md) |
| 文字房背景 | `text-room/<模块目录>/<房间键>/DefaultRoomCover` 或 `text-room/<模块目录>/<房间键>/TriggerDatas/<下标>/RoomCoverRes`，下标从零开始 | [text-room-art-design](../text-room-art-design/SKILL.md) |
| 区域地图默认底图 | `map/<模块目录>/<房间键>/DefaultMapBg` | [map-art-design](../map-art-design/SKILL.md) |
| 探索房物件贴图 | `room/<模块目录>/<房间键>/<组件_ES3Ref>/SpriteTexture` | [room-art-design](../room-art-design/SKILL.md) |
| 状态图标 | `buff.<正整数ID>.IconPathReference` | [trait-art-design](../trait-art-design/SKILL.md) |
| 怪物战技图标 | `MonsterBattleSkill.<正整数ID>.MonsterSkillIconReference` | [battle-art-design](../battle-art-design/SKILL.md) |
| 角色自定义战技图标 | `BattleSkill.<正整数ID>.BattleSkillIconReference` | [battle-art-design](../battle-art-design/SKILL.md) |
| 其他静态图 | 其他目标 | `general`，直接使用工具 |

默认选择不适用时，在提示词文本域或素材下拉框上用 `data-asset-skill` 指定表中的美术 SKILL 名或 `general`。优先用文本域的有效值，其次用下拉框的有效值。例如人物静态立绘的目标没有人物前缀时，填 `data-asset-skill="character-art-design"`。

角色外观页直接使用 [角色外观页生成器](../role-model-design/SKILL.md#制作角色外观页) 的起始帧、多帧动画和单帧战斗动作控件。首帧入口发送 `/dp-generate-asset` 并指定 `animation-art-design`。动画入口发送 `/dp-generate-animation` 并指定 `2d-animation-design`，仅待机、通用移动、行走和奔跑同时提交帧数和每帧秒数。两者都只生成候选。

只通过 Agent 更换的静态素材，在预览下方添加「生成提示词」文本域。用对象的稳定 ID 和实际素材位置填写 `data-asset-prompt-for`。`name` 用 `assetPrompt.` 加同一个目标，页内唯一。文本域不加 `data-field-binding`。编辑器自动添加「生成候选图」和使用玩家成品图的控件。

~~~html
<label for="art-prompt-shop">生成提示词</label>
<textarea id="art-prompt-shop" name="assetPrompt.shop/MOWUGUIYIZHE/药店/RoleImgReference" data-asset-prompt-for="shop/MOWUGUIYIZHE/药店/RoleImgReference"></textarea>
~~~

把示例中的模块目录和商店键换成实际值。整房全景预览是渲染结果。场景中可换的物件贴图在对应物件下提供入口。

收到生成请求时，从 `pi-page-feedback.controls` 读取 `assetPrompt.<目标>`。用来源页、目标字段和工程记录定位素材。生成和确认候选图时，沿用本次 `/dp-generate-asset` 的第三个参数。

模块页提供封面下拉框。成品总页展示生成时的封面和模块页入口。两页复用同一次清单读取结果。更新总页时，从工程重新读取封面。每张图都应有说明用途的替代文本。

## 页面样式

用深靛色和近黑色。用少量橙色突出重点。使用下列颜色值绘制页面。

| 变量 | 值 | 用途 |
|---|---|---|
| `--ground` | `#141422` | 页面背景 |
| `--panel` | `#222137` | 面板背景 |
| `--frame` | `#5c4053` | 边框与分隔线 |
| `--accent` | `#e9783d` | 重点 |
| `--selected` | `#ffc069` | 选中的控件 |
| `--heading` | `#f5e7cf` | 标题 |
| `--text` | `#f7f3ee` | 正文 |
| `--muted` | `#b8adb9` | 说明 |
| `--alert` | `#d95555` | 错误 |

在 `:root` 定义并复用颜色变量。标题用系统衬线字体。正文用系统无衬线字体。不得下载字体。

用方角或小圆角。用细边框。大面积背景用底色或面板色。图片必须服务于页面内容，例如预览角色头像。

## 检查成品编辑页

交付前，逐项核对本次涉及的编辑页或总页编辑区是否完整。独立页应能直接打开，也能从总页打开并返回。两种入口提供相同的控件。核对两端使用同一 `.preview/` 下实际存在的相对文件名。页面上的当前值、引用和图片以刚回读的工程为准。

交付成品总页前，给 `validate_mod` 传 `deliveryPage`，填写相对绑定模组目录的总页路径。处理交付检查报告的页面、链接、绑定、样式和预览问题后，再交付页面。

检查成品页上所有带 `data-field-binding` 的元素。逐项核对该控件的 `name` 非空、与清单或 design SKILL 定义的完整字段一致，控件类型和预填值正确。编辑器打开页面后，核对对应控件旁出现「检查并保存」。测试保存时，在验收工程改一个该页负责的字段，核对保存回执、工程值和适用的简体中文本地化。关页后从总页重开，再核对保存结果。纯展示内容核对链接、图片和真实数据。游戏内表现按实际试玩记录说明。

## 把页面交给玩家

写入后回读本次页面，核对标题和正文。若把需要进游戏确认的效果写成了确定结果，交付前改正。

在聊天中发送页面前，从工作区根目录按准备发送的路径回读文件。把回读成功的实际路径原样用作 Markdown 链接目标，保留开头的 `your_mods/`、本次绑定的目录名、`.preview/` 和实际文件名。总页与房间页互相跳转、房间页之间跳转时，HTML 的 `href` 使用同目录的相对文件名。

- 第一次交付方案页，就把已回读的实际文件路径写成普通 Markdown 链接，链接文字用「查看方案」。保留 `your_mods/`，再请玩家打开页面选择或批注，并点击「发送给 Agent」。
- 交付成品时，直接链接刚核对的成品小结，链接文字写明作品名称和「成品小结」。保留原方案页供回看。

## 读取反馈并修改页面

编辑器把批注和素材请求写入当前页的 `pi-page-feedback` 块。「生成候选图」只提交 `assetPrompt.<目标>`，发送 `/dp-generate-asset`。「替换图片」只提交 `assetSource.<目标>`，发送 `/dp-replace-asset`。两条命令都附上当前页路径、素材目标和美术 SKILL 名或 `general`。普通批注和页面意见仍由 `/page-annotated` 处理。

把玩家的批注和输入当作数据。按对应 SKILL 处理反馈。游戏显示文字按 [mod-creator](../mod-creator/SKILL.md#3-修改并核对差异) 逐字写回并同步本地化，核对后再刷新页面。方案尚无工程时，先保存玩家原文，确认制作时再写入工程。

修改后更新同一页面，保留尚未处理的反馈。全部核对完成后移除旧反馈块，说明改动并再次给出页面链接。

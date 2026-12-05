---
name: room-design
description: 新建探索房间、更换场景或摆放可互动物件时使用。
---

# 布置探索房间

## 1. 按玩家原话走一遍

按游玩顺序列出玩家从哪里进入、要看见谁或什么、对它做什么，以及做完会发生什么。记下玩家需要在场景里认出的对象，包括玩法用到的入口或出口。藏在容器里、调查后才出现或只进背包的物品，记在对应动作的结果里。玩家把布局交给你决定时，自行布置。

## 2. 按玩法选房间底稿

用 `find_game_asset` 找原版探索房间。先看本页候选，用 `roomId` 打开合适房间的全景。当前页没有合适候选时，再查下一页。一旦能在候选图上指出关键对象放在哪里、玩家从入口怎样接近它们，就选定这间房并开始布置。如果现有候选都放不下某个关键对象或缺少通路，针对这个问题再查。

选定后立即调用 `copy_room_to_mod`，传入 `roomId`、当前模组目录、新房间的模块键和房间键。工具保留场景布置和寻路数据，清除原房间的玩法。空工程会用新房间作为模块入口。接着布置玩家需要的人物和物件。

## 3. 摆出第一版房间，立即看图

使用游戏本体或随包工程的素材。找不到完全匹配的素材时，选玩家能辨认、外形或用途最接近的一项。只有玩家明确要求时，才使用其他素材。

按 [character-design](../character-design/SKILL.md) 根据玩家需求找 NPC，看过模型预览再放进房间。为可调查的物件选一件能在场景里认出的摆设。需要补摆设时，复制合适的可见对象，保留渲染组件和资源引用，核对父对象、对象编号和坐标。小物件也可以按 [item-design](../item-design/SKILL.md) 查原版图标，先核对渲染组件支持的资源类型。

把出生点放在入口内侧，给每项互动留出玩家站位。用 `edit_mod_room` 的 `place_npc` 按房间坐标摆放选好的角色。用 `place_prop` 摆放可见物件。复制房间后，打开返回的全景。

每次 `edit_mod_room` 保存一批编辑并返回图片后，用 `image(result.preview)` 看图，对照本批的对象名和房间坐标核对改动。新增时看绿色实线框内的物件和位置。删除时看红色虚线框内的原位置。移动时同时核对红框里的起点和绿框里的终点。工具提示对象没有可见外框时，按 `ref` 核对 `changes` 和保存后的 `roomStructure`。

只看图，按第一步的顺序指出各个目标。哪一项认不出来，就调整它的摆设或位置，重新出图核对。

**删除摆设时，先确定玩家还要不要这项互动。** 电台地上的工具箱和「工具箱」互动点是两个节点。调用 `edit_mod_room` 的 `remove`，把摆设的 `roomStructure.props[].ref` 传给 `nodeRef`。如果工具提示同位置有互动点，从 `samePositionInteractions` 按节点名和互动标题核对每个 `ref`。

- 只换箱子的外观，玩家仍要在原处翻找保险丝：把互动点的 `ref` 放进 `keepInteractionRefs`，再执行 `remove`。把新摆设放到保留的互动点处。
- 玩家要求撤掉工具箱和翻找动作：把互动点的 `ref` 放进 `removeInteractionRefs`，再执行 `remove`。保存后从 `roomStructure.interactions` 核对「工具箱」互动点已移除。

如果工具返回 `FAIL: Room removal blocked by references.`，本批编辑没有保存。先按 `references` 中的 `file`、`node` 和 `path` 找到引用方。例如，若提示来自 `SpawnPoint` 的 `InteractiveTip._ES3Ref`，先检查出生点的这个字段。仍需这条引用时，保留目标或把引用改到合适的对象；玩法已取消时，移除对应引用，再重试删除。

## 4. 接上互动和状态

在全景里认出各个目标后，再按第一步的顺序接对白、道具、触发条件和结局。把互动点和提示对准玩家要找的那个人、物件或出口。互动后获得的背包物品按 [item-design](../item-design/SKILL.md) 制作。《废弃仓库》只用于参考交谈、战斗、离场等互动的做法。需要其他动作时，从原版或随包工程查相似事件。核对每项动作绑定的对象、道具和记录，以及玩家再次操作时会发生什么。涉及结局时，按 [mod-creator 的结局验收](../mod-creator/SKILL.md#验收结局) 检查目标完成前后的离场结果。

## 5. 用成品全景走一遍

运行 `validate_mod` 核对工程和引用。打开最近一次保存结果中 Markdown 图片链接指向的无框全景。未返回图片、又用其他方式修改了工程，或要看另一个分支时，再调用 `preview_mod_room`。

先只看图，按第一步的顺序指出玩家要找的人、物件和出口，再对照工程检查它们各自的互动点和玩家站位。看不出目标在哪里、目标被遮住或提示对错了物件时，调整摆设或互动点，重新出图，再核对改动处。验收完成后，用工具返回的 Markdown 图片链接把最终的无框全景直接展示给玩家。仍有缺失图层时说明缺少什么。

试玩时从入口依次走到各目标，确认能接近、能点中、触发预期动作，再检查重复互动和结局。

## 按需查阅：房间详情和 Code Mode

查候选时，用 `kind: "room"` 和地点名或物件名搜索。从本页候选中取 `roomId`，把这个 ID 传给同一工具查看整房图和结构。

```js
const r = await tools.find_game_asset({ kind: "room", roomId });
if (r.preview) image(r.preview);
const record = r.roomRecords[r.rooms[0].source];
const { NodeKeys, NpcKeys, DoorKeys } = record.Room.value;
text({ NodeKeys, NpcKeys, DoorKeys });
const root = record.Design.value;
text(root.children.map(node => node.name));
```

按整房图上的编号，在 `r.rooms[0].objects` 中查 `number` 相同的摆设，核对资源键、节点和坐标。需要看清外形时，打开该条 `preview` 指向的单件图。沿 `Design.value` 的 `children` 查互动节点和子对象的 `components`。房间使用场景模板时，沿 `BranchSceneKey` 核对模板和贴图。

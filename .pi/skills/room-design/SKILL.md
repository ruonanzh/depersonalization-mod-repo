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

复制房间后，先用 `edit_mod_room` 摆好玩家要看见的物件，再用 `preview_mod_room` 出图。复制摆设时，从当前模组的 `roomStructure.nodes` 取节点引用和局部坐标。调用示例见[摆放电台工具箱](#摆放电台工具箱)。

使用游戏本体或随包工程的素材。找不到完全匹配的素材时，选玩家能辨认、外形或用途最接近的一项。只有玩家明确要求时，才使用其他素材。

按 [character-design](../character-design/SKILL.md) 根据玩家需求找 NPC，看过模型预览再放进房间。为可调查的物件选一件能在场景里认出的摆设。需要补摆设时，复制合适的可见对象，保留渲染组件和资源引用，核对父对象、对象编号和坐标。小物件也可以按 [item-design](../item-design/SKILL.md) 查原版图标，先核对渲染组件支持的资源类型。

把出生点放在入口内侧，给每项互动留出玩家站位。调用 `preview_mod_room` 时，传入当前模组目录、模块键、房间键和分支编号。用 `image(result.preview)` 看图，按第一步的顺序指出玩家要找的人物、物件和出口。哪一项认不出来，就用 `edit_mod_room` 调整摆设，再出图核对。

## 4. 接上互动和状态

全景核对通过后，再查互动和结局，按第一步的顺序接对白、道具和触发条件。把互动点和提示对准玩家要找的那个人、物件或出口。互动后获得的背包物品按 [item-design](../item-design/SKILL.md) 制作。《废弃仓库》只用于参考交谈、战斗、离场等互动的做法。需要其他动作时，从原版或随包工程查相似事件。核对每项动作绑定的对象、道具和记录，以及玩家再次操作时会发生什么。涉及结局时，按 [mod-creator 的结局验收](../mod-creator/SKILL.md#验收结局) 检查目标完成前后的离场结果。

## 5. 用成品全景走一遍

运行 `validate_mod` 核对工程和引用。调用 `preview_mod_room`，传入模组目录、模块键、房间键和分支编号。打开它保存在 `.preview/rooms/` 的无编号全景图。

先只看图，按第一步的顺序指出玩家要找的人、物件和出口，再对照工程检查它们各自的互动点和玩家站位。看不出目标在哪里、目标被遮住或提示对错了物件时，调整摆设或互动点，重新出图，再核对改动处。把最后一版图片用工具返回的 Markdown 链接直接展示给玩家。仍有缺失图层时说明缺少什么。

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

### 摆放电台工具箱

《暴雨里的山顶电台》选用上森镇广播室时，可以复制房间内的 `filingbox_7` 作为工具箱。把示例中的模组目录、模块键和房间键换成本工程的值。

- `nodeRef` 取要复制的节点的 `ref`。`parentRef` 取目标父节点的 `ref`。两个值都从当前模组房间的 `roomStructure.nodes` 读取，并保留为字符串。
- `clone.position` 使用相对于目标父节点的局部坐标。例如，把箱子放回原父节点时，用原箱子的 `localPosition` 作起点。返回的 `position` 是房间坐标，用来核对图中的摆放。

```js
const room = {
  modDir: "your_mods/mountain_top_radio",
  moduleKey: "MOUNTAINRADIO",
  roomKey: "DUTYROOM",
  branchId: 0,
};
const current = await tools.edit_mod_room(room);
const nodes = current.roomStructure?.nodes ?? [];
const parentPath = "Art/ArtRoot/Art_Townsend_Government_Room_2";
const parent = nodes.find(node => node.node === parentPath);
const box = nodes.find(node => node.node === parentPath + "/filingbox_7");
if (!parent?.ref || !box?.ref) throw new Error("Check the copied radio room for the filing box and its parent.");

const saved = await tools.edit_mod_room({
  ...room,
  operations: [{
    op: "clone",
    nodeRef: box.ref,
    parentRef: parent.ref,
    name: "Toolbox",
    position: { x: -0.92, y: 1.55, z: 0 },
  }],
});
text(saved.text);
if (saved.errors.length === 0) {
  const result = await tools.preview_mod_room(room);
  text(result.text);
  if (result.preview) image(result.preview);
}
```

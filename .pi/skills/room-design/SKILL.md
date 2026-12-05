---
name: room-design
description: 新建探索房间、更换场景或摆放可互动物件时使用。
---

# 布置探索房间

## 1. 查房间和物件

使用游戏本体或随包工程的素材。找不到完全匹配的素材时，选外形或用途最接近的一项。只有玩家明确要求时，才使用其他素材。

1. 列出玩家要看见的物件和各自对应的动作。
2. 调用 `find_game_asset`，将 `kind` 设为 `room`，在 `keywords` 中填地点名或物件名。查看候选房间对照图，用图上的候选编号在结果中找到对应的 `roomId`。
3. 用同一个工具传入 `kind: "room"` 和选中的 `roomId`，查看整房图。在 Code Mode 中，两次调用有 `preview` 时都用 `image(result.preview)` 显示图片。
4. 按整房图上的编号，在 `rooms[0].objects` 中查找 `number` 相同的摆设。核对资源键、场景节点和坐标。需要看清外形时，打开该条 `preview` 指向的单件图。
5. 拿到候选房间的 `roomId` 后，用 `find_game_asset` 的详情读取已解析的房间记录。从 `Room.value` 读 `NodeKeys`、`NpcKeys` 和 `DoorKeys`。从 `Design.value` 沿 `children` 找到互动节点，检查该节点和子对象的 `components` 与贴图引用。

   ```js
   const r = await tools.find_game_asset({ kind: "room", roomId });
   const record = r.roomRecords[r.rooms[0].source];
   const { NodeKeys, NpcKeys, DoorKeys } = record.Room.value;
   text({ NodeKeys, NpcKeys, DoorKeys });

   const root = record.Design.value;
   text(root.children.map(node => node.name));
   ```

6. 房间里找不到合适的小物件时，按 [item-design](../item-design/SKILL.md) 查原版物品图标。选用图标时，核对场景渲染组件支持的资源类型。
7. 找不到同名素材时，用别名、英文名或同类物件名再查。打开可用的预览，选择玩家能认出、外形或用途接近的原版物件。

## 2. 选房间底稿

选择已有合适美术和通路的探索房间。可以将原房间复制到模组目录，修改模块键、房间键和入口引用。保留该房间配套的美术和寻路数据。使用场景模板时，沿 `BranchSceneKey` 查模板和贴图。逐项清理底稿中无关的互动和剧情引用。

## 3. 摆放物件和互动点

房间里需要 NPC 时，按 [character-design](../character-design/SKILL.md) 根据玩家需求找角色，看过模型预览再放进房间。放好后再用 `preview_mod_room` 看实际摆放效果。

在场景中找到玩家能辨认的物件。需要补物件时，复制合适的可见对象，保留渲染组件和资源引用，核对父对象、对象编号和摆放坐标。把互动点放在玩家能站到的一侧，提示对准物件。把出生点放在入口内侧，留出通路。

## 4. 核对文件和试玩

重读成品房间。逐件核对实际引用的原版素材、互动点和玩家站位。运行 `validate_mod`。

新建或修改房间后，调用 `preview_mod_room`。传入当前模组目录、模块键、房间键和本次制作的分支编号。工具将无编号的成品全景图保存到模组目录的 `.preview/rooms/`。把工具返回的 Markdown 图片直接放进给玩家的回复。若有缺失图层，说明预览中缺少哪些内容。

试玩时从入口走到每个物件，确认看得见、走得到、点对物件，并复查相邻互动和结局。

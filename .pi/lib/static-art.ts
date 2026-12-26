// One generation recipe per type. Editor builds embed only the small routing table.
export type OriginalStyleReference = { type: number; key: string } | { resourcePath: string } | { scene: string };
type Recipe = {
  skill: string;
  size?: { width: number; height: number };
  background: "opaque" | "transparent" | "auto";
  reference: OriginalStyleReference;
  frameIcon?: boolean;
  fixed: string;
  player: string;
  styleOnly?: string;
};

const redraw = "取图二的主体和画面内容，按图一的画风重绘。按玩家原话修改指定的部分。";
const backgroundArt = {
    skill: "background-art-design", background: "opaque",
    player: redraw,
    styleOnly: "参考图一的画风。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用低饱和的像素风绘制背景。保持视角一致，让场景连续铺满画布直到最底边。对白区域延续场景的颜色、光影和纹理，减少细节和对比度。不要添加白条、纯色面板、人物、文字、边框或界面元素。",
} as const;
const sceneArt = {
  skill: "room-art-design", background: "opaque",
  player: "图二提供场景内容和布局，图一仅作为游戏风格参考。",
  fixed: "图一是游戏画风与造型尺度参考。新画一张可玩的二维像素 RPG 探索地图。严格匹配图一的正交视角，朝正面看见墙面和家具正面，俯看地面与桌面，墙根水平、立边垂直、地面纵线竖直平行，前后同尺度。以游戏内人物高约 48 像素为比例尺，不画人物。使用清楚可数的方块像素，横竖边缘平直，斜边是规整阶梯，深色单像素轮廓，每种材质用三到五级平涂色块表现亮部与暗部。避免噪点、碎纹、毛边、手绘笔触、渐变和柔光。低饱和配色。地面中央和出入口留出连续可走的空地。每件独立摆设呈现完整轮廓，互不粘连，不画地面投影。保持场景四边完整，画面不带文字、角色、标记、界面、黑边或相框。\n小木椅的靠背顶端约到人物肩膀附近。可移动物件与墙面轮廓分开。保留门外或街道两端的通路。",
} as const;

export const staticArt = {
  "room-interior": { ...sceneArt, reference: { scene: "KSDLDHSJNH_YPGLS" } },
  "room-exterior": { ...sceneArt, reference: { scene: "TKDNT_FQJYZ" } },
  "item": {
    frameIcon: true,
    skill: "item-art-design", background: "transparent",
    size: { width: 25, height: 25 }, reference: { type: 1004, key: "icon_item_luosidao" },
    player: redraw,
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素大小。用低饱和的像素风绘制紧凑的背包图标。使用清晰的边缘和大块颜色。将单个物件放在画面中央。让物件轮廓在最终图标尺寸下保持清晰。物件以外的区域透明。去掉标志、水印、边框和投影。",
  },
  "buff": {
    frameIcon: true,
    skill: "icon-art-design", background: "transparent",
    size: { width: 11, height: 11 }, reference: { type: 1007, key: "buffIcon_armor" },
    player: redraw,
    styleOnly: "参考图一的描边粗细和明暗层次。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用像素风绘制透明背景的图标。用一个简洁的象征物表现状态，让轮廓和明暗区分不同效果。主体居中，四周留空，缩到原图尺寸仍能辨认。不要添加文字、数字、边框或界面元素。",
  },
  "battle": {
    frameIcon: true,
    skill: "icon-art-design", background: "transparent",
    size: { width: 25, height: 25 }, reference: { type: 1006, key: "icon_skill_pistolShot" },
    player: redraw,
    styleOnly: "参考图一的明暗和线条粗细。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用像素风绘制透明背景的图标。用一个清晰的动作轮廓表现战技，用短线强调运动方向。主体居中，四周留空，缩到原图尺寸仍能辨认。不要添加文字、数字、边框或界面元素。",
  },
  "action-icon": {
    skill: "icon-art-design", background: "opaque",
    size: { width: 12, height: 12 }, reference: { type: 1006, key: "battlePanel_actionLimit_book" },
    player: "图 2 提供行动标记的轮廓。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一中行动标记的像素大小、底色、亮暗反差和边缘处理。用一个简洁、明确的符号表示行动消耗或限制。把主要形状放在画面中央，沿用同类标记的占画比例，保留底色。用连续色块区分主体和底色，缩到行动栏的大小后仍能辨认。不要绘制战斗场景、技能名称、数字、外框或额外的界面元素。",
  },
  "explore-skill": {
    frameIcon: true,
    skill: "icon-art-design", background: "transparent",
    size: { width: 25, height: 25 }, reference: { type: 1010, key: "icon_Explore_stealth" },
    player: "图 2 提供技能符号和形状。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素大小、描边粗细和明暗层次。用一个道具、手势或动作剪影表现探索技能的用途。重点突出最容易认出的形状，减少内部纹理，用少量高光分开重叠部分。主体居中，四周保留透明空隙，缩到技能栏尺寸后仍能辨认。去掉场景、文字、数字、投影、边框和界面元素。",
  },
  "myth-entry": {
    skill: "illustration-art-design", background: "transparent",
    size: { width: 95, height: 87 }, reference: { type: 1005, key: "icon_mythological_116" },
    player: "图 2 提供主体形态、颜色和装饰。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素颗粒、轮廓线、明暗层次和主体占画比例。用一件完整的神话物件或一个明确的异象作为主体，根据主体形态自然组织主要轮廓。保留最能辨认它的结构、材质和附属物，避免细节在缩小后连成一团。头尾与左右边缘留出透明间隙，主体外完全透明。不要添加卡框、名称、数值、底座、投影或界面装饰。",
  },

  "magic": {
    skill: "illustration-art-design", background: "opaque",
    size: { width: 102, height: 113 }, reference: { type: 1008, key: "icon_magic_kuweishu" },
    player: redraw,
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素大小。用大块像素绘制暗黑奇幻风格的法术卡图。采用赛璐珞着色，用硬边色块区分亮部和阴影。用明确的主体形状和少量高光，让法术效果在卡片尺寸下清楚可辨。让插画铺满整张卡面。让主要效果留在卡面内。不得绘制标签、边框或界面元素。",
  },
  "npc-icon": {
    skill: "character-art-design", background: "transparent",
    size: { width: 64, height: 64 }, reference: { type: 1001, key: "icon_head_feilipu_diff_01" },
    player: "图二仅用于参考角色的外形特征，包括发型、五官、服装、配饰和配色。\n忽略图二的画风、姿势、构图、材质、光影、特效和背景。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n严格遵循图一的美术风格，绘制一张属于同一款游戏的角色头像。\n沿用图一的头身比例、五官画法、轮廓线、色块大小、阴影层次和细节密度。\n使用有限的颜色和大块纯色绘制，保持清晰的像素画轮廓。\n采用面部特写构图。放大头部，让头发接近画面顶部，双肩延伸至画面左右边缘，画面底部裁切在锁骨附近。让人物填满整个画布。\n人物完全不透明。去除渐变、反光、辉光和半透明材质。\n去掉画面中的标志、角标、水印、界面文字、UI 控件、边框和场景背景。人物及随身物件以外的区域完全透明。",
  },
  "npc": {
    skill: "character-art-design", background: "transparent",
    size: { width: 336, height: 505 }, reference: { type: 1011, key: "priesthood_npc_figure" },
    player: "图二仅用于参考角色的外形特征，包括发型、五官、服装、配饰和配色。\n忽略图二的画风、姿势、构图、材质、光影、特效和背景。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n严格遵循图一的美术风格，绘制一张属于同一款游戏的角色立绘。\n采用全身构图，完整展示人物从头顶到脚底的全部身体，包括鞋子。人物不得超出画布。\n沿用图一的人体比例、五官画法、轮廓线、色块大小、阴影层次和细节密度。\n使用有限的颜色和大块纯色绘制，保持清晰的像素画轮廓。\n人物、服装和随身物件完全不透明。去除渐变、反光、辉光、半透明材质和粒子特效。\n去掉画面中的标志、角标、水印、界面文字、UI 控件、边框和场景背景。人物及随身物件以外的区域完全透明。",
  },
  "cover": {
    skill: "illustration-art-design", background: "opaque",
    size: { width: 126, height: 177 }, reference: { type: 1009, key: "icon_module_03" },
    player: redraw,
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素大小。用暗调像素风绘制竖版封面。插画填满画布。用清楚的前景轮廓、大块明暗和一处克制的视觉点缀。让主体在缩略图尺寸下保持清晰。主体四周少画细节。不得绘制文字、标志、边框或界面元素。",
  },
  "shop": {
    skill: "illustration-art-design", background: "opaque",
    size: { width: 640, height: 360 }, reference: { type: 1019, key: "zhahuodian_role_1" },
    player: redraw,
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素大小。用清晰的像素风绘制横向商店插画。采用赛璐珞着色，用硬边色块区分亮部和阴影。将店主、柜台和店内陈设画在同一幅图里。让插画铺满整张画布。不得绘制界面元素。",
  },
  "story-bg": {
    ...backgroundArt,
    size: { width: 202, height: 360 }, reference: { type: 1013, key: "tms_amusementPark_guangchang" },
  },
  "interlude-bg": {
    ...backgroundArt,
    size: { width: 197, height: 168 }, reference: { resourcePath: "UI/Textures/Icon/Interlude/YYSW/yysw_senlin" },
  },
  "interlude-cover": {
    skill: "illustration-art-design", background: "opaque",
    size: { width: 197, height: 168 }, reference: { resourcePath: "UI/Textures/Icon/Interlude/YYSW/yysw_fengmian" },
    player: "图 2 提供人物、车辆和场景构图。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素颗粒、景深、用色和叙事插画的明暗关系。以一个明确的故事瞬间组织纵向构图，安排前景轮廓、中景主体与远处环境。让人物视线、动作或局部光源引导注意力，画面连续铺满四边。避免关键线索被边缘裁掉。不要绘制章节名、字幕、对白框、水印或界面元素。",
  },
  "close-up": {
    skill: "illustration-art-design", background: "opaque",
    size: { width: 238, height: 110 }, reference: { type: 1003, key: "closeUp_Blueprint" },
    player: "图 2 提供线索主体、材质和位置。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n沿用图一的像素大小、近景视角、明暗分区和横幅构图。聚焦当前段落的一件物品或一个关键细节，明确材质、受光方向和遮挡关系。把最重要的线索放在横幅中部，边缘自然过渡到环境，画面铺满画布。不要拉伸主体，不要加说明文字、箭头、边框或对白界面。",
  },
  "map": {
    reference: { type: 1020, key: "mapPanel_map_1" },
    skill: "map-art-design", background: "opaque",
    player: redraw,
    styleOnly: "参考图一的画风。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用低饱和像素风绘制俯视地图。地形连续铺满画布，保持道路走向和地标相对位置。让每个可到达的地点都有清晰的落点。不要把图钉、点位名称、路线标记、按钮或边框画进底图。",
  },
  "location-icon": {
    skill: "icon-art-design", background: "transparent",
    size: { width: 49, height: 40 }, reference: { type: 1012, key: "avgMapPanel_nodeIcon_10" },
    player: "图 2 提供地点标识与建筑特征。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的像素网格、图标基线、轮廓和明暗层次。用地点最突出的建筑特征或地标剪影表现地点，保留缩小后仍能辨认的屋顶、门洞或标志性形状。主体与原版地点标记的占画比例一致，保持定位点和透明边距。只画地点标记，不添加地图底图、路线、名称、数字或选中光圈。",
  },
  "room-object": {
    reference: { type: 1021, key: "oldBlueBox" },
    skill: "room-art-design", background: "transparent",
    player: redraw,
    styleOnly: "参考图一的画风。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n未指定画风时，用像素风绘制单个场景物件。保持原物件的观察角度、占画比例、四周透明边界和底部对齐位置。轮廓完整，背景透明。不要画地板、其他摆设、互动标记或棋盘格。",
  },
  "relation-skill": {
    frameIcon: true,
    skill: "icon-art-design", background: "transparent",
    size: { width: 25, height: 25 }, reference: { type: 1010, key: "npcActionIcon_steal" },
    player: "图 2 提供手势与道具的关系。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n沿用图一的人物与道具比例、像素颗粒和轮廓画法。用一个清楚的手势或人物与道具的相对位置表达互动关系。保留能区分动作的指尖、道具外形和接触位置。主体居中，轮廓完整，内部只保留少量明暗层次。主体以外完全透明。不要添加对白框、文字、数字、场景或边框。",
  },
  "option-tip": {
    frameIcon: true,
    skill: "icon-art-design", background: "transparent",
    size: { width: 18, height: 18 }, reference: { type: 1016, key: "optionPanel_chatMark" },
    player: "图 2 提供选项符号。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参照图一的像素网格、轮廓粗细和符号亮度。画一个能在选项文字旁辨认的提示标记。采用连续、简洁的剪影和高对比度色块，细小的缺口要在实际尺寸下仍然可见。主体居中，四周留出透明边距。不绘制选项正文、按键文字、数字、按钮底板、阴影或额外外框。",
  },
  "achievement": {
    skill: "illustration-art-design", background: "opaque",
    size: { width: 256, height: 256 }, reference: { type: 1017, key: "achievementIcon_1" },
    player: "图 2 提供徽章主体和象征物。按图 1 的游戏画风处理，保留玩家明确指定的特征。",
    fixed: "以下为固定提示词。若与玩家的绘图要求冲突，以玩家的要求为准。\n参考图一的色块颗粒、明暗分层和徽章主体占比。围绕成就最具辨识度的人物、道具或场面安排方形构图。用清楚的外轮廓和一处明暗对比突出主体，背景连续铺满四边，减少次要纹理。缩到成就列表的显示大小时仍能看清主题。不要画成就名、说明文字、进度数字、水印或界面按钮。",
  },
} satisfies Record<string, Recipe>;
export type ArtType = keyof typeof staticArt;
export function recipeFor(type: string): Recipe | undefined {
  return Object.hasOwn(staticArt, type) ? staticArt[type as ArtType] : undefined;
}

export function artPrompt(type: string, words: string, hasPlayer: boolean) {
  const recipe = recipeFor(type);
  if (!recipe) return words;
  // Preserve the tuned source text and renumber only our instructions, never the player's words.
  const instructions = [hasPlayer ? recipe.player : recipe.styleOnly, recipe.fixed].filter(Boolean).join("\n\n");
  const swap: Record<string, string> = { "图一": "图二", "图二": "图一", "图 1": "图 2", "图 2": "图 1" };
  const suffix = hasPlayer ? instructions.replace(/图[一二]|图 [12]/g, n => swap[n]) : instructions;
  return [words, suffix].filter(Boolean).join("\n\n");
}

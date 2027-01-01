// Shared by image search and the scene shelf. Keep the serialized name separate from display labels.
const sceneTags: Record<string, string> = {
  AnanRoom:"安安的房间", Awake:"苏醒", Bag:"背包", Bones:"骨骸", Bottle:"瓶子", Box:"箱子",
  Cabin:"小屋", Car:"车辆", CarlStudyRoom:"卡尔的书房", Carpet:"地毯", Chair:"椅子", ChaosEyes:"眼睛",
  ClassGate:"校门", Door:"门", Fence:"围栏", Food:"食物", Gem:"宝石", GrandfatherHome:"祖父的家",
  Kitchen:"厨房", Library:"图书馆", Light:"灯饰", MainCity:"主城", Mirror:"镜子", Paper:"纸张",
  Plant:"植物", SchoolSewer:"学校下水道", Shelf:"柜架", Starconstellation:"星座", Study:"书房",
  Table:"桌子", OutSide:"室外", Cesspool:"污水池", Townsend:"汤森", WallObjs:"墙饰", Window:"窗户",
  Timeline:"时间线", Texture:"贴图", Other:"其他",
};
const atlasLabels: Record<string, string> = {
  books:"书本", dirtywater:"污水 1", dirtywater2:"污水 2", lightning:"闪电", fire_pixel:"火焰",
  ui_map:"地图标记", hit2:"打击", roomsprites:"基础图片", revelationeye:"眼睛",
  main_yog_eye:"主城眼睛", liblogin_yog_eye:"登录画面眼睛", yog_awake_1:"苏醒",
  ksdl_bar_hall_site_3:"酒吧大厅 3", ksdl_bar_hall_site_5:"酒吧大厅 5",
};
export function sceneMaterialLabels(key: string, path: string, tags: string[] = []) {
  const [file, child] = path.split(":");
  const folder = file.slice(file.lastIndexOf("/") + 1).toLowerCase();
  const atlas = child && (atlasLabels[folder] || folder.replace(/^stone_type(\d+)$/, "石块 $1"));
  const chapter = /(?:^|\/)chapter(\d+)/i.exec(path) ?? /^Chapter(\d+)/.exec(tags.find(t => t.startsWith("Chapter")) || "");
  const categories = tags.map(t => sceneTags[t]).filter(Boolean);
  if (!categories.length) {
    if (folder.startsWith("stone_type")) categories.push("石块");
    else if (atlas) categories.push(atlas.replace(/ \d+$/, ""));
    else if (/(?:^|_)bg(?:_|$)/i.test(key) || /\/texture\/scene\//i.test(path)) categories.push("背景");
    else if (/^effect\//i.test(path)) categories.push("特效");
    else if (/^ui\//i.test(path)) categories.push("界面");
    else if (/^charator\//i.test(path)) categories.push("人物");
    else categories.push("其他");
  }
  return { categories, chapter: chapter ? "第 " + Number(chapter[1]) + " 章" : "", atlas };
}

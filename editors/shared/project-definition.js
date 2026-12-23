"use strict";
const sheetSnapshot = profileCandidates;
const sheetBook = profileBook(sheetSnapshot.id, sheetSnapshot.explore);
const sheetDefinition = projectDefinition(sheetSnapshot.id, sheetBook);
const projectSpec = projectSheets[sheetSnapshot.id];
function preview() {
  const v = doc.Data.value,
    title =
      projectSpec.variants?.[gameTypeName(v.__type)] ??
      roomTitles[gameTypeName(v.__type)] ??
      projectSpec.title;
  const label =
    v.Name?.InputText ||
    v.TitleTxt?.InputText ||
    v.Localization_ModuleName?.InputText ||
    v.ShopKey ||
    v.Key ||
    v.RoleName ||
    v.EffectName ||
    v.ModuleName ||
    v.IntroduceConfig?.Localization_Name?.InputText ||
    v.Localization_RoomName?.InputText ||
    v.RoomKey;
  let html = "<h2>" + esc(title) + (label ? " · " + esc(label) : "") + "</h2>";
  const position = (n) =>
    v.IsRoot !== undefined ? n.Position : n.UseCustomPoint ? n.TarUIPos : null;
  const points =
    v.Nodes?.filter(
      (n) => Number.isFinite(position(n)?.x) && Number.isFinite(position(n)?.y),
    ) ?? [];
  if (!points.length) return html;
  const xs = points.map((n) => position(n).x),
    ys = points.map((n) => position(n).y);
  const scale = Math.min(
    480 / Math.max(1, Math.max(...xs) - Math.min(...xs)),
    180 / Math.max(1, Math.max(...ys) - Math.min(...ys)),
  );
  const cx = (Math.max(...xs) + Math.min(...xs)) / 2,
    cy = (Math.max(...ys) + Math.min(...ys)) / 2;
  return (
    html +
    "<figure><figcaption>地点位置示意 · " +
    (v.IsRoot !== undefined
      ? "按相对父物体的坐标绘制"
      : "仅显示指定位置的地点") +
    '</figcaption><svg viewBox="0 0 640 240" width="100%" role="img" aria-label="地图地点分布">' +
    points
      .map(
        (n, i) =>
          '<g transform="translate(' +
          (320 + (xs[i] - cx) * scale) +
          " " +
          (120 - (ys[i] - cy) * scale) +
          ')"><circle r="6" fill="#087970"/><text y="-10" text-anchor="middle" font-size="13" fill="currentColor">' +
          esc(String(n.NodeName?.InputText || n.Key || i + 1).slice(0, 10)) +
          "</text></g>",
      )
      .join("") +
    "</svg></figure>"
  );
}

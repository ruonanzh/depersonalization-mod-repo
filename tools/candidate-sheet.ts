import { readFileSync } from "node:fs";
import type { Preview } from "./asset-previews.ts";
import { raster } from "./preview-raster.ts";

type Model = { key?: string; preview?: Preview | null };
type Candidate = {
  id: number; name?: string; model?: Model; portraitKey?: string; portraitPreview?: Preview | null;
  icon?: { Key?: string }; preview?: Preview | null;
  places?: { room?: string; object?: string; model?: Model }[];
};
type Use = { key: string; kind: string; id?: number; name?: string; room?: string; object?: string };

export async function candidateSheet(candidates: Candidate[], assets: { key: string; preview?: Preview | null }[], kind: "character" | "item") {
  const rows = new Map<string, { number: number; image: string; uses: Use[] }>();
  function add(preview: Preview | null | undefined, use: Use) {
    if (!preview) return;
    const row = rows.get(preview.image);
    if (row) row.uses.push(use);
    else rows.set(preview.image, { number: rows.size + 1, image: preview.image, uses: [use] });
  }
  for (const c of candidates) {
    const owner = { id: c.id, name: c.name };
    if (kind === "item") {
      add(c.preview, { ...owner, kind: "icon", key: c.icon?.Key ?? "" });
      continue;
    }
    add(c.model?.preview, { ...owner, kind: "model", key: c.model?.key ?? "" });
    for (const p of c.places ?? [])
      add(p.model?.preview, { ...owner, room: p.room, object: p.object, kind: "model", key: p.model?.key ?? "" });
    add(c.portraitPreview, { ...owner, kind: "portrait", key: c.portraitKey ?? "" });
  }
  for (const asset of assets) add(asset.preview, { key: asset.key, kind: kind === "item" ? "icon" : "model" });
  const previews = [...rows.values()];
  if (!previews.length) return { previews };
  const columns = Math.min(6, Math.ceil(Math.sqrt(previews.length)));
  const cells = previews.map(({ image, number }, i) => {
    const png = readFileSync(image).toString("base64");
    const x = i % columns * 160, y = Math.floor(i / columns) * 176;
    return `<g transform="translate(${x} ${y})"><rect x="2" y="2" width="156" height="172" rx="4" fill="#343944"/><image x="8" y="8" width="144" height="138" xlink:href="data:image/png;base64,${png}"/><text x="80" y="165" text-anchor="middle" font-size="17" fill="white">${number}</text></g>`;
  });
  const image = await raster(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${columns * 160}" height="${Math.ceil(previews.length / columns) * 176}">${cells.join("")}</svg>`);
  return { previews, image };
}

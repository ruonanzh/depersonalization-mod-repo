import { readFileSync } from "node:fs";
import { previewObjects, sceneOverlays } from "./scene-objects.mjs";
import { activeLights, lightBatches } from "./scene-lighting.mjs";
import { rasterPixels } from "./preview-raster.ts";
import { unity } from "./unity-archive.ts";

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}">${body}</svg>`;
const image = (w, h, png) =>
  `<image width="${w}" height="${h}" xlink:href="data:image/png;base64,${png.toString("base64")}"/>`;

// The tool always previews the saved scene with lighting on, without the editor's test switches.
export function roomLighting(record, shared, branch, root) {
  const {objects, lightSprites} = previewObjects(record, shared, branch, root);
  const lights = sceneOverlays(objects).flatMap(l => l.light ? [l.light] : []);
  if (!lights.length) return;
  const images = new Map();
  return {
    lightSprites,
    async render(groups, view, draw, fileFor) {
      const {w, h} = view;
      for (const sprite of lightSprites) {
        const file = fileFor(sprite);
        if (!file || images.has(sprite.key)) continue;
        const png = readFileSync(file);
        const width = png.readUInt32BE(16), height = png.readUInt32BE(20);
        const rgba = await rasterPixels(svg(width, height, image(width, height, png)));
        images.set(sprite.key, {width, height, rgba});
      }
      const active = activeLights(lights, "on").filter(l => l.type !== 2 || images.has(l.cookie));
      let result = "";
      for (const {start, end, shade} of lightBatches(groups, active, images, view)) {
        const data = await rasterPixels(svg(w, h, draw(start, end)));
        shade(data, w, h);
        result += image(w, h, Buffer.from(unity.encodePng({width:w, height:h, data:new Uint8Array(data.buffer)})));
      }
      return result;
    },
  };
}

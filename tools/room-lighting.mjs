import { readFileSync } from "node:fs";
import { previewObjects, sceneOverlays } from "./scene-objects.mjs";
import { activeLights, lightBatches, litCount } from "./scene-lighting.mjs";
import { rasterPixels } from "./preview-raster.ts";
import { unity } from "./unity-archive.ts";

const svg = (w, h, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="${w}" height="${h}">${body}</svg>`;
const image = (w, h, png) =>
  `<image width="${w}" height="${h}" xlink:href="data:image/png;base64,${png.toString("base64")}"/>`;

function counts(lights) {
  return {
    global: litCount(lights.filter(l => l.type === 4)),
    local: litCount(lights.filter(l => l.type !== 4)),
  };
}

// The tool always previews the saved scene with lighting on, without the editor's test switches.
export function roomLighting(record, shared, branch, root) {
  const {objects, lightSprites, templateObjects} = previewObjects(record, shared, branch, root);
  const template = new Set(templateObjects);
  const lights = sceneOverlays(objects).flatMap(({light, object}) =>
    light ? [{...light, fromTemplate: template.has(object)}] : []);
  const images = new Map();
  const lightCounts = {room: counts([]), sceneTemplate: counts([])};
  return {
    lightCounts,
    lightSprites,
    async render(groups, view, draw, fileFor) {
      if (!lights.length) return draw(0, groups.length);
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
      lightCounts.room = counts(active.filter(l => !l.fromTemplate));
      lightCounts.sceneTemplate = counts(active.filter(l => l.fromTemplate));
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

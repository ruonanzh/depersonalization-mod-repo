import { randomUUID } from "node:crypto";
import { realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import type { ArkLayer } from "./ark-image.ts";
import { boundedFile, resolveIdlePath } from "./idle-animation-job.ts";
import { checkSceneLibrary, registerSceneLibrary } from "./asset-registration.ts";
import { imageLimit, pngInfo, readRgbaPng, writeRgbaPng } from "./mod-asset-image.ts";
import { boundProjectParent, projectParent } from "./native-project.ts";
import { findUnfake, runUnfake, runUnfakePalette } from "./static-asset-unfake.ts";
import { opaqueBounds } from "./static-icon-framing.ts";

type Pixels = NonNullable<ReturnType<typeof readRgbaPng>>;

export function splitPrompt(objects: string[]) {
  return `仅分离这些可移动物件，每项一个完整独立的透明图层：${objects.join("、")}。相似物件分别拆分。保持各自的原位置、比例、轮廓、色彩、朝向和像素颗粒，补全被遮挡的部分。去掉地面投影，图层里不要带入地面或墙面。其余内容全部留在底图中，自然补全移走物件及其阴影后的区域，底图不要留下物件残影。`;
}
type SceneInput = { modDir: string; sourcePath: string; objects: string[] };

// Area sampling in premultiplied alpha keeps the transparent padding from tinting edges.
function resize(image: Pixels, width: number, height: number) {
  const sx = image.width / width, sy = image.height / height;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const top = y * sy, bottom = Math.min(image.height, (y + 1) * sy);
    for (let x = 0; x < width; x++) {
      const left = x * sx, right = Math.min(image.width, (x + 1) * sx);
      let r = 0, g = 0, b = 0, a = 0;
      for (let i = Math.floor(top); i < bottom; i++) {
        const dy = Math.min(bottom, i + 1) - Math.max(top, i);
        for (let j = Math.floor(left); j < right; j++) {
          const k = (i * image.width + j) * 4;
          const weight = dy * (Math.min(right, j + 1) - Math.max(left, j)) * image.rgba[k + 3];
          a += weight;
          r += weight * image.rgba[k];
          g += weight * image.rgba[k + 1];
          b += weight * image.rgba[k + 2];
        }
      }
      if (!a) continue;
      const out = (y * width + x) * 4;
      rgba[out] = Math.round(r / a);
      rgba[out+1] = Math.round(g / a);
      rgba[out+2] = Math.round(b / a);
      rgba[out+3] = Math.round(a / (sx * sy));
    }
  }
  return writeRgbaPng({rgba, width, height});
}

function trim(bytes: Buffer) {
  const image = readRgbaPng(bytes);
  const box = image && opaqueBounds(image);
  if (!image || !box) throw Error("EMPTY_LAYER");
  const {width, height, left, top} = box;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    const start = ((y + top) * image.width + left) * 4;
    image.rgba.copy(rgba, y * width * 4, start, start + width * 4);
  }
  return {png: writeRgbaPng({rgba,width,height}), left, top};
}

export async function splitRoomArt(cwd: string, entries: readonly unknown[], input: SceneInput,
  request: (raw: Buffer) => Promise<ArkLayer[] | undefined>, signal?: AbortSignal) {
  const root = await boundProjectParent(cwd, await projectParent(cwd, input.modDir), entries);
  const file = resolveIdlePath(await realpath(cwd),root,input.sourcePath,cwd);
  if (dirname(file)!==join(root,".preview") || !/^scene-[a-f0-9-]+\.raw\.png$/.test(basename(file))) throw Error("SCENE_SOURCE");
  const raw = await boundedFile(root,file,imageLimit,signal);
  const preview = await boundedFile(root,file.replace(/\.raw\.png$/, ".png"),imageLimit,signal);
  if (!raw || !preview) throw Error("SCENE_SOURCE");
  const original = pngInfo(raw), target = pngInfo(preview);
  const factor = original.width / target.width;
  if (!Number.isInteger(factor) || factor < 1 || target.height * factor !== original.height) throw Error("SCENE_SOURCE");
  await checkSceneLibrary(root);
  const command = await findUnfake();
  const palette = (await runUnfakePalette(command,preview,signal,128)).map(hex =>
    [...Buffer.from(hex.slice(1),"hex")] as [number,number,number]);
  const layers = await request(raw);
  if (!layers) return;
  layers.sort((a,b)=>a.z_index-b.z_index);
  if (layers.length !== input.objects.length+1 || layers.some((l,i)=>l.z_index!==i || !l.b64_json ||
        (i>0 && l.bounding_box?.absolute?.length!==4))) throw Error("INCOMPLETE_LAYERS");
  const base = Buffer.from(layers[0].b64_json,"base64");
  const canvas = pngInfo(base);
  const assets = [], frames = [], layersOnGrid = [];
  for (const [i,l] of layers.entries()) {
    signal?.throwIfAborted();
    let bytes = i ? Buffer.from(l.b64_json,"base64") : base;
    let {width,height} = target, left = 0, top = 0;
    if (i) {
      const [x,y,right,bottom] = l.bounding_box!.absolute;
      const px = (v:number)=>Math.round(v*target.width/canvas.width);
      const py = (v:number)=>Math.round(v*target.height/canvas.height);
      left = px(x);
      top = py(y);
      width = Math.max(1,px(right)-left);
      height = Math.max(1,py(bottom)-top);
      if (!(width<=target.width && height<=target.height)) throw Error("INVALID_LAYER");
    }
    const size = i ? pngInfo(bytes) : canvas;
    if (size.width !== width*factor || size.height !== height*factor) {
      const decoded = readRgbaPng(bytes) ?? readRgbaPng(await runUnfake(command,bytes,{factor:1},signal));
      if (!decoded) throw Error("INVALID_LAYER");
      bytes = resize(decoded,width*factor,height*factor);
    }
    const reduced = await runUnfake(command,bytes,{factor,outputPalette:palette},signal);
    const cut = i ? trim(reduced) : {png: reduced, left: 0, top: 0};
    const png = cut.png;
    const name = i ? l.name || input.objects[i-1] : "背景";
    const stem = name.replace(/[^\p{L}\p{N}_-]+/gu,"_").slice(0,32) || "PNG";
    const key = stem + "_" + randomUUID().replaceAll("-","").slice(0,16);
    const asset = {name,key,...pngInfo(png)};
    assets.push(asset);
    layersOnGrid.push({...asset, x:left+cut.left, y:top+cut.top});
    frames.push(png);
  }
  await registerSceneLibrary(root,assets.map(a=>a.key),frames,signal,layersOnGrid);
  return assets;
}

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg, initWasm } from "../.pi/vendor/resvg-wasm/index.ts";
import { cachePng } from "./asset-previews.ts";

let wasm: Promise<void> | undefined;
export async function raster(svg: string) {
  return cachePng(await render(svg, false));
}

// Resvg supplies premultiplied pixels. Canvas getImageData uses straight RGBA.
export async function rasterPixels(svg: string) {
  const data = new Uint8ClampedArray(await render(svg, true));
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (!alpha || alpha === 255) continue;
    for (let c = i; c < i + 3; c++) data[c] = data[c] * 255 / alpha;
  }
  return data;
}

async function render(svg: string, pixels: boolean) {
  await (wasm ??= initWasm(readFileSync(new URL("../.pi/vendor/resvg-wasm/index_bg.wasm", import.meta.url))));
  const fonts = [
    join(process.env.WINDIR ?? "C:/Windows", "Fonts", "simhei.ttf"),
    "/System/Library/Fonts/PingFang.ttc",
    "/System/Library/Fonts/Supplemental/Songti.ttc",
    "/System/Library/Fonts/STHeiti Light.ttc",
    "/usr/share/fonts/opentype/noto/NotoSansCJK-Regular.ttc",
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
  ];
  const font = pixels ? undefined : fonts.find(existsSync);
  const engine = new Resvg(svg, {
    imageRendering: 1,
    font: {
      fontBuffers: font ? [readFileSync(font)] : [],
      defaultFontFamily: font?.includes("simhei")
        ? "SimHei"
        : font?.includes("PingFang")
          ? "PingFang SC"
          : font?.includes("Songti")
            ? "Songti SC"
            : font?.includes("STHeiti")
              ? "Heiti SC"
              : font?.includes("Noto")
                ? "Noto Sans CJK SC"
                : "DejaVu Sans",
    },
  });
  try {
    const img = engine.render();
    try {
      return pixels ? img.pixels : img.asPng();
    } finally {
      img.free();
    }
  } finally {
    engine.free();
  }
}

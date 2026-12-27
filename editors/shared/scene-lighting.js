function lightCanvas(width, height) {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}
const pictures = new WeakMap();
function texels(img) {
  if (!pictures.has(img)) {
    const g = lightCanvas(img.width, img.height).getContext("2d");
    g.drawImage(img, 0, 0);
    pictures.set(img, g.getImageData(0, 0, img.width, img.height).data);
  }
  return pictures.get(img);
}
function drawLitScene(ctx, sprites, drawSprite, lights, images, view) {
  const { w, h } = view,
    ratio = ctx.getTransform().a;
  const width = ctx.canvas.width,
    height = ctx.canvas.height;
  const g = lightCanvas(width, height).getContext("2d", {
    willReadFrequently: true,
  });
  g.scale(ratio, ratio);
  const groups = sprites.map(s => s.depth.group);
  for (const { start, end, shade } of lightBatches(groups, lights, images, view, ratio, texels)) {
    g.clearRect(0, 0, w, h);
    for (let i = start; i < end; i++) drawSprite(g, sprites[i]);
    const pixels = g.getImageData(0, 0, width, height);
    shade(pixels.data, width, height);
    g.putImageData(pixels, 0, 0);
    ctx.drawImage(g.canvas, 0, 0, width / ratio, height / ratio);
  }
}

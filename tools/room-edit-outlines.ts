export type EditedObject = {ref: string; name: string; before: boolean; after: boolean};
export type PreviewEdits = {objects: EditedObject[]; original?: string};
export type Bounds = {left: number; bottom: number; right: number; top: number};
type PlacedLayer = {layer: {editRefs?: string[]; z: number; alpha: number; tint: number[]}; p: {image: string; matrix: number[]; corners: number[][]}};

export function boundsOf(points: number[][]): Bounds | undefined {
  if (!points.length) return;
  const b = {left: Infinity, bottom: Infinity, right: -Infinity, top: -Infinity};
  for (const [x,y] of points) {
    b.left = Math.min(b.left,x); b.right = Math.max(b.right,x);
    b.bottom = Math.min(b.bottom,y); b.top = Math.max(b.top,y);
  }
  if (Object.values(b).every(Number.isFinite) && b.right > b.left && b.top > b.bottom) return b;
}

export function viewport(b: Bounds, width: number, height: number, header: number) {
  const scale = Math.min((width - 28) / (b.right - b.left), (height - header - 19) / (b.top - b.bottom));
  return {scale, tx:(width - scale * (b.left + b.right)) / 2, ty:header + (height - header + scale * (b.bottom + b.top)) / 2};
}

export function editOutlines(objects: EditedObject[], oldLayers: PlacedLayer[], newLayers: PlacedLayer[]) {
  const frames: {bounds: Bounds; old: boolean}[] = [], unseen: EditedObject[] = [];
  const signature = (layers: PlacedLayer[]) => JSON.stringify(layers.map(({layer,p}) => [p.image,p.matrix,layer.z,layer.alpha,layer.tint]));
  for (const object of objects) {
    const old = object.before ? oldLayers.filter(l => l.layer.editRefs?.includes(object.ref)) : [];
    const next = object.after ? newLayers.filter(l => l.layer.editRefs?.includes(object.ref)) : [];
    const from = boundsOf(old.flatMap(l => l.p.corners)), to = boundsOf(next.flatMap(l => l.p.corners));
    if (!from && !to) unseen.push(object);
    else if (from && to && signature(old) === signature(next)) continue;
    else {
      if (from) frames.push({bounds:from, old:true});
      if (to) frames.push({bounds:to, old:false});
    }
  }
  return {frames, unseen};
}

export function outlineSvg(frames: ReturnType<typeof editOutlines>["frames"], view: ReturnType<typeof viewport>) {
  return frames.map(({bounds:b, old}) => {
    // Pad the former footprint more so both edges remain visible on a short move.
    const pad = old ? 4 : 2;
    const x = view.tx + view.scale * b.left - pad, y = view.ty - view.scale * b.top - pad;
    const w = view.scale * (b.right-b.left) + 2*pad, h = view.scale * (b.top-b.bottom) + 2*pad;
    const rect = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none"`;
    const dash = old ? ' stroke-dasharray="7 4"' : "";
    return rect + ` stroke="#151820" stroke-width="5"${dash}/>` +
      rect + ` stroke="${old ? "#ff5656" : "#48e879"}" stroke-width="3"${dash}/>`;
  }).join("");
}

const mapPreviewCanvas = { width: 640, height: 360 };

function parseMapImageProjection(value) {
  if (!value) return undefined;
  const parts = value.split(",").map(part => part.trim());
  const [originX, originY, scaleX, scaleY] = parts.map(Number);
  if (parts.length !== 4 || parts.some(part => !part) || ![originX, originY, scaleX, scaleY].every(Number.isFinite) || !scaleX || !scaleY)
    return undefined;
  return [originX, originY, scaleX, scaleY];
}

function projectMapPoint(x, y, imageProjection) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return undefined;
  // The game places TarUIPos relative to the center, with positive Y upward.
  const [originX, originY, scaleX, scaleY] = imageProjection ?? [mapPreviewCanvas.width / 2, mapPreviewCanvas.height / 2, 1, -1];
  const leftPercent = (originX + x * scaleX) / (mapPreviewCanvas.width / 100);
  const topPercent = (originY + y * scaleY) / (mapPreviewCanvas.height / 100);
  const inside = leftPercent >= 0 && leftPercent <= 100 && topPercent >= 0 && topPercent <= 100;
  return { leftPercent, topPercent, inside };
}

if (typeof module !== "undefined") module.exports = { mapPreviewCanvas, parseMapImageProjection, projectMapPoint };

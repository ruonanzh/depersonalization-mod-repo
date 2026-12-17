export function matchesCanvas(width: number, height: number, targetWidth: number, targetHeight: number) {
  return Math.abs(width * targetHeight - height * targetWidth) * 50 <= height * targetWidth;
}

// Request a supported preset only when it will also pass the decoder's 2% gate.
export function animationRatio(width: number, height: number) {
  for (const [w, h] of [[4, 3], [3, 4], [1, 1], [16, 9], [9, 16], [21, 9]]) {
    if (matchesCanvas(w, h, width, height)) return `${w}:${h}`;
  }
  return "adaptive";
}

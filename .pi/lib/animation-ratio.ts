export function matchesCanvas(width: number, height: number, targetWidth: number, targetHeight: number) {
  return Math.abs(width * targetHeight - height * targetWidth) * 50 <= height * targetWidth;
}

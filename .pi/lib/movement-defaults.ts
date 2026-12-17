export function movementDefaults(count: number) {
  return { frameCount: count > 24 && count <= 256 ? count : 24, frameDuration: 0.1 };
}

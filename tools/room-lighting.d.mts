import type { SceneLayer } from "./room-layout.ts";
type Sprite = Pick<SceneLayer, "root" | "key" | "sceneSprite">;
type View = { w: number; h: number; scale: number; tx: number; ty: number };

export function roomLighting(record: object, shared: object | undefined, branch: number, root: string): {
  lightCounts: Record<"room" | "sceneTemplate", {global: number; local: number}>;
  lightSprites: Sprite[];
  render(groups: string[], view: View, draw: (start: number, end: number) => string,
    fileFor: (sprite: Sprite) => string | undefined): Promise<string>;
};

export type TransferPin = { key?: string; ref?: string; name: string; x: number; y: number; icon?: string };
export function transferLayout(data: object, branchId: number): { stacks: TransferPin[][] } | undefined;
export function sceneViewport(points: number[][], w: number, h: number): { scale: number; tx: number; ty: number };

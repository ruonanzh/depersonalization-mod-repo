export type TransferPin = { key?: string; ref?: string; name: string; x: number; y: number; icon?: string; number?: number };
type Position = { x: number; y: number };
export { areaPoint } from "./room-layout.ts";
export function areaBackground(room: object, index?: number): { ReferenceType: number; Key: string } | undefined;
export function transferBranches(data: object): { BranchId: number; title?: string }[];
export function transferStacks<T extends {object:{position?:Position}}>(places: T[], area?: boolean): T[][];
export function mapPinLayout(stacks: TransferPin[][], view?: ReturnType<typeof sceneViewport>, width?: number, height?: number):
  {stack:TransferPin[]; x:number; y:number; label:string; labelWidth:number; center:number; labelTop:number}[];
export function transferLayout(data: object, branchId: number): { stacks: TransferPin[][] } | undefined;
export function sceneViewport(points: number[][], w: number, h: number): { scale: number; tx: number; ty: number };

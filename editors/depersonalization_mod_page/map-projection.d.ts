type ImageProjection = readonly [originX: number, originY: number, scaleX: number, scaleY: number];

declare const mapProjection: {
  mapPreviewCanvas: { width: number; height: number };
  parseMapImageProjection(value: string | null | undefined): ImageProjection | undefined;
  projectMapPoint(
    x: number | undefined,
    y: number | undefined,
    imageProjection?: ImageProjection,
  ): { leftPercent: number; topPercent: number; inside: boolean } | undefined;
};

export = mapProjection;

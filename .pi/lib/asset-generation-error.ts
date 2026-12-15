export class AssetGenerationError extends Error {
  readonly code: string;
  readonly rawPath?: string;

  constructor(code: string, message: string, rawPath?: string) {
    super(code + ": " + message);
    this.code = code;
    this.rawPath = rawPath;
  }
}

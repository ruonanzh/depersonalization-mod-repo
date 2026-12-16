import type { ArkDiagnostics } from "./ark-diagnostics.ts";

export class AssetGenerationError extends Error {
  readonly code: string;
  readonly rawPath?: string;

  readonly diagnostics?: ArkDiagnostics;

  constructor(code: string, message: string, rawPath?: string, diagnostics?: ArkDiagnostics) {
    super(code + ": " + message);
    this.code = code;
    this.rawPath = rawPath;
    this.diagnostics = diagnostics;
  }
}

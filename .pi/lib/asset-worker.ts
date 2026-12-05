import { resolve } from "node:path";
import { Worker } from "node:worker_threads";

export function runAssetWorker<T>(workerData: Record<string, unknown>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  return new Promise((accept, reject) => {
    const worker = new Worker(resolve(__dirname, "../../tools/find-game-asset-worker.ts"), { workerData });
    const abort = () => { void worker.terminate(); reject(signal?.reason ?? new Error("SEARCH_CANCELLED")); };
    signal?.addEventListener("abort", abort, { once: true });
    worker.once("message", accept);
    worker.once("error", error => reject(new Error("ASSET_SEARCH_FAILED: " + error.message)));
    worker.once("exit", code => {
      signal?.removeEventListener("abort", abort);
      reject(new Error("ASSET_SEARCH_FAILED: Worker exited before returning results (" + code + ")."));
    });
  });
}

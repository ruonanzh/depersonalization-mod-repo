import type { VideoAnimationType } from "./idle-animation-job.ts";
import { usesLastFrame } from "./movement-defaults.ts";
import type { ArkConfig } from "./ark.ts";
import { arkDiagnostics, readArkFailure, type ArkDiagnostics } from "./ark-diagnostics.ts";
import { MAX_DOWNLOAD_BYTES, readDownloadBody } from "./download-body.ts";

const maxResponseBytes = 64 * 1024;
export const isIdleVideoTaskId = (id: unknown): id is string =>
  typeof id === "string" && /^(?!\.{1,2}$)[A-Za-z0-9_.-]{1,160}$/.test(id);

export function idleVideoOptions() {
  // Seedance rejects explicit ratios for first/last-frame jobs.
  const ratio = "adaptive";
  return { resolution: "480p", duration: 4, ratio, generate_audio: false, watermark: false } as const;
}
export const arkVideoEndpoint = (config: Pick<ArkConfig, "baseUrl">) =>
  config.baseUrl + "/contents/generations/tasks";

type Task = { id?: unknown; status?: unknown; content?: { video_url?: unknown }; error?: { code?: unknown } };
export type ArkVideoStatus = { status: "queued" | "running" | "failed" | "cancelled" | "expired"; diagnostics?: ArkDiagnostics } |
  { status: "succeeded"; videoUrl: unknown };

export class ArkVideoError extends Error {
  readonly code: string;
  readonly diagnostics: ArkDiagnostics;

  constructor(code: string, diagnostics: ArkDiagnostics = {}) {
    super(code);
    this.code = code;
    this.diagnostics = diagnostics;
  }
}

function timeout(ms: number, signal?: AbortSignal) {
  const deadline = AbortSignal.timeout(ms);
  return signal ? AbortSignal.any([signal, deadline]) : deadline;
}

export function isIdleMp4(bytes: Buffer) {
  return bytes.length >= 20 && bytes.toString("ascii", 4, 8) === "ftyp";
}

async function request(url: string, apiKey: string, fetcher: typeof fetch, signal?: AbortSignal, body?: object) {
  const submit = body !== undefined;
  try {
    signal?.throwIfAborted();
    const response = await fetcher(url, {
      method: submit ? "POST" : "GET", redirect: "error", signal: timeout(50_000, signal),
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      ...(submit ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      const diagnostics = await readArkFailure(response, apiKey);
      if (submit && response.status < 500 && response.status !== 408) {
        throw new ArkVideoError("ARK_VIDEO_SUBMIT_REJECTED", diagnostics);
      }
      if (submit) throw new ArkVideoError("ARK_VIDEO_SUBMIT_UNCERTAIN", diagnostics);
      throw new ArkVideoError([401, 403, 404].includes(response.status) ? "ARK_VIDEO_LOOKUP_REJECTED" : "ARK_VIDEO_LOOKUP_UNAVAILABLE", diagnostics);
    }
    const task = JSON.parse((await readDownloadBody(response, maxResponseBytes)).toString("utf8")) as Task | null;
    return { task, diagnostics: arkDiagnostics(response, task, apiKey) };
  } catch (error) {
    if (error instanceof ArkVideoError) throw error;
    if (!submit) signal?.throwIfAborted();
    // A timed-out or cancelled POST may already have created a billable task.
    throw new ArkVideoError(submit ? "ARK_VIDEO_SUBMIT_UNCERTAIN" : "ARK_VIDEO_LOOKUP_UNAVAILABLE");
  }
}

export async function submitIdleVideo(config: ArkConfig, prompt: string, source: Buffer | { ratio: string }, fetcher: typeof fetch, signal?: AbortSignal,
  type: VideoAnimationType = "idle",
) {
  const url = Buffer.isBuffer(source) ? "data:image/png;base64," + source.toString("base64") : undefined;
  const roles = !url ? [] : usesLastFrame(type) ? ["first_frame", "last_frame"] : ["first_frame"];
  const {task, diagnostics} = await request(arkVideoEndpoint(config), config.apiKey, fetcher, signal, {
    model: config.models.video, ...idleVideoOptions(),
    ...(!Buffer.isBuffer(source) && source),
    content: [
      { type: "text", text: prompt },
      ...roles.map(role => ({ type: "image_url", role, image_url: { url } })),
    ],
  });
  if (!isIdleVideoTaskId(task?.id)) throw new ArkVideoError("ARK_VIDEO_SUBMIT_UNCERTAIN", diagnostics);
  return task.id;
}

export async function getIdleVideo(config: ArkConfig, id: string, fetcher: typeof fetch, signal?: AbortSignal): Promise<ArkVideoStatus> {
  if (!isIdleVideoTaskId(id)) throw new ArkVideoError("IDLE_JOB_INVALID");
  const {task, diagnostics} = await request(arkVideoEndpoint(config) + "/" + encodeURIComponent(id), config.apiKey, fetcher, signal);
  if (task?.id !== undefined && task.id !== id) throw new ArkVideoError("ARK_VIDEO_TASK_MISMATCH");
  switch (task?.status) {
    case "succeeded": return { status: "succeeded", videoUrl: task.content?.video_url };
    case "failed": case "cancelled": case "expired":
      return { status: task.status, diagnostics };
    case "queued": case "running": return { status: task.status };
    default: throw new ArkVideoError("ARK_VIDEO_LOOKUP_UNAVAILABLE", diagnostics);
  }
}

export async function downloadIdleVideo(value: unknown, fetcher: typeof fetch, signal?: AbortSignal) {
  try {
    signal?.throwIfAborted();
    if (typeof value !== "string") throw new Error();
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password) throw new Error();
    const response = await fetcher(url, { redirect: "error", signal: timeout(120_000, signal) });
    if (!response.ok) {
      void response.body?.cancel().catch(() => {});
      throw new Error();
    }
    const bytes = await readDownloadBody(response, MAX_DOWNLOAD_BYTES);
    if (!isIdleMp4(bytes)) throw new Error();
    return bytes;
  } catch {
    signal?.throwIfAborted();
    throw new ArkVideoError("ARK_VIDEO_DOWNLOAD_FAILED");
  }
}

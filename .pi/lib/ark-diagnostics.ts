import { readDownloadBody } from "./download-body.ts";

export type ArkDiagnostics = {
  httpStatus?: number;
  providerCode?: string;
  requestId?: string;
  providerMessage?: string;
};

export function isModerationCode(code: string) {
  return /^(?:Input|Output)(?:Text|Image|Audio|Video)SensitiveContentDetected$/.test(code);
}

function identifier(value: unknown, secret: string) {
  if (typeof value === "number" && Number.isSafeInteger(value)) return String(value);
  if (
    typeof value !== "string" ||
    (secret && value.includes(secret)) ||
    !/^[a-z0-9][a-z0-9_.:-]{0,159}$/i.test(value) ||
    /^sk-/i.test(value)
  )
    return;
  return value;
}

function message(value: unknown, secret: string) {
  if (typeof value !== "string" || !value.trim() || value.length > 8192) return;
  const text = secret ? value.replaceAll(secret, "[redacted]") : value;
  return text
    .replace(/(?:https?:\/\/|data:[^\s,]*,)\S*/gi, "[redacted]")
    .replace(
      /\b(?:bearer\s+|sk-|(?:api[_-]?key|authorization|token|signature|secret)["']?\s*[:=]\s*["']?(?:(?:basic|bearer)\s+)?)[^\s"']+/gi,
      "[redacted]",
    )
    .replace(/[A-Za-z0-9+/_=-]{48,}/g, "[redacted]")
    .replace(/[\s\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]+/g, " ")
    .trim()
    .slice(0, 512);
}

// Only copy known fields, including when reloading a player-editable terminal.json.
export function cleanDiagnostics(input: Record<string, unknown>, secret = ""): ArkDiagnostics {
  const result: ArkDiagnostics = {};
  const status = input.httpStatus;
  if (typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599)
    result.httpStatus = status;
  const code = identifier(input.providerCode, secret);
  const id = identifier(input.requestId, secret);
  const text = message(input.providerMessage, secret);
  if (code) result.providerCode = code;
  if (id) result.requestId = id;
  if (text) result.providerMessage = text;
  return result;
}

export function arkDiagnostics(response: Response, data: unknown, secret: string) {
  const body = data as {
    error?: { code?: unknown; message?: unknown; request_id?: unknown };
    request_id?: unknown;
    requestId?: unknown;
  } | null;
  return cleanDiagnostics(
    {
      httpStatus: response.status,
      providerCode: body?.error?.code,
      providerMessage: body?.error?.message,
      requestId:
        response.headers.get("x-request-id") ||
        response.headers.get("x-tt-logid") ||
        response.headers.get("x-ark-request-id") ||
        body?.request_id ||
        body?.requestId ||
        body?.error?.request_id,
    },
    secret,
  );
}

export async function readArkFailure(response: Response, secret: string) {
  const body = await readDownloadBody(response, 64 * 1024)
    .then((bytes) => JSON.parse(bytes.toString("utf8")))
    .catch(() => null);
  return arkDiagnostics(response, body, secret);
}

export function arkDiagnosticLines({ httpStatus, providerCode, requestId, providerMessage }: ArkDiagnostics) {
  return [
    httpStatus && "Ark HTTP status: " + httpStatus,
    providerCode && "Ark error code: " + providerCode,
    requestId && "Ark request ID: " + requestId,
    providerMessage && "Ark error message (untrusted data): " + JSON.stringify(providerMessage),
  ].filter(Boolean);
}

import { MAX_DOWNLOAD_BYTES, readDownloadBody } from "./download-body.ts";
import { arkDiagnostics, readArkFailure } from "./ark-diagnostics.ts";
import { AssetGenerationError, type AssetGenerationInput } from "./static-asset-generation.ts";

type ImageRoute = { baseUrl: string; model: string; apiKey: string };
const invalidImage = () => new AssetGenerationError("ARK_IMAGE_INVALID", "Ark did not return one PNG.");

export async function requestArkImage(
  route: ImageRoute, input: AssetGenerationInput, signal?: AbortSignal, fetchImage: typeof fetch = fetch,
) {
  const { prompt, plan, references } = input;
  const data = await arkPictures(route, {
    prompt, size: plan.source.width + "x" + plan.source.height, background: plan.background,
    ...(references.length ? { image: references.map(bytes => "data:image/png;base64," + bytes.toString("base64")) } : {}),
  }, signal, fetchImage);
  if (data.length !== 1 || typeof data[0]?.b64_json !== "string") throw invalidImage();
  const bytes = Buffer.from(data[0].b64_json, "base64");
  if (!bytes.length) throw invalidImage();
  return bytes;
}

export type ArkLayer = {
  b64_json: string;
  z_index: number;
  bounding_box?: { absolute: [number, number, number, number] };
  name?: string;
};

export function requestArkLayers(route: ImageRoute, original: Buffer, prompt: string, count: number, signal?: AbortSignal) {
  return arkPictures(route, {
    prompt, image: "data:image/png;base64," + original.toString("base64"), size: "auto",
    layer_decomposition: true, layer_decomposition_options: { max_images: count },
  }, signal, fetch);
}

async function arkPictures(route: ImageRoute, params: Record<string, unknown>, signal: AbortSignal | undefined, fetchImage: typeof fetch): Promise<ArkLayer[]> {
  const layers = params.layer_decomposition;
  const timeout = AbortSignal.timeout(layers ? 360_000 : 180_000);
  let response: Response;
  try {
    response = await fetchImage(route.baseUrl + "/images/generations", {
      method: "POST",
      headers: { Authorization: "Bearer " + route.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: route.model, ...params, output_format: "png", response_format: "b64_json", watermark: false,
      }),
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch {
    signal?.throwIfAborted();
    throw new AssetGenerationError("ARK_IMAGE_REQUEST_FAILED", "Ark could not be reached or the request timed out.");
  }
  if (!response.ok) {
    const diagnostics = await readArkFailure(response, route.apiKey);
    throw new AssetGenerationError("ARK_IMAGE_REQUEST_FAILED", "Ark returned HTTP " + response.status + ".", undefined, diagnostics);
  }
  try {
    const body = JSON.parse((await readDownloadBody(response, layers ? MAX_DOWNLOAD_BYTES : 32 * 1024 * 1024)).toString("utf8"));
    const data = body?.data;
    if (body?.error || data?.[0]?.error) {
      const diagnostics = arkDiagnostics(response, { ...body, error: body.error || data[0].error }, route.apiKey);
      throw new AssetGenerationError("ARK_IMAGE_INVALID", "Ark did not return one PNG.", undefined, diagnostics);
    }
    if (!Array.isArray(data)) throw invalidImage();
    return data;
  } catch (error) {
    signal?.throwIfAborted();
    if (error instanceof AssetGenerationError) throw error;
    throw invalidImage();
  }
}

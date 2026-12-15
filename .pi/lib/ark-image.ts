import { readDownloadBody } from "./download-body.ts";
import { AssetGenerationError, type AssetGenerationInput } from "./static-asset-generation.ts";

type ImageRoute = { baseUrl: string; model: string; apiKey: string };
const invalidImage = () => new AssetGenerationError("ARK_IMAGE_INVALID", "Ark did not return one PNG.");

export async function requestArkImage(
  route: ImageRoute, input: AssetGenerationInput, signal?: AbortSignal, fetchImage: typeof fetch = fetch,
) {
  const { prompt, plan, references } = input;
  const timeout = AbortSignal.timeout(180_000);
  let response: Response;
  try {
    response = await fetchImage(route.baseUrl + "/images/generations", {
      method: "POST",
      headers: { Authorization: "Bearer " + route.apiKey, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: route.model, prompt, size: plan.source.width + "x" + plan.source.height,
        output_format: "png", response_format: "b64_json", background: plan.background,
        watermark: false,
        ...(references.length ? { image: references.map(bytes => "data:image/png;base64," + bytes.toString("base64")) } : {}),
      }),
      redirect: "error",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
  } catch {
    signal?.throwIfAborted();
    throw new AssetGenerationError("ARK_IMAGE_REQUEST_FAILED", "Ark could not be reached or the request timed out.");
  }
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    throw new AssetGenerationError("ARK_IMAGE_REQUEST_FAILED", "Ark returned HTTP " + response.status + ".");
  }
  try {
    const data = JSON.parse((await readDownloadBody(response, 32 * 1024 * 1024)).toString("utf8"))?.data;
    if (!Array.isArray(data) || data.length !== 1 || typeof data[0]?.b64_json !== "string") throw invalidImage();
    const bytes = Buffer.from(data[0].b64_json, "base64");
    if (!bytes.length) throw invalidImage();
    return bytes;
  } catch {
    signal?.throwIfAborted();
    throw invalidImage();
  }
}

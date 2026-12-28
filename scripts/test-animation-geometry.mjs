import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { submitIdleVideo } from "../.pi/lib/ark-video.ts";
import { writeRgbaPng } from "../.pi/lib/mod-asset-image.ts";
import { inspectIdleVideo, findIdleVideoDecoder, decodeIdleFrameGroup } from "../.pi/lib/idle-animation-decode.ts";

test("Seedance submits the selected region's 2.6 Flash on pay-as-you-go and 2.5 Flash on Agent Plan", async t => {
  const stub = 'export const readStoredCredential = (name, selected) => name === selected ? {type:"api_key",key:"test"} : undefined';
  const hooks = registerHooks({ resolve(name, context, next) {
    return name === "@earendil-works/pi-coding-agent"
      ? { shortCircuit: true, url: "data:text/javascript," + encodeURIComponent(stub) }
      : next(name, context);
  } });
  t.after(() => hooks.deregister());
  const { getArkConfig } = await import("../.pi/lib/ark.ts");
  for (const [provider, region, model] of [
    ["ark", "cn", "doubao-seedance-2-6-flash-261215"],
    ["ark", "global", "dreamina-seedance-2-6-flash-261215"],
    ["ark-agent-plan", "cn", "doubao-seedance-2.5-flash"],
    ["ark-agent-plan", "global", "dreamina-seedance-2.5-flash"],
  ]) {
    await t.test(provider + "-" + region, async () => {
      const config = getArkConfig({ getSettings: () => ({ [provider]: { region } }) }, provider + "-" + region);
      let body;
      await submitIdleVideo(config, "motion", Buffer.from("frame"), async (_, options) => {
        body = JSON.parse(options.body);
        return Response.json({ id: "test-id" });
      });
      assert.equal(body.model, model);
    });
  }
});

test("Seedance uses adaptive canvas and only idle locks the last frame", async () => {
  const config = { models: { video: "model" }, baseUrl: "https://example.test", apiKey: "test" };
  for (const [type, width, height, ratio] of [
    ["walk", 128, 96, "adaptive"], ["run", 128, 96, "adaptive"], ["idle", 64, 64, "adaptive"], ["walk", 96, 128, "adaptive"],
    ["idle", 128, 96, "adaptive"], ["run", 64, 64, "adaptive"], ["walk", 19, 56, "adaptive"],
    ["idle", 19, 56, "adaptive"], ["walk", 752, 560, "adaptive"],
  ]) {
    const png = writeRgbaPng({ width, height, rgba: Buffer.alloc(width * height * 4) });
    let body;
    await submitIdleVideo(config, "motion", png, async (_, options) => {
      body = JSON.parse(options.body);
      return Response.json({ id: "test-id" });
    }, undefined, type);
    assert.equal(body.ratio, ratio);
    assert.deepEqual(body.content.slice(1).map(c => c.role),
      type === "idle" ? ["first_frame", "last_frame"] : ["first_frame"]);
  }
});

test("nearby aspect ratios stay bottom centered with exact key padding, beyond 2% fails", {
  skip: !(process.platform === "win32" && process.arch === "x64" || process.platform === "darwin" && process.arch === "arm64"),
}, async () => {
  const dec = await findIdleVideoDecoder();
  const path = fileURLToPath(new URL("fixtures/idle-animation.mp4", import.meta.url));
  const { width, height } = await inspectIdleVideo(dec, path, { width: 80, height: 68 });
  const key = [0, 255, 255];
  for (const [w, h, left, top] of [[400, 346, 0, 6], [406, 340, 3, 0]]) {
    await inspectIdleVideo(dec, path, { width: w, height: h });
    const [padded] = await decodeIdleFrameGroup(dec, path, [0], w, h, undefined, { width, height, key });
    const [reference] = await decodeIdleFrameGroup(dec, path, [0], 400, 340);
    const pixel = (x, y) => padded.rgba.readUInt32BE((y * w + x) * 4);
    assert.equal(pixel(0, 0), 0x00ffffff);
    if (left) assert.equal(pixel(w - 1, h - 1), 0x00ffffff);
    for (let y = 0; y < 340; y++) {
      const start = ((y + top) * w + left) * 4;
      assert(padded.rgba.subarray(start, start + 1600).equals(reference.rgba.subarray(y * 1600, y * 1600 + 1600)));
    }
  }
  await inspectIdleVideo(dec, path, { width: width * 50, height: height * 51 });
  await assert.rejects(inspectIdleVideo(dec, path, { width: width * 50, height: height * 51 + 1 }), /IDLE_VIDEO_GEOMETRY/);
});

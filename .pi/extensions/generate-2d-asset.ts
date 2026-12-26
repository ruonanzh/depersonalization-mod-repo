import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { arkDiagnosticLines } from "../lib/ark-diagnostics.ts";
import { loadArkConfig } from "../lib/ark-config-loader.ts";
import { requestArkImage } from "../lib/ark-image.ts";
import { askAssetPermissionResult } from "../lib/asset-confirmation.ts";
import { runAssetWorker } from "../lib/asset-worker.ts";
import { recordedGame } from "../lib/native-runtime.ts";
import { serialize } from "../lib/proc.ts";
import { AssetGenerationError, generateStaticAsset, generationTypes } from "../lib/static-asset-generation.ts";
import { recipeFor } from "../lib/static-art.ts";
import { currentIdleInput } from "../lib/current-idle-input.ts";
import { findUnfake, runUnfake } from "../lib/static-asset-unfake.ts";
import { boundedText } from "../lib/tool-output.ts";

const common = {
  modDir: Type.String({ minLength: 1, description: "Bound mod directory, absolute or relative to the workspace root." }),
};
const staticInputs = {
  ...common,
  prompt: Type.Optional(Type.String({ minLength: 1, maxLength: 12_000, description: "Optional. The player's drawing request. The tool appends the fixed style instructions and game reference automatically. Required without playerReference." })),
  playerReference: Type.Optional(Type.String({ minLength: 1, description: "Optional. Local path to an image the player supplied or requested. Refer to it as Image 1, never Image 0." })),
};
const fixed = generationTypes.filter(type => recipeFor(type)?.size);

export default function (pi: ExtensionAPI) {
  // Keep only the user message that declined the charge, never the prompt or credentials.
  const declined = new Map<string, string>();
  pi.on("session_shutdown", (_event, ctx) => { declined.delete(ctx.sessionManager.getSessionId()); });
  pi.registerTool({
    name: "generate_2d_asset",
    label: "Generate 2D Asset",
    description: "Generate an image with Seedream or extract an existing starting frame. For static artwork types, the tool appends the game style image automatically. Project assets stay unchanged.",
    promptGuidelines: [
      "Use generate_2d_asset to create or redraw an image. Follow the page command when present. Otherwise use the relevant art skill.",
    ],
    parameters: Type.Union([
      Type.Object({
        ...staticInputs,
        type: Type.Union(fixed.map(type => Type.Literal(type)), { description: "Static artwork type with a preset canvas size." }),
      }, { additionalProperties: false }),
      Type.Object({
        ...staticInputs,
        type: Type.Union([Type.Literal("map"), Type.Literal("room-object"), Type.Literal("room-interior"), Type.Literal("room-exterior")], { description: "Static artwork type." }),
        size: Type.String({ description: "Required. Final canvas in WIDTHxHEIGHT pixels." }),
      }, { additionalProperties: false }),
      Type.Object({
        ...common,
        prompt: Type.Optional(Type.String({ minLength: 1, maxLength: 12_000, description: "Optional. Seedream prompt. With idleFrame and modelName, a missing prompt extracts the existing starting frame." })),
        type: Type.Optional(Type.Union([Type.Literal("general"), Type.Literal("idleFrame")], {
          description: "Optional. Image type. Defaults to general.",
        })),
        background: Type.Optional(Type.Union([Type.Literal("transparent"), Type.Literal("opaque")], {
          description: "Optional. Background for general images. Defaults to automatic selection.",
        })),
        playerReference: Type.Optional(Type.String({ minLength: 1, description: "Optional. Local path to the player's reference image." })),
        gameReference: Type.Optional(Type.String({ minLength: 1, description: "Optional. Local game style image path. Mutually exclusive with modelName." })),
        modelName: Type.Optional(Type.String({ minLength: 1, description: "Optional. RoleModel name for idleFrame. Extraction supports project and original models." })),
        size: Type.Optional(Type.String({ description: "Optional. Final canvas size in WIDTHxHEIGHT pixels. Defaults depend on type and reference model." })),
        grounded: Type.Optional(Type.Boolean({ description: "Optional. Idle frame alignment. True aligns to the bottom. False keeps the generated margin. Defaults to the reference margin." })),
        floating: Type.Optional(Type.Boolean({ description: "Optional. Legacy idleFrame flag for gameReference only. True keeps the generated margin and requires size. Incompatible with grounded." })),
      }, { additionalProperties: false }),
    ]),
    async execute(_id, params, signal, _update, ctx) {
      let ark: Awaited<ReturnType<typeof loadArkConfig>> | undefined;
      const entries = ctx.sessionManager.getEntries();
      const session = ctx.sessionManager.getSessionId();
      const turn = entries.findLast(e => e.type === "message" && e.message.role === "user")?.id ?? "";
      try {
        const result = await serialize("ark-image-generation", () => generateStaticAsset(ctx.cwd, entries, params, {
          extractIdle(mod, modelName, signal) {
            const game = recordedGame(ctx.cwd);
            return currentIdleInput(mod, game.ok ? game.streamingAssets : undefined, modelName, signal);
          },
          async resolveIdleReference(model, size, referenceSignal) {
            const game = recordedGame(ctx.cwd);
            if (!game.ok) throw new AssetGenerationError("IDLE_GAME_MISSING", "Use try_set_game_dir to locate the game.");
            try {
              return await runAssetWorker<Awaited<ReturnType<typeof import("../lib/idle-reference.ts").prepareReference>>>({
                assets: game.streamingAssets, kind: "idle-reference", model, size,
              }, referenceSignal);
            } catch {
              referenceSignal?.throwIfAborted();
              throw new AssetGenerationError("IDLE_REFERENCE_MISSING", "Choose an original RoleModel with a readable idle first frame.");
            }
          },
          async resolveDefaultStyle(reference, referenceSignal) {
            const game = recordedGame(ctx.cwd);
            if (!game.ok) return;
            const result = await runAssetWorker<string | { previewFile: string } | undefined>({
              assets: game.streamingAssets, kind: "original-texture-preview", reference,
            }, referenceSignal);
            return typeof result === "string" ? result : result?.previewFile;
          },
          findUnfake,
          unfake: runUnfake,
          async confirm() {
            if (declined.get(session) === turn) return false;
            ark = await loadArkConfig(pi);
            const consent = await askAssetPermissionResult(ctx, ark, {
              title: "Use Ark generation credits?",
              message: "Generate one static image with Seedream? This sends the prompt and any reference images to the selected Ark site and may incur a charge.",
              purposeByLanguage: {
                "en-US": "Generate one static image for this mod",
                "zh-CN": "为当前模组生成一张静态图片",
                "zh-TW": "為目前模組生成一張靜態圖片",
              },
              signal,
            }, { provider: "ark", operation: "image", model: ark.models.image });
            if (consent === "cancelled") declined.set(session, turn);
            return consent === "confirmed";
          },
          async generate(input, requestSignal) {
            if (!ark) throw new AssetGenerationError("ARK_CONFIG_INVALID", "Read the active Ark settings.");
            return requestArkImage({ baseUrl: ark.baseUrl, model: ark.models.image, apiKey: ark.apiKey }, input, requestSignal);
          },
        }, signal));
        const pageLink = "pagePath" in result
          ? `Share this page link in your final reply. Use it instead of individual PNGs.\n[查看起始帧设计](<${result.pagePath}>)`
          : undefined;
        return {
          content: [{ type: "text", text: boundedText((pageLink ? "PASS: Starting frame and palette ready.\n" : "PASS: Static image generated.\n") + JSON.stringify(result, null, 2), pageLink) }],
          details: { ok: true, ...result },
        };
      } catch (error) {
        signal?.throwIfAborted();
        if (error instanceof AssetGenerationError && error.code === "ARK_GENERATION_NOT_CONFIRMED" && declined.get(session) === turn) {
          return {
            content: [{ type: "text", text: "PASS: ARK_GENERATION_DECLINED: The player cancelled image generation. No image was generated.\nNEXT: Stop. Do not retry or ask again unless the player requests a new generation." }],
            details: { ok: false, code: "ARK_GENERATION_DECLINED" },
          };
        }
        const message = error instanceof Error ? error.message : "";
        if (/^(INVALID_MOD_DIR|MOD_DIRECTORY_REQUIRED|MOD_WRITE_DENIED):/.test(message)) throw error;
        const known = error instanceof AssetGenerationError || /^ARK_(CONFIG_INVALID|KEY_REQUIRED):/.test(message);
        const rawPath = error instanceof AssetGenerationError ? error.rawPath : undefined;
        const diagnostics = error instanceof AssetGenerationError ? error.diagnostics : undefined;
        const failure = known ? message : "ASSET_PREVIEW_WRITE_FAILED: Check that the bound mod's preview directory is writable.";
        return {
          content: [{
            type: "text",
            text: boundedText("FAIL: Static image generation failed.\n" + [failure, ...arkDiagnosticLines(diagnostics ?? {})].join("\n") +
              (rawPath ? "\nRaw PNG: " + rawPath : ""), "NEXT: Correct the reported cause and retry only when requested."),
          }],
          details: { ok: false, message: failure, ...diagnostics, ...(rawPath ? { rawPath } : {}) },
        };
      }
    },
  });
}

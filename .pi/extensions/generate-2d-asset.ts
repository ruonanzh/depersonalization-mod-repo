import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { arkDiagnosticLines } from "../lib/ark-diagnostics.ts";
import { loadArkConfig } from "../lib/ark-config-loader.ts";
import { requestArkImage } from "../lib/ark-image.ts";
import { askAssetPermissionResult } from "../lib/asset-confirmation.ts";
import { runAssetWorker } from "../lib/asset-worker.ts";
import { MOD_DIR_PARAMETER } from "../lib/native-project.ts";
import { recordedGame } from "../lib/native-runtime.ts";
import { serialize } from "../lib/proc.ts";
import { AssetGenerationError, generateStaticAsset, generationTypes } from "../lib/static-asset-generation.ts";
import { findUnfake, runUnfake } from "../lib/static-asset-unfake.ts";
import { boundedText } from "../lib/tool-output.ts";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "generate_2d_asset",
    label: "Generate 2D Asset",
    description: "Generate one static PNG with Seedream using the supplied prompt and optional local image references. Return raw and game-size previews for the bound mod. The tool does not register or replace a project asset.",
    promptGuidelines: [
      "Use generate_2d_asset when the player requests a newly generated static image. Follow the selection in the page command when provided. If the page specifies general, skip art skills and use general directly. For requests outside a page, read the matching art skill before building the prompt: item-art-design for item, magic-art-design for magic, module-art-design for cover, character-art-design for npc-icon or npc, shop-art-design for shop. Read animation-art-design for an NPC or monster idle first frame. Use type idleFrame with modelName to extract the original sprite and infer canvas and bottom margin. Share the returned pagePath. For general images, read text-room-art-design for text room backgrounds, map-art-design for area map backgrounds, room-art-design for room object textures, trait-art-design for status icons, or battle-art-design for battle skill icons. For other static images, verify the purpose and use general directly without an art skill. Preserve the player's wording. For new and replacement idleFrame images, omit size unless the player explicitly requests dimensions. For other replacements use the original in-game size.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: MOD_DIR_PARAMETER }),
      type: Type.Optional(Type.Union(generationTypes.map(type => Type.Literal(type)), {
        description: "Image purpose and defaults. Defaults to general. Use idleFrame for a transparent idle first frame and its preview page.",
      })),
      background: Type.Optional(Type.Union([Type.Literal("transparent"), Type.Literal("opaque")], {
        description: "Background for general images. Use transparent for isolated sprites and icons, or opaque for full backgrounds. Omit for automatic selection. Other image types keep their presets.",
      })),
      prompt: Type.String({ minLength: 1, maxLength: 12_000, description: "The exact image prompt sent to Seedream." }),
      playerReference: Type.Optional(Type.String({ minLength: 1, description: "The player reference image. Use it for the subject and content as Image 2 when paired with a game reference. It is Image 1 when used alone with general." })),
      gameReference: Type.Optional(Type.String({ minLength: 1, description: "Game style reference as Image 1 for static assets. For idleFrame use modelName instead." })),
      modelName: Type.Optional(Type.String({ minLength: 1, description: "For idleFrame, supply the original RoleModel name for Image 1, such as Model_Custom_005." })),
      size: Type.Optional(Type.String({ description: "Final WIDTHxHEIGHT. For idleFrame, including replacements, omit unless the player explicitly requests dimensions. Investigators default to 48x64 expanded to 128x96. Other models default to their reference canvas. Explicit size skips expansion. For other image types use the original size for replacements." })),
      grounded: Type.Optional(Type.Boolean({ description: "For idleFrame omit to match the reference bottom margin. True aligns to the bottom, false preserves the generated margin." })),
      floating: Type.Optional(Type.Boolean({ description: "Legacy idleFrame calls with gameReference only. Use grounded with modelName." })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      let ark: Awaited<ReturnType<typeof loadArkConfig>> | undefined;
      try {
        const result = await serialize("ark-image-generation", () => generateStaticAsset(ctx.cwd, ctx.sessionManager.getEntries(), params, {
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
            return runAssetWorker<string | undefined>({
              assets: game.streamingAssets, kind: "original-texture-preview", reference,
            }, referenceSignal);
          },
          findUnfake,
          unfake: runUnfake,
          async confirm() {
            ark = await loadArkConfig(pi);
            return await askAssetPermissionResult(ctx, ark, {
              title: "Use Ark generation credits?",
              message: "Generate one static image with Seedream? This sends the prompt and any reference images to the selected Ark site and may incur a charge.",
              purposeByLanguage: {
                "en-US": "Generate one static image for this mod",
                "zh-CN": "为当前模组生成一张静态图片",
                "zh-TW": "為目前模組生成一張靜態圖片",
              },
              signal,
            }, { provider: "ark", operation: "image", model: ark.models.image }) === "confirmed";
          },
          async generate(input, requestSignal) {
            if (!ark) throw new AssetGenerationError("ARK_CONFIG_INVALID", "Read the active Ark settings.");
            return requestArkImage({ baseUrl: ark.baseUrl, model: ark.models.image, apiKey: ark.apiKey }, input, requestSignal);
          },
        }, signal));
        const pageLink = "pagePath" in result
          ? `Share this page link in your final reply. Use it instead of individual PNGs.\n[查看待机首帧](<${result.pagePath}>)`
          : undefined;
        return {
          content: [{ type: "text", text: boundedText("PASS: Static image generated.\n" + JSON.stringify(result, null, 2), pageLink) }],
          details: { ok: true, ...result },
        };
      } catch (error) {
        signal?.throwIfAborted();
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

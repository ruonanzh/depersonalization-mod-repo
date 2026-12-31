import { animationMethods, isSinglePose } from "../lib/movement-defaults.ts";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { arkDiagnosticLines, isModerationCode } from "../lib/ark-diagnostics.ts";
import { loadArkConfig } from "../lib/ark-config-loader.ts";
import { askAssetPermissionResult } from "../lib/asset-confirmation.ts";
import { runIdleAnimationTool } from "../lib/idle-animation-tool.ts";
import { recordedGame } from "../lib/native-runtime.ts";
import { boundedText } from "../lib/tool-output.ts";

const recovery: Record<string, string> = {
  ARK_CONFIG_INVALID: "Correct the Ark region and confirmation settings, then retry.",
  ARK_KEY_REQUIRED: "Configure the Ark API key in Settings, then retry.",
  ARK_VIDEO_DECLINED: "Leave the current art as it is. Submit only if the player asks to generate again.",
  ARK_VIDEO_NOT_CONFIRMED: "Use a session that can confirm Ark charges and retry when requested.",
  ARK_VIDEO_LOOKUP_REJECTED: "Check the Ark key and route for this job, then use action check with its job path.",
  ARK_VIDEO_LOOKUP_UNAVAILABLE: "Retry action check with this job path.",
  ARK_VIDEO_PENDING: "Use action check with this job path to fetch the existing task when it is ready.",
  ARK_VIDEO_ROUTE_MISMATCH: "Switch to the original Ark billing route and region, then use action check with this job path.",
  ARK_VIDEO_DOWNLOAD_FAILED: "Use action check with this job path to retrieve a fresh video URL and retry the download.",
  ARK_VIDEO_TASK_FAILED: "Review the task in Ark. Request new generation only when the player asks.",
  ARK_VIDEO_SUBMIT_REJECTED: "Review the rejected request in Ark. Request new generation only when the player asks.",
  ARK_VIDEO_SUBMIT_UNCERTAIN: "Review this request in Ark before starting another paid generation. If a video is available, save the MP4 in the bound mod and use action process with videoPath and the original inputs.",
  IDLE_ACTION_MISSING: "Check the action key or add and save the action in the selected RoleModel before generating.",
  IDLE_INPUT_INVALID: "Provide the approved starting frame with its matching .gpl palette.",
  IDLE_JOB_BUSY: "Wait for the active call, then use action check with this job path.",
  IDLE_JOB_NOT_SUBMITTED: "Run action generate again with the original inputs to resume before submission.",
  IDLE_JOB_MISSING: "Use the job path returned by the tool for the bound mod.",
  IDLE_SOURCE_INVALID: "Supply a readable MP4 inside the bound mod using videoPath.",
  UNFAKE_REQUIRED: "Update the workspace or set UNFAKE_BIN to a native Unfake executable. Resume the job if a video was saved.",
  IDLE_VIDEO_DECODER_REQUIRED: "Make FFmpeg and FFprobe available, then resume the job if a video was saved.",
};

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "generate_2d_animation",
    label: "Generate 2D Animation",
    description: "Preview a character action, a single pose or one ExtraAnim segment in the bound mod. Seedance videos and Seedream images use Ark credits.",
    promptGuidelines: [
      "Use generate_2d_animation for previews. Follow extra-animation-art-design for ExtraAnim and 2d-animation-design for character actions.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: "Bound mod directory, absolute or relative to the workspace root." }),
      type: Type.Union(animationMethods.map(type => Type.Literal(type)), { description: "For ExtraAnim, use loop, once or background. For characters, use once for a complete action, loop for an in-place cycle, move for steady movement and pose for one still image." }),
      file: Type.Optional(Type.String({ minLength: 1, description: "Optional. ExtraAnim file relative to Config, such as Game/ExtraAnim/BlueFire.txt. Supply it for text-only video generation or processing without a job." })),
      segment: Type.Optional(Type.Integer({ minimum: 1, description: "Optional. One-based animation segment number in AnimationList. Required with file." })),
      size: Type.Optional(Type.String({ minLength: 1, description: "Optional. Final frame size in WIDTHxHEIGHT pixels. Required with file." })),
      chromaKey: Type.Optional(Type.Union([Type.Literal("#FF00FF"), Type.Literal("#00FF00")], { description: "Optional. ExtraAnim loop or once backdrop. Use #FF00FF (default) or #00FF00." })),
      actionKey: Type.Optional(Type.String({ minLength: 1, description: "Optional. Exact character action key, including Chinese names. Required for character once, loop and pose without a job. Otherwise defaults to type for new character previews." })),
      action: Type.Union([Type.Literal("generate"), Type.Literal("check"), Type.Literal("process")], {
        description: "Generate a preview, check a job, or process a saved video. Single poses use generate.",
      }),
      firstFramePath: Type.Optional(Type.String({ minLength: 1, description: "Optional. Approved character starting frame PNG with a matching .gpl palette. Required for character generation and processing without a job." })),
      prompt: Type.Optional(Type.String({ minLength: 1, maxLength: 12_000, description: "Optional. Motion or pose prompt. Required for generate." })),
      replacementModel: Type.Optional(Type.String({ minLength: 1, description: "Optional. Target RoleModel name for playback settings. When supplied, an explicit actionKey must exist in that model." })),
      frameCount: Type.Optional(Type.Integer({ minimum: 1, maximum: 256, description: "Optional. Reuse the existing multi-frame sequence length. New character videos default to 18 frames except run (36). Single poses use 1." })),
      frameDuration: Type.Optional(Type.Number({ minimum: 0.001, maximum: 65.535, description: "Optional. Seconds per frame. Keep individual durations when the frame count matches. New character videos default to 0.1. Single poses use the existing single frame duration or the action default." })),
      job: Type.Optional(Type.String({ minLength: 1, description: "Optional. Existing job path. Required for check. For process, replaces all generation inputs." })),
      videoPath: Type.Optional(Type.String({ minLength: 1, description: "Optional. Local MP4 path in the bound mod. Required for process without job." })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await runIdleAnimationTool(ctx.cwd, ctx.sessionManager.getEntries(), params, {
        getConfig: () => loadArkConfig(pi),
        confirm: config => isSinglePose(params.type) ? askAssetPermissionResult(ctx, config, {
          title: "Use Ark generation credits?",
          message: "Generate one static image with Seedream? This sends the prompt and any reference images to the selected Ark site and may incur a charge.",
          purposeByLanguage: {
            "en-US": "Generate one static image for this mod",
            "zh-CN": "为当前模组生成一张静态图片",
            "zh-TW": "為目前模組生成一張靜態圖片",
          },
          signal,
        }, { provider: "ark", operation: "image", model: config.models.image }) : askAssetPermissionResult(ctx, config, {
          title: "Use Ark generation credits?",
          message: params.file ? "Generate one silent animation with Seedance? This sends the text prompt to the selected Ark site and may incur a charge." : "Generate one silent animation with Seedance? This sends the motion prompt and approved first frame to the selected Ark site and may incur a charge.",
          purposeByLanguage: {
            "en-US": params.file ? "Generate one texture animation for this mod" : "Generate one animation for this mod",
            "zh-CN": params.file ? "为当前模组生成一段贴图动画" : "为当前模组生成一段角色动画",
            "zh-TW": params.file ? "為目前模組生成一段貼圖動畫" : "為目前模組生成一段角色動畫",
          },
          signal,
        }, { provider: "ark", operation: "video", model: config.models.video }),
        getStreamingAssets() {
          const game = recordedGame(ctx.cwd);
          if (game.ok) return game.streamingAssets;
        },
      }, signal);
      if (result.ok) {
        const pageLink = `[View ${params.type} animation](<${result.pagePath}>)`;
        return {
          content: [{ type: "text", text: boundedText(
            "PASS: Animation preview ready.\n" + JSON.stringify(result, null, 2),
            "Share this page link in your final reply.\n" + pageLink,
          ) }],
          details: { ...result, pageLink },
        };
      }
      const { code, job, videoPath, taskId, providerCode } = result;
      const context = [job && "Job: " + job, videoPath && "Saved MP4: " + videoPath, taskId && "Ark task: " + taskId,
        ...arkDiagnosticLines(result)].filter(Boolean);
      const pending = code === "ARK_VIDEO_PENDING" || code === "IDLE_JOB_BUSY";
      const prefix = pending ? "PARTIAL: Animation job is pending." : "FAIL: Animation preview unavailable.";
      const next = providerCode && isModerationCode(providerCode) ? "Explain that Ark flagged the content (" + providerCode + "). Wait for the player's direction." :
        recovery[code] ?? (params.file ? "Check the ExtraAnim file, segment, frame size and video input." : isSinglePose(params.type) ? "Check the approved frame and Ark settings. Retry paid image generation only on player request." : videoPath ?
        "Check the reported cause and resume with action process and this job path." :
        "Check the approved first frame, job path, and local dependencies. Use action check for a submitted job.");
      return {
        content: [{ type: "text", text: boundedText([prefix, code, ...context].join("\n"), "NEXT: " + next) }],
        details: result,
      };
    },
  });
}

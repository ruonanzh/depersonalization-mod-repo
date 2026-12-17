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
  ARK_VIDEO_SUBMIT_UNCERTAIN: "Review this request in Ark before starting another paid generation. If a video is available, save the MP4 in the bound mod and use action process with videoPath and firstFramePath.",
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
    description: "Preview an idle, walk, or run animation in the bound mod. New Seedance videos use Ark credits.",
    promptGuidelines: [
      "Use generate_2d_animation for idle, walk, or run previews. Follow 2d-animation-design.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: "Bound mod directory, absolute or relative to the workspace root." }),
      type: Type.Union([Type.Literal("idle"), Type.Literal("walk"), Type.Literal("run")], { description: "Animation type." }),
      action: Type.Union([Type.Literal("generate"), Type.Literal("check"), Type.Literal("process")], {
        description: "Generate a video, check a job, or process a saved video.",
      }),
      firstFramePath: Type.Optional(Type.String({ minLength: 1, description: "Optional. High-resolution approved starting frame PNG with a matching .gpl palette. Required for generate and for process without job." })),
      prompt: Type.Optional(Type.String({ minLength: 1, maxLength: 12_000, description: "Optional. Seedance motion prompt. Required for generate." })),
      replacementModel: Type.Optional(Type.String({ minLength: 1, description: "Optional. Target RoleModel name for playback settings." })),
      frameCount: Type.Optional(Type.Integer({ minimum: 2, maximum: 256, description: "Optional. Number of output frames. Defaults to 18 for idle or walk and 36 for run." })),
      frameDuration: Type.Optional(Type.Number({ minimum: 0.001, maximum: 65.535, description: "Optional. Seconds per frame. Defaults to 0.1." })),
      job: Type.Optional(Type.String({ minLength: 1, description: "Optional. Existing job path. Required for check. For process, replaces all generation inputs." })),
      videoPath: Type.Optional(Type.String({ minLength: 1, description: "Optional. Local MP4 path in the bound mod. Required for process without job." })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await runIdleAnimationTool(ctx.cwd, ctx.sessionManager.getEntries(), params, {
        getConfig: () => loadArkConfig(pi),
        confirm: config => askAssetPermissionResult(ctx, config, {
          title: "Use Ark generation credits?",
          message: "Generate one silent animation with Seedance? This sends the motion prompt and approved first frame to the selected Ark site and may incur a charge.",
          purposeByLanguage: {
            "en-US": "Generate one animation for this mod",
            "zh-CN": "为当前模组生成一段角色动画",
            "zh-TW": "為目前模組生成一段角色動畫",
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
        recovery[code] ?? (videoPath ?
        "Check the reported cause and resume with action process and this job path." :
        "Check the approved first frame, job path, and local dependencies. Use action check for a submitted job.");
      return {
        content: [{ type: "text", text: boundedText([prefix, code, ...context].join("\n"), "NEXT: " + next) }],
        details: result,
      };
    },
  });
}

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
    description: "Create an idle animation preview from an approved first frame. Generate one Seedance video using Ark credits, check an existing job, or process an existing local MP4. Save transparent PNG frames, APNG, diagnostics, and a shareable preview page in the bound mod.",
    promptGuidelines: [
      "Use generate_2d_animation after the player approves the idle first frame and asks for motion. Read 2d-animation-design. Supply the approved firstFramePath returned by generate_2d_asset, or omit it with replacementModel to animate that model's current idle. Set frameCount and frameDuration (seconds per frame) for new and replacement idles. Use replacementModel only for the target.",
      "Use generate_2d_animation with action check or process and the returned job path to resume work. Share the returned page link with the player.",
    ],
    parameters: Type.Object({
      modDir: Type.String({ minLength: 1, description: "The folder bound to this mod session, for example your_mods/night_train." }),
      type: Type.Literal("idle", { description: "Create an idle animation." }),
      action: Type.Union([Type.Literal("generate"), Type.Literal("check"), Type.Literal("process")], {
        description: "Generate and process a new Seedance video, check an existing job, or process a saved MP4.",
      }),
      firstFramePath: Type.Optional(Type.String({ minLength: 1, description: "The approved firstFramePath returned by generate_2d_asset. Omit for generate with replacementModel to reuse its current idle. Required for a new local process job." })),
      prompt: Type.Optional(Type.String({ minLength: 1, maxLength: 12_000, description: "Motion direction and rhythm for Seedance. Supply for generate." })),
      replacementModel: Type.Optional(Type.String({ minLength: 1, description: "Existing RoleModel key. Preserve loop mode and account for playback speed." })),
      frameCount: Type.Optional(Type.Integer({ minimum: 2, maximum: 256, description: "Number of output frames. Defaults to 18." })),
      frameDuration: Type.Optional(Type.Number({ minimum: 0.001, maximum: 65.535, description: "Seconds per frame. Defaults to 0.15. Cycle length equals frameCount times frameDuration." })),
      job: Type.Optional(Type.String({ minLength: 1, description: "The job path returned by generate_2d_animation. Supply without generation inputs for check or process." })),
      videoPath: Type.Optional(Type.String({ minLength: 1, description: "An existing MP4 inside the bound mod. For a new local process job, supply it with firstFramePath." })),
    }),
    async execute(_id, params, signal, _update, ctx) {
      const result = await runIdleAnimationTool(ctx.cwd, ctx.sessionManager.getEntries(), params, {
        getConfig: () => loadArkConfig(pi),
        confirm: config => askAssetPermissionResult(ctx, config, {
          title: "Use Ark generation credits?",
          message: "Generate one silent idle video with Seedance? This sends the motion prompt and approved first frame to the selected Ark site and may incur a charge.",
          purposeByLanguage: {
            "en-US": "Generate one idle video for this mod",
            "zh-CN": "为当前模组生成一段待机动画",
            "zh-TW": "為目前模組生成一段待機動畫",
          },
          signal,
        }, { provider: "ark", operation: "video", model: config.models.video }),
        getStreamingAssets() {
          const game = recordedGame(ctx.cwd);
          if (game.ok) return game.streamingAssets;
        },
      }, signal);
      if (result.ok) {
        const pageLink = `[View idle animation](<${result.pagePath}>)`;
        return {
          content: [{ type: "text", text: boundedText(
            "PASS: Idle animation preview ready.\n" + JSON.stringify(result, null, 2),
            "Share this page link in your final reply.\n" + pageLink,
          ) }],
          details: { ...result, pageLink },
        };
      }
      const { code, job, videoPath, taskId, providerCode } = result;
      const context = [job && "Job: " + job, videoPath && "Saved MP4: " + videoPath, taskId && "Ark task: " + taskId,
        ...arkDiagnosticLines(result)].filter(Boolean);
      const pending = code === "ARK_VIDEO_PENDING" || code === "IDLE_JOB_BUSY";
      const prefix = pending ? "PARTIAL: Idle animation job is pending." : "FAIL: Idle animation preview unavailable.";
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

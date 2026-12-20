import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkDotnet } from "../lib/dotnet";


export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Install Runtime",
    description:
      "Checks whether an existing .NET SDK 8 or later can build and run api-probe. Recommends .NET SDK 10 LTS if the SDK is missing or too old. Does not download or install software or locate the game.",
    promptSnippet: "Get SDK installation instructions when an SDK prerequisite is missing",
    promptGuidelines: ["Use install_runtime when check_runtime reports a missing dotnet SDK."],
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, _onUpdate, ctx) {
      const dotnet = await checkDotnet(ctx.cwd, _signal);
      if (!dotnet.ok && dotnet.message) {
        return {
          content: [{ type: "text", text: dotnet.message }],
          details: { ok: false, diagnostic: dotnet.diagnostic },
        };
      }
      if (dotnet.ok) {
        return {
          content: [
            {
              type: "text",
              text: `PASS: .NET SDK ${dotnet.version} built and ran api-probe. No installation is needed.`,
            },
          ],
          details: { ok: true },
        };
      }

      const lines = [
        "FAIL: .NET SDK 8 or later is required. No installation has been performed.",
        "Recommended: install .NET SDK 10 LTS for the current user (no admin rights required):",
      ];
      if (process.platform === "win32") {
        lines.push(
          "  PowerShell:",
          '  iex "& { $(irm https://dot.net/v1/dotnet-install.ps1) } -Channel 10.0 -InstallDir ~/.dotnet"',
          "  -> installs to %USERPROFILE%\\.dotnet, no admin required",
          "",
          "Alternate (system-level, needs admin/UAC):",
          "  winget install Microsoft.DotNet.SDK.10",
        );
      } else if (process.platform === "darwin") {
        lines.push(
          "  curl -sSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 10.0",
          "  -> installs to ~/.dotnet, no password required",
        );
      } else {
        lines.push("  curl -sSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 10.0");
      }
      lines.push(
        "",
        "NEXT: after installing, call check_runtime again.",
      );

      return {
        content: [{ type: "text", text: lines.join("\n") }],
        details: { ok: false },
      };
    },
  });
}

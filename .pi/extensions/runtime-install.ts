import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { probeDotnet } from "../lib/dotnet";


export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Install Runtime",
    description:
      "Returns instructions for installing .NET SDK >= 8 on this platform, or reports that it is already present. This tool only probes. It does not run an installer, does not download software, and does not locate the game.",
    promptSnippet: "Get SDK installation instructions when an SDK prerequisite is missing",
    promptGuidelines: ["Use install_runtime when check_runtime reports a missing dotnet SDK."],
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, _onUpdate, _ctx) {
      const dotnet = probeDotnet();
      if (dotnet.found && (dotnet.major ?? 0) >= 8) {
        return {
          content: [
            {
              type: "text",
              text: `PASS: dotnet SDK ${dotnet.version} already present. The tool performed no installation.`,
            },
          ],
          details: { ok: true },
        };
      }

      const lines = [
        "FAIL: .NET SDK 8 or later is required. No installation has been performed.",
        "Install .NET SDK 8.0 - user-level install (no admin/UAC, recommended):",
      ];
      if (process.platform === "win32") {
        lines.push(
          "  PowerShell:",
          '  iex "& { $(irm https://dot.net/v1/dotnet-install.ps1) } -Channel 8.0"',
          "  -> installs to %USERPROFILE%\\.dotnet, no admin required",
          "",
          "Alternate (system-level, needs admin/UAC):",
          "  winget install Microsoft.DotNet.SDK.8",
        );
      } else if (process.platform === "darwin") {
        lines.push(
          "  curl -sSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 8.0",
          "  -> installs to ~/.dotnet, no password required",
          "",
          "Alternate (system-level, needs password):",
          "  brew install --cask dotnet-sdk",
        );
      } else {
        lines.push("  curl -sSL https://dot.net/v1/dotnet-install.sh | bash -s -- --channel 8.0");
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

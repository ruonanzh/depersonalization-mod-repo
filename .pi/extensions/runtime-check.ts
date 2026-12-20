import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkDotnet } from "../lib/dotnet";
import { readState, writeState } from "../lib/game-paths";


export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Runtime",
    description:
      "Checks whether .NET SDK 8 or later can build and run api-probe. On success, records the dotnet path and SDK version in .gamer-agent.local.json. Does not locate the game.",
    promptSnippet: "Check the .NET SDK for game inspection and validation",
    promptGuidelines: [
      "Use check_runtime to check the .NET SDK for game inspection and validation.",
    ],
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, _onUpdate, ctx) {
      const cwd = ctx.cwd;
      const dotnet = await checkDotnet(ctx.cwd, _signal);
      if (!dotnet.ok && dotnet.message) {
        return {
          content: [{ type: "text", text: dotnet.message }],
          details: { ...readState(cwd), ok: false, diagnostic: dotnet.diagnostic },
        };
      }
      if (!dotnet.ok) {
        return {
          content: [
            {
              type: "text",
              text: dotnet.version
                ? `FAIL: dotnet SDK ${dotnet.version} is too old (need >= 8.0).\nNEXT: run install_runtime for install instructions.`
                : "FAIL: dotnet SDK not found.\nNEXT: run install_runtime for install instructions.",
            },
          ],
          details: { ...readState(cwd), ok: false },
        };
      }
      const state = readState(cwd);
      writeState(cwd, {
        ...state,
        runtime: { ...state.runtime, dotnet: dotnet.path, dotnetVersion: dotnet.version },
      });
      return {
        content: [
          {
            type: "text",
            text: `PASS: .NET SDK ${dotnet.version} (${dotnet.path}) built and ran api-probe.`,
          },
        ],
        details: { ...readState(cwd), ok: true },
      };
    },
  });
}

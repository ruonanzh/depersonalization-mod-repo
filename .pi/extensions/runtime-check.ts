import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { probeDotnet } from "../lib/dotnet";
import { readState, writeState } from "../lib/game-paths";


export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Runtime",
    description:
      "Checks that the .NET SDK (>= 8.0) is installed. It records the resolved dotnet path in .gamer-agent.local.json. It does not locate the game.",
    promptSnippet: "Check the .NET SDK for game inspection and validation",
    promptGuidelines: [
      "Use check_runtime to check the .NET SDK for game inspection and validation.",
    ],
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, _signal, _onUpdate, ctx) {
      const cwd = ctx.cwd;
      const dotnet = probeDotnet();
      if (!dotnet.found || (dotnet.major ?? 0) < 8) {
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
            text: `PASS: dotnet ${dotnet.version} (${dotnet.path}) - .NET SDK is ready.`,
          },
        ],
        details: { ...readState(cwd), ok: true },
      };
    },
  });
}

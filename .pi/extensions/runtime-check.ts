import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkDotnet } from "../lib/dotnet";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Runtime",
    description: "Check the .NET runtime and run the bundled inspection probe. This check does not locate the game or install software.",
    promptSnippet: "Check the runtime for game inspection.",
    promptGuidelines: ["Use check_runtime to verify that the inspection probe can run."],
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, signal, _onUpdate, ctx) {
      const { message, ...details } = await checkDotnet(ctx.cwd, signal);
      return { content: [{ type: "text", text: message }], details };
    },
  });
}

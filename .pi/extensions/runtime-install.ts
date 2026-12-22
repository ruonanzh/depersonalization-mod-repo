import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkDotnet } from "../lib/dotnet";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Runtime Recovery",
    description: "Check the inspection runtime and bundled probe again. Return recovery steps without downloading or installing software.",
    promptSnippet: "Get recovery steps for game inspection.",
    promptGuidelines: ["Use install_runtime when check_runtime reports a missing runtime or a damaged probe."],
    parameters: Type.Object({}),
    async execute(_toolCallId, _params, signal, _onUpdate, ctx) {
      const { message, ...details } = await checkDotnet(ctx.cwd, signal);
      return { content: [{ type: "text", text: message }], details };
    },
  });
}

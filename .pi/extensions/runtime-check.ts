import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkNativeRuntime } from "../lib/native-runtime";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "check_runtime",
    label: "Check Native Runtime",
    description: "Check the recorded game installation for native project play. Depersonalization provides the native project runtime. This tool reads the installation and performs no download.",
    promptSnippet: "Check the native project runtime provided by the game",
    promptGuidelines: ["Use check_runtime to verify that the recorded game can provide the native project runtime."],
    parameters: Type.Object({}),
    async execute(_id, _params, _signal, _update, ctx) {
      return checkNativeRuntime(ctx.cwd);
    },
  });
}

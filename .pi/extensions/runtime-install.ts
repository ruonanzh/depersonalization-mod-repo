import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { checkNativeRuntime } from "../lib/native-runtime";

export default function (pi: ExtensionAPI) {
  pi.registerTool({
    name: "install_runtime",
    label: "Confirm Native Runtime",
    description: "Confirm the recorded game installation for native project play. Depersonalization provides the native project runtime. This tool reads the installation and performs no download.",
    promptSnippet: "Confirm the native project runtime provided by the game",
    promptGuidelines: ["Use install_runtime to verify that the recorded game can provide the native project runtime."],
    parameters: Type.Object({}),
    async execute(_id, _params, _signal, _update, ctx) {
      return checkNativeRuntime(ctx.cwd);
    },
  });
}

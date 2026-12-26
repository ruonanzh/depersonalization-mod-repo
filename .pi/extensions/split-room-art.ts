import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";
import { Type } from "typebox";
import { loadArkConfig } from "../lib/ark-config-loader.ts";
import { requestArkLayers } from "../lib/ark-image.ts";
import { askAssetPermissionResult } from "../lib/asset-confirmation.ts";
import { AssetGenerationError } from "../lib/asset-generation-error.ts";
import { serialize } from "../lib/proc.ts";
import { splitPrompt, splitRoomArt } from "../lib/room-art.ts";
import { boundedText } from "../lib/tool-output.ts";

export default function (pi: ExtensionAPI) {
  const declined = new Map<string,string>();
  pi.on("session_shutdown", (_event,ctx) => { declined.delete(ctx.sessionManager.getSessionId()); });
  pi.registerTool({
    name: "split_room_art",
    label: "Split Room Art",
    description: "Split a confirmed scene original with Seedream and register the background and movable objects in the bound mod's asset library. Does not place objects.",
    parameters: Type.Object({
      modDir: Type.String({minLength:1,description:"Bound mod directory, absolute or relative to the workspace root."}),
      sourcePath: Type.String({minLength:1,description:"The confirmed scene rawPath returned by generate_2d_asset."}),
      objects: Type.Array(Type.String({minLength:1}),{minItems:1,maxItems:99,description:"One short description per movable object, in the player's language. List repeated objects separately."}),
    },{additionalProperties:false}),
    async execute(_id,params,signal,_update,ctx) {
      const entries = ctx.sessionManager.getEntries();
      const session = ctx.sessionManager.getSessionId();
      const turn = entries.findLast(e=>e.type==="message" && e.message.role==="user")?.id ?? "";
      const count = params.objects.length+1;
      try {
        const assets = await serialize("ark-image-generation",()=>splitRoomArt(ctx.cwd,entries,params,async raw=>{
          if (declined.get(session)===turn) return;
          const ark=await loadArkConfig(pi);
          const purpose = `Split the selected scene and add the background and objects to the asset library (up to ${count} images, billed per output)`;
          // This also authorizes library writes, even when ordinary credit prompts are off.
          const result=await askAssetPermissionResult(ctx,{confirmBeforeUse:true},{
            title:"Split Room Art",message:purpose,signal,
            purposeByLanguage:{
              "en-US":purpose,
              "zh-CN":`拆分已选场景并将底图和物件加入素材库（最多 ${count} 张，按输出计费）`,
              "zh-TW":`拆分已選場景並將底圖和物件加入素材庫（最多 ${count} 張，按輸出計費）`,
            }
          },{provider:"ark",operation:"image",model:ark.models.image});
          signal?.throwIfAborted();
          if(result!=="confirmed"){declined.set(session,turn);return;}
          return requestArkLayers({baseUrl:ark.baseUrl,model:ark.models.image,apiKey:ark.apiKey},raw,splitPrompt(params.objects),count,signal);
        },signal));
        if (!assets) return {
          content:[{type:"text",text:"PASS: Scene split cancelled. No assets were added.\nNEXT: Stop until the player requests another split."}],
          details:{ok:false,cancelled:true},
        };
        return {content:[{type:"text",text:boundedText("PASS: Scene assets registered.\n"+JSON.stringify(assets))}],details:{ok:true,assets}};
      } catch (error) {
        signal?.throwIfAborted();
        const message=error instanceof Error ? error.message : "";
        if (/^(INVALID_MOD_DIR|MOD_DIRECTORY_REQUIRED|MOD_WRITE_DENIED):/.test(message)) throw error;
        const cause=error instanceof AssetGenerationError || /^ARK_(KEY_REQUIRED|CONFIG_INVALID):/.test(message) ? message :
          message==="INCOMPLETE_LAYERS" ? "The requested layers were not all returned." :
          /^(SCENE_SOURCE|INVALID_IDLE_PATH)/.test(message) ? "Check the bound project and the original scene preview." :
          "Check the scene images and project files.";
        return {content:[{type:"text",text:"FAIL: Scene split failed.\n"+cause+"\nNEXT: Retry only when requested."}],details:{ok:false,message:cause}};
      }
    },
  });
}

import { readFileSync } from "node:fs";
import { dirname } from "node:path";
import { es3Document } from "../.pi/lib/es3-document.ts";
import { roomStructure } from "./room-structure.ts";
import { findSceneTransform, type RoomChoice } from "./room-layout.ts";

type Data = Record<string, any>;
export const spriteComponents = (node: Data, allowLocalConfig = false) => node.components.filter((c: Data) =>
  ["Transform", "UnityEngine.Transform", "UnityEngine.SpriteRenderer", "CustomSpriteRenderEditor", "EasySave_Sprite"].includes(c.__type?.split(",")[0]) ||
  (allowLocalConfig && c.Config?.SpriteTexture));

export function readRoomProps(choice: RoomChoice, refs: string[]) {
  const found = new Map<string, { ref: string; text: string; root: string; resourceRefs: {type: number; key: string}[] }>();
  for (const file of new Set([choice.file, choice.sceneFile])) {
    if (!file) continue;
    const doc = es3Document(readFileSync(file, "utf8"), true);
    const structure = roomStructure({ source: doc.data }, choice.branch, [], true);
    for (const prop of structure.props.filter(p => refs.includes(p.ref))) {
      if (found.has(prop.ref)) throw new Error("INVALID_PROP: The source reference matches more than one sprite.");
      const location = structure.nodes.find(n => n.ref === prop.ref && n.node === prop.node)!;
      let node = doc.data[location.path[0]].value;
      const ancestors: Data[] = [];
      for (let i = 3; i < location.path.length; i += 2) {
        node = node.children[location.path[i]];
        if (i < location.path.length - 1) {
          const transform = findSceneTransform(node.components)!;
          ancestors.push({ localRotation: transform.localRotation, localScale: transform.localScale });
        }
      }
      const sprite = doc.revise(node, { components: spriteComponents(node), children: [] });
      const resourceRefs: {type: number; key: string}[] = [];
      function collect(v: any) {
        if (!v || typeof v !== "object") return;
        if (Number.isInteger(v.ReferenceType) && v.Key) resourceRefs.push({type:v.ReferenceType,key:v.Key});
        Object.values(v).forEach(collect);
      }
      collect(sprite.components);
      found.set(prop.ref, { ref: prop.ref, text: doc.encode({ sprite, ancestors }),
        root: file === choice.sceneFile ? choice.sceneRoot ?? dirname(dirname(dirname(file))) : choice.root,
        resourceRefs });
    }
  }
  if (refs.some(ref => !found.has(ref))) throw new Error("INVALID_PROP: Use a visible prop reference from the selected source room and branch.");
  return [...found.values()];
}

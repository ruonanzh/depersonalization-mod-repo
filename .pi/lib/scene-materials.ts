import { readFileSync } from "node:fs";

type Materials = { build: string; tags: Record<string, string[]>; paths: [string, string][] };
let cache: Materials | undefined;
export function sceneMaterials(): Materials {
  return cache ??= JSON.parse(readFileSync(new URL("../../editors/candidates/scene-materials.json", import.meta.url), "utf8"));
}

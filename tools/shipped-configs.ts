import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function shippedConfigs(assets: string) {
  const projects = ["DLCUGCProject/MDJX", "ExtraUGCProject/3098816861", "ExtraUGCProject/3149119351"];
  return [assets, ...projects.map(project => join(assets, project, "Project_Depersonal/Assets/Resources/Config"))];
}

export function tableFiles(directory: string) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^.+\.txt$/.test(entry.name))
    .map(entry => join(directory, entry.name));
}

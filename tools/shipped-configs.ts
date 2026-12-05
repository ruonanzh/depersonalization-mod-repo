import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";

export function shippedConfigs(assets: string) {
  const projects = ["DLCUGCProject/MDJX", "ExtraUGCProject/3098816861", "ExtraUGCProject/3149119351"];
  return [assets, ...projects.map(project => join(assets, project, "Project_Depersonal/Assets/Resources/Config"))];
}

// Within the offline preview's sources, LoadAllExtraReference loads bundled UGC,
// then DLC projects, then the active editor project. Later registrations win.
export function roomConfigRoots(assets: string, project: string) {
  const dlc = join(assets, "DLCUGCProject");
  const bundles = shippedConfigs(assets).filter(p => p.startsWith(join(assets, "ExtraUGCProject")));
  const dlcRoots = existsSync(dlc) ? readdirSync(dlc, { withFileTypes: true })
    .filter(d => d.isDirectory()).map(d => join(dlc, d.name, "Project_Depersonal/Assets/Resources/Config")) : [];
  return [assets, ...bundles, ...dlcRoots, project];
}

export function tableFiles(directory: string) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^.+\.txt$/.test(entry.name))
    .map(entry => join(directory, entry.name));
}

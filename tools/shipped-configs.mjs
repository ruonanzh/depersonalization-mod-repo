import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";

export function shippedConfigs() {
  const settingsFile = ".gamer-agent.local.json";
  const managed = existsSync(settingsFile) && JSON.parse(readFileSync(settingsFile, "utf8")).managedDir;
  if (!managed) throw new Error("GAME_DIRECTORY_NOT_FOUND: Run setup-workspace.");
  const assets = join(dirname(managed), "StreamingAssets");
  if (!existsSync(join(assets, "GameModules"))) throw new Error("GAME_DIRECTORY_NOT_FOUND: Run setup-workspace.");
  const projects = ["DLCUGCProject/MDJX", "ExtraUGCProject/3098816861", "ExtraUGCProject/3149119351"];
  return [assets, ...projects.map(project => join(assets, project, "Project_Depersonal/Assets/Resources/Config"))];
}

export function tableFiles(directory) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^.+\.txt$/.test(entry.name))
    .map(entry => join(directory, entry.name));
}

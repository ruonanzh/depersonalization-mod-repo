import { existsSync, lstatSync, readdirSync } from "node:fs";
import { join } from "node:path";

// Historical local installs supported by live tools. These are not depot contents.
const legacyExtraMods = ["3098816861", "3149119351"];

// Check each directory below StreamingAssets without following symlinks or junctions.
function directory(path: string) {
  return lstatSync(path, { throwIfNoEntry: false })?.isDirectory() === true;
}

function projectConfigs(group: string, names?: string[]): string[] {
  if (!directory(group)) return [];
  const configs: string[] = [];
  for (const name of names ?? readdirSync(group).sort()) {
    let path = group;
    const valid = [name, "Project_Depersonal", "Assets", "Resources", "Config"].every(part => {
      path = join(path, part);
      return directory(path);
    });
    if (valid) configs.push(path);
  }
  return configs;
}

function installedProjects(assets: string) {
  return {
    dlc: projectConfigs(join(assets, "DLCUGCProject")),
    bundled: projectConfigs(join(assets, "ExtraUGCProject"), legacyExtraMods),
  };
}

// Reproducible offline exports must not vary with workshop subscriptions or other DLC.
export function editorSnapshotConfigs(assets: string) {
  const [MDJX] = projectConfigs(join(assets, "DLCUGCProject"), ["MDJX"]);
  if (!MDJX) throw new Error("Missing MDJX config directory");
  return { base: assets, MDJX };
}

export function shippedConfigs(assets: string) {
  const { dlc, bundled } = installedProjects(assets);
  return [assets, ...dlc, ...bundled];
}

// MODHelper.GetAllFactoryConfig keeps the first BuildIn record.
export function buildInConfigs(assets: string) {
  const { dlc, bundled } = installedProjects(assets);
  return [assets, ...bundled, ...dlc];
}

// LoadAllExtraReference applies the active project last. Later registrations win.
export function roomConfigRoots(assets: string, project: string) {
  return [...buildInConfigs(assets), project];
}

export function tableFiles(directory: string) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory, { withFileTypes: true })
    .filter(entry => entry.isFile() && /^.+\.txt$/.test(entry.name))
    .map(entry => join(directory, entry.name));
}

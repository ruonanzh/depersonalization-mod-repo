import {
  constants,
  copyFileSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  type Stats,
} from "node:fs";
import { cp, mkdtemp, rm } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import type { GamePaths } from "./game-paths";
import {
  recordedInstallName,
  readInstallRecord,
  writeInstallRecord,
} from "./native-install-record";
import {
  PROJECT_NAME,
  projectTree,
  validateProject,
} from "./native-project";

export class InvalidInstallTarget extends Error {}

function isWithin(parent: string, path: string): boolean {
  const local = relative(parent, path);
  return !isAbsolute(local) && local !== ".." && !local.startsWith(`..${sep}`);
}

function isRealDirectory(path: string, allowMissing = false): boolean {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat && allowMissing) return false;
  if (!stat?.isDirectory())
    throw new InvalidInstallTarget(`Expected a real directory at ${path}.`);
  return true;
}

// Files the player loads from the package root beside Project_Depersonal. They
// are staged into the same package layout, so the project is checked against the
// tree the player sees after installation.
function stagePackageFile(source: string, destination: string, file: string) {
  const parts = file.split("/");
  const target = join(destination, ...parts);
  if (lstatSync(target, { throwIfNoEntry: false })) return;
  let directory = source;
  for (const part of parts.slice(0, -1)) {
    directory = join(directory, part);
    if (!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()) return;
  }
  const path = join(source, ...parts);
  if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) return;
  mkdirSync(dirname(target), { recursive: true });
  copyFileSync(path, target);
}

interface Placement {
  files: string[];
  directories: string[];
  // Installed files this placement moved aside before writing over them.
  saved: { target: string; copy: string }[];
}

function onDiskName(path: string): string | undefined {
  // A case-insensitive volume answers a differently-cased name with the entry
  // that exists; a case-sensitive one answers only an exact name. The install
  // directory decides which file a path names.
  if (!lstatSync(path, { throwIfNoEntry: false })) return undefined;
  const directory = dirname(path);
  const name = basename(path);
  const entries = readdirSync(directory);
  if (entries.includes(name)) return name;
  return entries.find((entry) => entry.toLowerCase() === name.toLowerCase());
}

function placePackageFiles(
  source: string,
  destination: string,
  files: readonly string[],
  placement: Placement,
  savedRoot: string,
) {
  const placed = new Set<string>();
  for (const relativePath of files) {
    const parts = relativePath.split("/");
    // The install directory decides what each path segment names. A segment that
    // exists keeps its spelling; a missing one takes the source spelling.
    let directory = destination;
    for (const part of parts.slice(0, -1)) {
      const next = join(directory, part);
      const actual = onDiskName(next);
      if (!actual) {
        mkdirSync(next);
        placement.directories.push(next);
        directory = next;
        continue;
      }
      const existing = join(directory, actual);
      // Do not write through a link or a file that occupies a package directory.
      if (!lstatSync(existing).isDirectory())
        throw new InvalidInstallTarget(`Expected a real directory at ${existing}.`);
      directory = existing;
    }
    // The file keeps the source spelling unless the install directory already
    // holds it. Two registrations that differ only in case then name one file,
    // so it is written and backed up once.
    const name = onDiskName(join(source, ...parts));
    const actual = onDiskName(join(directory, parts[parts.length - 1]));
    const target = join(directory, actual ?? name ?? parts[parts.length - 1]);
    if (placed.has(target)) continue;
    placed.add(target);
    // Set the installed copy aside until every file is written, so a later
    // failure puts back the version the player had.
    if (lstatSync(target, { throwIfNoEntry: false })?.isFile()) {
      const copy = join(savedRoot, ...parts);
      mkdirSync(dirname(copy), { recursive: true });
      renameSync(target, copy);
      placement.saved.push({ target, copy });
    }
    // A link or a concurrently created file must never be overwritten.
    copyFileSync(join(source, ...parts), target, constants.COPYFILE_EXCL);
    placement.files.push(target);
  }
}

function removePlacement(placement: Placement) {
  for (const file of placement.files.reverse()) rmSync(file, { force: true });
  for (const { target, copy } of placement.saved.reverse()) {
    mkdirSync(dirname(target), { recursive: true });
    renameSync(copy, target);
  }
  for (const directory of placement.directories.reverse()) {
    try {
      rmdirSync(directory);
    } catch {
      // Keep a directory another process filled again.
    }
  }
}

function sameDirectory(
  current: Stats | undefined,
  original: Stats | undefined,
): boolean {
  return (
    !!current?.isDirectory() &&
    !!original?.isDirectory() &&
    current.ino === original.ino &&
    current.dev === original.dev
  );
}

function claimDirectory(root: string, modName: string, recorded?: string) {
  if (recorded) {
    const dir = join(root, recorded);
    const exists = isRealDirectory(dir, true);
    if (!exists) mkdirSync(dir);
    return { dir, created: !exists };
  }
  // mkdir reserves the candidate even when another installer is running.
  for (let n = /^[0-9]+$/.test(modName) ? 0 : -1; ; n++) {
    const dir = join(root, n < 0 ? modName : modName + "_pimod" + (n || ""));
    try {
      mkdirSync(dir);
      return { dir, created: true };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "EEXIST") throw error;
    }
  }
}

export async function installProject(
  parent: string,
  game: GamePaths,
  signal?: AbortSignal,
) {
  const dataPath = relative(game.gameDir, game.streamingAssets);
  if (
    !dataPath ||
    !isWithin(game.gameDir, game.streamingAssets) ||
    relative(game.streamingAssets, dirname(game.modInstallDir))
  ) {
    throw new InvalidInstallTarget(
      `Invalid local project root ${game.modInstallDir}.`,
    );
  }

  isRealDirectory(game.gameDir);
  const gameDir = realpathSync(game.gameDir);
  const streamingAssets = join(gameDir, dataPath);
  const installRoot = join(streamingAssets, basename(game.modInstallDir));
  const modName = basename(parent);
  if (isWithin(parent, streamingAssets) || isWithin(installRoot, parent)) {
    throw new InvalidInstallTarget(
      `The source project overlaps the game installation target ${installRoot}.`,
    );
  }

  function checkRoot() {
    let current = gameDir;
    isRealDirectory(current);
    for (const part of dataPath.split(sep)) {
      current = join(current, part);
      isRealDirectory(current);
    }
  }
  signal?.throwIfAborted();
  checkRoot();
  if (!isRealDirectory(installRoot, true)) mkdirSync(installRoot);
  const originalRoot = lstatSync(installRoot);
  function checkDestination() {
    checkRoot();
    if (!sameDirectory(lstatSync(installRoot, { throwIfNoEntry: false }), originalRoot)) {
      throw new InvalidInstallTarget(
        `The target mod folder changed during installation: ${installRoot}.`,
      );
    }
  }

  // Keep the staged project below a second level so the game cannot discover it.
  const staging = await mkdtemp(join(installRoot, ".pi-native-install-"));
  const next = join(staging, "next");
  const stagedProject = join(next, PROJECT_NAME);
  const previous = join(staging, "previous");
  const savedRoot = join(staging, "previous-package");
  let preservePrevious = false;
  let report: Awaited<ReturnType<typeof validateProject>> | undefined;
  try {
    await cp(join(parent, PROJECT_NAME), stagedProject, {
      recursive: true,
      verbatimSymlinks: true,
      filter: () => {
        signal?.throwIfAborted();
        return true;
      },
    });
    const manifest = await projectTree(next, signal);
    report = await validateProject(
      next, manifest, signal, game.streamingAssets, game.managedDir, undefined, undefined,
      file => stagePackageFile(parent, next, file),
    );
    if (report.errors.length) return { report };
    const placedFiles = report.packageFiles.filter(path => path.split("/")[0] !== PROJECT_NAME);
    signal?.throwIfAborted();

    // Read the latest record and promote synchronously so calls in this host cannot interleave.
    checkDestination();
    const record = readInstallRecord(parent);
    const recorded = recordedInstallName(record, installRoot, modName);
    const { dir: targetDir, created } = claimDirectory(installRoot, modName, recorded);
    const targetProject = join(targetDir, PROJECT_NAME);
    const placement: Placement = { files: [], directories: [], saved: [] };
    let moved = false;
    let promoted = false;
    try {
      if (!created && isRealDirectory(targetProject, true)) {
        renameSync(targetProject, previous);
        moved = true;
      }
      renameSync(stagedProject, targetProject);
      promoted = true;
      placePackageFiles(next, targetDir, placedFiles, placement, savedRoot);
      if (!recorded) writeInstallRecord(parent, record, installRoot, modName, basename(targetDir));
    } catch (error) {
      try {
        removePlacement(placement);
        if (promoted) renameSync(targetProject, stagedProject);
        if (moved) renameSync(previous, targetProject);
      } catch (restoreError) {
        preservePrevious = true;
        throw new Error(
          `Could not roll back the project installation. Check ${targetProject} and ${staging}: ${(restoreError as Error).message}`,
          { cause: error },
        );
      }
      if (created) {
        try { rmdirSync(targetDir); } catch { /* Keep a folder another process filled. */ }
      }
      throw error;
    }
    return {
      report,
      targetDir,
      files: manifest.filter(entry => !entry.directory).length + placedFiles.length,
    };
  } finally {
    if (!preservePrevious) {
      try {
        checkDestination();
        await rm(staging, { recursive: true, force: true });
      } catch (error) {
        report?.warnings.push(
          `Could not remove the temporary files at ${staging}: ${(error as Error).message}`,
        );
      }
    }
  }
}

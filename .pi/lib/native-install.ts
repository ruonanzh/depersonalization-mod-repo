import { createHash } from "node:crypto";
import {
  copyFileSync,
  createReadStream,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  realpathSync,
  renameSync,
  rmSync,
  rmdirSync,
  type Stats,
} from "node:fs";
import { cp, mkdtemp, rm, rmdir } from "node:fs/promises";
import { basename, dirname, isAbsolute, join, relative, sep } from "node:path";
import type { GamePaths } from "./game-paths";
import {
  ownsInstallTarget,
  readInstallRecord,
  writeInstallRecord,
} from "./native-install-record";
import {
  InvalidProject,
  PROJECT_NAME,
  projectTree,
  validateProject,
  type ProjectEntry,
} from "./native-project";

export class InvalidInstallTarget extends Error {}
export class OccupiedInstallTarget extends Error {}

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
function stagePackageFiles(source: string, destination: string, files: readonly string[]) {
  for (const relativePath of files) {
    const parts = relativePath.split("/");
    const path = join(source, ...parts);
    const target = join(destination, ...parts);
    // A project that names a missing file is reported by the check, not here, and
    // a copy already in the staged package needs no second one.
    if (lstatSync(target, { throwIfNoEntry: false })) continue;
    if (!lstatSync(path, { throwIfNoEntry: false })?.isFile()) continue;
    mkdirSync(dirname(target), { recursive: true });
    copyFileSync(path, target);
  }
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
    copyFileSync(join(source, ...parts), target);
    placement.files.push(target);
  }
}

// A manual installation is adopted only when the package files it already has
// match the source, so the player's own copy of a file survives untouched.
function conflictingPackageFile(
  source: string,
  destination: string,
  files: readonly string[],
) {
  const digest = (path: string) =>
    createHash("sha256").update(readFileSync(path)).digest("hex");
  for (const relativePath of files) {
    const parts = relativePath.split("/");
    const target = join(destination, ...parts);
    const existing = lstatSync(target, { throwIfNoEntry: false });
    if (!existing) continue;
    if (!existing.isFile() || digest(target) !== digest(join(source, ...parts)))
      return target;
  }
  return undefined;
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

async function digestFile(path: string, signal?: AbortSignal) {
  const hash = createHash("sha256");
  for await (const chunk of createReadStream(path, { signal }))
    hash.update(chunk);
  return hash.digest("hex");
}

async function matchesProject(
  targetDir: string,
  stagedProject: string,
  manifest: ProjectEntry[],
  signal?: AbortSignal,
) {
  let existing: ProjectEntry[];
  try {
    existing = await projectTree(targetDir, signal);
  } catch (error) {
    if (
      error instanceof InvalidProject ||
      (error as NodeJS.ErrnoException).code === "ENOENT"
    )
      return false;
    throw error;
  }
  if (existing.length !== manifest.length) return false;
  const files = new Map(existing.map((entry) => [entry.path, entry.directory]));
  for (const entry of manifest) {
    if (files.get(entry.path) !== entry.directory) return false;
    if (entry.directory) continue;
    const [original, staged] = await Promise.all([
      digestFile(join(targetDir, PROJECT_NAME, entry.path), signal),
      digestFile(join(stagedProject, entry.path), signal),
    ]);
    if (original !== staged) return false;
  }
  return true;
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
  const targetDir = join(installRoot, modName);
  const targetProject = join(targetDir, PROJECT_NAME);
  if (isWithin(parent, streamingAssets) || isWithin(targetDir, parent)) {
    throw new InvalidInstallTarget(
      `The source project overlaps the game installation target ${targetDir}.`,
    );
  }

  function checkDestination() {
    isRealDirectory(gameDir);
    let current = gameDir;
    for (const part of dataPath.split(sep)) {
      current = join(current, part);
      isRealDirectory(current);
    }
    const hasRoot = isRealDirectory(installRoot, true);
    const hasParent = isRealDirectory(targetDir, true);
    const previous = lstatSync(targetProject, { throwIfNoEntry: false });
    if (previous && !previous.isDirectory()) {
      throw new InvalidInstallTarget(
        `Expected a real directory at ${targetProject}.`,
      );
    }
    return { hasRoot, hasParent, previous };
  }

  const { hasRoot, hasParent } = checkDestination();
  signal?.throwIfAborted();
  if (!hasRoot) mkdirSync(installRoot);
  if (!hasParent) mkdirSync(targetDir);
  const originalParent = lstatSync(targetDir);
  function checkTargetParent() {
    const current = lstatSync(targetDir, { throwIfNoEntry: false });
    if (!sameDirectory(current, originalParent)) {
      throw new InvalidInstallTarget(
        `The target mod folder changed during installation: ${targetDir}.`,
      );
    }
  }
  let staging: string | undefined;
  let preservePrevious = false;
  let installed = false;
  let report: Awaited<ReturnType<typeof validateProject>> | undefined;
  try {
    // The game only discovers the direct Project_Depersonal child of each mod folder.
    staging = await mkdtemp(join(targetDir, ".pi-native-install-"));
    const stagedProject = join(staging, PROJECT_NAME);
    const previous = join(staging, "previous");
    const savedRoot = join(staging, "previous-package");
    await cp(join(parent, PROJECT_NAME), stagedProject, {
      recursive: true,
      verbatimSymlinks: true,
      filter: () => {
        signal?.throwIfAborted();
        return true;
      },
    });
    const manifest = await projectTree(staging, signal);
    report = await validateProject(staging, manifest, signal, game.streamingAssets, game.managedDir);
    // The player loads these files from the package root beside Project_Depersonal.
    // Stage the copies the check named and check the staged package again, so the
    // validated tree is the tree this installation promotes.
    const packageFiles = [...new Set(report.packageFiles)];
    if (packageFiles.length) {
      stagePackageFiles(parent, staging, packageFiles);
      report = await validateProject(staging, manifest, signal, game.streamingAssets, game.managedDir);
    }
    if (report.errors.length) return { report };
    // A staged copy inside Project_Depersonal is promoted with the project itself.
    const placedFiles = packageFiles.filter((path) => path.split("/")[0] !== PROJECT_NAME);
    signal?.throwIfAborted();

    const inspected = checkDestination().previous;
    const identical =
      inspected &&
      !ownsInstallTarget(readInstallRecord(parent), installRoot, modName) &&
      (await matchesProject(targetDir, stagedProject, manifest, signal));
    signal?.throwIfAborted();

    // Keep the short swap synchronous so tool calls in the same host cannot interleave it.
    const { previous: current } = checkDestination();
    checkTargetParent();
    const record = readInstallRecord(parent);
    const owned = ownsInstallTarget(record, installRoot, modName);
    if (current && !owned) {
      if (!identical || !sameDirectory(current, inspected)) {
        throw new OccupiedInstallTarget(
          `Another project occupies ${targetProject}.`,
        );
      }
      const conflict = conflictingPackageFile(staging, targetDir, placedFiles);
      if (conflict) {
        throw new OccupiedInstallTarget(`Another file occupies ${conflict}.`);
      }
      const placement: Placement = { files: [], directories: [], saved: [] };
      try {
        placePackageFiles(staging, targetDir, placedFiles, placement, savedRoot);
      } catch (error) {
        removePlacement(placement);
        throw error;
      }
      writeInstallRecord(parent, record, installRoot, modName);
    } else {
      if (current) renameSync(targetProject, previous);
      let promoted = false;
      const placement: Placement = { files: [], directories: [], saved: [] };
      try {
        renameSync(stagedProject, targetProject);
        promoted = true;
        // The installed mod folder is the player's package root, so the icon
        // copies travel beside the renamed project.
        placePackageFiles(staging, targetDir, placedFiles, placement, savedRoot);
        if (!owned) writeInstallRecord(parent, record, installRoot, modName);
      } catch (error) {
        try {
          removePlacement(placement);
          if (promoted) renameSync(targetProject, stagedProject);
          if (current) renameSync(previous, targetProject);
        } catch (restoreError) {
          preservePrevious = true;
          throw new Error(
            `Could not roll back the project installation. Check ${targetProject} and ${staging}: ${(restoreError as Error).message}`,
            { cause: error },
          );
        }
        throw error;
      }
    }
    installed = true;
    return {
      report,
      targetDir,
      files:
        manifest.filter((entry) => !entry.directory).length + placedFiles.length,
    };
  } finally {
    if (staging && !preservePrevious) {
      try {
        checkTargetParent();
        await rm(staging, { recursive: true, force: true });
      } catch (error) {
        if (report)
          report.warnings.push(
            `Could not remove the temporary files at ${staging}: ${(error as Error).message}`,
          );
      }
    }
    if (!hasParent && !installed) {
      try {
        checkTargetParent();
        await rmdir(targetDir);
      } catch {
        // Keep directories containing other files or replaced by another process.
      }
    }
  }
}

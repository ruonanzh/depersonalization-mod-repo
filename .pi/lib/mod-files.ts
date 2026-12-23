import { readdir, readFile, realpath, lstat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { scanMod } from "./mod-index.ts";
export async function indexProject(parent: string) {
  const root = await realpath(parent);
  async function checked(name: string) {
    const path = join(root, name);
    if (
      relative(await realpath(path), resolve(path)) !== "" ||
      (await lstat(path)).isSymbolicLink()
    )
      throw Error("Outside mod");
    return path;
  }
  return scanMod(
    async (dir) => {
      const entries = await readdir(await checked(dir), {
        withFileTypes: true,
      });
      return {
        directories: entries.filter((e) => e.isDirectory()).map((e) => e.name),
        files: entries.filter((e) => e.isFile()).map((e) => e.name),
      };
    },
    async (file) => readFile(await checked(file), "utf8"),
  );
}

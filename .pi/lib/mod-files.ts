import { readdir, readFile, realpath, lstat } from "node:fs/promises";
import { join, relative, resolve } from "node:path";
import { configRoot, scanMod } from "./mod-index.ts";
export async function indexProject(parent: string, scope?: "rooms", visit?: Parameters<typeof scanMod>[2]) {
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
      let entries = await readdir(await checked(dir), {
        withFileTypes: true,
      });
      if (scope === "rooms") {
        const relativeDir = dir.slice(configRoot.length);
        if (!relativeDir) entries = entries.filter(e => e.name === "GameModules");
        else if (relativeDir === "GameModules") entries = entries.filter(e => e.isDirectory());
        else if (relativeDir.split("/").length === 2)
          entries = entries.filter(e => e.name === "Room" || e.name === "ModuleForm.txt");
        else entries = entries.filter(e => e.isFile());
      }
      return {
        directories: entries.filter((e) => e.isDirectory()).map((e) => e.name),
        files: entries.filter((e) => e.isFile()).map((e) => e.name),
      };
    },
    async (file) => readFile(await checked(file), "utf8"),
    visit,
  );
}

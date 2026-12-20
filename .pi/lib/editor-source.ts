import { relative } from "node:path";

// root is a resolved config directory. Keep these paths portable across installations.
export function editorSource(root: string, game: string | undefined, relativeFile: string) {
  const path = relativeFile.replaceAll("\\", "/");
  const prefix = game && relative(game, root).replaceAll("\\", "/");
  if (prefix === "") return { sourceType: "base_game", sourcePath: path } as const;
  if (prefix?.startsWith("DLCUGCProject/"))
    return { sourceType: "dlc", sourcePath: prefix + "/" + path } as const;
  if (prefix?.startsWith("ExtraUGCProject/"))
    return { sourceType: "bundled_mod", sourcePath: prefix + "/" + path } as const;
  return { sourceType: "project", sourcePath: "Assets/Resources/Config/" + path } as const;
}

// Match existing ES3 tags in editing tools only. Preserve the original tag on save.
export function gameTypeName(tag: unknown): string | undefined {
  if (typeof tag !== "string") return undefined;
  const comma = tag.indexOf(",");
  if (comma <= 0) return undefined;
  const assembly = tag.slice(comma + 1);
  if (assembly === "Assembly-CSharp" || assembly === "Project.Scripts.Runtime")
    return tag.slice(0, comma);
}

export function isGameType(tag: unknown, type: string): boolean {
  return gameTypeName(tag) === type;
}

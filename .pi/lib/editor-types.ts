// Match existing ES3 tags in editing tools only. Preserve the original tag on save.
export function gameTypeName(tag: unknown): string | undefined {
  if (typeof tag !== "string") return undefined;
  const comma = tag.indexOf(",");
  if (comma <= 0) return undefined;
  const assembly = tag.slice(comma + 1).trim();
  if (assembly === "Assembly-CSharp" || assembly === "Project.Scripts.Runtime")
    return tag.slice(0, comma).trim();
}

export function isGameType(tag: unknown, type: string): boolean {
  return gameTypeName(tag) === type;
}

// Callers order tags by proximity to the new node. Never copy a foreign assembly.
export function newGameType(name: string, ...tags: unknown[]): string {
  for (const tag of tags) {
    if (typeof tag !== "string") continue;
    const normalized = tag.trim().replace(/,\s*/, ",");
    if (gameTypeName(normalized)) return name + normalized.slice(normalized.indexOf(","));
  }
  return name + ",Assembly-CSharp";
}

export function blankResourceRegistry(...tags: unknown[]): string {
  return JSON.stringify({
    ResourceReferenceConfigure: { __type: newGameType("ResourceReferenceConfigure", ...tags), value: {} },
  });
}

import { readFileSync } from "node:fs";

export interface Vdf { [key: string]: string | Vdf }

// Steam's app and library manifests use quoted strings and nested dictionaries.
export function readVdf(path: string): Vdf | null {
  let text: string;
  try {
    text = readFileSync(path, "utf8");
  } catch {
    return null;
  }
  const token = /\s*(?:"((?:\\["\\]|[^"])*)"|([{}]))/gy;
  const root: Vdf = Object.create(null);
  const stack = [root];
  let key: string | null = null;
  let position = 0;
  for (let match = token.exec(text); match; match = token.exec(text)) {
    position = token.lastIndex;
    const current = stack[stack.length - 1];
    if (match[2] === "{") {
      if (key === null) return null;
      const inner: Vdf = Object.create(null);
      current[key] = inner;
      stack.push(inner);
      key = null;
    } else if (match[2] === "}") {
      if (key !== null || stack.length === 1) return null;
      stack.pop();
    } else {
      const value = match[1].replace(/\\(["\\])/g, "$1");
      if (key === null) key = value;
      else {
        current[key] = value;
        key = null;
      }
    }
  }
  return stack.length === 1 && key === null && text.slice(position).trim() === "" ? root : null;
}

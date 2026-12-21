type Es3Object = Record<string, unknown>;

export function object(value: unknown): Es3Object | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Es3Object : undefined;
}

export { parseEs3 } from "./es3.ts";

// ES3JSONReader.Read_ref uses Int64.Parse, including for nested reference-only objects.
function checkIdRange(value: unknown, path: string, errors: string[]) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => checkIdRange(entry, path + "[" + index + "]", errors));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, entry] of Object.entries(value)) {
    const location = path + "." + key;
    if (key === "_ES3Ref" || key === "goID" || key === "transformID") {
      // parseEs3 preserves quoted and bare decimal IDs as strings.
      if (entry === null) continue;
      if (typeof entry !== "string" || !/^[+-]?\d+$/.test(entry.trim())) {
        errors.push(location + " = " + JSON.stringify(entry) + " is not a signed Int64 decimal reference.");
        continue;
      }
      const number = BigInt(entry);
      if (number < -9223372036854775808n || number > 9223372036854775807n) {
        errors.push(location + " = " + entry + " is outside the signed Int64 range.");
      }
    } else if (entry && typeof entry === "object") {
      checkIdRange(entry, location, errors);
    }
  }
}

export function referenceRangeErrors(es3: Es3Object, sections: readonly string[]): string[] {
  const errors: string[] = [];
  for (const section of sections) checkIdRange(object(es3[section])?.value, section + ".value", errors);
  return errors;
}

export const roomSections = ["Design", "Art", "BattleRoot", "Light", "BattleLight", "PathFind"] as const;

// ES3Type_GameObject.ReadComponents falls back to a detached component
// when it encounters a payload field before the reference.
export function hasComponentHeader(component: Es3Object) {
  const keys = Object.keys(component);
  return keys[0] === "__type" && keys[1] === "_ES3Ref";
}

export function roomReferenceErrors(es3: Es3Object): string[] {
  const errors: string[] = [];
  for (const section of roomSections) {
    const root = object(object(es3[section])?.value);
    if (root) errors.push(...roomDesignErrors(root, section));
    else if (section === "Design") errors.push("missing Design.value.");
    else checkIdRange(object(es3[section])?.value, section + ".value", errors);
  }
  return errors;
}

export function roomDesignErrors(design: Es3Object, section = "Design"): string[] {
  const errors: string[] = [];
  const rootPath = section + ".value";
  checkIdRange(design, rootPath, errors);
  const definitions = new Map<string, string>();
  function id(value: unknown) {
    if (typeof value !== "string" || !/^-?\d+$/.test(value)) return undefined;
    const normalized = BigInt(value).toString();
    return normalized === "0" ? undefined : normalized;
  }
  function compare(location: string, actual: unknown, expected: unknown) {
    const left = id(actual);
    const right = id(expected);
    if (left && right && left !== right) {
      errors.push(location + " = " + actual + ", expected " + expected + ".");
    }
  }
  function define(part: Es3Object, location: string) {
    const key = id(part._ES3Ref);
    if (!key || !Object.keys(part).some((k) => k !== "__type" && k !== "_ES3Ref")) return;
    const first = definitions.get(key);
    if (first) errors.push(location + ": duplicate _ES3Ref " + key + " (also defined at " + first + ").");
    else definitions.set(key, location);
  }
  function visit(node: Es3Object, location: string, parent?: Es3Object) {
    location += "(" + JSON.stringify(node.name ?? "") + ")";
    if (section === "Design") define(node, location);
    for (const [index, raw] of (Array.isArray(node.components) ? node.components : []).entries()) {
      const component = object(raw);
      if (!component) continue;
      const path = location + ".components[" + index + "]";
      if ("__type" in component && "_ES3Ref" in component && !hasComponentHeader(component)) {
        errors.push(path + ": expected __type followed immediately by _ES3Ref before component data.");
      }
      if (section !== "Design") continue;
      define(component, path);
      compare(path + ".goID", component.goID, node._ES3Ref);
      if (["Transform", "UnityEngine.Transform"].includes(String(component.__type).split(",")[0])) {
        compare(location + ".transformID", node.transformID, component._ES3Ref);
        compare(path + ".parent._ES3Ref", object(component.parent)?._ES3Ref, parent?.transformID);
      }
    }
    for (const [index, raw] of (Array.isArray(node.children) ? node.children : []).entries()) {
      const child = object(raw);
      if (child) visit(child, location + ".children[" + index + "]", node);
    }
  }
  visit(design, rootPath);
  return errors;
}

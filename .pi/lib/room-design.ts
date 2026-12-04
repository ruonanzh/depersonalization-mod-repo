type Es3Object = Record<string, unknown>;

export function object(value: unknown): Es3Object | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? value as Es3Object : undefined;
}

export function parseEs3(text: string): Es3Object | undefined {
  // IDs are Int64s. Consume other string tokens whole so that quoted dialogue
  // containing field names cannot be mistaken for a property.
  const json = text.replace(/^\uFEFF/, "").replace(
    /("(?:_ES3Ref|goID|transformID)"\s*:\s*)(-?\d+)(?=\s*[,}])|"(?:[^"\\]|\\[\s\S])*"/g,
    (token, key, id) => key ? key + '"' + id + '"' : token,
  );
  try {
    return object(JSON.parse(json));
  } catch {
    // Build 21475384 also accepts additional escapes and literal control characters.
    // Integer-keyed dictionaries (e.g. ResultFuncs) use unquoted keys.
    // Original vector/color channels sometimes contain NaN. No validator or
    // story check uses these coordinates; represent them as unavailable.
    // SHIPMAP serializes the numeric sprite enum directly after its type tag.
    const es3Token = /("(?:x|y|z|w|r|g|b|a)"\s*:\s*)NaN(?=\s*[,}])|("__type"\s*:\s*"UnityEngine\.Sprite(?:Draw|Tile)Mode,UnityEngine\.CoreModule")\s*(-?\d+)(?=\s*})|"(?:[^"\\]|\\[\s\S])*"|([,{]\s*)(-?\d+)(?=\s*:)/g;
    const compatible = json.replace(es3Token, (token, channel, enumType, enumValue, prefix, key) => {
      if (channel) return channel + "null";
      if (enumType) return enumType + ',"value":' + enumValue;
      if (prefix) return prefix + '"' + key + '"';
      return token.replace(/\\(?:["\\/bfnrt]|u[\da-fA-F]{4})|\\[\s\S]|[\x00-\x1f]/g, (value) =>
        /^\\(?:["\\/bfnrt]|u[\da-fA-F]{4})$/.test(value) ? value : JSON.stringify(value).slice(1, -1),
      );
    });
    try {
      return object(JSON.parse(compatible));
    } catch {
      return undefined;
    }
  }
}

// ES3JSONReader.Read_ref uses Int64.Parse, including for nested reference-only objects.
function checkIdRange(value: unknown, path: string, errors: string[]) {
  if (Array.isArray(value)) {
    value.forEach((entry, index) => checkIdRange(entry, path + "[" + index + "]", errors));
    return;
  }
  if (!value || typeof value !== "object") return;
  for (const [key, entry] of Object.entries(value)) {
    if (entry && typeof entry === "object") {
      checkIdRange(entry, path + "." + key, errors);
    } else if (key === "_ES3Ref" || key === "goID" || key === "transformID") {
      // parseEs3 preserves quoted and bare decimal IDs as strings.
      if (typeof entry !== "string" || !/^[+-]?\d+$/.test(entry.trim())) continue;
      const number = BigInt(entry);
      if (number < -9223372036854775808n || number > 9223372036854775807n) {
        errors.push(path + "." + key + " = " + entry + " is outside the signed Int64 range.");
      }
    }
  }
}

export function referenceRangeErrors(es3: Es3Object, sections: readonly string[]): string[] {
  const errors: string[] = [];
  for (const section of sections) checkIdRange(object(es3[section])?.value, section + ".value", errors);
  return errors;
}

export function roomReferenceErrors(es3: Es3Object): string[] {
  const errors = referenceRangeErrors(es3, ["Art", "BattleRoot", "Light", "PathFind", "BattleLight"]);
  const design = object(object(es3.Design)?.value);
  return errors.concat(design ? roomDesignErrors(design) : ["missing Design.value."]);
}

export function roomDesignErrors(design: Es3Object): string[] {
  const errors: string[] = [];
  checkIdRange(design, "Design.value", errors);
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
    define(node, location);
    for (const [index, raw] of (Array.isArray(node.components) ? node.components : []).entries()) {
      const component = object(raw);
      if (!component) continue;
      const path = location + ".components[" + index + "]";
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
  visit(design, "Design.value");
  return errors;
}

// Assembly-CSharp-firstpass, build 21475384: ES3JSONWriter.WritePrimitive(string)
// and ES3JSONReader.Read_string. Unknown escapes consume the slash and copy one char.
const controlCodes = new Map([["\b", "b"], ["\f", "f"], ["\n", "n"], ["\r", "r"], ["\t", "t"]]);
const controlChars = new Map([...controlCodes].map(([character, code]) => [code, character]));

export function quoteEs3String(value: string): string {
  return '"' + value.replace(/["“”/\\\b\f\n\r\t]/g, c => "\\" + (controlCodes.get(c) ?? c)) + '"';
}

// ES3JSONReader.IsQuotationMark in 27439983 accepts only U+0022.
function isQuote(c: string, asciiOnly = false): boolean {
  return c === '"' || (!asciiOnly && (c === "“" || c === "”"));
}

class Es3StringError extends SyntaxError {
  offset: number;
  constructor(offset: number, reason: string) {
    super(reason);
    this.offset = offset;
  }
}

export function readEs3String(text: string, start: number, asciiOnly = false): { value: string; end: number } {
  if (!isQuote(text[start], asciiOnly)) throw new Es3StringError(start, "Expected opening quotation mark");
  let pos = start + 1;
  let value = "";
  const boundary = asciiOnly ? /["\\]/g : /["“”\\]/g;
  boundary.lastIndex = pos;
  for (let match; (match = boundary.exec(text));) {
    value += text.slice(pos, match.index);
    pos = boundary.lastIndex;
    if (match[0] !== "\\") return { value, end: pos };
    if (pos === text.length || text[pos] === "\uffff") throw new Es3StringError(pos - 1, "Escape without a following character");
    const escaped = text[pos++];
    value += controlChars.get(escaped) ?? escaped;
    boundary.lastIndex = pos;
  }
  throw new Es3StringError(start, "Missing closing quotation mark");
}

export type Es3PropertyRanges = WeakMap<object, Map<string, [number, number, number?]>>;

// The original text of one property or array item. Readers that consume the
// token itself (such as an Int32 reader) must not reverse it from the parsed
// JavaScript value.
export type Es3FieldText = (owner: object, key: string) => string | undefined;

export function fieldText(text: string, properties: Es3PropertyRanges): Es3FieldText {
  return (owner, key) => {
    const span = properties.get(owner)?.get(key);
    return span ? text.slice(span[0], span[1]) : undefined;
  };
}

// Assembly-CSharp-firstpass, build 21475384: ES3JSONReader.Read_int calls
// int.Parse(GetValueString()). GetValueString copies the raw token up to a JSON
// delimiter, so a quoted value keeps its quotation marks, and int.Parse with the
// default NumberStyles.Integer accepts a sign and decimal digits only.
export type Es3Int32 =
  | { ok: true; value: number }
  | { ok: false; kind: "quoted" | "format" | "overflow"; token: string };

export function readEs3Int32(token: string): Es3Int32 {
  if (/^[+-]?\d+$/.test(token)) {
    const value = BigInt(token);
    if (value < -2147483648n || value > 2147483647n) return { ok: false, kind: "overflow", token };
    return { ok: true, value: Number(value) };
  }
  return { ok: false, kind: isQuote(token[0]) ? "quoted" : "format", token };
}

// Parse the text ES3 structures used by native projects. A confirmed string error
// has a location; callers keep their existing partial result for opaque structures.
export function parseEs3(text: string, onStringError?: (message: string) => void, ranges?: WeakMap<object, [number, number]>, properties?: Es3PropertyRanges, asciiOnly = false,
  onResourceKey?: (key: string, start: number, end: number) => void,
  onProperty?: (key: string, keyStart: number, start: number, end: number, value: unknown, path: readonly (string | number)[]) => void,
  onArrayItem?: (start: number, end: number, path: readonly (string | number)[]) => void,
): Record<string, unknown> | undefined {
  // Borrowed by the callbacks only until they return. Array indexes are numeric.
  const path: (string | number)[] | undefined = onProperty || onArrayItem ? [] : undefined;
  let pos = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const primitive = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null/y;
  const integerKey = /-?\d+/y;

  function whitespace() {
    while (text[pos] === " " || text[pos] === "\t" || text[pos] === "\r" || text[pos] === "\n") pos++;
  }
  function readString(): string {
    const token = readEs3String(text, pos, asciiOnly);
    pos = token.end;
    return token.value;
  }

  function readValue(key?: string): unknown {
    whitespace();
    if (isQuote(text[pos], asciiOnly)) return readString();
    if (text[pos] === "{") {
      const start = pos;
      const result = readObject(key);
      ranges?.set(result, [start, pos]);
      return result;
    }
    if (text[pos] === "[") {
      const start = pos;
      const items: unknown[] = [];
      const fields = properties && new Map<string, [number, number]>();
      pos++;
      whitespace();
      while (text[pos] !== "]") {
        const quoted = isQuote(text[pos], asciiOnly);
        const start = pos;
        path?.push(items.length);
        items.push(readValue());
        onArrayItem?.(start, pos, path!);
        path?.pop();
        fields?.set(String(items.length - 1), [start, pos]);
        const end = pos - 1;
        whitespace();
        if (text[pos] === "]") break;
        if (text[pos] !== ",") {
          if (quoted && pos < text.length) throw new Es3StringError(end, "Expected ',' or ']' after string");
          throw new SyntaxError("Invalid collection");
        }
        pos++;
        whitespace();
        if (text[pos] === "]") throw new SyntaxError("Missing collection item");
      }
      pos++;
      ranges?.set(items, [start, pos]);
      if (fields) properties!.set(items, fields);
      return items;
    }
    // Original vector and color components can contain NaN.
    if (key && /^[xyzwrgba]$/.test(key) && text.startsWith("NaN", pos)) {
      pos += 3;
      return null;
    }
    primitive.lastIndex = pos;
    const token = primitive.exec(text)?.[0];
    if (!token) throw new SyntaxError("Unsupported ES3 value");
    pos = primitive.lastIndex;
    if (/^-?\d+$/.test(token) && (key === "_ES3Ref" || key === "goID" || key === "transformID" ||
        (properties && !Number.isSafeInteger(Number(token))))) return token;
    if (token === "true") return true;
    if (token === "false") return false;
    return token === "null" ? null : Number(token);
  }

  function readObject(field?: string): Record<string, unknown> {
    pos++;
    whitespace();
    const entries: [string, unknown][] = [];
    const fields = properties && new Map<string, [number, number, number?]>();
    while (text[pos] !== "}") {
      const keyStart = pos;
      const quotedKey = isQuote(text[pos], asciiOnly);
      let key: string;
      if (quotedKey) key = readString();
      else {
        // ES3 writes integer dictionary keys without quotes.
        integerKey.lastIndex = pos;
        const match = integerKey.exec(text);
        if (!match) throw new SyntaxError("Unsupported ES3 key");
        key = match[0];
        pos = integerKey.lastIndex;
      }
      // Inspect the spelling before Object.fromEntries loses quotes and duplicate keys.
      if (field === "ResourceMap") onResourceKey?.(key, keyStart, pos);
      const keyEnd = pos - 1;
      whitespace();
      if (text[pos] !== ":") {
        if (quotedKey && pos < text.length) throw new Es3StringError(keyEnd, "Expected ':' after property name");
        throw new SyntaxError("Invalid property");
      }
      pos++;
      whitespace();
      const quotedValue = isQuote(text[pos], asciiOnly);
      const start = pos;
      path?.push(key);
      const value = readValue(key);
      onProperty?.(key, keyStart, start, pos, value, path!);
      path?.pop();
      fields?.set(key, [start, pos, keyStart]);
      entries.push([key, value]);
      const end = pos - 1;
      whitespace();
      if (key === "__type" && (value === "UnityEngine.SpriteDrawMode,UnityEngine.CoreModule" ||
          value === "UnityEngine.SpriteTileMode,UnityEngine.CoreModule") && /[-0-9]/.test(text.charAt(pos))) {
        // SHIPMAP serializes these sprite enums as a type tag followed by an integer.
        entries.push(["value", readValue()]);
        whitespace();
      }
      if (text[pos] === "}") break;
      if (text[pos] === ",") {
        pos++;
        whitespace();
        if (text[pos] === "}") throw new SyntaxError("Missing property");
      }
      // ReadPropertyName also accepts a quoted key immediately after the previous value.
      else if (!isQuote(text[pos], asciiOnly)) {
        if (quotedValue && key !== "__type" && pos < text.length) throw new Es3StringError(end, "Unexpected text after closing quotation mark");
        throw new SyntaxError("Unsupported ES3 property separator");
      }
    }
    pos++;
    const object = Object.fromEntries(entries);
    if (fields) properties!.set(object, fields);
    return object;
  }

  try {
    whitespace();
    if (text[pos] !== "{") return undefined;
    const data = readObject();
    whitespace();
    return pos === text.length ? data : undefined;
  } catch (error) {
    if (error instanceof Es3StringError && onStringError) {
      const lines = text.slice(0, error.offset).split(/\r\n|\r|\n/);
      const preview = text.slice(Math.max(0, error.offset - 20), error.offset + 21);
      onStringError("ES3 string at line " + lines.length + ", column " + (lines[lines.length - 1].length + 1) +
        ": " + error.message + " near " + JSON.stringify(preview));
    }
    if (error instanceof SyntaxError) return undefined;
    throw error;
  }
}

// Select the dialect before a callback-based pass so rejected prefixes never
// contribute properties, array items or resource keys to the result.
export function es3ReadMode(text: string): boolean | undefined {
  if (parseEs3(text, undefined, undefined, undefined, true)) return true;
  if (/[“”]/.test(text) && parseEs3(text)) return false;
  return undefined;
}

export function parseCompatibleEs3(text: string, onStringError?: (message: string) => void,
  ranges?: WeakMap<object, [number, number]>, properties?: Es3PropertyRanges) {
  const legacyPossible = /[“”]/.test(text);
  const modern = parseEs3(text, legacyPossible ? undefined : onStringError, ranges, properties, true);
  if (modern || !legacyPossible) return modern;
  // The range maps are weakly keyed by parsed object identity. A failed parse
  // exposes no objects, so its ranges cannot be observed in the second pass.
  return parseEs3(text, onStringError, ranges, properties);
}

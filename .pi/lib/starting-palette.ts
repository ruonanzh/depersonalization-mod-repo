type Color = [number, number, number];

export function encodeStartingPalette(colors: readonly (readonly number[])[]) {
  return Buffer.from(["GIMP Palette", "Name: Starting Frame", "Columns: 16", "#",
    ...colors.map(color => color.join(" ")), ""].join("\n"));
}

export function parseStartingPalette(bytes: Buffer): Color[] {
  const lines = bytes.toString("utf8").trimEnd().split(/\r?\n/);
  if (lines.shift() !== "GIMP Palette") throw Error("IDLE_INPUT_INVALID");
  const colors: Color[] = [];
  for (const line of lines) {
    if (/^(?:Name:|Columns:|#|$)/.test(line)) continue;
    const match = /^\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})(?:\s+.*)?$/.exec(line);
    if (!match || colors.length >= 64) throw Error("IDLE_INPUT_INVALID");
    const color: Color = [Number(match[1]), Number(match[2]), Number(match[3])];
    if (color.some(c => c > 255)) throw Error("IDLE_INPUT_INVALID");
    colors.push(color);
  }
  if (!colors.length) throw Error("IDLE_INPUT_INVALID");
  return colors;
}

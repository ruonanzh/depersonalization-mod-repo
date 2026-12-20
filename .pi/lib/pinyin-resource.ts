// The IL2CPP resource directory stores lengths before the concatenated .resources files.
// Decode only the two dictionaries needed by GameHelper. The caller checks the map digest.
export function parsePinyinResource(bytes: Buffer): Map<string, string> | undefined {
  if (bytes.length < 8) return undefined;
  const directoryEnd = bytes.readUInt32LE(0) + 4;
  const count = bytes.readUInt32LE(4);
  if (directoryEnd > bytes.length) return undefined;
  let cursor = 8;
  let offset = directoryEnd;
  let chars: Buffer | undefined;
  let sounds: Buffer | undefined;
  for (let i = 0; i < count; i++) {
    if (cursor + 8 > directoryEnd) return undefined;
    const size = bytes.readUInt32LE(cursor);
    const length = bytes.readUInt32LE(cursor + 4);
    cursor += 8;
    if (!length || cursor + length > directoryEnd || offset + size > bytes.length) return undefined;
    const name = bytes.toString("utf8", cursor, cursor + length);
    if (name.endsWith(".CharDictionary.resources")) {
      if (chars) return undefined;
      chars = bytes.subarray(offset, offset + size);
    } else if (name.endsWith(".PinyinDictionary.resources")) {
      if (sounds) return undefined;
      sounds = bytes.subarray(offset, offset + size);
    }
    cursor += length;
    offset += size;
  }
  if (cursor !== directoryEnd || offset !== bytes.length || !chars || !sounds) return undefined;

  // Known .NET resource layout, with a 0x7fff sentinel after each record array.
  if (chars.length < 262 || sounds.length < 246) return undefined;
  for (const data of [chars, sounds]) {
    if (data.readUInt32LE(0) !== 0xbeefcace || data.readUInt16LE(data.length - 2) !== 0x7fff) return undefined;
  }
  const soundCount = sounds.readUInt16LE(232);
  if (244 + soundCount * 7 !== sounds.length - 2) return undefined;
  const readings: string[] = [];
  for (let pos = 244; pos < sounds.length - 2; pos += 7) {
    const syllable = sounds.toString("latin1", pos, pos + 7).replace(/\0+$/, "");
    if (!/^[A-Z]+[0-9]$/.test(syllable)) return undefined;
    readings.push(syllable.slice(0, -1));
  }

  const first = new Map<string, string>();
  const charCount = chars.readUInt32LE(230);
  let pos = 260;
  for (let i = 0; i < charCount; i++) {
    // Three UTF-8 bytes, stroke count, reading count, then UInt16 indices.
    if (pos + 5 > chars.length - 2) return undefined;
    const character = chars.toString("utf8", pos, pos + 3);
    if (character.length !== 1 || character === "\ufffd") return undefined;
    const n = chars[pos + 4];
    pos += 5;
    if (!n || pos + 2 * n > chars.length - 2) return undefined;
    for (let j = 0; j < n; j++) {
      if (chars.readUInt16LE(pos + 2 * j) >= soundCount) return undefined;
    }
    if (character >= "\u4e00" && character <= "\u9fbb") {
      if (first.has(character)) return undefined;
      first.set(character, readings[chars.readUInt16LE(pos)]);
    }
    pos += 2 * n;
  }
  return pos === chars.length - 2 && first.size ? first : undefined;
}

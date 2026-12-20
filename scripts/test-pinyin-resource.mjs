import assert from "node:assert/strict";
import test from "node:test";
import { parsePinyinResource } from "../.pi/lib/pinyin-resource.ts";

function dictionary(size) {
  const data = Buffer.alloc(size);
  data.writeUInt32LE(0xbeefcace);
  data.writeUInt16LE(0x7fff, size - 2);
  return data;
}

function fixture(change = () => {}) {
  const chars = dictionary(260 + 9 + 7 + 7 + 2);
  chars.writeUInt32LE(3, 230);
  chars.write("行", 260);
  chars[264] = 2;
  chars.writeUInt16LE(1, 265);
  chars.writeUInt16LE(0, 267);
  chars.write("医", 269);
  chars[273] = 1;
  chars.writeUInt16LE(2, 274);
  chars.write("〇", 276);
  chars[280] = 1;
  const sounds = dictionary(244 + 21 + 2);
  sounds.writeUInt16LE(3, 232);
  sounds.write("HANG2", 244);
  sounds.write("XING2", 251);
  sounds.write("YI1", 258);
  change(chars, sounds);
  const parts = [sounds, chars];
  const entries = ["PinyinDictionary", "CharDictionary"].map((key, i) => {
    const name = Buffer.from("Test." + key + ".resources");
    const header = Buffer.alloc(8);
    header.writeUInt32LE(parts[i].length);
    header.writeUInt32LE(name.length, 4);
    return Buffer.concat([header, name]);
  });
  const directory = Buffer.concat([Buffer.alloc(8), ...entries]);
  directory.writeUInt32LE(directory.length - 4);
  directory.writeUInt32LE(parts.length, 4);
  return Buffer.concat([directory, ...parts]);
}

test("uses the first tone-free reading within GameHelper's range", () => {
  assert.deepEqual(parsePinyinResource(fixture()), new Map([["行", "XING"], ["医", "YI"]]));
});

test("rejects damaged directories and incomplete resources", () => {
  const good = fixture();
  for (let n = 0; n < good.length; n++) assert.equal(parsePinyinResource(good.subarray(0, n)), undefined);
  for (const offset of [0, 4, 8, 12]) {
    const broken = fixture();
    broken.writeUInt32LE(0xffffffff, offset);
    assert.equal(parsePinyinResource(broken), undefined);
  }
});

test("rejects bad counts, indices, text and terminators without a partial map", () => {
  for (const breakData of [
    c => c.writeUInt32LE(2, 230),
    c => c.writeUInt16LE(3, 267),
    c => c.writeUInt8(0, 264),
    c => c.writeUInt8(255, 269),
    c => c.write("行", 269),
    c => c.writeUInt8(0, c.length - 1),
    (_, s) => s.write("XING!", 251),
    (_, s) => s.writeUInt16LE(4, 232),
  ]) assert.equal(parsePinyinResource(fixture(breakData)), undefined);
});

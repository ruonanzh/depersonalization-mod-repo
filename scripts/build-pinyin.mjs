import { readFileSync, writeFileSync } from "node:fs";
import { parsePinyinResource } from "../.pi/lib/pinyin-resource.ts";

// Maintenance only. Store each supported character's first reading, in code point order.
const readings = parsePinyinResource(readFileSync(process.argv[2]));
if (!readings) throw new Error("Unreadable pinyin resource");
const rows = [...readings.keys()].sort().map(c => c + "," + readings.get(c));
writeFileSync(new URL("../reference/pinyin.csv", import.meta.url), "character,pinyin\n" + rows.join("\n") + "\n");

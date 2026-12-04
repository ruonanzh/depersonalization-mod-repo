import { readFileSync } from "node:fs";
import { quoteEs3String } from "../.pi/lib/es3.ts";

process.stdout.write(quoteEs3String(readFileSync(0, "utf8")));

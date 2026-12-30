// Maintainer build. The asset lookup uses the checked-in output offline.
// In an empty build directory install with npm --ignore-scripts --save-exact:
// esbuild@0.27.7 unity-asset-reader@2.0.0 unity-asset-reader-texture@2.0.0
// texture2ddecoder-wasm@1.2.6 lzma1@0.3.0. Pass that directory as argv[2].
import { copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const buildDir = resolve(process.argv[2]);
const requireBuild = createRequire(join(buildDir, "package.json"));
const esbuild = requireBuild("esbuild");
const dest = resolve(import.meta.dirname, "../.pi/vendor/unity-preview");
for (const folder of ["dist", "wasm", "licenses"]) mkdirSync(join(dest, folder), { recursive: true });
esbuild.buildSync({
  absWorkingDir: buildDir, platform: "node", target: "node22", format: "cjs",
  bundle: true, mainFields: ["module", "main"], external: ["../wasm/texture2ddecoder.js"],
  stdin: { resolveDir: buildDir, contents: [
    'export { ClassID, ObjectReader, readSerializedFile, readTexture2D, load } from "unity-asset-reader";',
    'export { decodeSprite, initTexture, encodePng } from "unity-asset-reader-texture";',
  ].join("\n") },
  outfile: join(dest, "dist/reader.cjs"),
});
function copyText(source: string, target: string) {
  const text = readFileSync(source, "utf8").replace(/\r\n/g, "\n").replace(/[ \t]+$/gm, "").trimEnd();
  writeFileSync(target, text + "\n");
}
const wasm = join(buildDir, "node_modules/texture2ddecoder-wasm/wasm");
copyText(join(wasm, "texture2ddecoder.js"), join(dest, "wasm/texture2ddecoder.js"));
copyFileSync(join(wasm, "texture2ddecoder.wasm"), join(dest, "wasm/texture2ddecoder.wasm"));
for (const pkg of ["texture2ddecoder-wasm", "unity-asset-reader", "unity-asset-reader-texture", "lzma1"]) {
  const source = join(buildDir, "node_modules", pkg);
  for (const file of readdirSync(source).filter(name => /^(LICENSE|NOTICE)/.test(name))) {
    copyText(join(source, file), join(dest, "licenses", pkg + "-" + file));
  }
}

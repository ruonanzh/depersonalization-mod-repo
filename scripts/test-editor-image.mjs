import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
  readdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const require = createRequire(
  join(
    process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"),
    "package.json",
  ),
);
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const extension = await jiti.import(
  join(root, ".pi/extensions/dp-apply-fields.ts"),
);
let preview;
extension.default({
  registerCommand(name, options) {
    if (name === "dp-apply-fields") preview = options.previewImage;
  },
});
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "dp-image-test-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const modRoot = join(cwd, "your_mods", "test");
  mkdirSync(modRoot, { recursive: true });
  copyFileSync(join(root, "mod-repo.json"), join(cwd, "mod-repo.json"));
  return {
    cwd,
    modRoot,
    read: (type, key) =>
      preview({ cwd, modRoot, reference: JSON.stringify({ type, key }) }),
  };
}
test("preview accepts image references only and stays optional without an installation", async (t) => {
  const { read, modRoot } = fixture(t);
  assert.equal(await read(1004, "icon_item_xiongzhen"), undefined);
  assert.equal(await read(1004, "../file.png"), undefined);
  assert.equal(await read(10002, "model"), undefined);
  assert.deepEqual(readdirSync(modRoot), []);
});
test(
  "the room texture worker returns base and MDJX icons without writing the mod",
  { skip: !process.env.DP_PREVIEW_GAME_DIR },
  async (t) => {
    const { read, cwd, modRoot } = fixture(t);
    writeFileSync(
      join(cwd, ".gamer-agent.local.json"),
      JSON.stringify({ gameDir: process.env.DP_PREVIEW_GAME_DIR }),
    );
    const linked = await preview({
      cwd,
      modRoot,
      reference: JSON.stringify({ source: "base", table: "Item", id: 100 }),
    });
    assert.deepEqual(linked, await read(1006, "icon_battleSkill_ouda"));
    for (const [type, key] of [
      [1004, "icon_item_xiongzhen"],
      [1006, "icon_battleSkill_ouda"],
      [1004, "“洋菩萨”雕像"],
      [1001, "t-1-正常"],
    ]) {
      const png = await read(type, key);
      assert.equal(
        png?.subarray(0, 8).toString("hex"),
        "89504e470d0a1a0a",
        key,
      );
    }
    assert.deepEqual(readdirSync(modRoot), []);
  },
);

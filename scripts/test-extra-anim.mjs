import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { candidateIndex } from "../.pi/lib/candidate-index.ts";
import { profileBook } from "../.pi/lib/profile-sheets.ts";
import { projectDefinition } from "../.pi/lib/project-sheets.ts";
import { sheetCandidates } from "../.pi/lib/sheet-candidates.mjs";
import { officialFiles } from "../.pi/lib/game-config-files.ts";

const book = profileBook("extra_anim");
const frames = "AnimationList[].ExtraAnims";
const field = book.field(frames + "[].AnimSprite.Key");
const { base, MDJX } = candidateIndex();
const catalog = book.candidates({
  base: sheetCandidates(book.types, base),
  MDJX: sheetCandidates(book.types, MDJX),
});

test("ExtraAnim selects registered frames from the original texture category", () => {
  for (const [ReferenceType, Key] of [
    [1023, "fx_chain_Hit_10_70"],
    [1021, "church_materialroom_bloodpool_1"],
    [1013, "特效-眼睛-1"],
  ]) {
    const owner = { ReferenceType };
    assert.equal(book.locked(field, owner), false, Key);
    assert.ok(catalog.options("effectFrame", {}, owner).some(([k]) => k === Key));
    const added = book.newEntry(frames, Key, { owner, catalog });
    assert.deepEqual(added.AnimSprite, { ReferenceType, Key });
    assert.equal(added.IsInternal, false);
  }
});

const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("real ExtraAnim clips round-trip, resolve their frames and edit only the selected hold", {
  skip: !assets && "Set DEPERSONALIZATION_STREAMING_ASSETS.",
}, t => {
  const editor = projectDefinition("extra_anim");
  for (const root of [assets, join(assets, "DLCUGCProject/MDJX/Project_Depersonal/Assets/Resources/Config")]) {
    const files = officialFiles(join(root, "Game/ExtraAnim")).filter(f => /\.txt$/i.test(f));
    let count = 0;
    for (const file of files) {
      const raw = readFileSync(file, "utf8");
      const before = editor.open(raw), draft = editor.open(raw);
      assert.equal(draft.encode(), raw, file);
      const row = draft.data.Data.value;
      for (const clip of row.AnimationList) for (const f of clip.ExtraAnims) {
        count++;
        if (!f.AnimSprite?.Key) continue;
        const { Key, ReferenceType } = f.AnimSprite;
        const target = book.target(field, f.AnimSprite);
        assert.equal(target.resource, ReferenceType, file);
        assert.ok(catalog.matches(target.kind, Key).length, file + " " + Key);
      }
      row.AnimationList[0].ExtraAnims[0].ShowCount += 0.25;
      const after = editor.open(draft.encode()).data;
      editor.check(after, before.data);
      assert.deepEqual(after, draft.data, file);
    }
    t.diagnostic(root + " " + files.length + " files, " + count + " frames");
    assert.ok(files.length);
  }
});

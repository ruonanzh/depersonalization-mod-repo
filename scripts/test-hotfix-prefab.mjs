import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { addressableLookup } from "../tools/addressables.ts";
import { npcModelResolver, prefabSprite, previewPrefab } from "../tools/room-npc-model.ts";
import { spriteIdentity } from "../tools/room-preview.ts";

test("room sprite identity distinguishes bundle objects without serializing their environments", () => {
  function id(source, pathId) {
    const reader = { fileName: "CAB", pathId };
    const bundleSprite = { source, reader, env: { resolve() {} } };
    return spriteIdentity({ root: "room", key: "Sprite_Render", sceneSprite: { bundleSprite } });
  }
  assert.equal(id("actors", 1n), id("actors", 1n));
  assert.notEqual(id("actors", 1n), id("actors", 2n));
  assert.notEqual(id("actors", 1n), id("objects", 1n));
});

const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("installed role prefabs resolve the selected catalog, share a bundle and respect mod registrations", {
  skip: !assets || !existsSync(join(assets, "aa/catalog.bin")),
}, async t => {
  const key = "Model_NPC_121";
  const location = addressableLookup(assets)(`hybrid-res/Charator/Prefabs/${key}.prefab`, "UnityEngine.GameObject");
  assert.ok(location);
  const registrations = new Map();
  const models = npcModelResolver(assets, [], registrations);
  t.after(() => models.close());
  const missing = [];
  const resolve = name => models.children({ ModelRes: { Key: name } }, [], missing, "Actor");
  function renderer(name, child) {
    const nodes = resolve(name);
    for (const node of nodes) {
      nodes.push(...node.children ?? []);
      if (node.name !== child) continue;
      const scene = node.components.find(c => c[prefabSprite])?.[prefabSprite];
      assert.ok(scene?.bundleSprite);
      assert.equal(scene.unitySprite, undefined);
      return scene.bundleSprite;
    }
    assert.fail(child);
  }
  const sprite = renderer(key, "Sprite_Render");
  assert.equal(sprite.source, location.bundle);
  assert.equal(renderer("Model_NPC_129", "Sprite_Shadow").env, sprite.env);
  assert.deepEqual(missing, []);
  registrations.set("10002:" + key, "external");
  assert.deepEqual(resolve(key), []);
  assert.deepEqual(missing, ["Actor: " + key]);
  const preview = await previewPrefab(assets, key);
  assert.ok(preview && existsSync(preview));
});

import assert from "node:assert/strict";
import fs, { existsSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { tmpdir } from "node:os";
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
test("scene switches reuse a game prefab but take the frame, shadow and direction from the current NPC", {
  skip: !assets || !existsSync(join(assets, "aa/catalog.bin")),
}, async t => {
  const { editorScene } = await import("../tools/editor-scene.ts");
  const lookup = addressableLookup(assets);
  let location = lookup("hybrid-res/Prefabs/Model_Template.prefab", "UnityEngine.GameObject");
  assert.ok(location);
  const root = fs.mkdtempSync(join(tmpdir(), "dp-npc-"));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  fs.mkdirSync(join(root, "Game/RoleModel"), { recursive: true });
  const input = (branch, name) => ({
    root, assets, file: join(root, "r.txt"), branch,
    drafts: ["A", "B"].map(key => ({ key, width: 32, height: 48 })),
    source: JSON.stringify({
      Room: { value: { RoomKey: "r", __type: "ExploreRoomConfig,Assembly-CSharp" } },
      Design: { value: { name: "root", components: [{ __type: "Transform" },
        { __type: "MOD_Data_Npc,Assembly-CSharp", OverrideModelName: name, OriginDir: branch }], children: [] } },
    }),
  });
  function role(name, offset) {
    fs.writeFileSync(join(root, "Game/RoleModel", name + ".txt"), JSON.stringify({ Data: { value: {
      ModelName: name, ShadowPos: { x: offset, y: 0 }, ShadowSize: { x: 1, y: 1 },
      AnimationList: [{ Key: "idle", SpriteDatas: [{ AnimSprite: { ReferenceType: 1018, Key: name } }] }],
    } } }));
  }
  role("A", 0);
  role("B", 1);
  const original = fs.readFileSync;
  let reads = 0;
  fs.readFileSync = function (file, ...args) {
    if (file === location.bundle) ++reads;
    return original.call(this, file, ...args);
  };
  syncBuiltinESMExports();
  t.after(() => { fs.readFileSync = original; syncBuiltinESMExports(); });
  const first = await editorScene(input(1, "A"));
  assert.equal(reads, 1);
  assert.ok(first.layers.some(l => l.image === "A"));
  const next = await editorScene({ ...input(0, "B"), npcPrefabs: structuredClone(first.npcPrefabs) });
  assert.equal(reads, 1);
  assert.ok(next.layers.some(l => l.image === "B"));
  assert.deepEqual(next.layers, (await editorScene(input(0, "B"))).layers);
  role("B", 2);
  const changed = await editorScene({ ...input(0, "B"), npcPrefabs: structuredClone(next.npcPrefabs) });
  assert.notDeepEqual(changed.layers, next.layers);
  assert.deepEqual(changed.layers, (await editorScene(input(0, "B"))).layers);

  const direct = input(0, "A"), record = JSON.parse(direct.source);
  record.Design.value.components[1] = {
    __type: "MOD_Data_Npc,Assembly-CSharp", ModelRes: { Key: "Model_NPC_121" },
  };
  direct.source = JSON.stringify(record);
  location = lookup("hybrid-res/Charator/Prefabs/Model_NPC_121.prefab", "UnityEngine.GameObject");
  assert.ok(location);
  reads = 0;
  const actor = await editorScene(direct);
  assert.ok(actor.layers.some(l => l.image));
  const reused = await editorScene({ ...direct, npcPrefabs: structuredClone(actor.npcPrefabs) });
  assert.equal(reads, 1);
  assert.deepEqual(reused.layers, actor.layers);
});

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

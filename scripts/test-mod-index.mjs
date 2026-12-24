import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  rmSync,
  renameSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { createRequire } from "node:module";
import { itemEffectiveId } from "../.pi/lib/item-id.ts";
import { indexProject } from "../.pi/lib/mod-files.ts";
const mod = "your_mods/active";
const item = {
  UniqueKey: "盐灯💡",
  ItemId: 99,
  ItemName: { InputText: "孤岛盐灯" },
};
const id = itemEffectiveId(item);
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), "mod-index-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const config = "Project_Depersonal/Assets/Resources/Config/";
  function put(name, data, folder = mod) {
    const file = join(cwd, folder, config, name);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, typeof data === "string" ? data : JSON.stringify(data));
    return file;
  }
  const row = (value) => ({ Data: { value } });
  const file = put("Game/Item/salt.txt", row(item));
  put(
    "Game/Item/other.txt",
    row({ ItemId: 123, ItemName: { InputText: "不属于当前模组" } }),
    "your_mods/other",
  );
  put("Game/MonsterBattleSkill/other.txt", row({ Id: 123, IsCover: true }));
  put("Game/MonsterBattleSkill/second.txt", row({ Id: 123 }));
  put("Game/Charator/12.txt", row({ CharacterId: 77 }));
  put("Game/RoleModel/not-name.txt", row({ ModelName: "灯人" }));
  put("Game/Buff/bad.txt", "{");
  put("GameModules/A/ModuleForm.txt", {
    ModuleRecord: { value: { ChaptClueConfigs: [{ ClueKey: "x" }] } },
  });
  put("GameModules/B/ModuleForm.txt", {
    ModuleRecord: { value: { ChaptClueConfigs: [{ ClueKey: "x" }] } },
  });
  put("InternalConfigure.txt", {
    ResourceReferenceConfigure: {
      value: { ResourceMap: { 1001: [{ Key: "face", Path: "icon" }] } },
    },
  });
  return { cwd, file, parent: join(cwd, mod) };
}
test("effective IDs, conflicts, true paths, module scope and refresh", async (t) => {
  const { parent, file } = fixture(t);
  const idx = await indexProject(parent);
  assert.equal(idx.matches("Item", 99).length, 0);
  assert.equal(idx.matches("Item", 123).length, 0);
  assert.equal(idx.matches("Item", id)[0].name, "孤岛盐灯");
  assert.equal(idx.matches("MonsterBattleSkill", 123).length, 2);
  assert.equal(idx.first("MonsterBattleSkill", 123).cover, true);
  assert.equal(idx.first("Charator", 12).declared, 77);
  assert.equal(idx.first("Charator", 77), undefined);
  assert.match(idx.first("RoleModel", "灯人").file, /not-name\.txt/);
  assert.equal(idx.matches("clue", "x").length, 2);
  assert.equal(idx.first("resource:1001", "face").path, "icon");
  assert.equal(idx.unreadable.length, 1);
  renameSync(file, join(dirname(file), "renamed.txt"));
  assert.match(
    (await indexProject(parent)).first("Item", id).file,
    /renamed\.txt/,
  );
  rmSync(join(dirname(file), "renamed.txt"));
  assert.equal((await indexProject(parent)).first("Item", id), undefined);
});
test("agent default search merges current mod and snapshot, mod-only stays bound", async (t) => {
  const { cwd } = fixture(t);
  const require = createRequire(
    join(
      process.env.PI_DESKTOP_DIR ??
        resolve(import.meta.dirname, "../../pi-desktop"),
      "package.json",
    ),
  );
  const jiti = require("jiti").createJiti(import.meta.url, {
    fsCache: false,
    alias: { typebox: require.resolve("typebox") },
  });
  let tool;
  (
    await jiti.import(
      resolve(import.meta.dirname, "../.pi/extensions/find-game-asset.ts"),
    )
  ).default({ registerTool: (x) => (tool = x) });
  const query = async (kind, keywords, bound = true) =>
    (
      await tool.execute("test", { kind, keywords }, undefined, undefined, {
        cwd,
        sessionManager: {
          getEntries: () =>
            bound
              ? [{ type: "custom", customType: "mod", data: { modPath: mod } }]
              : [],
        },
      })
    ).structuredContent;
  const result = await query("item", ["孤岛盐灯", "赤手空拳"]);
  const { TableChecks } = await jiti.import(
    resolve(import.meta.dirname, "../.pi/lib/native-references.ts"),
  );
  const checks = new TableChecks(),
    report = { errors: [], warnings: [], partial: false };
  checks.inspectTable(
    "Item",
    "Game/Item/salt.txt",
    { Data: { value: item } },
    report,
  );
  checks.inspectTable(
    "Charator",
    "Game/Charator/11.txt",
    {
      Data: {
        value: { CharacterId: 11, BaseWeapon: id, ItemBagList: { Ids: [id] } },
      },
    },
    report,
  );
  await checks.resolve(undefined, report, async () => undefined);
  assert.equal(
    checks.references.filter(
      (r) => r.id === id && r.target === "Game/Item/salt.txt",
    ).length,
    2,
  );
  assert.ok(
    result.candidates.some(
      (r) => r.sourceType === "current_mod" && r.key === id,
    ),
  );
  assert.ok(result.candidates.some((r) => r.sourceType === "base_game"));
  assert.ok(
    (await query("mod", ["盐灯💡"])).candidates.every(
      (r) => r.sourceType === "current_mod",
    ),
  );
  assert.ok(
    (await query("mod", [String(id)])).candidates.some((r) => r.key === id),
  );
  assert.ok(
    !(await query("item", ["孤岛盐灯"], false)).candidates.some(
      (r) => r.sourceType === "current_mod",
    ),
  );
  await assert.rejects(query("mod", ["x"], false), /MOD_DIRECTORY_REQUIRED/);
});

test("rooms expose doors and inherited template branches for scene navigation", async (t) => {
  const { parent } = fixture(t);
  const dir = join(
    parent,
    "Project_Depersonal/Assets/Resources/Config/GameModules/M/Room",
  );
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, "R.txt"),
    JSON.stringify({
      Room: {
        value: {
          RoomKey: "R",
          DoorKeys: ["Exit"],
          ArtBranchConfig: [{ BranchId: 0, BranchSceneKey: "House" }],
        },
      },
      Design: {
        value: {
          components: [
            {
              __type: "MapRoomDesignRoot,Assembly-CSharp",
              BranchDatas: [{ Index: 2, Node: { _ES3Ref: "3" } }],
            },
          ],
        },
      },
    }),
  );
  const room = (await indexProject(parent)).first("Room", "R");
  assert.deepEqual(room.doors, ["Exit"]);
  assert.deepEqual(room.scenes, [
    { branch: 0, key: "House" },
    { branch: 2, key: "House" },
  ]);
});

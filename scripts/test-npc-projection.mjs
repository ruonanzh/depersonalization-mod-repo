import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, mkdtempSync, copyFileSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import test from "node:test";
import { liveGame } from "./live-game.mjs";
import { modelKey } from "../.pi/lib/role-model.ts";
import { characterArt } from "../tools/list-character-art.mjs";

const product = process.env.PI_DESKTOP_DIR ?? resolve(import.meta.dirname, "../../pi-desktop");
const require = createRequire(join(product, "package.json"));
const jiti = require("jiti").createJiti(import.meta.url, { fsCache: false });
const { characterSources } = await jiti.import("../.pi/lib/npc-model-check.ts");
const { projectTree, validateProject, configDir } = await jiti.import("../.pi/lib/native-project.ts");

test("character model projection respects explicit names, enabled presets and legacy references", () => {
  const preset = { HasSimplifiedConfigData: true, PresetData: { BasicConfig: {
    RoleModelName: "Named", RoleModelPathReference: { Key: "Linked" },
  } } };
  assert.equal(modelKey(preset), "Linked");
  assert.equal(modelKey({ ...preset, RoleModeName: "Explicit" }), "Explicit");
  assert.equal(modelKey({ ...preset, HasSimplifiedConfigData: false }), "");
  assert.equal(modelKey({ ModelPathReference: { Key: "Legacy" } }), "Legacy");
  assert.equal(modelKey({ ...preset, ModelPathReference: { Key: "Linked" } }), "Linked");
  delete preset.PresetData.BasicConfig.RoleModelPathReference;
  assert.equal(modelKey(preset), "Named");
  assert.equal(characterSources(preset).name, "Named");
});

const assets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test("BEIKEJIE resolves all six robots from the shipped character and still rejects missing models", { skip: !assets }, async t => {
  const game = liveGame(assets);
  if (game.codeSource !== "hotfix") return t.skip("requires the hotfix character preset");
  const parent = mkdtempSync(join(tmpdir(), "dp-robot-"));
  t.after(() => rmSync(parent, { recursive: true, force: true }));
  const config = join(parent, "Project_Depersonal", configDir);
  const mod = "GameModules/WUDOUZHIXIN";
  mkdirSync(join(config, mod, "Room"), { recursive: true });
  for (const file of ["ModuleForm.txt", "Room/BEIKEJIE.txt"])
    copyFileSync(join(assets, mod, file), join(config, mod, file));
  const errors = async id => (await validateProject(parent, await projectTree(parent), undefined, assets, game.managedDir))
    .errors.filter(error => error.startsWith("NPC_MODEL_MISSING:") && error.includes("(RoleConfigId " + id + ")"));
  assert.equal((await errors(738)).length, 0);
  const art = await characterArt(join(assets, "Game/Charator/738.txt"), assets);
  assert.equal(art.model.key, "Model_NPC_738");
  assert.equal(art.model.source, "game");
  mkdirSync(join(config, "Game/Charator"), { recursive: true });
  // Built-in characters win over equal project IDs. Redirect the room copy to a project-only character.
  const room = join(config, mod, "Room/BEIKEJIE.txt");
  writeFileSync(room, readFileSync(room, "utf8").replaceAll(/("RoleConfigId"\s*:\s*)738\b/g, (_, prefix) => prefix + "900738"));
  writeFileSync(join(config, "Game/Charator/900738.txt"), JSON.stringify({ Data: { value: {
    __type: "MOD.CharacterData,Project.Scripts.Runtime", CharacterId: 900738, HasSimplifiedConfigData: true,
    PresetData: { BasicConfig: { RoleModelName: "Missing738" } },
  } } }));
  const missing = await errors(900738);
  assert.equal(missing.length, 6);
  assert.ok(missing.every(error => error.includes("Missing738")));
});

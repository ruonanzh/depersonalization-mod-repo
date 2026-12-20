import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { parseCompatibleEs3 } from "../.pi/lib/es3.ts";
import * as types from "../.pi/lib/editor-types.ts";

test("new tags follow the first known local assembly without copying unknown type text", () => {
  const tag = (...tags) => types.newGameType("Target", ...tags);
  assert.equal(tag(null, "Transform", "Wrong,Other", "Node, Project.Scripts.Runtime", "Old,Assembly-CSharp"), "Target,Project.Scripts.Runtime");
  assert.equal(tag("Old,Assembly-CSharp", "Node,Project.Scripts.Runtime"), "Target,Assembly-CSharp");
  assert.equal(tag("Wrong,Other", ",Project.Scripts.Runtime"), "Target,Assembly-CSharp");
  assert.equal(JSON.parse(types.blankResourceRegistry()).ResourceReferenceConfigure.__type, "ResourceReferenceConfigure,Assembly-CSharp");
});

test("adding a default cover to a modern module creates a modern registry", async t => {
  const hooks = registerHooks({ resolve(s, c, next) {
    return next(c.parentURL?.includes("/.pi/") && s.startsWith(".") && !s.endsWith(".ts") ? s + ".ts" : s, c);
  } });
  const { manageAssets } = await import("../.pi/lib/manage-mod-assets.ts").finally(() => hooks.deregister());
  const cwd = await mkdtemp(join(tmpdir(), "dp-registry-"));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Modern";
  const config = join(cwd, modDir, "Project_Depersonal/Assets/Resources/Config");
  const dir = join(config, "GameModules/New");
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, "ModuleForm.txt"), JSON.stringify({ Module: { value: {
    __type: "ModuleConfig,Project.Scripts.Runtime", IntroduceConfig: {},
  } } }));
  await manageAssets(cwd, [{ type: "custom", customType: "mod", data: { modPath: modDir } }],
    { modDir, action: "default-cover", moduleKey: "New" });
  const registry = parseCompatibleEs3(await readFile(join(config, "InternalConfigure.txt"), "utf8"));
  assert.equal(registry.ResourceReferenceConfigure.__type, "ResourceReferenceConfigure,Project.Scripts.Runtime");
});

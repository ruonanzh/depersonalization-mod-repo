import assert from "node:assert/strict";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  realpathSync,
  readdirSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

// Load the registration code in an isolated process without a desktop install.
const extensionDir = new URL("../.pi/extensions/", import.meta.url);
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (context.parentURL?.includes("/.pi/")) {
      if (specifier === "typebox") {
        return {
          url: "data:text/javascript,export const Type = { Object: (properties) => ({ properties }), String: (options) => options };",
          shortCircuit: true,
        };
      }
      if (specifier.startsWith("../lib/") || specifier.startsWith("./")) {
        return nextResolve(specifier.endsWith(".ts") ? specifier : `${specifier}.ts`, context);
      }
    }
    return nextResolve(specifier, context);
  },
});
const tools = new Map();
try {
  for (const source of ["mod-lint.ts", "mod-install.ts"]) {
    const { default: register } = await import(new URL(source, extensionDir));
    register({ registerTool: (tool) => tools.set(tool.name, tool) });
  }
} finally {
  hooks.deregister();
}

const project = "Project_Depersonal";
const config = join(project, "Assets", "Resources", "Config");
const modulePath = join(config, "GameModules", "Station", "ModuleForm.txt");
const room = join(config, "GameModules", "Station", "Room", "WaitingRoom.txt");
const roomText = `{
  "Room": {"__type": "BaseRoomConfig,Assembly-CSharp", "value": {
    "__type": "TextRoomConfig,Assembly-CSharp", "ModuleKey": "Station", "RoomKey": "WaitingRoom",
    "Dialogue": "请听\u0009下一班火车的广播：\\“旅客请注意\\”",
    "UnknownFutureField": {"reference": 99999999999999999}
  }},
  "Design": {"__type": "GameObject", "value": {"name": "DesignRoot"}}
}
`;

function write(parent, relative, contents) {
  const path = join(parent, relative);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, contents);
}

function form(parent, roomKey = "WaitingRoom") {
  write(
    parent,
    modulePath,
    JSON.stringify({
      Module: {
        __type: "BaseSheetData,Assembly-CSharp",
        value: {
          __type: "ModuleConfig,Assembly-CSharp",
          ModuleKey: "Station",
          Stages: [{ Rooms: [{ DataKey: roomKey }] }],
        },
      },
    }),
  );
}

function fixture(t, { populate = true } = {}) {
  const cwd = realpathSync.native(mkdtempSync(join(tmpdir(), "depersonal-native-")));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const parent = join(cwd, "your_mods", "night_train");
  mkdirSync(parent, { recursive: true });
  if (populate) {
    form(parent);
    write(parent, room, roomText);
    write(parent, join(dirname(room), ".txt"), roomText.replace('"WaitingRoom"', "null"));
    write(parent, join(dirname(room), ".txt.rtmeta"), Buffer.from([255, 0, 125]));
    write(parent, join(project, "Project.rtmeta"), Buffer.from([0, 255, 0, 120]));
    write(parent, join(project, "Assets", "Scene.rtscene"), Buffer.from([1, 4, 9]));
    mkdirSync(join(parent, project, "Values"));
  }
  return { cwd, parent };
}

function run(name, cwd, modDir, bound) {
  const getEntries = () => (bound ? [{ type: "custom", customType: "mod", data: { modPath: bound } }] : []);
  return tools.get(name).execute("test", { modDir }, undefined, undefined, { cwd, sessionManager: { getEntries } });
}

function output(result) {
  return result.content[0].text;
}

test("validate_mod checks an existing project without rewriting ES3 or requiring an uploader", async (t) => {
  const { cwd, parent } = fixture(t);
  const bytes = readFileSync(join(parent, room));
  assert.throws(() => JSON.parse(bytes.toString()), SyntaxError);
  const result = await run("validate_mod", cwd, "your_mods/night_train");
  assert.equal(result.details.ok, true, output(result));
  assert.match(output(result), /^PASS:/m);
  assert.doesNotMatch(output(result), /^NEXT:/m);
  assert.deepEqual(readFileSync(join(parent, room)), bytes);
});

test("validate_mod distinguishes an invalid path and a directory awaiting editor creation", async (t) => {
  const { cwd, parent } = fixture(t, { populate: false });
  await assert.rejects(() => run("validate_mod", cwd, ""), /INVALID_MOD_DIR:/);
  await assert.rejects(() => run("validate_mod", cwd, "missing"), /INVALID_MOD_DIR:/);
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false);
  assert.match(output(result), /^FAIL:.*Project_Depersonal/m);
  assert.match(output(result), /^NEXT:/m);
  assert.deepEqual(readdirSync(parent), []);
});

test("stage and transfer-map references must resolve to rooms in the project", async (t) => {
  const { cwd, parent } = fixture(t);
  form(parent, "MissingRoom");
  let result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.match(output(result), /^FAIL:.*MissingRoom/m);
  form(parent, "../WaitingRoom");
  result = await run("validate_mod", cwd, parent);
  assert.match(output(result), /^FAIL:.*\.\.\/WaitingRoom/m);

  form(parent);
  const formData = JSON.parse(readFileSync(join(parent, modulePath), "utf8"));
  formData.Module.value.TransferMap = { List: [{ MapDataKey: "MissingMap" }] };
  write(parent, modulePath, JSON.stringify(formData));
  result = await run("validate_mod", cwd, parent);
  assert.match(output(result), /^FAIL:.*MissingMap/m);

  form(parent);
  renameSync(join(parent, room), join(parent, dirname(room), "Renamed.txt"));
  result = await run("validate_mod", cwd, parent);
  assert.match(output(result), /^FAIL:.*WaitingRoom/m);
});

test("a room with a readable ES3 object requires Room and Design payloads", async (t) => {
  const { cwd, parent } = fixture(t);
  write(parent, room, '{"Room":{"value":{"RoomKey":"WaitingRoom"}}}');
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.match(output(result), /^FAIL:.*Design/m);
});

test("opaque ES3 syntax yields PARTIAL and a byte-exact editor delivery", async (t) => {
  const { cwd, parent } = fixture(t);
  write(parent, room, "unrecognized ES3 test bytes");
  const result = await run("validate_mod", cwd, parent);
  assert.equal(result.details.ok, false, output(result));
  assert.match(output(result), /^PARTIAL:/m);
  assert.match(output(result), /^NEXT:/m);
  assert.doesNotMatch(output(result), /^FAIL:.*WaitingRoom/m);
  const delivery = await run("install_mod", cwd, parent, parent);
  assert.equal(delivery.details.reason, "UNCHECKED_PROJECT", output(delivery));
  assert.match(output(delivery), /^PARTIAL: Prepared an editor project/m);
  assert.match(output(delivery), /Steam publication history, item visibility, and subscription status were not checked/);
  assert.match(output(delivery), /^NEXT:/m);
  assert.equal(readFileSync(join(delivery.details.targetDir, room), "utf8"), "unrecognized ES3 test bytes");
});

test("a table-only project can be prepared without inventing a playable module", async (t) => {
  const { cwd, parent } = fixture(t, { populate: false });
  const table = join(config, "Game", "Charator", "801234.txt");
  write(parent, table, '{"Data":{"value":{"CharacterId":801234}}}');
  const validated = await run("validate_mod", cwd, parent);
  assert.equal(validated.details.ok, true, output(validated));
  assert.match(output(validated), /^WARN: No playable module/m);
  const delivery = await run("install_mod", cwd, parent, parent);
  assert.equal(delivery.details.ok, true, output(delivery));
  assert.ok(existsSync(join(delivery.details.targetDir, table)));
});

test("install_mod stages a distinct editor project and retains the previous copy on retry", async (t) => {
  const { cwd, parent } = fixture(t);
  const excluded = [
    "Uploader",
    "private-notes.txt",
    join(".preview", "mod_page.html"),
    join(project, "Uploader"),
    join(project, "Assets", ".preview", "image.png"),
    join(project, "Assets", "private", "notes.txt"),
    join(project, "Assets", ".env"),
    join(project, "Assets", "id_ed25519"),
    join(project, "Uploader.json"),
    join(project, "Assets", "FileId"),
  ];
  for (const path of excluded) write(parent, path, "private author data or FileId");
  const futureRootEntry = join(project, "future-layout.db");
  const futureAssetsEntry = join(project, "Assets", "private_hall.rtscene");
  const hiddenAssetsEntry = join(project, "Assets", ".shader-settings");
  for (const path of [futureRootEntry, futureAssetsEntry, hiddenAssetsEntry]) {
    write(parent, path, Buffer.from([0, 4, 25]));
  }
  const first = await run("install_mod", cwd, parent, parent);
  assert.equal(first.details.ok, true, output(first));
  assert.match(output(first), /^PASS:.*editor project/m);
  assert.match(output(first), /playtest/i);
  assert.match(output(first), /Steam publication history, item visibility, and subscription status were not checked/);
  assert.doesNotMatch(output(first), /^NEXT:/m);
  const target = first.details.targetDir;
  assert.ok(target.startsWith(join(parent, ".delivery") + sep), target);
  assert.deepEqual(readdirSync(target), [project]);
  for (const path of excluded) assert.equal(existsSync(join(target, path)), false, path);
  const opaqueFiles = [
    room,
    join(dirname(room), ".txt"),
    join(dirname(room), ".txt.rtmeta"),
    join(project, "Project.rtmeta"),
    join(project, "Assets", "Scene.rtscene"),
    futureRootEntry,
    futureAssetsEntry,
    hiddenAssetsEntry,
  ];
  for (const path of opaqueFiles) {
    assert.deepEqual(readFileSync(join(target, path)), readFileSync(join(parent, path)), path);
  }
  assert.ok(existsSync(join(target, project, "Values")));
  assert.equal((await run("validate_mod", cwd, target)).details.ok, true);

  write(parent, room, roomText.replace("下一班", "第一班"));
  const second = await run("install_mod", cwd, "your_mods/night_train", parent);
  assert.equal(second.details.ok, true, output(second));
  assert.notEqual(second.details.targetDir, target);
  assert.match(readFileSync(join(target, room), "utf8"), /下一班/);
  assert.match(readFileSync(join(second.details.targetDir, room), "utf8"), /第一班/);

  form(parent, "MissingRoom");
  const failure = await run("install_mod", cwd, parent, parent);
  assert.equal(failure.details.ok, false);
  assert.match(output(failure), /^NEXT:.*validate_mod/m);
  assert.equal(readdirSync(join(parent, ".delivery")).length, 2);
});

test("installation requires the exact workspace session binding and refuses path traversal", async (t) => {
  const { cwd, parent } = fixture(t);
  const external = join(cwd, "unbound");
  mkdirSync(external);
  await assert.rejects(() => run("install_mod", cwd, parent), /MOD_DIRECTORY_REQUIRED:/);
  await assert.rejects(() => run("install_mod", cwd, external, external), /INVALID_MOD_DIR:/);
  await assert.rejects(() => run("install_mod", cwd, parent, resolve(cwd, "other")), /MOD_WRITE_DENIED:/);
  await assert.rejects(
    () => run("install_mod", cwd, "your_mods/night_train/../../unbound", parent),
    /INVALID_MOD_DIR:/,
  );
  await assert.rejects(() => run("install_mod", cwd, "", parent), /INVALID_MOD_DIR:/);
  assert.equal(existsSync(join(parent, ".delivery")), false);
  assert.deepEqual(readdirSync(external), []);
});

test("concurrent deliveries publish separate complete projects", async (t) => {
  const { cwd, parent } = fixture(t);
  const results = await Promise.all([run("install_mod", cwd, parent, parent), run("install_mod", cwd, parent, parent)]);
  assert.notEqual(results[0].details.targetDir, results[1].details.targetDir);
  for (const result of results) {
    assert.equal(result.details.ok, true, output(result));
    assert.deepEqual(readFileSync(join(result.details.targetDir, room)), readFileSync(join(parent, room)));
  }
  assert.equal(readdirSync(join(parent, ".delivery")).length, 2);
});

test("installation refuses a linked source, project asset, or delivery directory", async (t) => {
  const { cwd, parent } = fixture(t);
  const outside = join(cwd, "outside");
  mkdirSync(outside);
  write(outside, "sentinel.txt", "outside project");
  const alias = join(cwd, "your_mods", "alias");
  const assetLink = join(parent, project, "Assets", "linked");
  const deliveryLink = join(parent, ".delivery");
  const dirLink = process.platform === "win32" ? "junction" : "dir";
  symlinkSync(parent, alias, dirLink);
  await assert.rejects(() => run("install_mod", cwd, alias, alias), /INVALID_MOD_DIR:/);
  symlinkSync(outside, assetLink, dirLink);
  const result = await run("install_mod", cwd, parent, parent);
  assert.equal(result.details.ok, false);
  assert.match(output(result), /link/i);
  rmSync(assetLink);
  assert.equal(existsSync(join(parent, ".delivery")), false);
  symlinkSync(outside, deliveryLink, dirLink);
  await assert.rejects(() => run("install_mod", cwd, parent, parent), /INVALID_DELIVERY_DIR:/);
  assert.deepEqual(readdirSync(outside), ["sentinel.txt"]);
});

test("a linked your_mods parent cannot redirect delivery to a different tree", async (t) => {
  const { cwd, parent } = fixture(t);
  const current = dirname(parent);
  const moved = join(cwd, "other_tree");
  renameSync(current, moved);
  symlinkSync(moved, current, process.platform === "win32" ? "junction" : "dir");
  await assert.rejects(() => run("install_mod", cwd, parent, parent), /INVALID_MOD_DIR:/);
  assert.equal(existsSync(join(moved, "night_train", ".delivery")), false);
});

const streamingAssets = process.env.DEPERSONALIZATION_STREAMING_ASSETS;
test(
  "bundled editor projects pass read-only validation, including non-strict room data",
  {
    skip: !streamingAssets && "set DEPERSONALIZATION_STREAMING_ASSETS to a verified installation",
  },
  async () => {
    const cwd = fileURLToPath(new URL("..", import.meta.url));
    for (const path of ["ExtraUGCProject/3149119351", "ExtraUGCProject/3098816861", "DLCUGCProject/MDJX"]) {
      const parent = join(streamingAssets, path);
      const result = await run("validate_mod", cwd, parent);
      assert.equal(result.details.ok, true, `${path}\n${output(result)}`);
    }
    const realRoom = join(
      streamingAssets,
      "ExtraUGCProject",
      "3149119351",
      config,
      "GameModules",
      "GUIJIANMIZONG",
      "Room",
      "CHUANSUOJICANGNEI.txt",
    );
    assert.throws(() => JSON.parse(readFileSync(realRoom, "utf8")), SyntaxError);
  },
);

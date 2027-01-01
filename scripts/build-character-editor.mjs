// Build every sheet editor. EditorHost restricts static resources to the manifest
// directory. Only edit shared scripts in editors/shared, never the copies.
import {
  compareSceneDepth,
  independentGuide,
  findSceneTransform,
  sceneRef,
  backupLight,
  positionInRoot,
  positionInParent,
  designBranches,
} from "../tools/room-layout.ts";
import {
  sceneObjects,
  sceneAnimationParts,
  setLightActive,
  scenePictureTarget,
  replaceScenePicture,
  moveSceneGuide,
  sceneOverlays,
  sceneRelations,
  moveSceneObject,
  moveMapLayer,
  sceneGroupRoot,
  reparentSceneObject,
  newSceneRef,
} from "../tools/scene-objects.mjs";
import { transferPlaceOperation, addAreaBranch } from "../tools/transfer-places.mjs";
import { transferBranches, transferNodes, transferCaption, transferStacks, sceneViewport, areaPoint, areaBackground, mapPinLayout } from "../tools/transfer-map-layout.mjs";
import { localRoomSprite, placement } from "../tools/room-preview.ts";
import { readFileSync, writeFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import assert from "node:assert/strict";
import { profileSheets, profileBook } from "../.pi/lib/profile-sheets.ts";
import { projectSheets } from "../.pi/lib/project-fields.ts";
import { candidateIndex } from "../.pi/lib/candidate-index.ts";
import { sceneMaterials } from "../.pi/lib/scene-materials.ts";
import { exploreNames, sheetCandidates, storyCandidates } from "../.pi/lib/sheet-candidates.mjs";
import { characterSnapshot } from "../.pi/lib/character-candidates.mjs";
import { itemSnapshot } from "../.pi/lib/item-candidates.mjs";
import {
  gameTypeName,
  isGameType,
  newGameType,
} from "../.pi/lib/editor-types.ts";
import { legacyResourceLists, resourceRows } from "../.pi/lib/editor-assets.ts";
import { object, roomSections } from "../.pi/lib/room-design.ts";
import { defaultHead, pointGroup } from "../.pi/lib/role-model.ts";
import { isSpineModel, startingClip } from "../.pi/lib/movement-defaults.ts";
import { copyNearest } from "../.pi/lib/mod-asset-fit.ts";
import { itemEffectiveId } from "../.pi/lib/item-id.ts";
import { skillSelectable } from "../.pi/lib/candidate-index.ts";
import { staticArt } from "../.pi/lib/static-art.ts";
const artRoutes = Object.fromEntries(
  Object.entries(staticArt).filter(([,r]) => !("scene" in r.reference)).map(([type, r]) => [type, r.skill]),
);
const pictureSizes = Object.fromEntries(
  Object.entries(staticArt).map(([type, r]) => [type, r.size]),
);
const lib = (name) =>
  readFileSync(
    new URL("../.pi/lib/" + name, import.meta.url),
    "utf8",
  ).replaceAll("\r\n", "\n");
const studioTypes = {
  buff: {
    sound: { page: "Registry", label: "音效", resource: 2 },
    roleFx: { page: "Registry", label: "人物特效", resource: 10001 },
    closeup: { page: "Registry", label: "特写", resource: 1003 },
  },
  room: {
    model: { page: "RoleModel", label: "人物外观" },
  },
  role_model: {
    footstep: { page: "Registry", label: "脚步声", resource: 2 },
    roleFx: { page: "Registry", label: "人物特效", resource: 10001 },
  },
};
const battleEditors = ["battle_skill", "monster_battle_skill", "magic"];
const withBattleEvents = [...battleEditors, "item", "buff"];
const growthEditors = ["trait", "explore_skill", "career"];
for (const id of growthEditors)
  studioTypes[id] = id === "career"
    ? { trait: { page: "Trait", label: "特质" } }
    : { person: { page: "Charator", label: "人物" } };
studioTypes.explore_skill = { ...studioTypes.explore_skill, sound: studioTypes.buff.sound, roleFx: studioTypes.buff.roleFx };
for (const id of battleEditors)
  studioTypes[id] = { ...studioTypes.buff, ...studioTypes.room, trait: { page: "Trait", label: "特质" },
    portrait: { page: "Registry", resource: 1001, label: "头像" } };
studioTypes.room.extraAnim = { page: "ExtraAnim", label: "贴图动画" };
const eventEditors = ["room", "module", "role_model", "relation_skill", ...withBattleEvents, ...growthEditors];
// Include only the native parameters and enums used by this editor.
function eventCatalogFor(id, read) {
  const catalog = JSON.parse(read("event-catalog.json"));
  if (!growthEditors.includes(id) && !withBattleEvents.includes(id)) return catalog;
  const buff = JSON.parse(read("buff-catalog.json"));
  const output = id === "career" ? { types: [], structs: {}, enums: {} } : catalog;
  output.enums.ERoleTag = Object.entries(profileBook("buff").enums.buffRoleTag).map(([i, name]) => [+i, name]);
  if (withBattleEvents.includes(id)) {
    const parts = [];
    for (const prefix of id === "item" ? ["item", "battle"] : ["battle"]) {
      const pair = ["checks", "effects"].map(name => JSON.parse(read(prefix + "-" + name + ".json")));
      const nested = prefix === "battle" && !battleEditors.includes(id);
      output[nested ? "battleTypes" : "nativeTypes"] = pair.flatMap(part => part.types);
      parts.push(...pair);
    }
    const fields = Object.assign({}, ...parts.map(part => part.structs));
    const pending = new Set(["BattleSkillEvent.BattleRoleFilter", ...Object.keys(fields)]);
    for (const name of pending) {
      const params = fields[name] ?? buff.structs[name];
      output.structs[name] = params;
      for (const { t } of params) {
        if (buff.structs[t]) pending.add(t);
        if (buff.enums[t]) output.enums[t] = buff.enums[t];
      }
    }
    Object.assign(output.enums, ...parts.map(part => part.enums));
    return output;
  }
  if (id === "career") {
    // Career has no story actions. Only include the parameter types its cards use.
    const params = new Set(["MOD.ChangeAttrData", "MOD.Buff_BattleRecordCheck", "MOD.Buff_DamageCheck"]);
    for (const key of params) {
      const fields = output.structs[key] = catalog.structs[key] || buff.structs[key];
      for (const {t} of fields) {
        if (catalog.structs[t] || buff.structs[t]) params.add(t);
        if (catalog.enums[t] || buff.enums[t]) output.enums[t] = catalog.enums[t] || buff.enums[t];
      }
    }
    for (const key of ["EDiceResult", "MOD.EDiceType", "MOD.EAddChangeMode", "ESanState", "MOD.EBuffEffectType"])
      output.enums[key] = catalog.enums[key] || buff.enums[key];
  } else {
    output.structs["MOD.ImmunBuffData"] = buff.structs["MOD.ImmunBuffData"];
    for (const key of ["ESanState", "MOD.ETraitType", "ERoleType", "EItemAttr", "MOD.EBuffType", "MOD.EBuffEffectType"])
      output.enums[key] = buff.enums[key];
    output.enums.EBuffTriggerType = Object.entries(profileBook("buff").enums.trigger).map(([i,n]) => [+i,n]);
  }
  for (const [name, fields] of Object.entries(buff.structs)) {
    if (name !== "MOD.Buff_FilterCheck" && !/^BattleSkillEvent\.Battle(RoleFallback|Role|Item|Trait)Filter/.test(name))
      continue;
    output.structs[name] = fields;
    for (const field of fields) {
      const choices = buff.enums[field.t] || catalog.enums[field.t];
      if (choices) output.enums[field.t] = choices;
      if (name === "MOD.Buff_FilterCheck" && field.k === "SelfItemFilter")
        field.h = "从这个角色拥有的物品里选出符合条件的物品。";
      if (name === "MOD.Buff_FilterCheck" && field.k === "SelfTraitFilter")
        field.h = "从这个角色拥有的特质里选出符合条件的特质。";
    }
  }
  return output;
}
for (const [id, snapshot] of [
  ["character", characterSnapshot],
  ["item", itemSnapshot],
  ...Object.keys({ ...profileSheets, ...projectSheets }).map((id) => [
    id,
    () => {
      const { base, MDJX } = candidateIndex();
      const { types } = profileBook(id);
      Object.assign(types, studioTypes[id]);
      function candidates(index) {
        const result = sheetCandidates(types, index);
        if (id !== "career" && eventEditors.includes(id)) result.eventNames = storyCandidates(types, index);
        if (id === "room")
          result.values.sceneBattle = index.modules.ZHANDOUCHANGJING.rooms.map(
            (r) => [r.key, r.name],
          );
        if (id === "room") {
          if (index === base) {
            const { tags, paths } = sceneMaterials();
            result.materials = { tags, paths };
          }
          result.actions = Object.fromEntries(index.records("RoleModel").map(r => [r.key, r.actions ?? []]));
          for (const table of ["Charator", "PartnerData"])
            result[table] = Object.fromEntries(index.records(table)
              .filter(r => r.model).map(r => [r.key, r.model.name || r.model.prefab]));
        }
        return result;
      }
      return {
        id,
        build: base.build,
        explore: exploreNames(base),
        base: candidates(base),
        MDJX: candidates(MDJX),
      };
    },
  ]),
]) {
  const dir = new URL("../editors/" + id + "/", import.meta.url);
  const project = projectSheets[id];
  const profile = profileSheets[id] ?? project;
  const manifest = JSON.parse(
    readFileSync(new URL(".editor.tool.json", dir), "utf8"),
  );
  const parts = [
    "es3.ts",
    ...(["room", "module"].includes(id) ? ["es3-objects.ts"] : []),
    "character-battle-fields.ts",
    ...(eventEditors.includes(id) ? ["story-event-text.ts", "buff-event-text.ts"] : []),
    ...(id === "module" ? ["task-uses.ts"] : []),
    "sheet-document.ts",
    "sheet-fields.ts",
    ...(profile
      ? [
          ...(id === "partner" ? ["character-fields.ts"] : []),
          "check-select.ts",
          "combat-effects.ts",
          "combat-fields.ts",
          "profile-sheets.ts",
          ...(project
            ? [
                "extra-fields.ts",
                "project-fields.ts",
                "room-text-fields.ts",
                "project-sheets.ts",
              ]
            : []),
        ]
      : [id + "-document.ts", id + "-fields.ts"]),
    ...(eventEditors.includes(id) ? ["role-actions.mjs"] : []),
    ...(id === "room" ? ["role-model.ts", "scene-material-labels.ts"] : []),
    "sheet-image.ts",
    "mod-index.ts",
  ].map((name) => {
    const src = lib(name);
    return (name.endsWith(".ts") ? stripTypeScriptTypes(src) : src)
      .replace(/^import \{[^}]+\} from "\.\/[^"]+";$/gm, "")
      .replace(/^export /gm, "")
      .replace(/[ \t]+$/gm, "");
  });
  if (id === "room")
    parts.push(
      ...[
        compareSceneDepth,
        independentGuide,
        findSceneTransform,
        sceneRef,
        backupLight,
        positionInRoot,
        positionInParent,
        designBranches,
        sceneObjects,
        transferBranches,
        transferNodes,
        transferCaption,
        transferStacks,
        areaPoint,
        areaBackground,
        mapPinLayout,
        sceneViewport,
        newSceneRef,
        addAreaBranch,
        transferPlaceOperation,
        sceneAnimationParts,
        placement,
        localRoomSprite,
        setLightActive,
        scenePictureTarget,
        replaceScenePicture,
        moveSceneGuide,
        sceneOverlays,
        sceneRelations,
        moveSceneObject,
        moveMapLayer,
        sceneGroupRoot,
        reparentSceneObject,
      ].map(String),
    );
  const data = snapshot();
  if (["room", "module"].includes(id)) parts.push("const roomSections = " + JSON.stringify(roomSections) + ";");
  parts.push(
    ...(profile || id === "item" ? [String(newGameType)] : []),
    String(gameTypeName),
    String(isGameType),
    "const legacyResourceLists = " + JSON.stringify(legacyResourceLists) + ";",
    String(object),
    ...(id === "room" ? [] : [String(defaultHead)]),
    ...(id !== "room" && eventEditors.includes(id) ? [String(pointGroup)] : []),
    ...(id === "role_model" ? [String(isSpineModel), String(startingClip)] : []),
    ...(["role_model", "extra_anim"].includes(id) ? [String(copyNearest)] : []),
    String(resourceRows),
    String(itemEffectiveId),
    String(skillSelectable),
  );
  const shared = [
    "index.html",
    "art.js",
    "controls.js",
    "host.js",
    "references.js",
    "studio.css",
    "character.css",
    "host.css",
    "uuid-md5.js",
  ];
  for (const [file, js] of [
    ["rules.js", parts.join("\n")],
    [
      "catalog.js",
      "const " +
        (profile ? "profile" : id) +
        "Candidates = " +
        JSON.stringify(data) +
        ";",
    ],
    ...(profile
      ? [
          [
            "definition.js",
            (id === "buff" ? readFileSync(new URL("../shared/buff-events.js", dir), "utf8") + "\n" : "") +
            readFileSync(
              new URL(
                project
                  ? "../shared/project-definition.js"
                  : "../shared/profile-definition.js",
                dir,
              ),
              "utf8",
            ) + (studioTypes[id] ? "\nObject.assign(sheetBook.types, " + JSON.stringify(studioTypes[id]) + ");\n" : ""),
          ],
          [
            "panel.js",
            project
              ? readFileSync(new URL("../shared/project-panel.js", dir), "utf8")
              : id === "partner"
                ? readFileSync(new URL("../character/panel.js", dir), "utf8")
                : id === "buff"
                  ? "const sheetPanel=createBuffPanel(createSheetPanel(sheetBook,sheetSnapshot,profileOptions({custom:buffInlineFields})));"
                : battleEditors.includes(id)
                  ? "const sheetPanel=createSheetPanel(sheetBook,sheetSnapshot,profileOptions({custom:battleEventField,hidden:battleFieldHidden}));"
                : growthEditors.includes(id)
                  ? "const sheetPanel=createSheetPanel(sheetBook,sheetSnapshot,profileOptions({custom:growthEventField}));"
                : "const sheetPanel=createSheetPanel(sheetBook,sheetSnapshot,profileOptions());",
          ],
        ]
      : []),
    ...(id === "item" ? [["panel.js", readFileSync(new URL("../shared/item-panel.js", dir), "utf8")]] : []),
    ...shared.map((file) => [
      file,
      readFileSync(new URL("../shared/" + file, dir), "utf8")
        .replaceAll("{{title}}", manifest.name)
        .replace(
          "/* picture sizes */",
          () =>
            "const pictureSizes = " +
            JSON.stringify(pictureSizes) +
            ", artRoutes = " +
            JSON.stringify(artRoutes) +
            ";",
        ),
    ]),
  ]) {
    const path = new URL(file, dir);
    const scenePart =
      id === "room" && ["panel.js", "host.css"].includes(file)
        ? "\n" +
          (file === "panel.js"
            ? readFileSync(new URL("../../tools/scene-lighting.mjs", dir), "utf8").replace(/^export \{.*\};$/m, "") +
              readFileSync(new URL("../shared/scene-lighting.js", dir), "utf8") + "\n" +
              readFileSync(new URL("../shared/scene-npc.js", dir), "utf8") + "\n" +
              readFileSync(new URL("../shared/scene-animation.js", dir), "utf8") + "\n" +
              readFileSync(
                new URL("../shared/scene-inspector.js", dir),
                "utf8",
              ) + "\n"
            : "") +
          readFileSync(
            new URL("../shared/scene." + file.split(".").at(-1), dir),
            "utf8",
          ) + "\n" + ["scene-library", "mesh-map", "visual-room", "special-room", "transfer-map",
            ...(file === "panel.js" ? ["area-map", "area-links", "area-compare"] : [])]
            .map(name => readFileSync(new URL("../shared/" + name + "." + file.split(".").at(-1), dir), "utf8"))
            .join("\n")
        : "";
    const framePart = ["role_model", "extra_anim", "room"].includes(id) && file === "panel.js"
      ? "\n" + readFileSync(new URL("../shared/clip-frames.js", dir), "utf8") : "";
    const animationPart =
      ["role_model", "extra_anim"].includes(id) &&
      ["panel.js", "host.css"].includes(file)
        ? "\n" + [
            "frame-adjust",
            ...(id === "extra_anim" && file === "panel.js" ? ["extra-uses"] : []),
            id === "role_model" ? "role-studio" : "extra-studio",
            "animation",
          ].map(name => readFileSync(new URL("../shared/" + name + "." + file.split(".").at(-1), dir), "utf8")).join("\n")
        : "";
    const projectionPart =
      id === "mythical_item" && file === "art.js"
        ? "\n" + readFileSync(new URL("../shared/myth-projection.js", dir), "utf8")
        : "";
    let eventPart = "";
    if (file === "host.css" && ["module", "room", "item", ...growthEditors].includes(id))
      eventPart = "\n" + readFileSync(new URL("../shared/story.css", dir), "utf8");
    if (file === "host.css" && id === "module")
      eventPart += "\n" + readFileSync(new URL("../shared/module-tasks.css", dir), "utf8");
    if (file === "panel.js" && eventEditors.includes(id)) {
      const sharedSource = name => readFileSync(new URL("../shared/" + name, dir), "utf8").replaceAll("\r\n", "\n")
        .replace(/^if \(typeof module !== "undefined"\) module\.exports = .*;\n?/m, "");
      eventPart = [
        "",
        "const eventCatalog = " + JSON.stringify(eventCatalogFor(id, sharedSource)) + ";",
        ...(growthEditors.includes(id)
          ? [sharedSource("growth-types.js"), sharedSource("native-events.js"), sharedSource("buff-params.js"), sharedSource("buff-shows.js")]
          : []),
        ...(withBattleEvents.includes(id) ? [
          sharedSource("native-events.js"),
          "const battleTypes = new Map((eventCatalog.battleTypes || eventCatalog.nativeTypes).map(t=>[t.id,t]));",
          sharedSource("battle-check-params.js"),
          sharedSource("battle-params.js"),
          sharedSource("buff-params.js"),
          sharedSource("buff-shows.js"),
        ] : []),
        ...(id === "item"
          ? [
              "const itemTypes = new Map(eventCatalog.nativeTypes.map(t=>[t.id,t]));",
              sharedSource("item-params.js"),
            ]
          : []),
        ...(id === "buff"
          ? [
              "const buffCatalog = " + JSON.stringify(JSON.parse(sharedSource("buff-catalog.json"))) + ";",
              "const buffTypes = new Map(buffCatalog.types.map(t=>[t.id,t]));",
              "Object.assign(eventCatalog.structs, buffCatalog.structs);",
              "Object.assign(eventCatalog.enums, buffCatalog.enums);",
              'for (const [key,src] of [["MOD.BaseBuffOption+EBuffOptionTargetType","buffActionTargetType"],["EBuffTriggerType","trigger"],["ERoleTag","buffRoleTag"]]) eventCatalog.enums[key]=Object.entries(sheetBook.enums[src]).map(([i,n])=>[+i,n]);',
            ]
          : []),
        "const eventStyle = " + JSON.stringify(sharedSource("events.css")) + ";",
        sharedSource("event-model.js"),
        sharedSource("event-fields.js"),
        sharedSource("events.js"),
        ...(["module", "room"].includes(id) ? [
          sharedSource("story-graph.js"),
          sharedSource("story-layout.js"),
          "const storyMarkup = " + JSON.stringify("<style>" + sharedSource("story-flow.css") + "</style>" + sharedSource("story-flow.html")) + ";",
          "const storyCardStyle = " + JSON.stringify(sharedSource("story-card.css")) + ";",
          sharedSource("story-flow.js"),
        ] : []),
        ...(withBattleEvents.includes(id) ? [sharedSource("battle-events.js")] : []),
        ...(battleEditors.includes(id) ? ["mountBattlePanel();"] :
          growthEditors.includes(id) ? [sharedSource("growth-events.js")] :
          id === "relation_skill" ? [sharedSource("relation-events.js")] : []),
        ...(id === "item" ? [sharedSource("item-events.js")] : []),
        ...(id === "room" ? [sharedSource("room-story.js")] : []),
        ...(id === "role_model" ? [sharedSource("story-events.js")] : []),
        ...(id === "module" ? [
          sharedSource("module-events.js"),
          sharedSource("module-tasks.js"),
          sharedSource("module-story.js"),
        ] : []),
      ].join("\n");
    }
    const template = file === "index.html" && ["module", "room"].includes(id)
      ? js.replace('<button id="refresh">', '<button id="story-flow">剧情流程</button>\n      <button id="refresh">')
      : js;
    const text =
      (file.endsWith(".js")
        ? "// Generated by scripts/build-character-editor.mjs\n"
        : "") +
      (template + framePart + scenePart + animationPart + projectionPart + eventPart).trim().replaceAll("\r\n", "\n") +
      "\n";
    if (process.argv.includes("--check"))
      assert.ok(
        readFileSync(path, "utf8").replaceAll("\r\n", "\n") === text,
        id + "/" + file + " needs refreshing",
      );
    else writeFileSync(path, text);
  }
}

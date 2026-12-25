import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test from "node:test";
import { staticArt, artPrompt } from "../.pi/lib/static-art.ts";

// Hash the exact source strings before numbering is assigned (a87701f).
const original = {
  "item": "d1cb1b218d826cfa5c3d2c7fac0efb6345ee37c53db0f4e4adde3794ef7b0787",
  "buff": "10694440a9857f08886cab5752154dc1d919f507bd89eb65f8643edcad57d187",
  "battle": "1695ef32c382dedb21211b40578dd1632f8759987a101fdba750f8fca40d6a65",
  "action-icon": "d116bb2d20aa5db85e8154ed35de3fe88166131c3f5278c44619cb405ed882f2",
  "explore-skill": "1f31bdda8caf377b3c1a65a53911cb355f0f28038c76113f3f7cc350837289dd",
  "myth-entry": "da40473362a05028e687a92810e686dcddc1c5ae6b7883fbeaf148ea6f5dfd7e",
  "myth-projection": "1f1570cf6b289c7bbc58458d683dd7d13ce4e32ce53b4444c65dfc513a1db102",
  "magic": "6dec31e7fc1ccf93bfdc1e87d1ebc8d812e86c3c8778fe207a10a110d81d7f5c",
  "npc-icon": "b5150a7455639229a35cee38b0290f2aaceb2f720cb6cd5a45e6bdc7bb6b81a4",
  "npc": "00259f1688ebd3ae2227c12b04c012efe32e180021a7e3e1a68b54852522361c",
  "cover": "bbe9594ccf48e7ec5a19570168846ed2767b61efb4ef5107cfa72d60ea383d2f",
  "shop": "b5d97e9fc8a574ff6cf4a903ec45213acde368d4992a510ba9f9df86a67a3279",
  "story-bg": "a18cd2ee023246a2cf2485df564d1da35feb733deecf50d6132a49fb1059483c",
  "interlude-cover": "638b90f062d8f57b540256a85ecaa2eca310a218760bc5add76c3eab6239a4e5",
  "close-up": "ce38e749f784b8ab4f9a7acd67fb597777858e9554a3cccadfaf29284e9ea96b",
  "map": "a321380404227ea38afb5c485b0c1e9ab098c9285c38aa30695cee95e8bebab5",
  "location-icon": "99e690d9dd19914d99ec2a2c25b4826b047cc0518a1a050259cac700ff8f9e3e",
  "room-object": "7b0b2042246e9d8b9221031288ab5da143ee4bf1578697013248e02f80f8648f",
  "relation-skill": "f23d7c2f027208e6005b18ae5160d1ae43e2963aec82d6136421f1bc2939bc17",
  "option-tip": "cfaeabbaa50966717db380ab33d19694e685955dad08de3edd62fc9cc3c4493e",
  "achievement": "cc110ca410a7eacf3a888b5d12750b77eeb1360ad1fbddbf2e3772ccf9d7360b"
};
test("every original fixed, player and style-only block is byte identical", () => {
  for (const [type, hash] of Object.entries(original)) {
    const {fixed, player, styleOnly} = staticArt[type];
    assert.equal(createHash("sha256").update(JSON.stringify([fixed, player, styleOnly])).digest("hex"), hash, type);
  }
});

test("22 static types use internal styles and only maps and objects need a size", () => {
  assert.equal(Object.keys(staticArt).length,22);
  for(const [type,recipe] of Object.entries(staticArt)){
    assert.ok(recipe.reference,type);
    assert.equal(!recipe.size,["map","room-object"].includes(type),type);
    if(type.startsWith("interlude-"))assert.deepEqual(recipe.size,{width:197,height:168});
  }
  assert.equal(staticArt["interlude-bg"].fixed,staticArt["story-bg"].fixed);
});

test("only the fixed parts swap image numbers when a player image is present", () => {
  const swap=s=>s.replace(/图(一|二| 1| 2)/g,(_,n)=>"图"+({"一":"二","二":"一"," 1":" 2"," 2":" 1"})[n]);
  const words="Image 1 的蓝色与图一、图 1";
  for(const [type,r] of Object.entries(staticArt)){
    assert.equal(artPrompt(type,words,false), [words,r.styleOnly,r.fixed].filter(Boolean).join("\n\n"), type);
    assert.equal(artPrompt(type,words,true), [words,swap(r.player),swap(r.fixed)].join("\n\n"),type);
  }
});

async function registeredTool(name) {
  const {createRequire} = await import("node:module");
  const {resolve} = await import("node:path");
  const root = resolve(import.meta.dirname, "..");
  const req = createRequire(resolve(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
  const jiti=req("jiti").createJiti(import.meta.url,{fsCache:false,alias:{typebox:req.resolve("typebox")}});
  const extension = await jiti.import(resolve(root, ".pi/extensions", name + ".ts"));
  let registered;
  extension.default({registerTool(tool) { registered = tool; }});
  return registered;
}

test("asset management distinguishes direct image fields from a RoleModel portrait", async () => {
  const tool = await registeredTool("manage-mod-assets");
  const actions = tool.parameters.anyOf.map(branch => branch.properties);
  const register = actions.find(fields => fields.action.const === "register");
  const preview = actions.find(fields => fields.action.const === "preview");
  assert.match(register.npcPortrait.description, /RoleModel.*Omit for CharacterIconReference/);
  assert.match(register.action.description, /update the target reference separately/);
  assert.match(preview.assetType.description, /Omit for generated previews/);
  assert.doesNotMatch(tool.promptGuidelines.join(" "), /npcPortrait|register or replace directly/);
});

test("registered tool separates fixed artwork, explicit-size artwork and legacy inputs", async()=>{
  const tool = await registeredTool("generate-2d-asset");
  const schema = tool.parameters;
  assert.match(tool.description, /appends the game style image automatically/);
  assert.match(schema.anyOf.find(b => b.properties.modelName).properties.prompt.description, /idleFrame/);
  for (const branch of schema.anyOf) {
    for (const [key, field] of Object.entries(branch.properties)) {
      assert.equal(field.description.startsWith("Optional. "), !branch.required.includes(key), key);
    }
  }
  for(const [type,recipe] of Object.entries(staticArt)){
    const matching=schema.anyOf.filter(s=>s.properties.type.anyOf.some(x=>x.const===type));
    assert.equal(matching.length,1,type);
    const [branch]=matching;
    assert.match(branch.properties.prompt.description, /fixed style instructions.*Required without playerReference/);
    assert.equal(branch.properties.type.description.includes("preset canvas size"), !!recipe.size);
    const keys=["type","modDir","prompt","playerReference"];
    if(!recipe.size)keys.push("size");
    assert.deepEqual(Object.keys(branch.properties).sort(),keys.sort());
    assert.ok(branch.required.includes("type"));
    assert.equal(branch.required.includes("size"),!recipe.size);
    assert.equal(branch.additionalProperties,false);
    assert.match(branch.properties.playerReference.description,/Image 1.*Image 0/);
  }
});

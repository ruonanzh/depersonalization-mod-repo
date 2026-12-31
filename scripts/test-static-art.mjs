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
  "myth-entry": "0319322da2b80b7fb96235c20415011ed4dee4e3aaf867377e2db29252927885",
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

test("23 static types use internal styles; maps, objects and scenes need a size", () => {
  assert.equal(Object.keys(staticArt).length,23);
  assert.ok(!Object.hasOwn(staticArt, "myth-projection"));
  assert.doesNotMatch(staticArt["myth-entry"].fixed, /竖幅|纵向/);
  for(const [type,recipe] of Object.entries(staticArt)){
    assert.ok(recipe.reference,type);
    assert.equal(!recipe.size,["map","room-object","room-interior","room-exterior"].includes(type),type);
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

async function registeredTool(name, alias = {}) {
  const {createRequire} = await import("node:module");
  const {resolve} = await import("node:path");
  const root = resolve(import.meta.dirname, "..");
  const req = createRequire(resolve(process.env.PI_DESKTOP_DIR ?? resolve(root, "../pi-desktop"), "package.json"));
  const jiti=req("jiti").createJiti(import.meta.url,{fsCache:false,moduleCache:false,alias:{typebox:req.resolve("typebox"), ...alias}});
  const extension = await jiti.import(resolve(root, ".pi/extensions", name + ".ts"));
  let registered;
  extension.default({on() {}, getSettings: () => ({}), registerTool(tool) { registered = tool; }});
  return registered;
}

test("asset management distinguishes direct image fields from a RoleModel portrait", async () => {
  const tool = await registeredTool("manage-mod-assets");
  const actions = tool.parameters.anyOf.map(branch => branch.properties);
  const register = actions.find(fields => fields.action.const === "register");
  const preview = actions.find(fields => fields.action.const === "preview");
  const reference = actions.find(fields => fields.action.const === "preview" && fields.key);
  assert.ok(reference?.type && !reference.sourcePath);
  assert.match(register.npcPortrait.description, /RoleModel.*Omit for CharacterIconReference/);
  assert.match(register.action.description, /update the target reference separately/);
  assert.match(preview.assetType.description, /Omit for generated previews/);
  assert.match(tool.promptGuidelines.join(" "), /finished image.*without asking again.*approval.*generated or edited/i);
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

async function artworkFixture(t) {
  const fs = await import("node:fs/promises");
  const {join} = await import("node:path");
  const {tmpdir} = await import("node:os");
  const cwd = await fs.mkdtemp(join(tmpdir(), "dp-art-tool-"));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const modDir = "your_mods/Art";
  await fs.mkdir(join(cwd, modDir), {recursive:true});
  await fs.copyFile(new URL("../mod-repo.json", import.meta.url), join(cwd, "mod-repo.json"));
  const entries = [{type:"custom",customType:"mod",data:{modPath:modDir}}];
  const ctx = {cwd,sessionManager:{getEntries:()=>entries,getSessionId:()=>cwd}};
  return {cwd,modDir,ctx,entries,fs,join};
}

test("scene split confirms before sending the raw PNG, uses returned coordinates and only registers complete layers", async t => {
  const {cwd,modDir,ctx,entries,fs,join} = await artworkFixture(t);
  const stub = join(cwd, "credentials.cjs");
  await fs.writeFile(stub, 'exports.readStoredCredential = () => ({type:"api_key",key:"test"});');
  const tool = await registeredTool("split-room-art", {"@earendil-works/pi-coding-agent":stub});
  const {createRequire}=await import("node:module");
  const req=createRequire(join(process.env.PI_DESKTOP_DIR??join(import.meta.dirname,"../../pi-desktop"),"package.json"));
  const {writeRgbaPng,readRgbaPng}=await req("jiti").createJiti(import.meta.url).import("../.pi/lib/mod-asset-image.ts");
  const png=(width,height,alpha=false)=>{
    const rgba=Buffer.alloc(width*height*4,255);
    for(let y=0;y<height;y++)for(let x=0;x<width;x++){
      let i=(y*width+x)*4;
      rgba[i]=x%256;rgba[i+1]=y%256;
      if(alpha&&(x<width/4||x>=width*3/4))rgba[i+3]=0;
    }
    return writeRgbaPng({rgba,width,height});
  };
  const sourcePath=modDir+"/.preview/scene-12345678-1234-1234-1234-123456789abc.raw.png";
  const root=join(cwd,modDir,"Project_Depersonal/Assets/Resources");
  await fs.mkdir(join(cwd,modDir,".preview"));
  await fs.mkdir(join(root,"Config"),{recursive:true});
  const raw=png(960,960);
  await fs.writeFile(join(cwd,sourcePath),raw);
  await fs.writeFile(join(cwd,sourcePath.replace(".raw","")),png(320,320));
  let allow=false, calls=0, prompts=0, partial=true;
  ctx.hasUI=true;
  ctx.ui={supportedAssetCreditsProviders:["ark"],confirmLocalizedResult:async()=>{prompts++;return allow?"confirmed":"cancelled"}};
  t.mock.method(globalThis,"fetch",async (url,options)=>{
    calls++;
    const body=JSON.parse(options.body);
    assert.equal(body.image,"data:image/png;base64,"+raw.toString("base64"));
    assert.equal(body.layer_decomposition,true);
    assert.equal(body.layer_decomposition_options.max_images,6);
    assert.equal(body.size,"auto");
    assert.match(body.prompt,/木椅/);
    const data=[{z_index:0,b64_json:png(640,640).toString("base64")}];
    if(!partial)for(let i=0;i<5;i++) data.unshift({name:"木椅"+i,z_index:1+i,bounding_box:{absolute:[20,40+i*80,180,120+i*80]},b64_json:png(320,160,true).toString("base64")});
    return Response.json({data});
  });
  const call=(path=sourcePath)=>tool.execute("id",{modDir,sourcePath:path,objects:Array.from({length:5},(_,i)=>"木椅"+i)},undefined,undefined,ctx);
  entries.push({type:"message",id:"1",message:{role:"user"}});
  assert.equal((await call(sourcePath.replace(".raw",""))).details.ok,false);
  assert.equal(prompts,0);
  const cancelled=await call();
  assert.equal(cancelled.details.cancelled,true,cancelled.content[0].text);
  await call();
  assert.equal(prompts,1);
  assert.equal(calls,0);
  entries.push({type:"message",id:"2",message:{role:"user"}});
  allow=true;
  assert.equal((await call()).details.ok,false);
  assert.deepEqual(await fs.readdir(join(root,"Config")),[]);
  const layouts=join(cwd,modDir,".scene-layouts.json");
  await assert.rejects(fs.readFile(layouts),{code:"ENOENT"});
  partial=false;
  const result=await call();
  assert.equal(result.details.ok,true,result.content[0].text);
  assert.equal(calls,2);
  const registry=await fs.readFile(join(root,"Config/InternalConfigure.txt"),"utf8");
  const folder=join(root,"Texture/ModAssets/1021");
  const files=await fs.readdir(folder);
  assert.equal(files.length,6);
  const [layout]=JSON.parse(await fs.readFile(layouts,"utf8"));
  assert.deepEqual(layout.map(({key})=>key),result.details.assets.map(a=>a.key));
  assert.deepEqual(layout.map(a=>[a.x,a.y]),[[0,0],[30,20],[30,60],[30,100],[30,140],[30,180]]);
  const sizes=[],colors=new Set();
  for(const name of files){
    assert.ok(registry.includes(name.slice(0,-4)));
    const {width,height,rgba}=readRgbaPng(await fs.readFile(join(folder,name)));
    sizes.push([width,height]);
    for(let i=0;i<rgba.length;i+=4)if(rgba[i+3])colors.add(rgba.readUInt32BE(i));
  }
  assert.deepEqual(sizes.sort((a,b)=>a[0]-b[0]),[...Array(5).fill([40,40]),[320,320]]);
  assert.ok(colors.size<=128);
  assert.deepEqual(await fs.readdir(join(root,"Config")),["InternalConfigure.txt"]);
  assert.deepEqual(await fs.readFile(join(cwd,sourcePath)),raw);
});

test("declining image credits suppresses retries until the next user message", async t => {
  const {cwd,modDir,ctx,entries,fs,join} = await artworkFixture(t);
  const stub = join(cwd, "credentials.cjs");
  await fs.writeFile(stub, 'exports.readStoredCredential = () => ({type:"api_key",key:"test"});');
  const tool = await registeredTool("generate-2d-asset", {"@earendil-works/pi-coding-agent":stub});
  let dialogs = 0;
  ctx.hasUI = true;
  ctx.ui = {supportedAssetCreditsProviders:["ark"], confirmLocalizedResult: async () => {
    dialogs++;
    return dialogs === 1 ? "cancelled" : "unconfirmed";
  }};
  const call = () => tool.execute("id", {modDir,prompt:"lamp"}, undefined, undefined, ctx);
  entries.push({type:"message",id:"a",message:{role:"user"}});
  const declined = await call();
  assert.match(declined.content[0].text, /ARK_GENERATION_DECLINED.*\nNEXT: Stop/);
  entries.push({type:"message",id:"b",message:{role:"toolResult"}});
  assert.match((await call()).content[0].text, /ARK_GENERATION_DECLINED/);
  assert.equal(dialogs,1);
  entries.push({type:"message",id:"c",message:{role:"user"}});
  assert.match((await call()).content[0].text, /ARK_GENERATION_NOT_CONFIRMED/);
  assert.equal(dialogs,2);
  assert.deepEqual(await fs.readdir(join(cwd,modDir)),[]);
});

test("Mod Page previews a registered image and a candidate side by side without game files", async t => {
  const {cwd,modDir,ctx,fs,join} = await artworkFixture(t);
  const tool = await registeredTool("manage-mod-assets");
  const base = join(cwd,modDir,"Project_Depersonal/Assets/Resources");
  await fs.mkdir(join(base,"Config"),{recursive:true});
  const png = await fs.readFile(new URL("../reference/default-cover/Texture/ModuleFrontBg/ModAgentCover.png",import.meta.url));
  await fs.writeFile(join(base,"icon.png"),png);
  const registry = JSON.stringify({ResourceReferenceConfigure:{value:{ItemIconResUnitDaras:[
    {Key:"local",Path:"Resources/icon",Ext:".png"}
  ]}}});
  const file = join(base,"Config/InternalConfigure.txt");
  await fs.writeFile(file,registry);
  const preview = async args => (await tool.execute("id",{modDir,action:"preview",...args},undefined,undefined,ctx)).details;
  const current = await preview({type:1004,key:"local"});
  assert.equal(current.ok,true,current.message);
  assert.ok(current.previewPath.startsWith(modDir+"/.preview/"));
  assert.deepEqual(await fs.readFile(join(cwd,current.previewPath)),png);
  const candidate = await preview({sourcePath:current.previewPath});
  assert.equal(candidate.previewPath,current.previewPath);
  assert.match((await preview({type:1004,key:"missing"})).message,/CURRENT_IMAGE_UNAVAILABLE/);
  assert.equal(await fs.readFile(file,"utf8"),registry);
});

test("Mod Page can resolve game and MDJX originals by the same keys as Editor", {
  skip: !process.env.DP_PREVIEW_GAME_DIR,
}, async t => {
  const {cwd,modDir,ctx,fs,join} = await artworkFixture(t);
  await fs.writeFile(join(cwd,".gamer-agent.local.json"),JSON.stringify({gameDir:process.env.DP_PREVIEW_GAME_DIR}));
  const tool = await registeredTool("manage-mod-assets");
  for (const [type,key] of [[1001,"icon_head_feilipu_diff_01"],[1004,"icon_item_xiongzhen"],[1004,"“洋菩萨”雕像"]]) {
    const {details} = await tool.execute("id",{modDir,action:"preview",type,key},undefined,undefined,ctx);
    assert.equal(details.ok,true,key);
    const bytes = await fs.readFile(join(cwd,details.previewPath));
    assert.equal(bytes.subarray(0,8).toString("hex"),"89504e470d0a1a0a");
  }
  assert.deepEqual(await fs.readdir(join(cwd,modDir)),[".preview"]);
});

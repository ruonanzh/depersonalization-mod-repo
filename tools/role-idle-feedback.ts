import { createHash } from "node:crypto";
import { isPrivateRoleModel } from "../.pi/lib/role-model.ts";
import { parseStartingPalette } from "../.pi/lib/starting-palette.ts";
import { readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const escapeHtml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const feedback = /<script\b[^>]*id="pi-page-feedback"[^>]*>([\s\S]*?)<\/script>/i;
const edits = /<script\b[^>]*id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/i;
const area =
  /(<textarea\b[^>]*name="assetPrompt\.(roleModel\.[^"]+?\.(idleFrame|idle|move|walk|run|attack|shoot|magic|throw|brawl|death))"[^>]*>)([\s\S]*?)<\/textarea>/g;
const role = (s: string) => s.match(/<main\b[^>]*data-role-id="(\d+)"/)?.[1];
const payload = (data: unknown) => JSON.stringify(data).replaceAll("<", "\\u003c");

const slot = /<span data-idle-candidate>[\s\S]*?<\/span>|<section data-approved-starting-frame\b[\s\S]*?<\/section>/;
const model = (html: string) => html.match(/<code data-role-code>([^<]+)<\/code>/)?.[1];

type Basis = { path: string; link: string; thumbnail: string; colors: number[][] };
function approvedSection(change: Basis) {
  const colors = change.colors.map(rgb => "#" + Buffer.from(rgb).toString("hex"));
  const swatches = colors.map(hex => '<i title="' + hex + '" style="display:block;aspect-ratio:1;background:' + hex + '"></i>').join("");
  return '<section data-approved-starting-frame data-first-frame-path="' + escapeHtml(change.path) +
    '" data-palette-path="' + escapeHtml(change.path.replace(/\.png$/, ".gpl")) + '">' +
    '<div class="rm-grid"><div class="rm-frame"><img alt="已确认起始帧" src="data:image/png;base64,' + change.thumbnail + '"></div>' +
    '<div><a href="' + encodeURIComponent(change.link) + '">已确认起始帧 · 查看设计页</a>' +
    '<p>已确认调色板 · ' + colors.length + ' 色</p><div style="display:grid;grid-template-columns:repeat(8,1fr);gap:3px;max-width:224px">' +
    swatches + '</div></div></div></section>';
}

export function updateIdlePage(old: string, change: Basis | { html: string }) {
  const stage = "path" in change;
  let html = stage ? old : change.html;
  if (!role(old) || role(old) !== role(html)) throw Error("NPC_FIELD_CONFLICT");
  const script = old.match(feedback),
    saved = old.match(edits);
  const attach = (block: string) => {
    html = html.includes("</body>") ? html.replace("</body>", () => block + "\n</body>") : html + block;
  };
  const data = JSON.parse(script?.[1] || '{"controls":{},"comments":[]}');
  const split = isPrivateRoleModel(model(html), "NPC_" + role(old)) &&
    Object.keys(data.controls).some(k => /^assetPrompt\.roleModel\..+\.(?:idleFrame|idle|move|walk|run|attack|shoot|magic|throw|brawl|death)$/.test(k));
  const values = new Map<string, string>();
  for (const [, , target, kind, value] of old.matchAll(area)) {
    const key = "assetPrompt." + target;
    const selected = stage
      ? kind === "idleFrame"
      : typeof data.controls[key] === "string";
    values.set(kind, selected && typeof data.controls[key] === "string" ? escapeHtml(data.controls[key]) : value);
    if (selected)
      for (const prefix of ["assetPrompt.", "frameCount.", "frameDuration."])
        delete data.controls[prefix + target];
  }
  const targets = [...html.matchAll(area)].map(match => match[3]);
  if (!values.has("idleFrame") || !values.has("idle") || !targets.includes("idleFrame") || !targets.includes("idle") ||
      values.size !== [...old.matchAll(area)].length || new Set(targets).size !== targets.length) throw Error("PAGE_TARGET_INVALID");
  html = html
    .replace(area, (_, start, target, kind) => start + (values.get(kind) ?? "") + "</textarea>")
    .replace(feedback, "");
  const previous = old.match(slot)?.[0];
  const section = stage ? approvedSection(change) : (model(old) === model(html) || split) && previous?.startsWith("<section") ? previous : undefined;
  if (section) {
    if (!slot.test(html)) throw Error("PAGE_TARGET_INVALID");
    html = html.replace(area, (_, start, target, kind, value) =>
      start.replace(/ data-first-frame-path="[^"]*"/g, "") + value + "</textarea>").replace(slot, () => section);
  }
  if (!stage && saved) {
    const fields = JSON.parse(saved[1]);
    if (fields.request && fields.request.id !== fields.result?.id) throw Error("SAVE_PENDING");
    const portrait = old.match(/<select[^>]*data-role-picker[^>]*name="([^"]+)"/)?.[1];
    if (portrait && fields.saved) delete fields.saved[portrait];
    attach(saved[0].replace(saved[1], () => payload(fields)));
  }
  if (script && (data.comments.length || Object.keys(data.controls).length))
    attach(script[0].replace(script[1], () => payload(data)));
  return html;
}

async function main([mode, file, a, b]: string[]) {
  const page = await realpath(file);
  const dir = dirname(page);
  if (basename(dir) !== ".preview" || !page.endsWith(".modpage.html")) throw Error("PAGE_PATH_INVALID");
  const old = await readFile(page, "utf8");
  let html: string;
  if (mode === "stage") {
    const path = await realpath(a),
      link = await realpath(b);
    if (
      dirname(path) !== dir ||
      dirname(link) !== dir ||
      basename(link) !==
        basename(path)
          .replace(/^asset-video-/, "idle-")
          .replace(/\.png$/, ".modpage.html")
    )
      throw Error("IDLE_INPUT_INVALID");
    if (!/^asset-video-[a-f0-9-]{36}\.png$/i.test(basename(path))) throw Error("IDLE_INPUT_INVALID");
    const candidate = relative(await realpath(process.cwd()), path).replaceAll("\\", "/");
    if (!candidate.startsWith("your_mods/")) throw Error("IDLE_INPUT_INVALID");

    const palette = path.replace(/\.png$/, ".gpl");
    const meta = path.replace(/\.png$/, ".json");
    if ((await realpath(palette)) !== palette || (await realpath(meta)) !== meta) throw Error("IDLE_INPUT_INVALID");
    const bytes = await readFile(palette);
    const metadata = JSON.parse(await readFile(meta, "utf8"));
    if (createHash("sha256").update(bytes).digest("hex") !== metadata.paletteSha256) throw Error("IDLE_INPUT_INVALID");
    const id = basename(path).slice("asset-video-".length);
    if (!["expanded", "grounded", "generated"].some(k => metadata.gameFile === "asset-" + k + "-" + id))
      throw Error("IDLE_INPUT_INVALID");
    const game = resolve(dir, metadata.gameFile);
    if (await realpath(game) !== game) throw Error("IDLE_INPUT_INVALID");
    const png = await readFile(game);
    if (createHash("sha256").update(png).digest("hex") !== metadata.gameSha256 ||
        createHash("sha256").update(await readFile(path)).digest("hex") !== metadata.sha256)
      throw Error("IDLE_INPUT_INVALID");
    const thumbnail = png.toString("base64");
    html = updateIdlePage(old, { path: candidate, link: basename(link), thumbnail, colors: parseStartingPalette(bytes) });
  } else if (mode === "refresh") {
    const records = resolve(dirname(dir), "Project_Depersonal/Assets/Resources/Config/Game/Charator");
    if (dirname(await realpath(a)) !== records) throw Error("NPC_FIELD_CONFLICT");
    const entry = decodeURIComponent(old.match(/<a href="([^"]+)">← 返回人物资料/)?.[1] || "index.modpage.html");
    const portraits = [
      ...(old.match(/<select[^>]*data-role-picker[\s\S]*?<\/select>/)?.[0] || "").matchAll(
        /<option value="([^"]+)"/g,
      ),
    ].map((m) => m[1]);
    const generator = "./role-model-page.mjs";
    const { roleModelPage } = await import(generator);
    html = updateIdlePage(old, await roleModelPage(a, b, { entry, portraits }));
  } else throw Error("INVALID_ACTION");
  if (old !== (await readFile(page, "utf8"))) throw Error("NPC_FIELD_CONFLICT");
  await writeFile(page, html);
}
if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href)
  await main(process.argv.slice(2));

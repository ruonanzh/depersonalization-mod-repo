import { readFile, realpath, writeFile } from "node:fs/promises";
import { basename, dirname, relative, resolve } from "node:path";
import { pathToFileURL } from "node:url";

const escapeHtml = (s: string) =>
  s.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
const feedback = /<script\b[^>]*id="pi-page-feedback"[^>]*>([\s\S]*?)<\/script>/i;
const edits = /<script\b[^>]*id="pi-field-edits"[^>]*>([\s\S]*?)<\/script>/i;
const area =
  /(<textarea\b[^>]*name="assetPrompt\.(roleModel\.[^"]+?\.(idleFrame|idle|walk|run))"[^>]*>)([\s\S]*?)<\/textarea>/g;
const role = (s: string) => s.match(/<main\b[^>]*data-role-id="(\d+)"/)?.[1];
const payload = (data: unknown) => JSON.stringify(data).replaceAll("<", "\\u003c");

export function updateIdlePage(old: string, change: { path: string; link: string } | { html: string }) {
  const stage = "path" in change;
  let html = stage ? old : change.html;
  if (!role(old) || role(old) !== role(html)) throw Error("NPC_FIELD_CONFLICT");
  const script = old.match(feedback),
    saved = old.match(edits);
  const attach = (block: string) => {
    html = html.includes("</body>") ? html.replace("</body>", () => block + "\n</body>") : html + block;
  };
  const data = JSON.parse(script?.[1] || '{"controls":{},"comments":[]}');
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
  if (stage) {
    html = html
      .replace(/data-first-frame-path="[^"]*"/g, () => 'data-first-frame-path="' + escapeHtml(change.path) + '"')
      .replace(
        /<span data-idle-candidate>[\s\S]*?<\/span>/,
        () => '<span data-idle-candidate><a href="' + encodeURIComponent(change.link) + '">已确认首帧</a></span>',
      );
  } else if (saved) {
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
    html = updateIdlePage(old, { path: candidate, link: basename(link) });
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

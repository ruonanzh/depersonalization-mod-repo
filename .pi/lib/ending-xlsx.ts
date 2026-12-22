import { createRequire } from "node:module";
import { posix } from "node:path";
import { addAbortSignal, type Readable } from "node:stream";
import { crc32 } from "node:zlib";

type ZipEntry = { fileName: string; compressedSize: number; uncompressedSize: number; crc32: number };
type Zip = {
  entryCount: number;
  eachEntry(): AsyncIterable<ZipEntry>;
  openReadStreamPromise(entry: ZipEntry): Promise<Readable>;
  close(): void;
};
type XmlNode = { name: string; attributes: Record<string, string>; children: XmlNode[]; text: string };
type XmlParser = {
  onopentag?: (tag: Pick<XmlNode, "name" | "attributes">) => void;
  onclosetag?: () => void;
  ontext?: (text: string) => void;
  oncdata?: (text: string) => void;
  ondoctype?: () => void;
  write(xml: string): { close(): void };
};
type ParseXml = (strict: true, options: { strictEntities: true }) => XmlParser;
const require = createRequire(import.meta.url);

function xmlRoot(xml: string, parseXml: ParseXml): XmlNode {
  const document: XmlNode = { name: "", attributes: {}, children: [], text: "" };
  const stack = [document];
  const parser = parseXml(true, { strictEntities: true });
  parser.onopentag = ({ name, attributes }) => {
    const node = { name: name.split(":").at(-1)!, attributes, children: [], text: "" };
    stack.at(-1)!.children.push(node);
    stack.push(node);
    if (stack.length > 64) throw new Error("XLSX XML is too deeply nested");
  };
  parser.onclosetag = () => { stack.pop(); };
  parser.ontext = parser.oncdata = (text) => { stack.at(-1)!.text += text; };
  parser.ondoctype = () => { throw new Error("XLSX XML contains a DTD"); };
  parser.write(xml).close();
  if (document.children.length !== 1) throw new Error("XLSX XML requires a single root");
  return document.children[0];
}

function child(node: XmlNode | undefined, name: string) {
  return node?.children.find(element => element.name === name);
}

function xlsxString(node?: XmlNode): string {
  const runs = node?.children.map(element => element.name === "r" ? child(element, "t") : element);
  return (runs?.filter(run => run?.name === "t").map(run => run!.text).join("") ?? "")
    .replace(/_x([0-9a-f]{4})_/gi, (_match, hex) => String.fromCharCode(Number.parseInt(hex, 16)));
}

const partLimit = 16 * 1024 * 1024;

// ExcelManager uses the first worksheet, even when its ZIP entry is not sheet1.xml.
export async function readEndingWorkbook(path: string, signal?: AbortSignal, layout?: { plain: boolean }): Promise<string[][]> {
  const { openZip, parseXml } = require("../vendor/ending-xlsx/reader.cjs") as {
    openZip(path: string, options: { autoClose: false; strictFileNames: true }): Promise<Zip>;
    parseXml: ParseXml;
  };
  const zip = await openZip(path, { autoClose: false, strictFileNames: true });
  try {
    if (zip.entryCount > 4096) throw new Error("XLSX has too many ZIP members");
    const entries = new Map<string, ZipEntry>();
    for await (const entry of zip.eachEntry()) {
      signal?.throwIfAborted();
      if (entries.has(entry.fileName)) throw new Error("XLSX has a duplicate ZIP member");
      entries.set(entry.fileName, entry);
    }

    async function readPart(part: string): Promise<XmlNode> {
      signal?.throwIfAborted();
      const entry = entries.get(part);
      if (!entry || entry.compressedSize > partLimit || entry.uncompressedSize > partLimit) throw new Error("XLSX part is missing or too large");
      const stream = await zip.openReadStreamPromise(entry);
      if (signal) addAbortSignal(signal, stream);
      const chunks: Buffer[] = [];
      for await (const chunk of stream) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      if (crc32(bytes) !== entry.crc32) throw new Error("XLSX part checksum does not match");
      return xmlRoot(new TextDecoder("utf-8", { fatal: true }).decode(bytes), parseXml);
    }

    const workbook = await readPart("xl/workbook.xml");
    const relationships = await readPart("xl/_rels/workbook.xml.rels");
    const sheet = child(child(workbook, "sheets"), "sheet");
    const relationId = sheet && Object.entries(sheet.attributes).find(([attribute]) => attribute.endsWith(":id"))?.[1];
    const target = relationships.children.find(entry => entry.attributes.Id === relationId);
    function partPath(relation: XmlNode): string {
      if (!relation.attributes.Target || relation.attributes.TargetMode === "External") throw new Error("XLSX has an invalid relationship");
      const target = relation.attributes.Target;
      const part = target.startsWith("/") ? target.slice(1) : posix.join("xl", target);
      if (!part.startsWith("xl/")) throw new Error("XLSX relationship is outside xl/");
      return part;
    }
    if (!target || !relationId) throw new Error("XLSX is missing its first worksheet");
    const worksheet = await readPart(partPath(target));
    const data = child(worksheet, "sheetData");
    if (!data) throw new Error("XLSX worksheet is missing its data");
    const strings = relationships.children.find(entry => entry.attributes.Type?.endsWith("/sharedStrings"));
    const sharedItems = strings ? (await readPart(partPath(strings))).children.filter(entry => entry.name === "si") : [];
    const shared = sharedItems.map(xlsxString);
    // Our writer can round-trip one plain text sheet. Preserve richer workbooks separately.
    if (layout) layout.plain = entries.size === 6 && !!strings &&
      child(workbook, "sheets")?.children.length === 1 && sheet?.attributes.name === "Chinese" &&
      workbook.children.every(node => node.name === "sheets") &&
      worksheet.children.every(node => node.name === "dimension" || node.name === "sheetData") &&
      sharedItems.every(item => item.children.length === 1 && item.children[0].name === "t") &&
      data.children.every(row => Object.keys(row.attributes).every(key => key === "r") &&
        row.children.every(cell => cell.attributes.t === "s" && cell.children.length === 1 &&
          cell.children[0].name === "v" && Object.keys(cell.attributes).every(key => key === "t" || key === "r")));
    return data.children.filter(row => row.name === "row").map(row => {
      const cells: string[] = [];
      for (const cell of row.children.filter(element => element.name === "c")) {
        const address = cell.attributes.r?.match(/^([A-Z]{1,3})[1-9]\d*$/)?.[1];
        const column = address ? [...address].reduce((value, letter) => value * 26 + letter.charCodeAt(0) - 64, 0) - 1 : cells.length;
        const formula = child(cell, "f");
        const value = child(cell, "v")?.text ?? "";
        if (formula) {
          if (!formula.text) throw new Error("XLSX has an unresolved formula");
          cells[column] = formula.text;
        } else if (cell.attributes.t === "s") {
          if (!/^\d+$/.test(value) || shared[Number(value)] === undefined) throw new Error("XLSX has an invalid shared string index");
          cells[column] = shared[Number(value)];
        } else {
          cells[column] = cell.attributes.t === "inlineStr" ? xlsxString(child(cell, "is")) : value;
        }
      }
      return cells;
    });
  } finally {
    zip.close();
  }
}

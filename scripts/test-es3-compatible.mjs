import assert from "node:assert/strict";
import test from "node:test";
import * as es3 from "../.pi/lib/es3.ts";
import { es3Document } from "../.pi/lib/es3-document.ts";

test("compatibility reads prioritize modern quotes and leave strict readers unchanged", () => {
  const modern = '{"title":"他说“你好”"}';
  const legacy = '{“title”:“你好”}';
  assert.equal(es3.parseEs3(modern), undefined);
  assert.equal(es3.parseEs3(legacy, undefined, undefined, undefined, true), undefined);
  assert.equal(es3.es3ReadMode(modern), true);
  assert.equal(es3.es3ReadMode(legacy), false);
  assert.equal(es3.es3ReadMode('{"title":"ok"}'), true);
  assert.deepEqual(es3.parseCompatibleEs3(modern), { title: "他说“你好”" });
  assert.deepEqual(es3.parseCompatibleEs3(legacy), { title: "你好" });
  const invalid = '{"title":"not closed}';
  const errors = [];
  assert.equal(es3.es3ReadMode(invalid), undefined);
  assert.equal(es3.parseCompatibleEs3(invalid, message => errors.push(message)), undefined);
  assert.equal(errors.length, 1);
  assert.throws(() => es3Document(invalid), /INVALID_ES3/);
});

test("editing both dialects retains the original ranges, escaped text and large IDs", () => {
  for (const title of ['"他说“你好”"', '“你好”']) {
    const source = '{"Data":{"Id":9223372036854775807,"title":' + title + ',"raw":"a\\/b"}}';
    const doc = es3Document(source, true);
    const data = doc.data.Data;
    assert.equal(source.slice(...doc.ranges.get(data)), source.slice(8, -1));
    const [start, end] = doc.fields.get(data).get("title");
    assert.equal(source.slice(start, end), title);
    const saved = doc.encode({ Data: doc.revise(data, { other: "新的“内容”" }) });
    for (const raw of [title, '"a\\/b"', "9223372036854775807"]) assert.ok(saved.includes(raw));
    const after = es3Document(saved, true).data.Data;
    assert.deepEqual(after, { ...data, other: "新的“内容”" });
  }
});

test("resource key normalization runs once for a complete compatible parse", () => {
  for (const title of ['"他说“你好”"', '“你好”']) {
    const doc = es3Document("{}");
    const fragment = doc.readFragment('{"ResourceReferenceConfigure":{"value":{"ResourceMap":{"1001":[]},"title":' + title + '}}}');
    const saved = doc.encode(fragment);
    assert.ok(saved.includes('{"ResourceMap":{1001:[]},"title":' + title + '}'));
    assert.deepEqual(es3Document(saved).data, fragment);
  }
});

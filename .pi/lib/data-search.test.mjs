import assert from "node:assert/strict";
import test from "node:test";
import { searchText } from "./data-search.ts";

test("literal searches preserve raw paths, columns and line boundaries", () => {
  const lines = ["UI/Icons/x and UI/Icons/y", "a\\/b UI\\/Icons\\/X", "ui\\Icons", "UI3Icons"];
  for (const query of ["ui/icons", "ui\\/icons"]) {
    const result = searchText(lines.join("\r\n"), { query }, 20);
    assert.deepEqual(result, { lines, complete: true, hits: [{line: 1, column: 0}, {line: 2, column: 5}] });
  }
  assert.equal(searchText("a.b\ra0b", {query:"a.b"}, 20).hits.length, 1);
  assert.deepEqual(searchText("a".repeat(100000) + "Target", {query:"target"}, 1).hits, [{line:1, column:100000}]);
});

test("field search distinguishes typed scalars, nested objects, duplicate fields and literal text", () => {
  const lines = [
    '{"id": 1, "OtherId": 1, "Text": "\\"Id\\": 1",',
    ' "Id": 1, "Id": "1",',
    ' "Id": null,',
    ' "nested":[{"Id":false},{"Id":true}],',
    ' "Id": [1,2],',
    ' "Id": {"Id": 1e0},',
    ' "Id": "UI\\/Icons",',
    ' "Id":',
    '    0, "x":NaN, "_ES3Ref": 123}',
  ];
  const find = (options = {}, limit = 20) => {
    const result = searchText(lines.join("\r\n"), {field:"Id", ...options}, limit);
    assert.equal(result.complete, true);
    return result.hits.map(hit => hit.line);
  };
  assert.deepEqual(find(), [2,3,4,5,6,7,8]);
  assert.deepEqual(find({}, 2), [2,3]);
  assert.deepEqual(find({value:1}), [2,6]);
  assert.deepEqual(find({value:"1"}), [2]);
  assert.deepEqual(find({value:0}), [8]);
  assert.deepEqual(find({value:null}), [3]);
  assert.deepEqual(find({value:false}), [4]);
  assert.deepEqual(find({value:"UI/Icons"}), [7]);
  assert.deepEqual(find({field:"x",value:null}), []);
  assert.deepEqual(find({field:"_ES3Ref",value:"123"}), []);
  assert.deepEqual(find({field:"_ES3Ref",value:123}), [9]);
});

test("field search preserves ES3 strings, repeated properties and source coordinates", () => {
  const source = '\uFEFF{\n  "Foo":"“quoted”",\n  "Foo":{"Foo":"inner"},\n  "Foo":1\n}';
  const result = searchText(source, {field:"Foo"}, 10);
  assert.deepEqual(result.hits, [2,3,4].map(line => ({line,column:2})));
  assert.equal(result.complete,true);
  assert.deepEqual(searchText(source, {field:"Foo",value:"inner"}, 10).hits, [{line:3,column:9}]);
});

test("a malformed record cannot prove absence but can still be searched as literal text", () => {
  const source = '{"Id":1,\n"Key":"unterminated';
  assert.equal(searchText(source, {field:"Missing"}, 10).complete, false);
  assert.equal(searchText(source, {field:"Id"}, 1).complete, false);
  assert.equal(searchText(source, {query:"Key"}, 10).complete, true);
});

test("neighboring 64-bit IDs do not match after floating-point rounding", () => {
  const source = '{"Id":9007199254740993,\n"Id":9007199254740992}';
  assert.deepEqual(searchText(source, {field:"Id",value:9007199254740992}, 10).hits, [{line:2,column:0}]);
});

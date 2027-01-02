import assert from "node:assert/strict";
import test from "node:test";
import { searchText } from "./data-search.ts";

test("literal searches preserve raw paths, columns and line boundaries", () => {
  const lines = ["UI/Icons/x and UI/Icons/y", "a\\/b UI\\/Icons\\/X", "ui\\Icons", "UI3Icons"];
  for (const query of ["ui/icons", "ui\\/icons"]) {
    const result = searchText(lines.join("\r\n"), { query }, 20);
    assert.deepEqual(result, { lines, skipped: 0, complete: true, hits: [{line: 1, column: 0, paths: []}, {line: 2, column: 5, paths: []}] });
  }
  assert.equal(searchText("a.b\ra0b", {query:"a.b"}, 20).hits.length, 1);
  assert.deepEqual(searchText("a".repeat(100000) + "Target", {query:"target"}, 1).hits, [{line:1, column:100000, paths:[]}]);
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
  assert.deepEqual(result.hits, [2,3,4].map(line => ({line,column:2,paths:line===3 ? ["$.Foo","$.Foo.Foo"] : ["$.Foo"]})));
  assert.equal(result.complete,true);
  assert.deepEqual(searchText(source, {field:"Foo",value:"inner"}, 10).hits, [{line:3,column:9,paths:["$.Foo.Foo"]}]);
});

test("a malformed record cannot prove absence but can still be searched as literal text", () => {
  const source = '{"Id":1,\n"Key":"unterminated';
  assert.equal(searchText(source, {field:"Missing"}, 10).complete, false);
  assert.equal(searchText(source, {field:"Id"}, 1).complete, false);
  assert.equal(searchText(source, {query:"Key"}, 10).complete, true);
});

test("neighboring 64-bit IDs do not match after floating-point rounding", () => {
  const source = '{"Id":9007199254740993,\n"Id":9007199254740992}';
  assert.deepEqual(searchText(source, {field:"Id",value:9007199254740992}, 10).hits, [{line:2,column:0,paths:["$.Id"]}]);
});

test("offset skips matching lines, including every occurrence on a compact line", () => {
  const source = '{\r\n"Id":1,"Id":2,\r\n"Other":0,\r\n"Id":3,"Id":4,\r\n"Id":5}';
  for (const params of [{ query: '"Id"' }, { field: "Id" }]) {
    const page = searchText(source, { ...params, offset: 1 }, 1);
    assert.deepEqual(page.hits, [{ line: 4, column: 0, paths: ["$.Id", "$.Id"] }]);
    assert.equal(page.skipped, 1);
    const pastEnd = searchText(source, { ...params, offset: 5 }, 1);
    assert.equal(pastEnd.skipped, 3);
    assert.deepEqual(pastEnd.hits, []);
  }
});

test("reference hits keep their source and point to owners in the same ES3 section", () => {
  const source = [
    '{"Design":{"value":{"parent":{"_ES3Ref":"7052420821697660083"},',
    '"embedded":{"_ES3Ref":"7052420821697660083","name":"copy"},',
    '"children":[{"components":[{"_ES3Ref":"7052420821697660083","name":"original"}]}]}},',
    '"Light":{"value":{"_ES3Ref":"7052420821697660083"}},',
    '"PathFind":{"value":{"parent":{"_ES3Ref":"7052420821697660083"}}}}',
  ];
  const params = { field: "_ES3Ref", value: "7052420821697660083", locateOwner: true };
  const owner = ["Design", "value", "children", 0, "components", 0];
  const result = searchText(source.join("\n"), params, 1);
  assert.deepEqual(result.hits, [{
    line: 1, column: source[0].indexOf('"_ES3Ref"'),
    paths: ["$.Design.value.parent._ES3Ref"], ownerPaths: [owner],
  }]);
  const rest = searchText(source.join("\n"), { ...params, offset: 1 }, 5);
  assert.deepEqual(rest.hits.map(hit => hit.ownerPaths), [[owner], [owner], [["Light", "value"]], undefined]);
  const compact = searchText(source.join(""), params, 1).hits[0];
  assert.equal(compact.paths.length, 5);
  assert.deepEqual(compact.ownerPaths, [owner, ["Light", "value"]]);
  assert.equal(searchText(source.join(""), { ...params, locateOwner: false }, 1).hits[0].ownerPaths, undefined);
});

test("ES3 field paths distinguish array indexes, dictionary keys and escaped properties", () => {
  const text = '{"Data":[null,{"some.key":{42:{"a\\"b":[{"Id":1},{"Id":2}]}}}]}';
  const path = '$.Data[1]["some.key"]["42"]["a\\"b"]';
  for (const params of [{ query:"Id" }, { field:"Id" }]) {
    assert.deepEqual(searchText(text, params, 1).hits[0].paths, [path + "[0].Id", path + "[1].Id"]);
  }
  assert.deepEqual(searchText(text, {field:"Id",value:2}, 1).hits[0].paths, [path + "[1].Id"]);
});

test("text hits resolve to the innermost key or value and fall back safely for invalid ES3", () => {
  const text = '{"Data":{"Duration":0,\r\n"Fields":[{"Name":"Duration"}],"Other":["Duration","Duration Duration"],\r\n"Duration":"Duration"}}';
  const hits = searchText(text, {query:"duration"}, 3).hits;
  assert.deepEqual(hits.map(hit => hit.paths), [
    ["$.Data.Duration"],
    ["$.Data.Fields[0].Name", "$.Data.Other[0]", "$.Data.Other[1]"],
    ["$.Data.Duration"],
  ]);
  assert.deepEqual(searchText(text + "!", {query:"duration"}, 1).hits[0].paths, []);
  assert.deepEqual(searchText('{"Id":1,"Id":2}', {query:"Id"}, 1).hits[0].paths, ["$.Id", "$.Id"]);
  assert.deepEqual(searchText('{"Data":{  "Key":"x"}}', {query:'  "Key"'}, 1).hits, [{line:1,column:9,paths:["$.Data.Key"]}]);
  assert.deepEqual(searchText('{"Items":[{"Key":"UI\\/icon"}]}', {query:"ui/icon"}, 1).hits[0].paths, ["$.Items[0].Key"]);
});

test("legacy ES3 fallback preserves typed filters, duplicate paths and line positions", () => {
  const text = '{"Id":1,"Id":1,\r\n “List”:[{“Id”:“1”},{“Id”:1},{“Id”:false},{“Id”:null},{“Id”:9007199254740993}]}';
  const search = value => searchText(text, {field:"Id", value}, 10);
  assert.equal(search(1).complete, true);
  assert.deepEqual(search(1).hits.map(hit => hit.paths), [["$.Id","$.Id"],["$.List[1].Id"]]);
  assert.deepEqual(search("1").hits, [{ line:2, column:10, paths:["$.List[0].Id"] }]);
  assert.deepEqual(search(false).hits[0].paths, ["$.List[2].Id"]);
  assert.deepEqual(search(null).hits[0].paths, ["$.List[3].Id"]);
  assert.deepEqual(search(9007199254740992).hits, []);
  assert.deepEqual(searchText(text, { query:"Id" }, 10).hits.map(hit=>hit.paths), [
    ["$.Id","$.Id"], Array.from({length:5}, (_,i)=>"$.List["+i+"].Id"),
  ]);
  const invalid = '{"Id":1, “Id”:“unfinished}';
  assert.deepEqual(searchText(invalid, {field:"Id"}, 10), {lines:[invalid], hits:[], skipped:0, complete:false});
  assert.deepEqual(searchText(invalid, {query:"Id"}, 10).hits[0].paths, []);
});

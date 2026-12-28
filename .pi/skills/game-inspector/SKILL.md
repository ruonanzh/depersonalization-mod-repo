---
name: game-inspector
description: Use for explicit game code questions or a runtime rule that the current project and ES3 examples cannot establish. For ordinary mod edits, follow mod-creator.
---

# Inspect game code

## Choose the tool

Check the game's assembly configuration.
Stay within the player's explicit scope, even after zero matches
or incomplete results. Ask before expanding it.

Prefer `inspect_game_api` for targeted inspection. If you know the type and method, use `decompile` to read that method without building a full source dump. If the user specifies one assembly, use its exact `dll` in every query.

Use `inspect_game_code` for cross-file source searches only when targeted queries leave a relevant question open. A missing or stale dump triggers a full rebuild on the first source query. Check coverage before drawing conclusions.

| Task | Tool | Action |
| --- | --- | --- |
| Find symbols and signatures | inspect_game_api | search |
| Check members and inheritance | inspect_game_api | members |
| Find callers and accesses | inspect_game_api | references |
| Find directly called methods | inspect_game_api | callees |
| Find subclasses and interface implementations | inspect_game_api | derived |
| Find member overrides and implementations | inspect_game_api | derived with member |
| Read C# directly | inspect_game_api | decompile |
| Read instructions or literals | inspect_game_api | il, strings |
| Search source with context | inspect_game_code | search |
| Read a type or member | inspect_game_code | type, body |

Prefer these tools over shell commands.
Use shell commands only when the inspection tools cannot answer the question.

## Resolve names

- Use search for partial names and discovery.
- For API search and strings, omit `target` to browse the selected assemblies.
- Search for qualified members with Type.Member.
- Use exact case-sensitive names for type lookups.
- Use Outer.Inner or Outer+Inner for nested types.
- Resolve ambiguous names before reading implementations.
- Preserve generic arity and distinguish overloads.
- Never select a candidate solely because it appears first.

## Trace relationships

- Use the exact full declaring type name. For global namespace types, use the type name alone, such as `GlobalType`.
- Use references to find callers and member accesses.
- Use callees to follow calls from a method.
- Use derived to find subclasses and interface implementations.
- Add member to derived when investigating overrides.
- Follow only relationships relevant to the question.
- Stop when the evidence identifies the required behavior.
- Distinguish static relationships from runtime execution.

## Use CodeMode

Use `codemode` when available for multiple queries, pagination,
filtering, comparisons and statistics.

- Batch independent queries with `Promise.allSettled`.
- Run dependent queries in order.
- Collect counts, categories and examples in one CodeMode
  call and one traversal. Reuse the first page.
- Across calls, store only small summaries, IDs or selected
  fields. Avoid storing entire results or large row collections.
- Read stored values in the same shape they were saved.
- Filter and aggregate inside CodeMode. Return only relevant
  signatures, source excerpts and counts.
- Read full method bodies when control flow matters.
- Use direct tool calls when CodeMode is unavailable.

Keep large results in local variables. Save only what a later
call needs.

```javascript
store("summary", { groups, sites, complete });

// In a later CodeMode call
const summary = load("summary");
return summary;
```

## Pagination

In CodeMode, check `status`. Read lists from `rows`, source and IL from `text` or `blocks`, and diagnostics from `message`.
Read `page` or each assembly entry in `pages`.
When returning partial evidence, preserve `status`, pagination
and relevant diagnostics. For direct calls, read each `# Page:` line.

| Field | Meaning |
| --- | --- |
| `returned` | Results on this page. For references and callees, counts groups that start on this page. |
| `offset` | Current position |
| `next_offset` | Next position, or null at the end |
| `total` | Total results when known. For references and callees, counts each group once across all pages. |
| `dll` | Assembly for continuation |
| `sites_returned` | Individual IL locations on this page |
| `fragments_returned` | Parts of oversized groups on this page, when present |

Follow numeric `next_offset` values exactly, even if `returned` is zero.
For multi-assembly search and strings, `limit` is shared.
If an assembly returns no rows and its offset stays unchanged, continue with its exact `dll` and reported `next_offset`.
Stop at null, a repeated position in the same query or the requested scope.
Keep each assembly's continuation separate.
Never calculate offsets from `limit` or count formatted lines.

### Count references in CodeMode

Replace the identifiers and select the requested access and assembly scope.

```javascript
const query = {
  action: "references",
  target: "Namespace.Type",
  member: "MemberName",
  access: "read"
};

let offset = 0, groups = 0, sites = 0;

for (let i = 0; i < 100; i++) {
  const result = await tools.inspect_game_api({ ...query, offset });
  if (result.status !== "PASS" || !result.page) break;

  const page = result.page;
  groups += page.returned;
  sites += page.sites_returned;

  if (page.next_offset === null)
    return { groups, sites, complete: true };

  if (!Number.isInteger(page.next_offset) ||
      page.next_offset <= offset) break;

  offset = page.next_offset;
}

return { groups, sites, complete: false };
```

For relationship rows, `ilOffsets` lists integer instruction positions.
A split group uses `fragment` to mark its position range. Group fragments share the same `dll` and `group` within a query.
Use page counters to count groups once. Use row fields to select examples. Check `scanned` before reporting coverage.

API symbol rows include `kind`, `type`, `name` and `signature` where applicable. String rows use `value`.
`references` and `callees` rows use `caller`, `target` and `sites`. `sites` is an integer.
Reference signatures include return types and parameter names when available.
`derived` rows use `type` and `depth`.
Code search rows include `path`, `line` and `text`. Line zero identifies a file name match. Nearby lines are in `context`.

## Stop and report

- Stop when the evidence answers the question.
- Use known IL offsets directly. An IL offset is not a page offset.
- Avoid reading entire files when search context is sufficient.
- Distinguish reference groups from individual locations.
- Static analysis can miss reflection and dynamic dispatch.
- Report missing assemblies and failed types on `PARTIAL`.
- Limit conclusions to the assemblies the query actually read.
- On `PARTIAL`, never infer absence, uniqueness or safe name
  reuse from missing matches. Report the coverage gap.
- Use `inspect_game_api` when the dump cannot cover a type.
- Avoid repeated rebuilds with unchanged inputs.
- Use `force=true` only for an intentional retry.
- Keep decompiled files local.

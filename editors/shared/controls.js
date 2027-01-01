"use strict";
function createSheetPanel(rules, snapshot, config) {
  const { fields: book, groupNames, enums, columns } = rules;
  const { refs, groups } = config;

  const catalogs = [
    ["游戏本体", snapshot.base],
    ["MDJX", snapshot.MDJX],
  ];
  const labels = Object.fromEntries(
    Object.entries(rules.types)
      .filter(([kind]) => kind !== "clue")
      .map(([kind, ref]) => [kind, ref.label]),
  );
  function summary() {
    return `<details class="guide sources"><summary>离线候选 · 游戏本体 + MDJX　<small>Steam ${snapshot.build}　查看数量</small></summary>
    <p>可按名称、编号或来源搜索。请确认玩家拥有 MDJX。当前 Mod 列出已读取的候选，未收录的值仍可保留。</p>
    <table><thead><tr><th>引用目标</th><th>游戏本体</th><th>MDJX</th><th>当前 Mod</th></tr></thead><tbody>
    ${Object.entries(labels)
      .map(
        ([kind, name]) =>
          `<tr><td>${name}</td><td>${snapshot.base.values[kind].length}</td><td>${snapshot.MDJX.values[kind].length}</td><td>${index.local?.[kind]?.length ?? 0}</td></tr>`,
      )
      .join("")}
    </tbody></table><p>按来源分别计数。相同编号合并展示，保存时只写原字段的值。未收录的值可保留，也可以在源码中修改。</p></details>`;
  }
  const frameChoices = new Map();
  const adding = new WeakSet();
  const removed = new WeakMap();

  const entryLabels = [];
  let showing = location.hash === "#fields",
    filter = { q: "", group: "", scope: "", seen: "" },
    openGroups = new Set(config.openGroups ?? [0]),
    dependentPickers = [];
  const scopeName = (scope) =>
    ({ Both: "游戏本体 + Mod", Mod: "当前 Mod" })[scope] ?? scope;
  const badge = (scope) =>
    '<span class="tag src' +
    { Both: 1, Mod: 2, 游戏本体: 3, 待核: 4, 无: 0 }[scope] +
    '">' +
    scopeName(scope) +
    "</span>";
  function listOptions(lookup, parent, path = "") {
    return index.options(lookup, doc.Data.value, parent, path);
  }
  function check(r, raw, previous, owner) {
    return rules.validate(r, raw, previous, {
      catalog: index,
      owner,
      character: doc.Data.value,
    });
  }
  function draft(r, parent, k, mem, input, paint) {
    if (!Object.hasOwn(mem, "good")) mem.good = parent[k];
    function change(el) {
      const result = check(r, el.value, mem.good, parent);
      delete mem.recovered;
      if (result.level === "error") {
        mem.bad = el.value;
        invalidRows.add(mem);
        dirty();
      } else {
        invalidRows.delete(mem);
        delete mem.bad;
        parent[k] = result.value;
        sync(true);
      }
      paint();
    }
    function settle() {
      const el = input();
      if (!el) return;
      if (invalidRows.has(mem)) {
        mem.recovered =
          check(r, mem.bad, mem.good, parent).message + " 已恢复上次有效值。";
        delete mem.bad;
        invalidRows.delete(mem);
        parent[k] = mem.good;
        el.value = mem.good ?? "";
        sync();
        paint();
      } else {
        mem.good = parent[k];
        if (typeof pendingEncoding !== "undefined" && pendingEncoding) sync();
      }
    }
    function bind() {
      const el = input();
      el.onblur = settle;
      el.onkeydown = (e) => {
        if (e.key === "Escape" && !e.isComposing) {
          e.preventDefault();
          e.stopPropagation();
          if (!invalidRows.has(mem)) {
            parent[k] = mem.good;
            el.value = mem.good ?? "";
            mem.recovered = "已取消本次输入。";
            sync();
            paint();
          } else settle();
          return;
        }
        if (e.key === "Enter" && el.tagName !== "TEXTAREA" && !e.isComposing) {
          e.preventDefault();
          settle();
        }
      };
    }
    function commit() {
      mem.previous = mem.good = parent[k];
      paint();
    }
    return { change, settle, bind, commit };
  }
  function evidence(r) {
    const opts = enums[r.lookup];
    return (
      "<dl>" +
      Object.entries(columns)
        .map(
          ([key, name], i) =>
            "<dt>" +
            String(i + 1).padStart(2, "0") +
            "　" +
            name +
            "</dt><dd>" +
            (key === "scope" ? badge(r.scope) : esc(r[key])) +
            (key === "from" && opts
              ? "<small>" +
                esc(
                  Object.entries(opts)
                    .map(([k, v]) => k + " " + v)
                    .join("　"),
                ) +
                "</small>"
              : "") +
            "</dd>",
        )
        .join("") +
      '</dl><p class="proof">' +
      (r.readOnly ? "表单只读　·　" : "") +
      esc(r.type) +
      (config.counts
        ? "　·　Mod " + r.m + "/240　·　游戏本体 " + r.g + "/205"
        : "") +
      "<br>依据　" +
      refs[r.evidence] +
      "</p>"
    );
  }
  function dictionary() {
    return `<section class="dictionary">
${config.intro(badge)}${summary()}
 <div class="filters"><input aria-label="搜索字段" placeholder="搜索字段、中文名、表名或来源…" value="${esc(filter.q)}" id="query">
 ${[
   ["group", "全部分组", groupNames],
   ["scope", "全部引用范围", ["游戏本体", "Mod", "Both", "无", "待核"]],
   [
     "seen",
     "筛选字段",
     config.counts
       ? ["Mod 出现", "仅本体出现", "一级字段", "叶子字段"]
       : ["一级字段", "叶子字段"],
   ],
 ]
   .map(
     ([key, name, values]) =>
       '<select aria-label="' +
       name +
       '" data-filter="' +
       key +
       '"><option value="">' +
       name +
       "</option>" +
       values
         .map(
           (v) =>
             '<option value="' +
             esc(v) +
             '" ' +
             (filter[key] === v ? "selected" : "") +
             ">" +
             (key === "scope" ? scopeName(v) : v) +
             "</option>",
         )
         .join("") +
       "</select>",
   )
   .join("")}
 </div><div class="row"><b id="matches"></b><nav><button type="button" id="reset-filter">清空筛选</button><button type="button" id="expand">全部展开</button><button type="button" id="download">导出清单 CSV</button></nav></div>
 <div id="matches-body"></div></section>`;
  }
  function mountIndex() {
    const results = $("#matches-body");
    if (!results) return;
    let rows = [],
      expanded = false;
    function draw() {
      const keyword = filter.q.trim().toLowerCase();
      rows = book.filter(
        (r) =>
          (!keyword ||
            Object.values(r).join(" ").toLowerCase().includes(keyword)) &&
          (!filter.group || r.group === filter.group) &&
          (!filter.scope || r.scope === filter.scope) &&
          (!filter.seen ||
            {
              "Mod 出现": r.m > 0,
              仅本体出现: !r.m,
              一级字段: /^Data\.value\.\w+$/.test(r.path),
              叶子字段: !/(object|array)/.test(r.type),
            }[filter.seen]),
      );
      $("#matches").textContent = rows.length + " / " + book.length + " 条路径";
      results.innerHTML =
        rows
          .map(
            (r) =>
              "<details " +
              (expanded ? "open" : "") +
              "><summary><span>" +
              esc(r.name) +
              "<code>" +
              esc(r.path) +
              "</code></span>" +
              badge(r.scope) +
              "<small>" +
              esc(r.widget) +
              "<br>" +
              (config.counts
                ? r.m
                  ? "Mod " + r.m
                  : "仅本体出现"
                : esc(r.group)) +
              "</small></summary>" +
              evidence(r) +
              (shownPaths.has(r.short)
                ? '<button data-locate="' +
                  esc(r.short) +
                  '">定位到表单</button>'
                : "") +
              "</details>",
          )
          .join("") || "<p>没有符合条件的字段。试试清空筛选。</p>";
    }
    results.onclick = (e) => {
      const path = e.target.dataset.locate;
      if (!path) return;
      switchTo(false);
      const field = main.querySelector(
        '[data-path="' + CSS.escape(path) + '"]:not([hidden], [hidden] *)',
      );
      if (!field) return notice("当前文件中没有这一项。");
      reveal(field);
      field.scrollIntoView({ block: "center" });
      const control =
        field.querySelector(
          "input[data-field]:not(details:not([open]) *),textarea[data-field]",
        ) || field.querySelector("select[data-field]");
      (control || field).focus({ preventScroll: true });
    };
    $("#query").oninput = (e) => {
      filter.q = e.target.value;
      draw();
    };
    for (const s of main.querySelectorAll("[data-filter]"))
      s.onchange = () => {
        filter[s.dataset.filter] = s.value;
        draw();
      };
    $("#reset-filter").onclick = () => {
      filter = { q: "", group: "", scope: "", seen: "" };
      render();
    };
    $("#expand").onclick = (e) => {
      expanded = !expanded;
      e.target.textContent = expanded ? "全部收起" : "全部展开";
      draw();
    };
    $("#download").onclick = () => {
      const cols = {
        ...columns,
        type: "样本类型",
        ...(config.counts ? { m: "Mod 文件数", g: "游戏本体文件数" } : {}),
        evidence: "依据",
      };
      const csv = [
        Object.values(cols),
        ...rows.map((r) =>
          Object.keys(cols).map((k) =>
            k === "evidence" ? refs[r.evidence] : r[k],
          ),
        ),
      ]
        .map((row) =>
          row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(","),
        )
        .join("\r\n");
      const a = document.createElement("a");
      a.href = URL.createObjectURL(
        new Blob(["\ufeff" + csv], { type: "text/csv;charset=utf-8" }),
      );
      a.download = config.table + "-" + rows.length + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 500);
    };
    draw();
  }
  function hint(r, locked = r.readOnly) {
    return (
      (["无", "待核"].includes(r.scope) || ["group", "list"].includes(r.control)
        ? ""
        : badge(r.scope)) + (locked ? '<span class="tag src0">只读</span>' : "")
    );
  }
  function visible(path) {
    const r = rules.field(path);
    return (
      r &&
      (r.expose ||
        !/(^|\.)(__type|SheetKey|TarKey|Characteristic|SyncVersion|AutoNetworkSyncNetKey|ReferenceType|EditorSheetKey|IconPath|UniqueKey|RandomAction|WaitNetworkPlayer|OnlyOwner|_baseKey)$/.test(
          path,
        )) &&
      !(r.readOnly && (path.endsWith(".Type") || r.help.includes("待核")))
    );
  }
  function optionList(opts, current) {
    return opts
      .map(
        ([v, n, s], i) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (v === current ? "selected" : "") +
          ">" +
          esc(sheetArt.choice(v, n, s, i)) +
          "</option>",
      )
      .join("");
  }
  const shownPaths = new Set();
  function edit(parent, k, path, owner, hidden = false) {
    return (
      '<div tabindex="-1"' +
      (hidden ? " hidden" : "") +
      ' data-path="' +
      esc(path) +
      '">' +
      editor(parent, k, path, owner) +
      sheetArt.slot(path, rules, owner, parent[k]) +
      "</div>"
    );
  }
  function groupFields(parent, keys, prefix = "") {
    const mainFields = [],
      secondary = [];
    for (const key of keys) {
      const path = prefix + key;
      if (!Object.hasOwn(parent, key) && !rules.field(path)?.optional) continue;
      if (!visible(path)) continue;
      const hidden = config.hidden?.(path, parent, key);
      // updateSiblings can reveal an optional control before ES3 has a value.
      if (hidden && parent[key] == null && !rules.field(path)?.optional) continue;
      const variant = rules.field(path)?.variant;
      if (variant && ![variant].flat().includes(gameTypeName(parent.__type)))
        continue;
      const destination = rules.field(path)?.secondary ? secondary : mainFields;
      destination.push(edit(parent, key, path, parent, hidden));
    }
    if (secondary.length)
      mainFields.push(
        '<details class="meta"><summary>其他配置 · 只读（' +
          secondary.length +
          "）</summary>" +
          secondary.join("") +
          "</details>",
      );
    return mainFields.join("");
  }
  function editor(parent, k, path, owner) {
    const r = rules.field(path) || rules.field(path.replace(/\[\]$/, ""));
    if (!r) return "";
    const v = parent[k];
    const locked = rules.locked(r, owner);
    const custom = config.custom?.({
      r,
      path,
      v,
      parent,
      k,
      locked,
      hint,
      optionList,
      listOptions,
      edit,
    });
    if (custom !== undefined) return custom;
    if (r.childrenFor && !r.childrenFor(parent).length) return "";
    if (v == null && r.initial && !locked)
      return (
        "<small>" +
        esc(r.help) +
        "</small> " +
        btn("设置" + r.name, () => {
          parent[k] = structuredClone(r.initial);
          sync();
          render();
        })
      );
    if (
      !locked &&
      r.control === "reference" &&
      config.manualReferences?.includes(r.lookup)
    )
      return referenceField(parent, k, r.lookup, r, hint(r, locked));
    if (locked && r.control === "readonly" && v && typeof v === "object")
      return (
        "<p>" +
        esc(r.name) +
        (Array.isArray(v) ? " · " + v.length + " 项" : "") +
        hint(r, true) +
        "</p>"
      );
    if (Array.isArray(v)) return arrayField(parent, k, path, r);
    if (v && typeof v === "object") {
      if (Object.hasOwn(v, "InputText"))
        return edit(v, "InputText", path + ".InputText", v);
      const keys = rules.childKeys?.(path, v, parent) ?? Object.keys(v);
      const children = keys.filter((key) => visible(path + "." + key));
      if (children.length === 1) {
        const child = rules.field(path + "." + children[0]);
        if (
          child.name === r.name ||
          child.help === r.help ||
          children[0] === "Key"
        )
          return groupFields(v, children, path + ".");
      }
      return (
        "<fieldset><legend>" +
        esc(r.name) +
        hint(r) +
        "</legend><small>" +
        esc(r.help) +
        "</small>" +
        (config.groupAction?.({ path, locked, v, parent, k, clearErrors }) ??
          "") +
        groupFields(v, keys, path + ".") +
        "</fieldset>"
      );
    }
    const resolver = rules.resolvers[r.lookup];
    const choice = () =>
      resolver?.choiceKey
        ? resolver.choiceKey(rules.target(r, owner)?.kind, parent[k])
        : parent[k];
    const opts = r.lookup === "frame"
      ? index.matches("frame", v).slice(0, 1).map(hit => [v, hit.title, hit.label])
      : listOptions(r.lookup, owner, path);
    const aria = ' aria-label="' + esc(r.name) + '"';
    const head =
      '<div class="field"><span><strong>' +
      esc(r.name) +
      "</strong> " +
      hint(r, locked) +
      "<small>" +
      esc(r.help) +
      "</small></span>";
    let control;
    if (r.control === "derived")
      control = '<span class="keep">随行动模式自动调整</span>';
    else if (locked)
      control =
        '<div><span class="keep">' +
        esc(
          enums[r.lookup]?.[v] ??
            (typeof v === "boolean"
              ? v
                ? "已开启"
                : "已关闭"
              : v == null || v === ""
                ? "未设置"
                : typeof v === "string" && /[\/_]/.test(v)
                  ? "已设置"
                  : v),
        ) +
        "</span>" +
        links(r, v, owner) +
        "</div>";
    else if (r.control === "mode") {
      control = config.mode(parent, v);
    } else if (["enum", "reference", "local"].includes(r.control)) {
      const mem = (rowsFor(parent)[k] ??= { previous: v });
      // A selection may also change the action flags or the resource type.
      const original = (mem.original ??= {});
      const changed = () =>
        parent[k] !== mem.previous ||
        Object.keys(original).some((key) => parent[key] !== original[key]);
      const restore = btn("恢复原值", () => {
        parent[k] = mem.previous;
        for (const [key, value] of Object.entries(original)) {
          if (value === undefined) delete parent[key];
          else parent[key] = value;
        }
        update(main.querySelector('select[data-field="' + act + '"]'));
      });
      function details() {
        const value = parent[k];
        const message = check(r, value, value, owner).message;
        return (
          links(r, value, owner) +
          (message ? '<small class="warn">' + esc(message) + "</small>" : "")
        );
      }
      function update(el) {
        sync();
        const picker = el.parentElement;
        picker.querySelector(".restore").hidden = !changed();
        picker.querySelector(".links").innerHTML = details();
        const value = choice() ?? "";
        el.dispatchEvent(new CustomEvent("picked", { detail: value }));
        el.value = value;
        if (el.selectedIndex < 0) el.value = "";
        sheetArt.updateManual(el, rules, owner, parent[k]);
        updateSiblings(el, parent, path, original);
      }
      const act = actions.push((el) => {
        const hit = rules.select(r, el.value, {
          owner,
          character: doc.Data.value,
          catalog: index,
        });
        if (!hit) return;
        for (const key of Object.keys(hit.patch ?? {}))
          if (!Object.hasOwn(original, key)) original[key] = parent[key];
        parent[k] = hit.value;
        if (hit.patch) Object.assign(parent, hit.patch);
        update(el);
      });
      function optionsFor(values) {
        const selected = choice();
        return (
          (values.some((o) => o[0] === selected)
            ? ""
            : '<option value="" selected>' +
              (parent[k] == null || parent[k] === ""
                ? "尚未选择"
                : "保留原来的选择（列表中未找到）") +
              "</option>") + optionList(values, selected)
        );
      }
      // Expand the effect image catalog only for the picker being edited.
      const effectFrame = r.lookup === "effectFrame";
      if (effectFrame) frameChoices.set(String(act), () => optionsFor(opts));
      if (resolver?.choices || r.control === "local") {
        let previousOptions = optionsFor(opts);
        dependentPickers.push(() => {
          const next = optionsFor(listOptions(r.lookup, owner, path));
          if (previousOptions === next) return;
          const el = main.querySelector('select[data-field="' + act + '"]');
          if (!el) return;
          el.innerHTML = previousOptions = next;
          el.dispatchEvent(new Event("choicesupdated"));
        });
      }
      control =
        '<div class="picker">' +
        (opts.length > 4 || r.control === "reference"
          ? '<input type="search" aria-label="筛选' +
            esc(r.name) +
            '" placeholder="搜索名称、编号或来源">'
          : "") +
        (r.lookup === "frame" ? "<select data-role-frames" : "<select") +
        aria +
        ' data-field="' +
        act +
        '">' +
        optionsFor(effectFrame ? opts.filter(([id]) => id === v) : opts) +
        "</select>" +
        '<span class="restore"' +
        (changed() ? "" : " hidden") +
        ">" +
        restore +
        "</span>" +
        '<div class="links">' +
        details() +
        "</div>" +
        (config.follow?.(r, () => parent[k]) ?? "") +
        "</div>";
    } else if (r.control === "toggle") {
      const act = actions.push((el) => {
        parent[k] = el.checked;
        sync();
        updateSiblings(el, parent, path);
      });
      rowsFor(parent)[k] = {
        refresh() {
          main.querySelector('input[data-field="' + act + '"]').checked =
            parent[k];
        },
      };
      control =
        '<input type="checkbox"' +
        aria +
        ' data-field="' +
        act +
        '" ' +
        (v ? "checked" : "") +
        ">";
    } else if (
      ["integer", "decimal", "text", "textarea", "textKey", "dice"].includes(
        r.control,
      )
    ) {
      const mem = (rowsFor(parent)[k] ??= { previous: v }),
        idx = visibleRows.length;
      const row = draft(
        r,
        parent,
        k,
        mem,
        () => $("#number-" + idx)?.querySelector("input,textarea"),
        paint,
      );
      function paint() {
        const box = $("#number-" + idx);
        if (!box) return;
        const invalid = invalidRows.has(mem),
          el = box.querySelector("input,textarea");
        el.setAttribute("aria-invalid", String(invalid));
        const out = box.querySelector("output");
        const result = check(r, el.value, mem.good, parent);
        out.className = invalid ? "bad" : "warn";
        out.textContent = mem.recovered || result.message;
        const reset = box.querySelector("button");
        reset.hidden = !invalid && mem.previous === parent[k];
        reset.title = String(mem.previous ?? "null");
      }
      visibleRows.push({ paint, ...row });
      mem.refresh = () => {
        const el = $("#number-" + idx).querySelector("input,textarea");
        el.value = parent[k] ?? "";
        mem.good = parent[k];
        delete mem.recovered;
        paint();
      };
      const act = actions.push(row.change),
        textField = path.split(/[.\[]/)[0],
        hints =
          k === "TarKey"
            ? catalogs.flatMap(([source, data]) =>
                (data.text[textField] || []).map(
                  ([key, name]) =>
                    '<option value="' +
                    esc(key) +
                    '">' +
                    esc(source + " · " + name) +
                    "</option>",
                ),
              )
            : [],
        attrs =
          aria +
          ' data-field="' +
          act +
          '"' +
          (hints.length ? ' list="keys-' + idx + '"' : ""),
        val = esc(mem.bad ?? v ?? "");
      control =
        '<div class="num" id="number-' +
        idx +
        '">' +
        (r.control === "textarea"
          ? "<textarea " + attrs + ">" + val + "</textarea>"
          : "<input " + attrs + ' value="' + val + '">') +
        (hints.length
          ? '<datalist id="keys-' +
            idx +
            '">' +
            hints.join("") +
            "</datalist><small>仅提示同字段用过的键。共用键可能影响译文。</small>"
          : "") +
        '<output aria-live="polite"></output>' +
        btn("恢复原值", () => {
          parent[k] = mem.good = mem.previous;
          delete mem.recovered;
          invalidRows.delete(mem);
          delete mem.bad;
          mem.refresh();
          sync();
        }) +
        "</div>";
    } else control = "<span>未设置</span>";
    return head + control + "</div>";
  }

  function updateSiblings(el, parent, path, patched = {}) {
    const preference = path.endsWith(".PreferData.Type");
    const refreshKey = rules.field(path)?.refreshKey;
    if (!refreshKey && !preference && !config.hidden && !Object.keys(patched).length)
      return;
    const field = el.closest("[data-path]");
    for (const sibling of field.parentElement.children) {
      const other = sibling.dataset.path;
      if (!other || sibling === field) continue;
      const key = other.split(".").pop();
      if (config.hidden) sibling.hidden = !!config.hidden(other, parent, key);
      if (
        key === refreshKey ||
        Object.hasOwn(patched, key) ||
        (preference && ["Ids", "BuffId", "BuffType"].includes(key))
      ) {
        sibling.innerHTML =
          editor(parent, key, other, parent) +
          sheetArt.slot(other, rules, parent, parent[key]);
        bindSearch(sibling);
        sheetArt.mountFields(sibling);
      }
    }
  }
  function clearErrors(x) {
    if (!x || typeof x !== "object") return;
    for (const v of Object.values(rowsFor(x))) invalidRows.delete(v);
    for (const v of Object.values(x)) clearErrors(v);
  }
  function arrayField(parent, k, path, r) {
    const a = parent[k],
      element = path + "[]";
    const readOnly = r.fixedOrder || rules.locked(r, parent);
    const rule = rules.entryRule(path);
    const values =
      rule?.lookup && adding.has(a)
        ? listOptions(rule.lookup, parent, path)
        : [];
    function append(key) {
      const next = rules.newEntry(path, key, {
        owner: parent,
        character: doc.Data.value,
        catalog: index,
      });
      if (next === undefined) return notice("未能添加，请核对候选。");
      a.push(next);
      config.appended?.(a, path);
      adding.delete(a);
      sync();
      render();
    }
    let template;
    const menu =
      r.templates && Object.keys(r.templates).length > 1
        ? '<select aria-label="新增' +
          esc(r.name) +
          '类型" data-field="' +
          actions.push((el) => (template = el.value)) +
          '">' +
          Object.entries(r.templates)
            .map(
              ([tag, label]) =>
                '<option value="' + esc(tag) + '">' + esc(label) + "</option>",
            )
            .join("") +
          "</select>"
        : "";
    function add() {
      if (rule?.lookup) {
        adding.add(a);
        return render();
      }
      append(template);
    }
    function move(i, j) {
      const memory = rowsFor(a);
      [memory[i], memory[j]] = [memory[j], memory[i]];
      [a[i], a[j]] = [a[j], a[i]];
      sync();
      render();
    }
    function undo() {
      const { i, x, mem } = removed.get(a);
      const pos = Math.min(i, a.length);
      a.splice(pos, 0, x);
      const memory = rowsFor(a);
      memory.length = a.length - 1;
      memory.splice(pos, 0, mem);
      removed.delete(a);
      sync();
      render();
    }
    function pending() {
      if (readOnly || !adding.has(a)) return "";
      const label = esc(r.name);
      const act = actions.push((el) => el.value && append(el.value));
      if (!values.length)
        return (
          '<p class="warn">' +
          (rules.resolvers[rule.lookup]?.empty ??
            "当前范围没有可用候选，请核对引用来源。") +
          btn("取消添加", () => {
            adding.delete(a);
            render();
          }) +
          "</p>"
        );
      return (
        '<div class="picker">' +
        '<input type="search" aria-label="筛选' +
        label +
        '" placeholder="搜索名称、编号或来源">' +
        (rule.lookup === "frame" ? "<select data-role-frames" : "<select") +
        ' aria-label="' + label +
        '" data-field="' +
        act +
        '"><option value="">请选择，选中后添加</option>' +
        (rule.lookup === "frame" ? "" : optionList(values)) +
        "</select>" +
        btn("取消添加", () => {
          adding.delete(a);
          render();
        }) +
        "</div>"
      );
    }
    function entryTitle(i) {
      const x = a[i];
      const label = config.entryLabel?.(x, path);
      if (label) return i + 1 + " · " + label;
      if (r.templates)
        return (
          "第 " +
          (i + 1) +
          " 项 · " +
          (r.templates[gameTypeName(x?.__type)] ?? "其他类型（保留原配置）")
        );
      const id = x && typeof x === "object" ? (x.Id ?? x.ClueKey) : x;
      const kind =
        rule &&
        rules.target(rule, x && typeof x === "object" ? x : parent)?.kind;
      const name =
        kind && id != null
          ? (index.matches(kind, id)[0]?.title ?? x?.Name)
          : enums[rule?.lookup]?.[id];
      return (
        "第 " +
        (i + 1) +
        " 项" +
        (rule?.lookup && id != null
          ? " · " +
            (name && name !== String(id)
              ? name + (typeof id === "number" && kind ? " · " + id : "")
              : id)
          : "")
      );
    }
    const page = config.page?.(a, path);
    return (
      '<section class="list"><div class="row"><strong>' +
      esc(r.name) +
      " · " +
      a.length +
      hint(r) +
      "</strong>" +
      (readOnly
        ? "<small>顺序固定</small>"
        : "<nav>" +
          (removed.has(a) ? btn("撤销删除", undo) : "") +
          menu +
          (adding.has(a) ? "" : btn("＋ 添加", add)) +
          "</nav>") +
      "</div>" +
      "<small>" +
      esc(r.help) +
      "</small>" +
      pending() +
      (page?.nav ?? "") +
      (page?.indices ?? a)
        .map((entry, pos) => {
          const i = page ? entry : pos,
            x = a[i];
          const controls = readOnly
            ? ""
            : (i ? btn("上移", () => move(i, i - 1)) : "") +
              (i + 1 < a.length ? btn("下移", () => move(i, i + 1)) : "") +
              btn(
                "删除",
                () => {
                  clearErrors(x);
                  const mem = rowsFor(a).splice(i, 1)[0];
                  invalidRows.delete(mem);
                  removed.set(a, { i, x, mem });
                  a.splice(i, 1);
                  sync();
                  render();
                },
                "del",
              );
          return (
            '<div class="entry" data-index="' + i + '"><div class="row"><strong data-entry="' +
            (entryLabels.push(() => entryTitle(i)) - 1) +
            '">' +
            esc(entryTitle(i)) +
            "</strong><nav>" +
            controls +
            "</nav></div>" +
            edit(a, i, element, parent) +
            "</div>"
          );
        })
        .join("") +
      "</section>"
    );
  }

  function form(section) {
    entryLabels.length = 0;
    dependentPickers = [];
    frameChoices.clear();
    if (typeof section === "function") return section(groupFields);
    const v = doc.Data?.value;
    if (!v || typeof v !== "object") return "<p>未识别记录，请打开源码。</p>";
    const nav =
      '<nav class="tabs">' +
      btn(config.label, () => switchTo(false), !showing ? "active" : "") +
      btn(
        "八项清单 · " + book.length,
        () => switchTo(true),
        showing ? "active" : "",
      ) +
      "</nav>";
    if (showing) {
      shownPaths.clear();
      function collect(path, value) {
        if (!visible(path)) return;
        shownPaths.add(path);
        if (Array.isArray(value)) {
          for (const child of value) collect(path + "[]", child);
        } else if (value && typeof value === "object") {
          for (const [key, child] of Object.entries(value))
            collect(path + "." + key, child);
        }
      }
      for (const [, keys] of groups)
        for (const key of keys) if (Object.hasOwn(v, key)) collect(key, v[key]);
      return nav + dictionary();
    }

    const sections = groups
      .map(([label, keys], i) => {
        let body = groupFields(v, keys);
        if (!body) return "";

        return (
          '<details class="chapter" id="group-' +
          i +
          '" ' +
          (openGroups.has(i) ? "open" : "") +
          "><summary><b>0" +
          (i + 1) +
          "</b> " +
          label +
          " <small>" +
          keys.filter((k) => visible(k) && Object.hasOwn(v, k)).length +
          " 个字段</small></summary><div>" +
          body +
          "</div></details>"
        );
      })
      .join("");
    return (
      nav +
      '<div id="profile">' +
      preview() +
      "</div>" +
      sheetArt.missing(config.table, v, rules) +
      '<nav class="jump">' +
      groups
        .map(([name, keys], i) =>
          !keys.some((k) => visible(k) && Object.hasOwn(v, k))
            ? ""
            : btn(name, () => {
                const el = $("#group-" + i);
                openGroups.add(i);
                el.open = true;
                el.scrollIntoView();
              }),
        )
        .join("") +
      '</nav><div id="character-warning"></div>' +
      sections
    );
  }
  function switchTo(value) {
    if (showInvalidRow()) return;
    showing = value;
    render();
    window.scrollTo(0, 0);
  }
  window.addEventListener("hashchange", () => {
    if (mode === "form" && (location.hash === "#fields") !== showing)
      switchTo(location.hash === "#fields");
  });

  function mount() {
    if (showing) return mountIndex();
    for (const row of visibleRows) row.bind?.();
    for (const ch of main.querySelectorAll(".chapter")) {
      const i = Number(ch.id.split("-")[1]);
      ch.ontoggle = () => {
        if (ch.open) openGroups.add(i);
        else openGroups.delete(i);
      };
    }
    bindSearch(main);
    sheetArt.mount(main);
    report();
  }
  function bindSearch(root) {
    for (const input of root.querySelectorAll(
      '.chapter input[type="search"]',
    )) {
      const select = input.nextElementSibling;
      let items = Array.from(select.options);
      const frames = select.hasAttribute("data-role-frames") && roleStudio.frameSearch(input, select);
      const expand = frameChoices.get(select.dataset.field);
      if (expand) {
        const prepare = () => {
          select.innerHTML = expand();
          items = Array.from(select.options);
          select.onpointerdown = select.onfocus = input.onfocus = null;
        };
        select.onpointerdown = select.onfocus = input.onfocus = prepare;
      }
      const manual = select.parentNode.querySelector("input[data-field]");
      let original = select.value;
      select.addEventListener("picked", (event) => {
        original = String(event.detail ?? "");
        if (!input.value && !frames) return;
        input.value = "";
        input.oninput();
      });
      select.addEventListener("choicesupdated", () => {
        items = Array.from(select.options);
        original = select.value;
        input.oninput();
      });
      const status = document.createElement("small");
      status.setAttribute("aria-live", "polite");
      select.after(status);
      input.oninput = () => {
        const q = input.value.trim().toLowerCase();
        if (q) {
          const matches = frames ? frames(q) : items.filter(
            (opt) =>
              opt.value &&
              (opt.textContent + " " + opt.value).toLowerCase().includes(q),
          );
          select.replaceChildren(new Option("选择匹配项…", ""), ...matches);
          select.selectedIndex = 0;
          status.textContent =
            matches.length === 1
              ? matches[0].textContent + "，按回车应用"
              : matches.length
                ? "找到 " + matches.length + " 项，选择后应用"
                : "未找到匹配项，原值保留";
        } else {
          if (frames) {
            items = frames("");
            if (!original || !items.length)
              items.unshift(new Option(items.length ? "请选择图片" : input.placeholder, ""));
          }
          select.replaceChildren(...items);
          select.value = manual ? manual.value : original;
          if (select.selectedIndex < 0) select.value = "";
          status.textContent = "";
        }
      };
      if (frames) {
        select.onfocus = input.onfocus = () => {
          if (!input.value) input.oninput();
        };
        if (!original) input.oninput();
      }
      input.onkeydown = (event) => {
        if (event.isComposing || !["Escape", "Enter"].includes(event.key))
          return;
        event.preventDefault();
        event.stopPropagation();
        if (event.key === "Escape") {
          input.value = "";
          input.oninput();
        } else if (input.value.trim() && select.options.length === 2) {
          select.selectedIndex = 1;
          select.dispatchEvent(new Event("input", { bubbles: true }));
          select.dispatchEvent(new Event("change", { bubbles: true }));
        }
      };
      if (manual)
        select.onchange = () => {
          input.value = "";
          input.oninput();
        };
    }
  }
  function report() {
    const v = doc.Data?.value,
      area = $("#character-warning");
    if (!v || !area) return;
    for (const heading of main.querySelectorAll("[data-entry]")) {
      const title = entryLabels[heading.dataset.entry]();
      if (heading.textContent !== title) heading.textContent = title;
    }
    let notes = [];
    for (const update of dependentPickers) update();
    config.warnings?.(v, notes, listOptions);

    area.innerHTML = [...new Set(notes)]
      .map((x) => '<p class="warn">' + esc(x) + "</p>")
      .join("");
  }
  function reveal(el) {
    while (el) {
      if (el.tagName === "DETAILS") el.open = true;
      el = el.parentElement;
    }
  }
  return {
    form, mount, reveal, report, listOptions, draft, check,
    get fieldsOpen() { return showing; },
    openFields: () => switchTo(true),
  };
}

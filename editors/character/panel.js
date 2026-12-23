"use strict";
const characterPanel = (() => {
  const { fields: book, groupNames, enums, columns } = characterBook;
  const refs = {
    角色: "MOD.CharacterData、LocalizationCharacterKeyData.GetSheetKey、LocalizationKeyData.GetTarKey、LocalizationHandler.BuildRuntimeData / GetValue、GameHelper.GetTarSheet；.pi/lib/role-model.ts 与 tools/list-character-art.mjs",
    属性: "MOD.CharacterData、RoleData.LoadConfigData；.pi/lib/character-battle-fields.ts 与 tools/character-battle-data.ts",
    道具: "MOD.CharacterData、RoleData.InitBagItems、RoleData.LoadConfigData；.pi/lib/native-references.ts 的 recordId、.pi/lib/apply-item-fields.ts",
    技能: "MOD.CharacterData、RoleData.LoadConfigData、EExploreSkill；.pi/lib/character-battle-skills.ts 与 native-references.ts",
    AI: "MOD.AI.NpcAI、NpcActionData、RolePreferSelectData；.pi/lib/character-battle-ai.ts、tools/battle-target-preference.ts",
    线索: "MOD.CharacterData.BattleClueOption、GamePlayEvent.Record.SetClueStateOption；.pi/skills/quest-design/SKILL.md",
    预设: "MOD.CharacterPreset、CharacterPresetBasicConfigGroup、CharacterPresetFunctionConfigGroup 及其子组；.pi/lib/role-model.ts。预设下 AI 沿用 AI 结构。",
    格式: "MOD.CharacterData、BaseSheetData 及观察到的 ES3 键。同步、快照和未确认的内部标志只保留。",
  };
  const catalogs = [
    ["游戏本体", characterCandidates.base],
    ["MDJX", characterCandidates.MDJX],
  ];
  const labels = Object.fromEntries(
    Object.entries(characterBook.types)
      .filter(([kind]) => kind !== "clue")
      .map(([kind, ref]) => [kind, ref.label]),
  );
  function summary() {
    return `<details class="guide sources"><summary>离线候选 · 游戏本体 + MDJX　<small>Steam ${characterCandidates.build}　查看数量</small></summary>
    <p>可按名称、编号或来源搜索。请确认玩家拥有 MDJX。当前 Mod 列出已读取的候选，未收录的值仍可保留。</p>
    <table><thead><tr><th>引用目标</th><th>游戏本体</th><th>MDJX</th><th>当前 Mod</th></tr></thead><tbody>
    ${Object.entries(labels)
      .map(
        ([kind, name]) =>
          `<tr><td>${name}</td><td>${characterCandidates.base.values[kind].length}</td><td>${characterCandidates.MDJX.values[kind].length}</td><td>${local[kind].length}</td></tr>`,
      )
      .join("")}
    </tbody></table><p>按来源分别计数。相同编号合并展示，保存时只写原字段的值。未收录的值可保留，也可以在源码中修改。头像和模型旁的说话人仅供查找。</p></details>`;
  }
  const adding = new WeakSet();
  const removed = new WeakMap();
  const removedClues = new WeakMap();
  const entryLabels = [];
  let showing = location.hash === "#fields",
    filter = { q: "", group: "", scope: "", seen: "" },
    openGroups = new Set([0, 3]),
    aiPickers = [];
  const badge = (scope) =>
    '<span class="tag src' +
    { Both: 1, Mod: 2, 游戏本体: 3, 待核: 4, 无: 0 }[scope] +
    '">' +
    scope +
    "</span>";
  function listOptions(lookup, parent, path = "") {
    return index.options(lookup, doc.Data.value, parent, path);
  }
  function check(r, raw, previous, owner) {
    return characterBook.validate(r, raw, previous, {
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
        sync();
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
      } else mem.good = parent[k];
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
      "　·　Mod " +
      r.m +
      "/240　·　游戏本体 " +
      r.g +
      "/205<br>依据　" +
      refs[r.evidence] +
      "</p>"
    );
  }
  function dictionary() {
    return `<section class="dictionary">
 <h2>字段清单 <small>Windows Steam · 27502592</small></h2>
 <div class="numbers"><div><strong>54 / 64</strong>Mod / 合并后的一级字段</div><div><strong>171 / 355</strong>Mod / 合并后的全部路径</div><div><strong>445</strong>扫描的角色文件</div></div>
 <p>点击一行查看八项说明。可定位到表单中首个对应字段。路径中的 [] 表示任一数组元素。Mod 样本包含随包 DLC，出现次数按文件计，含相同副本。出现范围和允许引用的范围分别统计。</p>
 <details class="guide"><summary>怎样读引用范围和候选来源</summary>
 <p>${badge("游戏本体")} 游戏定义的枚举或固定键。 ${badge("Mod")} 当前 Mod，必要时限所属模块。 ${badge("Both")} 游戏本体和当前 Mod 均可提供目标。 ${badge("无")} 直接填写、定义或结构字段。 ${badge("待核")} 证据不足，保留原值。</p>
 <p>表名相对 Assets/Resources/Config。游戏本体候选用相同表名查游戏数据。随包和 DLC 需确认可用性，单独标识来源，不把任意第三方 Mod 混入。角色的行动先按本人已配置的招式过滤，再显示来源。列表内 Type 是表类别，不能用它代替 Id。</p>
 <p>游戏本体和 MDJX 的候选来自 DP 仓离线快照。面板不读取游戏安装目录。目标不在索引时保留原始键，不能推断来源。</p>
 <p>样本组成　开发仓 reference 3、your_mods 5、DLCUGCProject 74、工坊 158、本体 Game/Charator 205。统计每份文本中实际出现的路径，容器、类型键、数组元素分开计，空数组不推断元素。保留 FullConfigData 的字节串，不展开字节内容。未把界面估算的 HP 等当作已存字段。</p>
 <p>八项说明与表单共用 DP 仓的字段规则。格式错误时离开输入框或按回车可恢复上次有效值。找不到引用时给出提示。预设、快照和联机字段暂只读，缺失的字段不自动补齐。</p></details>
 <div class="filters"><input aria-label="搜索字段" placeholder="搜索字段、中文名、表名或来源…" value="${esc(filter.q)}" id="query">
 ${[
   ["group", "全部分组", groupNames],
   ["scope", "全部引用范围", ["游戏本体", "Mod", "Both", "无", "待核"]],
   ["seen", "全部样本", ["Mod 出现", "仅本体出现", "一级字段", "叶子字段"]],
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
             "<option " +
             (filter[key] === v ? "selected" : "") +
             ">" +
             v +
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
              (r.m ? "Mod " + r.m : "仅本体出现") +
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
        '[data-path="' + CSS.escape(path) + '"]',
      );
      if (!field) return notice("当前文件中没有这一项。");
      reveal(field);
      field.scrollIntoView({ block: "center" });
      const control =
        field.querySelector("input[data-field],textarea[data-field]") ||
        field.querySelector("select[data-field]");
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
        m: "Mod 文件数",
        g: "游戏本体文件数",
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
      a.download = "Charator-" + rows.length + ".csv";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 500);
    };
    draw();
  }
  function hint(r) {
    return (
      '<details class="help"><summary>' +
      badge(r.scope) +
      " 字段说明</summary>" +
      evidence(r) +
      "</details>"
    );
  }
  function optionList(opts, current) {
    return opts
      .map(
        ([v, n, s]) =>
          '<option value="' +
          esc(v) +
          '" ' +
          (v === current ? "selected" : "") +
          ">" +
          esc(s + " · " + n + " · " + v) +
          "</option>",
      )
      .join("");
  }
  const shownPaths = new Set();
  function edit(parent, k, path, owner) {
    return (
      '<div tabindex="-1" data-path="' +
      esc(path) +
      '">' +
      editor(parent, k, path, owner) +
      "</div>"
    );
  }
  function editor(parent, k, path, owner) {
    const r =
      characterBook.field(path) ||
      characterBook.field(path.replace(/\[\]$/, ""));
    if (!r) return "<code>" + esc(path) + " · 未识别，原文保留</code>";
    const v = parent[k];
    const locked = characterBook.locked(r, owner);
    if (path === "BattleClueOption" && v === null && !locked) {
      const values = listOptions("clue");
      const apply = (value) => {
        parent[k] = value;
        removedClues.delete(parent);
        sync();
        render();
      };
      const act = actions.push((el) => {
        const hit = characterBook.select(
          characterBook.field(path + ".ClueKey"),
          el.value,
          {
            catalog: index,
            character: parent,
          },
        );
        if (hit)
          apply({
            ClueKey: hit.value,
            SetMultiple: false,
            data: [],
            _baseKey: null,
          });
      });
      return (
        "<fieldset><legend>战斗解锁线索</legend><small>尚未设置。选择后添加一条线索，可再开启多条模式。</small>" +
        (values.length
          ? '<div class="picker"><input type="search" aria-label="筛选战斗线索" placeholder="搜索线索键或名称"><select aria-label="新增战斗线索" data-field="' +
            act +
            '"><option value="">选择当前模块的线索</option>' +
            optionList(values) +
            "</select></div>"
          : "<small>请先选择有线索的模块，或在当前 Mod 中添加线索。</small>") +
        (removedClues.has(parent)
          ? btn("撤销移除", () => apply(removedClues.get(parent)))
          : "") +
        hint(r) +
        "</fieldset>"
      );
    }
    if (
      !locked &&
      r.control === "reference" &&
      ["skill", "model"].includes(r.lookup)
    )
      return referenceField(parent, k, r.lookup, r) + hint(r);
    if (Array.isArray(v)) return arrayField(parent, k, path, r);
    if (v && typeof v === "object") {
      const hide = [
        "CharacterName",
        "CharacterDes",
        "BattleTips[]",
        "CharacterNamePool[]",
      ].includes(path);
      let sub = Object.keys(v).map((key) => edit(v, key, path + "." + key, v));
      if (hide && "InputText" in v)
        return (
          sub.splice(Object.keys(v).indexOf("InputText"), 1)[0] +
          '<details class="meta"><summary>本地化键与附加数据</summary>' +
          sub.join("") +
          "</details>"
        );
      return (
        "<fieldset><legend>" +
        esc(r.name) +
        "</legend><small>" +
        esc(r.help) +
        "</small>" +
        (path === "BattleClueOption" && !locked
          ? btn(
              "移除战斗线索",
              () => {
                removedClues.set(parent, v);
                clearErrors(v);
                parent[k] = null;
                sync();
                render();
              },
              "del",
            )
          : "") +
        sub.join("") +
        hint(r) +
        "</fieldset>"
      );
    }
    const isAi = r.lookup === "own",
      kind = characterBook.target(r, owner)?.kind;
    const choice = isAi ? kind + ":" + v : v;
    const opts = listOptions(r.lookup, owner, path);
    const aria = ' aria-label="' + esc(r.name) + '"';
    const head =
      '<div class="field"><span><strong>' +
      esc(r.name) +
      "</strong> <code>" +
      esc(path) +
      "</code><small>" +
      esc(r.help) +
      "</small></span>";
    let control;
    if (r.control === "derived")
      control = '<code class="keep">' + esc(v) + " · 随行动模式联动</code>";
    else if (locked)
      control =
        '<div><code class="keep">' +
        esc(v ?? "null") +
        " · 只读</code>" +
        links(r, v, owner) +
        "</div>";
    else if (r.control === "mode") {
      const act = actions.push((el) => {
        parent.FixedOrderAction = el.value === "fixed";
        parent.RandomAction = el.value === "random";
        sync();
        render();
      });
      control =
        '<select aria-label="行动模式" data-field="' +
        act +
        '">' +
        [
          ["priority", "按优先权重"],
          ["fixed", "固定顺序"],
          ["random", "随机选招"],
        ]
          .map(
            ([x, n]) =>
              '<option value="' +
              x +
              '" ' +
              ((parent.RandomAction ? "random" : v ? "fixed" : "priority") === x
                ? "selected"
                : "") +
              ">" +
              n +
              "</option>",
          )
          .join("") +
        "</select>";
    } else if (["enum", "reference"].includes(r.control)) {
      const mem = (rowsFor(parent)[k] ??= { previous: v });
      // A selection may also change the action flags or the resource type.
      const original = (mem.original ??= {});
      const restore =
        v !== mem.previous ||
        Object.keys(original).some((key) => parent[key] !== original[key])
          ? btn("恢复原值", () => {
              parent[k] = mem.previous;
              for (const [key, value] of Object.entries(original)) {
                if (value === undefined) delete parent[key];
                else parent[key] = value;
              }
              sync();
              render();
            })
          : "";
      const act = actions.push((el) => {
        const hit = characterBook.select(r, el.value, {
          owner,
          character: doc.Data.value,
          catalog: index,
        });
        if (!hit) return;
        for (const key of Object.keys(hit.patch ?? {}))
          if (!Object.hasOwn(original, key)) original[key] = parent[key];
        parent[k] = hit.value;
        if (hit.patch) Object.assign(parent, hit.patch);
        sync();
        render();
      });
      function optionsFor(values) {
        return (
          (values.some((o) => o[0] === choice)
            ? ""
            : '<option value="" selected>原值 ' +
              esc(v) +
              " · 来源未确认</option>") + optionList(values, choice)
        );
      }
      if (isAi) {
        let previousOptions = optionsFor(opts);
        aiPickers.push((options) => {
          const next = optionsFor(options);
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
        "<select" +
        aria +
        ' data-field="' +
        act +
        '">' +
        optionsFor(opts) +
        "</select>" +
        restore +
        links(r, v, owner) +
        (check(r, v, v, owner).message
          ? '<small class="warn">' +
            esc(check(r, v, v, owner).message) +
            "</small>"
          : "") +
        "</div>";
    } else if (r.control === "toggle") {
      const act = actions.push((el) => {
        parent[k] = el.checked;
        sync();
        render();
      });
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
          sync();
          render();
        }) +
        "</div>";
    } else control = "<code>空值 · 原样保留</code>";
    return head + control + "</div>" + hint(r);
  }

  function clearErrors(x) {
    if (!x || typeof x !== "object") return;
    for (const v of Object.values(rowsFor(x))) invalidRows.delete(v);
    for (const v of Object.values(x)) clearErrors(v);
  }
  function arrayField(parent, k, path, r) {
    const a = parent[k],
      element = path + "[]";
    const readOnly = characterBook.locked(r, parent);
    const rule = characterBook.entryRule(path);
    const values =
      rule?.lookup && adding.has(a)
        ? listOptions(rule.lookup, parent, path)
        : [];
    function append(key) {
      const next = characterBook.newEntry(path, key, {
        owner: parent,
        character: doc.Data.value,
        catalog: index,
      });
      if (next === undefined) return notice("未能添加，请核对候选。");
      a.push(next);
      adding.delete(a);
      sync();
      render();
    }
    function add() {
      if (rule?.lookup) {
        adding.add(a);
        return render();
      }
      append();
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
          (rule.lookup === "own"
            ? "请先在「技能与状态」添加可用的战技或法术。"
            : "当前范围没有可用候选，请核对引用来源。") +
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
        '<select aria-label="' +
        label +
        '" data-field="' +
        act +
        '"><option value="">请选择，选中后添加</option>' +
        optionList(values) +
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
      const id = x && typeof x === "object" ? (x.Id ?? x.ClueKey) : x;
      const kind =
        rule &&
        characterBook.target(rule, path === "AI.CommonActions" ? (x ?? {}) : parent)
          ?.kind;
      const name =
        kind && id != null
          ? (index.matches(kind, id)[0]?.title ?? x?.Name)
          : enums[rule?.lookup]?.[id];
      return (
        "第 " +
        (i + 1) +
        " 项" +
        (rule?.lookup && id != null
          ? " · " + (name && name !== String(id) ? name + " · " : "") + id
          : "")
      );
    }
    return (
      '<section class="list"><div class="row"><strong>' +
      esc(r.name) +
      " · " +
      a.length +
      "</strong>" +
      (readOnly
        ? "<small>仅查看</small>"
        : "<nav>" +
          (removed.has(a) ? btn("撤销删除", undo) : "") +
          (adding.has(a) ? "" : btn("＋ 添加", add)) +
          "</nav>") +
      "</div>" +
      "<small>" +
      esc(r.help) +
      "</small>" +
      hint(r) +
      pending() +
      a
        .map((x, i) => {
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
            '<div class="entry"><div class="row"><strong data-entry="' +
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
  const groups = [
    [
      "资料与外观",
      [
        "CharacterName",
        "CharacterDes",
        "CharacterId",
        "CharacterType",
        "RoleModeName",
        "ModelPathReference",
        "CharacterIconReference",
        "Career",
        "UseNamePool",
        "CharacterNamePool",
        "CharacterTags",
        "CustomTags",
      ],
    ],
    [
      "属性与资源",
      book
        .filter(
          (r) =>
            r.group === groupNames[1] &&
            !r.short.includes(".") &&
            !["AlarmDistance", "CanControlInBattle"].includes(r.short),
        )
        .map((r) => r.short),
    ],
    [
      "背包与装备",
      [
        "BaseWeapon",
        "ItemBagList",
        "ItemEquipmentList",
        "ItemWeaponList",
        "ItemBagBindList",
        "ItemEquipmentBindList",
        "ItemWeaponBindList",
        "ItemPoolList",
        "MinItemCount",
        "MaxItemCount",
      ],
    ],
    [
      "技能与状态",
      [
        "MonsterSkillList",
        "CharacterSkillList",
        "Magiclist",
        "Bufflist",
        "Specialist",
        "SkillSets",
      ],
    ],
    ["战斗与 AI", ["CanControlInBattle", "AlarmDistance", "BattleTips", "AI"]],
    ["线索与格式", ["BattleClueOption", "EditorSheetKey", "__type"]],
  ];
  function form() {
    entryLabels.length = 0;
    aiPickers = [];
    const v = doc.Data?.value;
    if (!v || typeof v !== "object")
      return "<p>未识别角色数据，请打开源码。</p>";
    const nav =
      '<nav class="tabs">' +
      btn("人物编辑", () => switchTo(false), !showing ? "active" : "") +
      btn("八项清单 · 355", () => switchTo(true), showing ? "active" : "") +
      "</nav>";
    if (showing) {
      shownPaths.clear();
      function collect(path, value) {
        if (!characterBook.field(path)) return;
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
    const extra = Object.keys(v).filter(
      (k) => !groups.some((g) => g[1].includes(k)),
    );
    const sections = groups
      .map(([label, keys], i) => {
        let body = keys
          .filter((k) => Object.hasOwn(v, k))
          .map((k) => edit(v, k, k, v))
          .join("");
        if (i === 5 && extra.length)
          body +=
            "<p>以下额外字段保留在源码中，可在清单查阅。</p><code>" +
            esc(extra.join(" · ")) +
            "</code>";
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
          keys.filter((k) => Object.hasOwn(v, k)).length +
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
      summary() +
      '<nav class="jump">' +
      groups
        .map(([name], i) =>
          btn(name, () => {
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
  function asArray(value) {
    return Array.isArray(value) ? value : [];
  }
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
    for (const input of main.querySelectorAll(
      '.chapter input[type="search"]',
    )) {
      const select = input.nextElementSibling;
      let items = Array.from(select.options);
      const manual = select.parentNode.querySelector("input[data-field]");
      let original = select.value;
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
        const matches = items.filter(
          (opt) => opt.value && opt.textContent.toLowerCase().includes(q),
        );
        if (q) {
          select.replaceChildren(new Option("选择匹配项…", ""), ...matches);
          select.selectedIndex = 0;
          status.textContent =
            matches.length === 1
              ? matches[0].textContent + "，按回车应用"
              : matches.length
                ? "找到 " + matches.length + " 项，选择后应用"
                : "未找到匹配项，原值保留";
        } else {
          select.replaceChildren(...items);
          select.value = manual ? manual.value : original;
          if (select.selectedIndex < 0) select.value = "";
          status.textContent = "";
        }
      };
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
    report();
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
    const own = listOptions("own");
    for (const update of aiPickers) update(own);
    if (v.UseNamePool && !v.CharacterNamePool?.length)
      notes.push("名字池已开启，但没有候选名。");
    if (v.MinItemCount > v.MaxItemCount && v.MaxItemCount > 0)
      notes.push("道具抽取下限大于上限，请核对数量。");
    const available = own.map((a) => a[0]);
    for (const group of [
      asArray(v.AI?.CommonActions),
      ...asArray(v.AI?.Strategys).map((s) => asArray(s?.Actions)),
    ])
      for (let action of group || []) {
        if (!action || action.IsThrowItem || action.IsItemUsage) continue;
        const kind = action.IsMagic
          ? "magic"
          : action.IsMonster
            ? "skill"
            : "battle";
        if (!available.includes(kind + ":" + action.Id))
          notes.push(
            "行动「" +
              action.Name +
              "」引用的 " +
              action.Id +
              " 未在角色的可用招式中找到。请核对战斗与 AI。",
          );
      }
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
  return { form, mount, reveal, report, listOptions, draft, check };
})();

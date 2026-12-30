// The same directory and parameter sheet are used for root and nested operations.
function eventFields({
  $,
  modal,
  dialog,
  esc,
  ic,
  btn,
  tool,
  num,
  bank,
  tasks,
  speakerOptions,
  resolve,
  commitEdit,
  locationText,
  model,
  role,
  assembly,
}) {
  const {
    nodes,
    meta,
    type,
    typeId,
    shortId,
    expressionNames,
    token,
    isTalk,
    slotCheck,
    branchName,
    routesOf,
    chPath,
    summaryInfo,
    pretty,
  } = model;
  const { types, structs: fields, enums } = eventCatalog,
    item = bank.Item;
  const tag = (t) => newGameType(t, assembly);
  const defs = new Map(types.map((x) => [x.id, x]));
  const nativeTypes = eventCatalog.nativeTypes;
  const buffEntries = nativeTypes || (typeof buffCatalog === "undefined" ? [] : buffCatalog.types);
  const skill = Object.fromEntries(enums["GamePlayEvent.EExploreSkill"]);
  const reusable = (m) =>
    m.raw?.__type?.startsWith("GamePlayEvent.") && m.par && m.kind !== "branch" && !isTalk(m);
  let stageSend, saveForm;

  const fastType = (x) => {
    const k = quickSteps[shortId(x.id)];
    return k === "task" || (k === "item" && !Object.keys(item).length) ? null : k;
  };
  const quickSteps = {
    NpcEachDialogOption: "talk",
    ShowNarratorOption: "story",
    DelayOption: "wait",
    ShowSelectPanelOption: "choice",
    DiceCheckOption: "dice",
    CheckOption: "check",
    CheckSwitchOption: "switch",
    CustomRandomOption: "random",
    ShowMsgInfoOption: "confirm",
    SaveTaskChainOption: "task",
    AddItemOption: "item",
    ChangeRoleValueOption: "money",
    ListOption: "group",
  };
  const quickNames = {
    talk: "对白 / 台词",
    story: "旁白",
    wait: "等待",
    choice: "玩家选择",
    dice: "技能检定",
    check: "条件判断",
    switch: "按条件选择",
    random: "随机选择",
    confirm: "确认提示",
    task: "任务操作",
    item: "给予物品",
    money: "改变金钱",
    group: "顺序组",
  };
  const frequent = [
    "TaskChainCheck",
    "RecordCheck",
    "N_ItemCheck",
    "HeroAttrCheck",
    "RoomBranchCheck",
    "ClueCheck",
    "RoleMoveStateCheck",
    "RoleRoomCheck",
    "ModuleStageCheck",
    "MoneyCheck",
    "ItemCountCheck",
    "BuffInfoCheck",
    ...Object.keys(quickSteps),
    "ActiveNodeOption",
    "SaveRecordOption",
    "PlayAnimOption",
    "LookToTargetOption",
    "EnterFightOption",
    "EnterRoomOption",
    "PlaySoundOption",
    "ShowFXToNodeOption",
    "RoleMoveRoleNearby",
    "SetClueStateOption",
  ];
  const textMeta = (t) =>
    fields[t]
      ?.filter((f) => f.k !== "IgnoreTextModuleLimit")
      .map(pretty)
      .join(" ") || "";
  const sortedCats = [
    "对话与提示",
    "判断与分支",
    "任务与剧情",
    "人物与队伍",
    "物品与资源",
    "场景与移动",
    "属性与检定",
    "战斗与状态",
    "时间与流程",
    "画面与音效",
    "界面与系统",
    "其他",
  ];
  function stepDirectory(n, which) {
    const rel = which === "before" || which === "after",
      p = rel ? n.par : n;
    stageSend = (step) => addTo(p, step, rel ? num(n) - (which === "before" ? 1 : 0) : undefined);
    chooseType(
      1,
      stageSend,
      locationText(n) + (rel ? (which === "before" ? " · 之前" : " · 之后") : " · 末尾"),
    );
  }
  function conditionDirectory(n) {
    const key = slotCheck(n),
      p = n.path + "." + key;
    if (!key) return;
    chooseType(
      0,
      (o) => {
        if (n.kind === "root" && n.r.single)
          return commitEdit(() => { n.raw[key] = o; }, p);
        const a = n.raw[key] || [];
        commitEdit(
          () => {
            (n.raw[key] ??= []).push(o);
          },
          p + "[" + a.length + "]",
        );
      },
      locationText(n),
    );
  }
  function chooseBuff(kind, apply, only, root, trigger, battle) {
    const directory = battle ? eventCatalog.battleTypes || nativeTypes : nativeTypes;
    const items = [...(directory ? [] : buffLegacyEntries(kind)), ...(directory || buffEntries).filter((x) =>
      x.add && x.k === kind && (!x.root || root) && (x.trigger == null || x.trigger === trigger))]
      .filter((x) => !only || (Array.isArray(only) ? only.includes(x.id) : x.id === only))
      .map((x, i) => ({ ...x, i }));
    chooseType(kind, apply, directory ? "当前事件" : "当前状态事件", null, "全部类型", "", items);
  }
  function chooseType(kind, apply, dest, back, mode = "常用", word = "", buffItems) {
    const noun = kind ? (buffItems ? "效果" : "步骤") : "条件",
      pool = buffItems || types.filter((x) => x.k === kind);
    const filter = (x, g) => {
      if (g === "全部类型") return true;
      if (buffItems) return x.group === g;
      if (g === "常用") return frequent.includes(shortId(x.id));
      if (g === "探索房用过") return x.hits > 0 && !x.id.includes("EmptyBase");
      return x.group === g;
    };
    const groups = buffItems
      ? ["全部类型", ...new Set(pool.map((x) => x.group))]
      : ["常用", "全部类型", "探索房用过", ...sortedCats].filter((g) => pool.some((x) => filter(x, g)));

    const idx = (x) => {
      const k = frequent.indexOf(shortId(x.id));
      return k < 0 ? 999 : k;
    };
    const rank = (x, y) =>
      Number(!!x.reason) - Number(!!y.reason) ||
      Number(x.legacy) - Number(y.legacy) ||
      idx(x) - idx(y) ||
      y.hits - x.hits ||
      x.name.localeCompare(y.name, "zh");
    const corpus = (x) =>
      [
        x.name,
        x.label,
        x.hint,
        x.group,
        x.id,
        textMeta(x.id),
        titleOverride[shortId(x.id)],
        {
          ActiveNodeOption: "灯光 开灯 关灯 显示 隐藏 关闭 开启 物件",
          NpcEachDialogOption: "说话 台词 对话 文字",
          SaveTaskChainOption: "接任务 完成任务 任务阶段",
          TaskChainCheck: "任务进度 任务阶段",
          AddItemOption: "获得物品 奖励",
          HeroAttrCheck: "金币 持有金钱 属性",
          N_ItemCheck: "物品检查 拥有 持有 背包",
          PlayAnimOption: "播放动画 人物动作",
        }[shortId(x.id)],
        quickNames[fastType(x)],
      ]
        .join(" ")
        .toLowerCase();
    modal(
      "添加" + noun,
      '<div class="directory"><div class="dhead"><div class="destination">' +
        esc(dest || "当前事件") +
        '</div><div class="dsrch">' +
        ic("search") +
        '<input id="typeQuery" type="search" placeholder="搜索全部' +
        pool.length +
        " 种" +
        noun +
        '的名称、用途或参数" aria-label="搜索' +
        noun +
        '" value="' +
        esc(word) +
        '">' +
        (kind && !buffItems && !back && nodes.some(reusable) ? tool("make:reuse", "复用已有步骤") : "") +
        '</div></div><div class="dbody"><div class="dcats"></div><div class="dlist"></div></div></div>',
      true,
    );
    dialog.classList.add("library");
    const search = $("#typeQuery"),
      list = $(".dlist");
    const show = () => {
      const term = word.trim().toLowerCase();
      let matches = pool.filter((x) => !term || term.split(/\s+/).every((q) => corpus(x).includes(q)));
      $(".dcats").innerHTML = groups
        .map(
          (g) =>
            '<button class="' +
            (mode === g ? "active" : "") +
            '" aria-pressed="' +
            (mode === g) +
            '" data-cat="' +
            g +
            '">' +
            g +
            "<small>" +
            matches.filter((x) => filter(x, g)).length +
            "</small></button>",
        )
        .join("");
      const subset = matches
        .filter((x) => filter(x, mode))
        .sort(
          (a, b) =>
            (term ? Number(b.name.includes(term)) - Number(a.name.includes(term)) : 0) || rank(a, b),
        );
      list.innerHTML =
        '<div class="dcap"><b>' +
        esc(mode) +
        "</b> · " +
        subset.length +
        " 种" +
        noun +
        (term ? "　搜索「" + esc(word) + "」" : "") +
        "</div>" +
        subset
          .map((x) => {
            let fast = !buffItems && fastType(x);
            let state = x.reason || (x.legacy ? "旧版" : buffItems || x.hits ? "" : "探索房未见实例");
            let name = fast === "talk" ? quickNames.talk : x.name;
            let alt = null;
            return (
              '<div class="drow"><button class="dselect" data-type-index="' +
              x.i +
              '"><span class="dtitle"><strong>' +
              esc(name) +
              "</strong>" +
              (state ? '<small class="dstate">' + state + "</small>" : "") +
              (alt ? "<small>" + esc(alt) + "</small>" : "") +
              '</span><span class="dtext">' +
              esc(x.hint) +
              "</span></button>" +
              (fast && !back && !x.reason
                ? btn("make:" + fast, fast === "money" ? "快速改金钱" : "快速添加", "dquick")
                : "") +
              '<button class="dopen" data-params="1" data-type-index="' +
              x.i +
              '">' +
              (x.reason ? "查看" : fast && !back ? "全部参数" : fields[x.id]?.length ? "设置" : "选择") +
              " ›</button></div>"
            );
          })
          .join("") +
        (!subset.length
          ? '<div class="dzero"><b>没有找到匹配的' +
            noun +
            '</b><p>试试更短的词，或查看全部类型。</p><button id="dreset">查看全部</button></div>'
          : "");
      list.scrollTop = 0;
      if ($("#dreset"))
        $("#dreset").onclick = () => {
          word = search.value = "";
          mode = "全部类型";
          show();
          search.focus();
        };
    };
    $(".dcats").onclick = (e) => {
      let el = e.target.closest("[data-cat]");
      if (el) {
        mode = el.dataset.cat;
        show();
      }
    };
    search.oninput = () => {
      word = search.value;
      mode = word || buffItems ? "全部类型" : "常用";
      show();
    };
    list.onclick = (e) => {
      let el = e.target.closest("[data-type-index]");
      if (!el) return;
      const x = (buffItems || types)[+el.dataset.typeIndex],
        scroll = list.scrollTop;
      function again() {
        chooseType(kind, apply, dest, back, mode, word, buffItems);
        $(".dlist").scrollTop = scroll;
      }
      if (buffItems) {
        if (x.id === "MOD.Buff_ConvertToGameBranchCheck" || x.id === "ItemEvent.Item_ConvertToGameBranchCheck" ||
            x.id === "BattleSkillEvent.ConvertToGameBranchCheck" || x.id === "Initiative_ConvertToGameBranchCheck")
          return chooseType(0, Check => apply({ ...(x.add ? fresh(x.id) : buffLegacyCreate(x.id, kind)), Check }), "剧情条件", again);
        if (!x.add) return apply(buffLegacyCreate(x.id, kind));
        if (!fields[x.id]?.length) return apply(fresh(x.id));
        return editParams(x, null, apply, again);
      }
      const fast = fastType(x);
      if (
        !el.dataset.params &&
        !back &&
        fast &&
        !x.reason &&
        [
          "talk",
          "story",
          "choice",
          "dice",
          "check",
          "random",
          "switch",
          "group",
          "confirm",
          "wait",
        ].includes(fast)
      ) {
        entryForm(fast);
        if (dialog.open && $("#modal .addform")) putBack(again);
      } else editParams(x, null, apply, again);
    };
    show();
    if (back) putBack(back);
    search.focus();
  }
  function putBack(fn) {
    const b = document.createElement("button");
    b.className = "returntypes";
    b.textContent = "‹ 返回";
    b.onclick = fn;
    $(".mh").prepend(b);
  }

  const tableMap = {
    3: "Career",
    4: "Trait",
    5: "Trait",
    6: "Trait",
    7: "Buff",
    8: "Magic",
    9: "Item",
    10: "BattleSkill",
    11: "MonsterBattleSkill",
    12: "Charator",
    13: "RelationSkill",
    14: "GameAchievement",
    15: "MythicalItem",
    16: "Speaker",
    17: "SceneTemplate",
    18: "ExploreInitiativeSkill",
    19: "ExtraAnim",
    20: "PartnerData",
    23: "RoleModel",
    24: "CommonShop",
  };
  const polymorph = {
    BaseSelectData: "ItemAttrSelectPassSelectData",
    "BattleSkillEvent.BattleSkillBaseOption": "BattleSkillEvent.ActiveHUDElementsOption",
  };
  const nativeIds = new Set([...buffEntries, ...(eventCatalog.battleTypes || [])].map(x => x.id));
  function fresh(t, seen = [], buff = nativeIds.has(t)) {
    if (t.startsWith("list:")) return [];
    if (polymorph[t]) return { ...fresh(polymorph[t], seen), __type: tag(polymorph[t]) };
    if (t === "BaseOption" || t === "BaseBranchCheck") return null;
    if (enums[t]) return enums[t][0]?.[0] || 0;
    if (t === "bool") return false;
    if (t === "string" || t === "char") return null;
    if (t.startsWith("Localization")) return localText(null);
    if (t.startsWith("Dictionary")) return {};
    if (/^Vector|^Color|Quaternion/.test(t)) return vector(t);
    if (!fields[t]) return 0;
    if (seen.includes(t)) return null;
    const o = {};
    if (defs.has(t) || (buff && nativeIds.has(t))) o.__type = tag(t);
    for (const v of fields[t]) {
      if (v.list) o[v.k] = [];
      else if (v.def !== undefined && typeof v.def !== "object") o[v.k] = v.def;
      else if (buff && v.t.endsWith("Flags")) o[v.k] = 0;
      else if (
        fields[v.t] &&
        !(buff && v.t === "MOD.DiceCheckElementData") &&
        !v.def &&
        ![
          "Data",
          "ConfigResultFuncs",
          "Target_Role",
          "Target_Node",
          "Target",
          "AudioReference",
          "Target_SelfRole",
          "Target_TarRole",
        ].includes(v.k) &&
        !v.t.startsWith("Localization")
      )
        o[v.k] = null;
      else {
        o[v.k] = fresh(v.t, [...seen, t], buff);
        if (v.def && o[v.k]) Object.assign(o[v.k], v.def);
      }
    }
    if (t === "GamePlayEvent.Drop.AddItemOption" || t === "GamePlayEvent.ChangeRoleValueOption")
      o.Target_Role.IsHero = true;
    if (role && ["GamePlayEvent.NPC.PlayAnimOption", "GamePlayEvent.TimeLine.ShowFXToNodeOption"].includes(t)) {
      Object.assign(o.Target_Role, { IsHero: false, IsUseTriggerElement: true, ShowType: 0 });
      if (t === "GamePlayEvent.NPC.PlayAnimOption") o.SpriteAnimName = role.AnimationList?.[0]?.Key || "";
      else o.FxReference ??= { ReferenceType: 10001, Key: null };
    }
    if (t === "MOD.Buff_StableRoleAnimationOption")
      o.StableAnimationEffectShow.EffectShows = [{
        __type: tag("MOD.PlayRoleAnimationData"), IsSelf: true, SpriteAnimName: "idle",
        Speed: 1, BackToDefault: false, OverrideLoop: true, LoopAnimation: true,
        DelayTime: 0, WaitForCompletion: false,
      }];
    if (t === "TaskChainCheck") {
      o.CheckChainExit = 1;
      o.TaskChainKey = tasks[0]?.key ?? null;
      o.TaskNodeKey = tasks[0]?.nodes[0]?.key ?? null;
    }
    if (t === "HeroAttrCheck") {
      o.EattrType = 106;
      o.Type = 4;
    }
    if (t === "GamePlayEvent.WorkShopExtra.RandomOptionData") o.TarRandomValue = 1;
    if (t === "RoleMoveStateCheck" || t === "RoleRoomCheck") o.IsExit = true;
    if (t === "GamePlayEvent.Record.SaveTaskChainOption+TaskData") {
      o.ChainKey = tasks[0]?.key ?? null;
      o.NodeKey = tasks[0]?.nodes[0]?.key ?? null;
    }
    return o;
  }
  function vector(t) {
    return /^Color/.test(t)
      ? { r: 1, g: 1, b: 1, a: 1 }
      : {
          x: 0,
          y: 0,
          ...(/3|4|Quaternion/.test(t) ? { z: 0 } : {}),
          ...(/4|Quaternion/.test(t) ? { w: 1 } : {}),
        };
  }
  const titleOverride = {
    TaskChainCheck: "任务链进度",
    HeroAttrCheck: "主角属性与金钱",
    N_ItemCheck: "持有物品",
    RoleMoveStateCheck: "角色移动状态",
    ActiveNodeOption: "启用或停用目标",
  };
  function parametersOf(n) {
    if (n.kind === "talk") return;
    const x = n.spec || meta(n.raw);
    if (!x) return;
    editParams(x, n.raw, (o) => {
      const sequence = x.id === "BattleSkillEvent.BatchDiceStageData" && n.par.raw;
      const previous = n.raw.StageKey;
      if (sequence && o.StageKey !== previous &&
          (!o.StageKey?.trim() || sequence.Stages.some(s => s.StageKey === o.StageKey))) {
        const input = $('.pform [data-key="StageKey"] input');
        input.setCustomValidity("请填写一个和其他阶段不同的标识。");
        input.reportValidity();
        input.setCustomValidity("");
        return;
      }
      commitEdit(() => {
        if (x.id === "BattleSkillEvent.BatchDiceSequenceOption" && o.ResolutionMode !== 2) syncBattleCues(o);
        Object.assign(n.raw, o);
        if (sequence?.ResolutionMode === 2 && previous !== o.StageKey)
          syncBattleCues(sequence, previous, o.StageKey);
      }, n.path);
    });
  }
  function editParams(x, source, apply, back) {
    const editing = !!source,
      draft = source ? structuredClone(source) : fresh(x.id),
      readonly = !!x.reason && !editing;
    const buff = !!(x.add || x.edit);
    const batch = x.id === "BattleSkillEvent.BatchDiceSequenceOption";
    if (batch && draft.ResolutionMode === 2) syncBattleCues(draft);
    const noun = x.k ? (buff ? "效果" : "步骤") : "条件",
      caption = titleOverride[shortId(x.id)] || x.name;
    let itemMode = draft.NeedItems?.Ids?.length
      ? "NeedItems"
      : draft.OneOfItems?.Ids?.length
        ? "OneOfItems"
        : "Id";
    let keepY = 0,
      opened = new Set(),
      cache = new Map();
    function draw() {
      const label = editing ? "保存" + noun : "添加" + noun;
      saveForm = () => apply(draft);
      modal(
        (editing ? "编辑" : readonly ? "查看" : "添加") + noun + " · " + caption,
        '<div class="psheet"><div class="pinfo"><b>' +
          esc(x.group) +
          "</b>　" +
          esc(x.hint) +
          (x.legacy ? "　此为旧版类型。" : "") +
          (readonly ? "<strong>　" + x.reason + "，不在当前单机房间新增。</strong>" : "") +
          '</div><div class="pform"></div><div class="pfoot">' +
          (back ? '<button class="pback">‹ 返回</button>' : "") +
          '<span class="spacer"></span>' +
          btn("close", readonly ? "关闭" : "取消") +
          (readonly ? "" : btn("accept", label, "primary")) +
          "</div></div>",
        true,
      );
      dialog.classList.add("paramdlg");
      if (back) $(".pback").onclick = back;
      const form = $(".pform");
      let uid = 0;
      const el = (container, name, cls, text) => {
        let a = document.createElement(name);
        if (cls) a.className = cls;
        if (text != null) a.textContent = text;
        container.append(a);
        return a;
      };
      const b = (p, title, fn, cls = "pbtn") => {
        let a = el(p, "button", cls, title);
        a.type = "button";
        a.onclick = fn;
        return a;
      };
      function field(p, name, key) {
        const r = el(p, "div", "prow");
        r.dataset.key = key;
        const lab = el(r, "label", "plabel", name);
        lab.htmlFor = "pfield" + ++uid;
        return r;
      }
      function attach(r, control, lab) {
        control.id = "pfield" + uid;
        control.setAttribute("aria-label", lab);
        return control;
      }
      function select(p, name, k, v, pairs, cb) {
        const r = field(p, name, k),
          a = attach(r, el(r, "select"), name);
        if (!pairs.some((q) => String(q[0]) === String(v)))
          pairs = [[v ?? "", v == null || v === "" ? "请选择" : String(v)], ...pairs];
        for (let [key, l] of pairs) a.add(new Option(l, String(key)));
        a.selectedIndex = Math.max(
          0,
          pairs.findIndex((q) => String(q[0]) === String(v)),
        );
        a.onchange = () => cb(pairs[a.selectedIndex][0]);
        if (extraHelp[k]) explain(r, extraHelp[k]);
        return r;
      }
      function memo() {
        keepY = form.scrollTop;
        opened = new Set([...form.querySelectorAll("details[open]")].map((a) => a.dataset.loc));
      }
      function update() {
        memo();
        draw();
      }
      function nested(p, title, loc, fn, start = false) {
        let det = el(p, "details", "pgroup");
        det.dataset.loc = loc;
        let hd = el(det, "summary", "", title),
          body = el(det, "div", "pinner");
        const load = () => {
          if (!body.dataset.ready) {
            body.dataset.ready = "1";
            fn(body);
          }
        };
        det.ontoggle = () => {
          if (det.open) load();
        };
        if (opened.has(loc) || (start && !cache.has(loc))) {
          det.open = true;
          load();
        }
        cache.set(loc, true);
        return { det, hd, body };
      }
      function callNested(t, old, set, dest) {
        memo();
        const done = (o) => {
          set(o);
          draw();
        };
        if (old && meta(old)) return editParams(meta(old), old, done, draw);
        chooseType(t === "BaseOption" ? 1 : 0, done, dest, draw);
      }
      function listView(p, o, k, f, name, loc, owner, refOwner = o) {
        const v = o[k] || [],
          typ = f.t;
        const one = { ...f, list: false };
        nested(
          p,
          name + "　" + v.length + " 项",
          loc,
          (body) => {
            v.forEach((it, i) => {
              const wrap = el(body, "div", "pitem"),
                row = el(wrap, "div", "pbar"),
                m = meta(it);
              el(row, "b", "", String(i + 1) + "　" + (m ? m.name : ""));
              if (i)
                b(row, "上移", () => {
                  v.splice(i - 1, 0, v.splice(i, 1)[0]);
                  update();
                });
              if (i + 1 < v.length)
                b(row, "下移", () => {
                  v.splice(i + 1, 0, v.splice(i, 1)[0]);
                  update();
                });
              b(
                row,
                "移除",
                () => {
                  v.splice(i, 1);
                  update();
                },
                "pbtn del",
              );
              control(wrap, v, i, one, loc + "[" + i + "]", owner, name, refOwner);
            });
            const eventType = ["BaseBranchCheck", "BaseOption"].includes(typ);
            b(
              body,
              "＋ 添加" +
                (typ === "BaseOption"
                  ? "步骤"
                  : typ === "BaseBranchCheck"
                    ? "条件"
                    : typ.startsWith("list:")
                      ? "一组"
                      : "一项"),
              () => {
                if (eventType)
                  return callNested(typ, null, (it) => (o[k] ??= []).push(it), caption + " › " + name);
                const it = fresh(typ, [], buff);
                (o[k] ??= []).push(it);
                update();
              },
            );
          },
          false,
        );
      }
      function target(p, v, loc, name) {
        let opts = speakerOptions().filter(([k]) => k !== "narr" && k !== "hero" && k !== "trigger");
        const who = v.IsHero
          ? "hero"
          : v.IsUseTriggerElement
            ? "self"
            : v.TargetNpcKey
              ? "npc"
              : v.TargetNodeKey
                ? "node"
                : v.ShowType === 1
                  ? "node"
                  : v.ShowType === 2
                    ? "npc"
                    : "none";
        select(
          p,
          name,
          "TargetMode",
          who,
          [
            ["none", "未指定"],
            ["hero", "主角"],
            ["self", "触发物件自身"],
            ["npc", "指定人物"],
            ["node", "指定物件"],
          ],
          (q) => {
            v.IsHero = q === "hero";
            v.IsUseTriggerElement = q === "self";
            v.ShowType = q === "node" ? 1 : q === "none" ? 0 : 2;
            if (q !== "npc") v.TargetNpcKey = null;
            if (q !== "node") v.TargetNodeKey = null;
            update();
          },
        );
        if (who !== "npc" && who !== "node") return;
        const key = who === "npc" ? "TargetNpcKey" : "TargetNodeKey";
        plain(
          p,
          v,
          key,
          { t: "string" },
          who === "npc" ? "人物标识" : "物件标识",
          who === "npc" ? opts.map((z) => z[0]) : [...bank.anchors],
        );
      }
      function plain(p, o, k, f, name, options) {
        let v = o[k] ?? (buff ? f.def : undefined),
          r = field(p, name, k),
          num = !["string", "char"].includes(f.t),
          integer = buff && f.t === "int";
        let a = attach(
          r,
          el(r, /内容|说明|提示文字/.test(name) && !num && !options ? "textarea" : "input"),
          name,
        );
        if (a.tagName === "INPUT") {
          a.type = num ? "number" : "text";
          if (num) a.step = integer ? "1" : "any";
        }
        a.value = v ?? "";
        if (options?.length) {
          let d = el(r, "datalist");
          d.id = "s" + uid;
          a.setAttribute("list", d.id);
          for (let s of options)
            d.append(Array.isArray(s) ? new Option(s[1] || s[0], s[0]) : new Option(s, s));
        }
        a.oninput = () => {
          o[k] = integer ? Math.trunc(a.valueAsNumber || 0) : num ? a.valueAsNumber || 0 : a.value;
        };
        if (integer) a.onchange = () => (a.value = o[k]);
        return a;
      }
      function refTable(owner, f, o) {
        if (owner === "MOD.NameToId" || owner === "MOD.NameToIdList") return tableMap[o.Type];
        const k = f.k;
        if (buff) {
          const table = f.ref || buffReference(owner, k, o);
          if (table) return table;
        }
        if (owner.endsWith("TraitOption") && k === "Id") return "Trait";
        if (owner.includes("EnterFightOption") && ["ConfigId", "MonsterCfgIds"].includes(k))
          return "Charator";
        if (/^(Buffs?|BuffId|BuffIds)$/.test(k)) return "Buff";
        if (
          /^(ItemId|ItemIds|Items)$/.test(k) ||
          (/ItemOption$/.test(owner) && ["Id", "Ids", "IdList"].includes(k))
        )
          return "Item";
        if (/^(TraitId|TraitIds|GrowthTraitId)$/.test(k)) return "Trait";
        if (/^(MagicId|MagicIds)$/.test(k)) return "Magic";
      }
      const extraHelp = {
        mode: "先选检定要看哪一类数值，再选择具体的属性或技能。",
        itemMode: "可以检查一件物品、要求带齐清单，或只要求带其中一件。填了物品标签时优先按标签检查。",
        skill: "选择要调整检定数值的技能。",
        number: "填写取走后需要隐藏提示的物品编号。",
      };
      function explain(row, msg) {
        if (!msg || !row) return;
        const group = row.matches(".pgroup");
        const parent = group ? row.querySelector(":scope>summary") : row;
        const note = el(parent, "small", "event-help", msg);
        note.id = "purpose-" + ++helpCount;
        let controls = group ? [parent] : row.querySelectorAll("input,select,textarea,button");
        for (let a of controls) a.setAttribute("aria-describedby", note.id);
      }
      let helpCount = 0;
      function control(p, o, k, f, loc, owner, name, container = o) {
        const before = p.lastElementChild;
        inputControl(p, o, k, f, loc, owner, name, container);
        const current = before ? before.nextElementSibling : p.firstElementChild;
        if (!current) return;
        if (
          Array.isArray(o) &&
          !f.list &&
          fields[f.t] &&
          f.t !== "GamePlayEvent.TargetData" &&
          !f.t.startsWith("Localization") &&
          f.t !== "MOD.NameToId" &&
          f.t !== "MOD.NameToIdList"
        )
          return;
        let info = f.h;
        if (owner === "TaskChainCheck" && k === "CheckChainExit")
          info =
            o.CheckType === 1
              ? "选「符合」要求状态相同，选「不符合」要求状态不同。"
              : o.CheckType === 3
                ? "按这个阶段是否存在来决定能否通过。"
                : "按这条任务链是否存在来决定能否通过。";
        if (!info && f.t === "int" && typeof k === "string" && !f.k)
          info =
            owner === "ItemStorageData" ? "填要隐藏的场景提示序号。" : "填写这项技能检定要调整的数值。";
        if (current.dataset.key === "TargetMode") {
          let role = current.nextElementSibling;
          if (role)
            explain(
              role,
              role.dataset.key === "TargetNpcKey"
                ? "选择房间中的人物，或填入这个人物的标识。"
                : "填写场景物件或定位点的标识。可在物件信息中查看。",
            );
        }
        if (
          Array.isArray(o) &&
          !current.matches(".pgroup") &&
          p.closest(".pgroup") &&
          current.dataset.key !== "TargetMode"
        ) {
          const label = p.closest(".pgroup").querySelector(":scope>summary>.event-help");
          if (label) {
            for (let a of current.querySelectorAll("input,select,textarea,button"))
              a.setAttribute("aria-describedby", label.id);
            return;
          }
        }
        if (!current.querySelector(":scope>.event-help,:scope>summary>.event-help"))
          explain(current, info);
      }
      function inputControl(p, o, k, f, loc, owner, name, container = o) {
        const t = f.t,
          v = o[k] ?? (buff && typeof f.def !== "object" ? f.def : undefined);
        if (buff && t === "MOD.EffectShowBaseData")
          return buffShowFields({ p, o, k, loc, el, b, nested, control, plain, select, explain, update, tag,
            battle: x.id.startsWith("BattleSkillEvent.") || x.id === "MOD.EffectShowData",
            batch: batch || x.id === "BattleSkillEvent.BatchDiceStageData",
            stages: batch && draft.ResolutionMode === 2 && draft.Presentation?.AfterDicePresented?.EffectShow === o
              ? draft.Stages : undefined });
        if (buff && k === "StableAnimationEffectShow") {
          const clip = v?.EffectShows?.[0], target = clip || o;
          plain(p, target, clip ? "SpriteAnimName" : "AnimationName", { t: "string" }, name, buffActionNames());
          const modes = [[true, "循环播放"], [false, "播放一次"]];
          if (clip) modes.unshift(["default", "按人物外观设置"]);
          const loop = select(p, "播放方式", "LoopAnimation",
            clip && !clip.OverrideLoop ? "default" : !!target.LoopAnimation, modes, (value) => {
              if (clip) clip.OverrideLoop = value !== "default";
              if (value !== "default") target.LoopAnimation = value;
            });
          explain(loop, "循环播放会在状态持续期间重复这个动作。");
          return;
        }
        if (role && k === "SpriteAnimName" && o.Target_Role?.IsUseTriggerElement && role.AnimationList?.length)
          return select(p, "播放动作", k, v, role.AnimationList.filter(x => x?.Key)
            .map(x => [x.Key, roleActions.name(x.Key)]), value => (o[k] = value));
        if ((role || owner === "BattleSkillEvent.RemoveBattleRoleOption") && k === "FxReference" && !o.UseFrameEffect) {
          const input = plain(p, { Key: v?.Key || "" }, "Key", { t: "string" }, "播放特效",
            sheetPanel.listOptions("roleFx"));
          input.oninput = () => { o[k] = { ReferenceType: 10001, ...o[k], Key: input.value || null }; };
          return;
        }
        if (owner === "BattleSkillEvent.PlayRoleAnimationOption" && k === "SpriteAnim")
          return plain(p, o, k, f, name, buffActionNames());
        if (owner === "BattleSkillEvent.SwitchRoleModelOption" && k === "RoleModelName")
          return plain(p, o, k, f, name, sheetPanel.listOptions("model"));
        if (buff && t === "string" && f.ref === "roleFx")
          return plain(p, o, k, f, name, sheetPanel.listOptions(f.ref));
        if (buff && (k === "AudioReference" || k === "OverHeadReferenece" || k === "CloseupReference")) {
          const sound = k === "AudioReference", lookup = sound ? "sound" : k === "CloseupReference" ? "closeup" : "portrait";
          const input = plain(p, { Key: v?.Key || (sound && o.AudioRes) || "" }, "Key", { t: "string" },
            sound ? "音效" : lookup === "portrait" ? "指定头像" : "特写", sheetPanel.listOptions(lookup));
          input.oninput = () => {
            o[k] = { ...o[k], ReferenceType: sheetBook.types[lookup].resource, Key: input.value || null };
            if (sound && o.AudioRes) o.AudioRes = null;
          };
          return;
        }
        if (f.list) return listView(p, o, k, f, name, loc, owner, container);
        if (t.startsWith("list:"))
          return listView(p, o, k, { ...f, list: true, t: t.slice(5) }, name, loc, owner);
        if (t === "BaseOption" || t === "BaseBranchCheck") {
          let row = el(p, "div", "pchild");
          el(row, "span", "", meta(v)?.name || name);
          if (v && meta(v)) el(row, "small", "", summaryInfo(v) || meta(v).hint);
          b(row, v ? "编辑" : "＋ 设置", () => callNested(t, v, (it) => (o[k] = it), name));
          if (v && !Array.isArray(o))
            b(
              row,
              "移除",
              () => {
                o[k] = null;
                update();
              },
              "pbtn del",
            );
          return;
        }
        if (
          t === "bool" &&
          k === "IsExit" &&
          ["RoleMoveStateCheck", "RoleRoomCheck", "RoomBranchCheck"].includes(owner)
        )
          return select(
            p,
            "判断方式",
            k,
            !!v,
            [
              [true, "符合"],
              [false, "不符合"],
            ],
            (z) => (o[k] = z),
          );
        if (t === "bool") {
          const r = field(p, name, k),
            a = attach(r, el(r, "input"), name);
          a.type = "checkbox";
          a.checked = !!v;
          a.onchange = () => {
            o[k] = a.checked;
            if (typeof changeBattleSwitch === "function") changeBattleSwitch(owner, k, o);
            if (
              buff ||
              [
                "UseCustomWorldKey",
                "IsRemove",
                "CustomBattleCotent",
                "CustomEnemyWave",
                "CanEscape",
                "IsCustomPlayContent",
                "UseConfigId",
                "CustomCheckData",
                "EnableObserver",
                "EnableNetworkBattle",
                "IsPseudorandom",
                "AgainSamePseudorandomResult",
                "NeedSkillPoint",
                "isUseTargetRole",
                "DisableResultFuncs",
              ].includes(k)
            )
              update();
          };
          return;
        }
        if (enums[t]) {
          const choices =
            owner === "TaskChainCheck" && k === "CheckChainExit" && o.CheckType === 1
              ? [
                  [1, "符合"],
                  [0, "不符合"],
                ]
              : owner === "MOD.Item_ChangeBattleDiceResult" && k === "ChangeType"
                ? enums[t].filter(([id]) => id === 1 || id === 2)
                : enums[t];
          return select(p, name, k, v ?? choices[0]?.[0], choices, (z) => {
            o[k] = z;
            if (typeof battleCheckChange === "function") battleCheckChange(owner, k, o);
            if (typeof changeStageAdjustment === "function") changeStageAdjustment(owner, k, o);
            if (batch && k === "ResolutionMode" && z === 2) syncBattleCues(draft);
            if (
              buff ||
              [
                "CheckType",
                "TargetType",
                "Type",
                "RecordType",
                "State",
                "CheckChainExit",
                "CheckChainState",
              ].includes(k)
            )
              update();
          });
        }
        if (
          t === "string" &&
          ["TaskChainKey", "ChainKey", "TaskNodeKey", "NodeKey", "SubTaskDataNodeKey"].includes(k) &&
          (owner === "TaskChainCheck" || owner.endsWith("+TaskData"))
        ) {
          const ch = tasks.find((a) => a.key === (o.TaskChainKey || o.ChainKey)),
            isChain = k.endsWith("ChainKey"),
            set = isChain ? tasks : ch?.nodes || [];
          if (!set.length) return plain(p, o, k, f, name);
          return select(
            p,
            name,
            k,
            v,
            [[null, "未指定"], ...set.map((z) => [z.key, z.name || z.key])],
            (z) => {
              o[k] = z;
              if (isChain) {
                o[k === "ChainKey" ? "NodeKey" : "TaskNodeKey"] =
                  tasks.find((a) => a.key === z)?.nodes[0]?.key || null;
                if (k === "ChainKey") o.SubTaskDataNodeKey = null;
                update();
              }
            },
          );
        }
        if (t.startsWith("Dictionary")) {
          const d = v || {},
            isList = t.includes("List");
          nested(p, name + "　" + Object.keys(d).length + " 项", loc, (body) => {
            for (const [key, y] of Object.entries(d)) {
              const bar = el(body, "div", "pitem"),
                rename = (z) => {
                  if (String(z) !== key && !(z in d)) {
                    d[z] = y;
                    delete d[key];
                  }
                  update();
                };
              if (t.includes("EExploreSkill"))
                select(bar, "技能", "skill", +key, enums["GamePlayEvent.EExploreSkill"], rename);
              else {
                const r = field(bar, "编号", "number"),
                  a = attach(r, el(r, "input"), "编号");
                a.type = "number";
                a.value = key;
                a.onchange = () => rename(a.value);
                explain(r, extraHelp.number);
              }
              control(
                bar,
                d,
                key,
                {
                  t: "int",
                  list: isList,
                  h:
                    owner === "ItemStorageData"
                      ? "填要隐藏的场景提示序号。"
                      : "填写这项技能检定要调整的数值。",
                },
                loc + key,
                owner,
                owner === "ItemStorageData" ? "隐藏提示序号" : "检定调整量",
              );
              b(
                bar,
                "移除",
                () => {
                  delete d[key];
                  update();
                },
                "pbtn del",
              );
            }
            b(body, "＋ 添加一项", () => {
              let n = t.includes("EExploreSkill")
                ? enums["GamePlayEvent.EExploreSkill"].find((z) => !(z[0] in d))?.[0]
                : 0;
              if (n == null) return;
              while (n in d) n++;
              (o[k] ??= {})[n] = isList ? [] : 0;
              update();
            });
          });
          return;
        }
        if (t.startsWith("Localization")) {
          const r = field(p, name, k),
            a = attach(r, el(r, "textarea"), name);
          a.value = v?.InputText ?? "";
          a.oninput = () => {
            (o[k] ??= localText("")).InputText = a.value;
          };
          return;
        }
        if (fields[t] || /^Vector|^Color|Quaternion/.test(t)) {
          const nestedType = typeId(v) || polymorph[t] || t;
          if (v && !fields[nestedType] && fields[t]) {
            el(p, "p", "phelp", name + "暂不支持编辑，保存时会保留原值。");
            return;
          }
          if ((t === "MOD.NameToId" || t === "MOD.NameToIdList") && tableMap[f.def?.Type] && v) {
            const child = t === "MOD.NameToId" ? "Id" : "Ids";
            return control(
              p,
              v,
              child,
              { t: "int", k: child, list: child === "Ids", h: f.h },
              loc + "." + child,
              t,
              name,
              { Type: f.def.Type },
            );
          }
          if (!v) {
            const r = field(p, name, k);
            b(r, "＋ 设置", () => {
              memo();
              o[k] = fresh(t, [], buff);
              if (f.def && typeof f.def === "object") Object.assign(o[k], f.def);
              opened.add(loc);
              cache.delete(loc);
              const y = form.scrollTop;
              draw();
              const det = [...$(".pform").querySelectorAll("details")].find(
                (a) => a.dataset.loc === loc,
              );
              if (det) det.open = true;
              $(".pform").scrollTop = y;
            });
            return;
          }
          if (t === "GamePlayEvent.TargetData") return target(p, v, loc, name);
          if (Array.isArray(o) && fields[nestedType]) return render(p, v, nestedType, loc);
          nested(
            p,
            name + (nestedType === "BattleSkillEvent.ActiveHUDElementsOption" ? " · 战斗状态栏" : ""),
            loc,
            (body) => {
              if (fields[nestedType]) render(body, v, nestedType, loc, o, k);
              else
                for (let key of Object.keys(vector(t))) {
                  plain(
                    body,
                    v,
                    key,
                    { t: "float" },
                    {
                      r: "红",
                      g: "绿",
                      b: "蓝",
                      a: "透明度",
                      x: "横向",
                      y: "纵向",
                      z: "深度",
                      w: "第四分量",
                    }[key],
                  );
                  explain(
                    body.lastElementChild,
                    {
                      r: "调整颜色里的红色分量。",
                      g: "调整颜色里的绿色分量。",
                      b: "调整颜色里的蓝色分量。",
                      a: "数值越小越透明。",
                      x: "调整水平方向的数值。",
                      y: "调整竖直方向的数值。",
                      z: "调整前后方向的数值。",
                      w: "这是旋转的一部分，通常沿用原值。",
                    }[key],
                  );
                }
              if (!Array.isArray(o) && owner !== "MOD.ExDiceData" && !["Data", "ConfigResultFuncs", "AudioReference"].includes(k))
                b(
                  body,
                  "取消设置",
                  () => {
                    o[k] = null;
                    update();
                  },
                  "pbtn del",
                );
            },
            !!polymorph[t] || Array.isArray(o) || t.startsWith("MOD.NameToId") || (buff && k === "DialogData"),
          );
          return;
        }
        const table = refTable(owner, f, container);
        if (t !== "string" && table && bank[table] && Object.keys(bank[table]).length) {
          const a = Object.entries(bank[table])
            .map(([id, l]) => [Number(id), l + " · " + id])
            .filter((z) => Number.isFinite(z[0]) && z[0] !== 0);
          const refresh = (owner === "GamePlayEvent.Drop.AddItemOption" && k === "Id") ||
            (buff && (k === "ExecutionSkillId" || k === "BeforeExecutionSkillId"));
          const zero = k === "ExecutionSkillId" ? "直接伤害" :
            buff && (k === "ControlledBuffId" || k === "CandidateBuffId") ? "当前状态" : "未指定";
          const choices = [[0, zero], ...a],
            row = select(p, name, k, v ?? 0, choices, (q) => {
              o[k] = q;
              if (refresh) update();
            });
          if (a.length > 45) {
            const sel = row.querySelector("select"),
              group = el(row, "div", "pref"),
              input = el(group, "input");
            input.type = "search";
            input.placeholder = "搜索名称或编号";
            input.setAttribute("aria-label", "搜索" + name);
            group.append(sel);
            input.oninput = () => {
              let term = input.value.trim().toLowerCase();
              const matches = choices.filter(
                (z) => z[1].toLowerCase().includes(term) || z[0] === (o[k] ?? v ?? 0),
              );
              sel.replaceChildren(
                ...matches.map((z) => new Option(z[1], z[0], false, z[0] === (o[k] ?? v ?? 0))),
              );
              sel.onchange = () => {
                o[k] = Number(sel.value);
                if (refresh) update();
              };
            };
          }
          const kind = Object.keys(sheetBook.types).find((key) => sheetBook.types[key].page === table);
          if (kind && project) {
            const links = el(row, "div", "event-links");
            const refresh = () => {
              const key = Number(row.querySelector("select").value);
              links.replaceChildren();
              for (const file of projectRows(kind, key)) {
                const target = b(links, "打开「" + (file.name || key) + "」 ↗", () =>
                  go(kind, key, file.file),
                );
                target.dataset.link = kind;
              }
            };
            row.addEventListener("change", refresh);
            refresh();
          }
          return row;
        }
        const suggestions = {
          WorldKey: bank.records,
          CustomWorldKey: bank.records,
          RoomKey: bank.rooms,
          RoomKeys: bank.rooms,
          ClueKey: bank.clues,
          OpenKey: bank.shops,
          EndingKey: bank.endings,
          TargetNodeKey: bank.anchors,
          RoleKey: speakerOptions()
            .slice(3)
            .map((z) => z[0]),
        }[f.k];
        plain(p, o, k, f, name, suggestions);
      }

      function render(p, o, t, path, parent, key) {
        let defs = fields[t] || [];
        if (x.id === "MOD.Buff_RoleAttrTransferOption") {
          if (t === "MOD.ChangeAttrData")
            defs = defs.filter((f) => ["RoleAttrs", "RoleExAttrs", "RoleSkills"].includes(f.k));
          if (t.startsWith("RoleParamVariableData<"))
            defs = defs.filter((f) => f.k === "Type" || f.k === "Value").map((f) =>
              f.k === "Value" ? { ...f, l: "转移数量", h: "填写要从转出方交给接收方的数量。正数和负数的效果相同。" } : f);
        }
        if (buff && t === "GamePlayEvent.TimeLine.DialogBoxData") {
          const labels = {
            Localization_DesKey: "台词", Override_Localization_Name: "这句台词显示的名字",
            Time: "停留时间（秒）", Expression: "头像表情", HeadIconStr: "表情关键词",
            OverrideSpeaker: "指定配音人",
          };
          const order = Object.keys(labels);
          defs = [
            ...order.map((k) => ({ ...defs.find((f) => f.k === k), l: labels[k] })),
            ...defs.filter((f) => !order.includes(f.k)),
          ];
        }
        let output = 0;
        const targetType =
          buff && parent && key.endsWith("TargetAddData") ? buffTargetType(parent, key) : undefined;
        let hidden;
        if (buff) {
          hidden = buffModeFields(t, o, (label, field, value, choices, change) => {
            output++;
            const row = select(p, label, field, value, choices, (v) => {
              change(v);
              update();
            });
            explain(row, buffModeHelp[label]);
          });
        }
        if (t === "HeroAttrCheck" || t === "ItemEvent.RoleAttrCheck" || t === "BattleSkillEvent.TargetAttrCheck") {
          const slots = ["EattrType", "EheroType", "EskillType"],
            slot = slots.find((q) => o[q]) || slots[0];
          select(
            p,
            "属性来源",
            "mode",
            slot,
            slots.map((z) => [z, pretty(defs.find((f) => f.k === z))]),
            (z) => {
              for (let k of slots)
                o[k] = k === z ? enums[defs.find((f) => f.k === k).t].find((a) => a[0])?.[0] || 0 : 0;
              update();
            },
          );
        }
        if (t === "N_ItemCheck") {
          select(
            p,
            "检查物品",
            "itemMode",
            itemMode,
            [
              ["Id", "指定一件"],
              ["NeedItems", "清单里的物品都要有"],
              ["OneOfItems", "有其中一件即可"],
            ],
            (z) => {
              itemMode = z;
              if (z !== "Id" && o.Id) o.Id.Id = 0;
              for (let y of ["NeedItems", "OneOfItems"]) if (z !== y && o[y]) o[y].Ids = [];
              if (!o[z]) o[z] = z === "Id" ? { Type: 9, Id: 0 } : { Type: 9, Ids: [] };
              update();
            },
          );
        }
        for (const f of defs) {
          const k = t === "GamePlayEvent.OptionData" && f.k === "ConfigFuncs" ? eventStepsField(o) : f.k;
          if (buff && (hidden.has(k) || !buffFieldVisible(t, k, o, targetType))) continue;
          if (buff && typeof growthFieldVisible === "function" && !growthFieldVisible(t, k, o)) continue;
          if (o === draft && t === "GamePlayEvent.Skill.SkillCompareOption" && ["ConfigSucOpt", "ConfigFailOpt"].includes(k)) continue;
          if (t === "GamePlayEvent.Battle.ConvertToBattleSkillOption" && k === "List" && typeof battleEventRow === "function") continue;
          if (k === "IgnoreTextModuleLimit" && t.endsWith(".NpcEachDialogOption")) continue;
          let l =
            {
              IsUnBlock: "播放时继续执行后续步骤",
              IsUnblockThread: "执行期间可以继续下一步",
              IsEndToDefault: "结束后恢复默认动作",
              EnableObserver: "使用观战位置",
              ObserverDatas: "观战位置",
              Target_Role: "目标人物",
              BattleSceneKey: "战斗场景",
              BattleSceneBranchIndex: "战斗场景分支（从 0 开始）",
              MonsterCfgIds: "从人物配置选择敌人",
              Target_EnemyKeys: "选用房间里的人物",
              SpriteAnimName: "动作名称",
              ConfigGetCallBack: "取出后执行",
            }[k] || pretty(f);
          if (t === "N_ItemCheck" && ["Id", "NeedItems", "OneOfItems"].includes(k)) {
            if (k !== itemMode) continue;
            l = "物品";
          }
          if (
            t === "GamePlayEvent.Drop.AddItemOption" &&
            ((k === "Id" && o.Ids?.length) || (k === "Ids" && o.Id))
          )
            continue;
          if (t === "TaskChainCheck" && k === "CheckNodeState") l = "阶段状态";
          if (t === "TaskChainCheck") {
            const mode = o.CheckType;
            if (
              (k === "TaskNodeKey" && mode < 2) ||
              (k === "CheckChainState" && mode !== 1) ||
              (k === "CheckNodeState" && mode !== 2) ||
              (k === "CheckChainExit" && mode === 2)
            )
              continue;
            if (k === "CheckChainExit" && mode === 1) l = "状态要求";
          }

          if (t === "GamePlayEvent.NPC.EnterFightOption") {
            if (
              !o.CustomBattleCotent &&
              ["CustomEnemyWave", "WaveTriggerOptions", "EnemyRecordKeys", "BattleTriggerKeys"].includes(
                k,
              )
            )
              continue;
            if (
              ["BossPhaseTransitions", "CustomWaveMonsters"].includes(k) &&
              (!o.CustomBattleCotent || !o.CustomEnemyWave)
            )
              continue;
            if (
              ["MonsterCfgIds", "Target_EnemyKeys"].includes(k) &&
              (!o.CustomBattleCotent || o.CustomEnemyWave)
            )
              continue;
            if (
              (!o.IsCustomPlayContent && k === "Target_PlayKeys") ||
              (!o.CanEscape && ["ConfigEscape_Opt", "DisableEscapeEnemy"].includes(k)) ||
              (!o.EnableObserver && k === "ObserverDatas") ||
              (!o.CustomCheckData && k === "CheckData") ||
              (!o.EnableNetworkBattle && k === "NetworkTargetFilter")
            )
              continue;
            if (k === "CustomBattleCotent") l = "自己指定敌人";
            if (k === "CustomEnemyWave") l = "分多批出场";
            if (k === "ConfigSuc_Opt") l = "获胜后执行";
            if (k === "ConfigFail_Opt") l = "战败后执行";
            if (k === "ConfigEscape_Opt") l = "逃脱后执行";
          }
          if (
            t.endsWith("+CustomWaveEnemyData") &&
            (o.UseConfigId ? k === "EnemyTargetData" : k === "ConfigId")
          )
            continue;
          if (t === "GamePlayEvent.DiceCheckOption") {
            if (
              (!o.NeedSkillPoint && k === "PassSkillPoint") ||
              (!o.isUseTargetRole && k === "Target_Role") ||
              (!o.IsPseudorandom &&
                [
                  "PseudorandomResultList",
                  "AgainSamePseudorandomResult",
                  "AgainPseudorandomResultList",
                ].includes(k)) ||
              (o.AgainSamePseudorandomResult && k === "AgainPseudorandomResultList") ||
              (k === "ConfigResultFuncs" && (o.DisableResultFuncs || legacyDiceResults(o)))
            )
              continue;
          }
          if (t === "GamePlayEvent.TextParserOption") {
            if (k === "List") continue;
            if (k === "Content") {
              el(p, "p", "phelp", "这里只编辑实际执行的步骤。原始文本和解析记录保留不变。");
              if (o.Content) el(p, "pre", "phelp", o.Content);
              continue;
            }
            if (k === "OptLines") l = "实际执行的步骤";
          }
          if (
            (t === "HeroAttrCheck" || t === "ItemEvent.RoleAttrCheck" || t === "BattleSkillEvent.TargetAttrCheck") &&
            ["EattrType", "EheroType", "EskillType"].includes(k) &&
            k !== (["EattrType", "EheroType", "EskillType"].find((q) => o[q]) || "EattrType")
          )
            continue;
          if (
            t === "GamePlayEvent.TimeLine.ActiveNodeOption" &&
            ((k === "SceneTargetPath" && !o.TargetType) || (k === "Target_Node" && o.TargetType))
          )
            continue;
          if (
            t === "GamePlayEvent.ShowSelectPanelOption" &&
            ((k === "Options" && o.NOptions != null) ||
              (k === "NOptions" && o.NOptions == null && o.Options != null))
          )
            continue;
          if (
            t === "GamePlayEvent.Helper.ListOption" &&
            ((k === "ConfigOpts" && !o.ConfigOpts?.length) ||
              (k === "ConfigBaseOpts" && o.ConfigOpts?.length))
          )
            continue;
          if (t === "RecordCheck" || t === "GamePlayEvent.Record.SaveRecordOption") {
            const group = o.RecordType ?? o.Type;
            if (
              (k === "ElementKey" && group !== 0) ||
              (k === "PlayerRecordKey" && group !== 2) ||
              (["WorldKey", "UseCustomWorldKey", "CustomWorldKey"].includes(k) && group !== 1) ||
              (k === "WorldKey" && o.UseCustomWorldKey) ||
              (k === "CustomWorldKey" && !o.UseCustomWorldKey) ||
              (t === "RecordCheck" && k === "Value" && o.State <= 1)
            )
              continue;
          }
          output++;
          control(p, o, k, f, path + "." + k, t, l);

          if (
            t === "TaskChainCheck" &&
            k === "CheckChainExit" &&
            o.CheckType === 1 &&
            o.CheckChainState === 4 &&
            !o.CheckChainExit
          )
            el(p, "p", "phelp", "在这个版本里，选择“不符合”和“未开始”会始终通过。");
        }
        if (!output) el(p, "div", "noparams", "这一项没有需要填写的参数。");
      }
      render(form, draft, x.id, x.id);
      if (readonly)
        form.querySelectorAll("button,input,select,textarea").forEach((v) => (v.disabled = true));
      form.scrollTop = keepY;
    }
    draw();
  }
  const localText = (InputText) => ({ TarKey: "", SheetKey: "", InputText, Characteristic: null });
  const optsHTML = (opts, v) =>
    opts
      .map(
        ([key, label]) =>
          '<option value="' +
          esc(key) +
          '" ' +
          (String(key) === String(v) ? "selected" : "") +
          ">" +
          esc(label) +
          "</option>",
      )
      .join("");
  const selectBox = (id, label, opts, val) =>
    "<label>" + esc(label) + '<select id="' + id + '">' + optsHTML(opts, val) + "</select></label>";
  const inputBox = (id, label, value = "", kind = "text") =>
    "<label>" +
    esc(label) +
    '<input type="' +
    kind +
    '" id="' +
    id +
    '" value="' +
    esc(value) +
    '"></label>';
  const wordsBox = (id, label, value) =>
    "<label>" + esc(label) + '<textarea rows="3" id="' + id + '">' + esc(value) + "</textarea></label>";
  function quickHelp() {
    const notes = {
      answer: "玩家看到这行字后，可以选择这项回答。",
      tipline: "提示这项选择的要求或后果。留空就不显示提示。",
      weight: "和其他分支相比，权重越大越容易被抽中。",
      skillset: "用所选技能投骰，例如用观察寻找隐藏的线索。",
      luck: "检定时，允许玩家花费幸运再试一次。",
      split: "决定是否让大成功和大失败进入各自的分支。",
      a1: $("#message") ? "玩家按这个按钮时，执行第一组步骤。" : "输入玩家可以选择的第一项回答。",
      a2: $("#message")
        ? "玩家按这个按钮时，执行第二组步骤。"
        : "输入另一项回答。创建后还可以继续添加。",
      narrator: "填写环境描述或剧情说明，不需要指定说话人。",
      time: "先等这么多秒，再执行下一步。例如 0.5 表示半秒。",
      number: "填 10 给玩家 10 金币，填 -10 扣除 10 金币。",
      reward: "选择玩家在这里获得的物品。",
      message: "写明要让玩家确认什么，例如「现在离开博物馆吗？」",
      what: "先选要复制的步骤种类。",
      which: "选择从哪个事件复制，下面会显示这一步的内容。",
      condtype: "选择决定事件能否继续的条件。",
      judge: "决定选中的条件在什么情况下算满足。",
      amount: "填写要比较的数值。",
      itm: "选择要检查玩家是否持有的物品。",
      ckey: "填要核对的名称，和原记录保持一致。",
      actor: "选择要检查位置的人物。",
    };
    for (let a of $("#pop").querySelectorAll(".addform label :is(select,input,textarea)[id]"))
      if (notes[a.id]) helpFor(a.id, notes[a.id]);
  }
  function askForm(title, fields, action, fn) {
    saveForm = fn;
    modal(
      title,
      '<div class="addform">' +
        fields +
        '<div class="row">' +
        btn("close", "取消") +
        btn("accept", action, action.includes("删除") ? "remove" : "primary") +
        "</div></div>",
    );
    quickHelp();
  }
  function val(id) {
    return $("#" + id).value.trim();
  }
  function need(id) {
    let a = $("#" + id);
    if (!val(id)) {
      a.focus();
      a.setCustomValidity("请先填写这里。");
      a.reportValidity();
      a.oninput = () => a.setCustomValidity("");
      return false;
    }
    return true;
  }
  function getOwner(path) {
    let i = path.lastIndexOf(".");
    return [resolve(path.slice(0, i)), path.slice(i + 1)];
  }
  function addTo(n, step, index) {
    const p = n.stepsPath;
    if (!p) return;
    if (n.single) {
      const [parent, k] = getOwner(p),
        first = parent[k];
      if (!first) return commitEdit(() => (parent[k] = step), p);
      const group = {
        __type: tag("GamePlayEvent.Helper.ListOption"),
        ConfigOpts: [],
        ConfigBaseOpts: [first],
      };
      group.ConfigBaseOpts.splice(index ?? 1, 0, step);
      return commitEdit(() => (parent[k] = group), p + ".ConfigBaseOpts[" + (index ?? 1) + "]");
    }
    // An item can stage its first step before the group is attached to the document.
    const [o, k] = n.kind === "root" && p === n.path + "." + n.r.steps
        ? [n.raw, n.r.steps] : getOwner(p),
      dest = o?.[k] || [],
      i = index ?? dest.length;
    if (!o && n.par?.kind === "dice")
      return commitEdit(() => {
        (n.par.raw.ConfigResultFuncs ??= {})[k] = [step];
      }, p + "[0]");
    commitEdit(
      () => {
        if (!o[k]) o[k] = dest;
        dest.splice(i, 0, step);
      },
      p + "[" + i + "]",
    );
  }
  function roleValue(d) {
    const t = d.Target_Role;
    return d.IsNarrator
      ? "narr"
      : t?.IsHero
        ? "hero"
        : t?.IsUseTriggerElement
          ? "trigger"
          : t?.TargetNpcKey || t?.TargetNodeKey || "当前人物";
  }
  function sentenceFields(d) {
    const opt = (id, label, on, yes, no) =>
      selectBox(
        id,
        label,
        [
          ["1", yes],
          ["0", no],
        ],
        on ? "1" : "0",
      );
    const pair = (a, b) => '<div class="sentence-pair">' + a + b + "</div>";
    const expr = Array.from({ length: 10 }, (_, i) => [i, i ? "表情 " + i : "默认"]);
    return (
      '<section class="sentence-settings">' +
      pair(
        selectBox(
          "lineDir",
          "人物朝向",
          [
            [0, "保持原朝向"],
            [1, "朝左"],
            [2, "朝右"],
          ],
          d?.Dir ?? 0,
        ),
        inputBox("lineTime", "停留时间（秒）", d?.Time ?? 0, "number"),
      ) +
      "" +
      '<details class="sentence-more"><summary>名字、头像和配音</summary>' +
      inputBox("lineName", "这一句显示的名字", d?.Override_Localization_Name?.InputText || "") +
      inputBox("narrPicture", "旁白特写图片", d?.CloseupReference?.Key || "") +
      pair(
        opt("lineHead", "人物头像", !d?.IsCloseHead, "显示", "隐藏"),
        selectBox("lineMood", "头像表情", expr, d?.Expression ?? 0),
      ) +
      inputBox("lineHeadKey", "指定头像", d?.OverHeadReferenece?.Key || "") +
      inputBox("lineMoodKey", "按关键词选择头像表情", d?.HeadIconStr || "") +
      pair(
        opt("lineVoice", "配音", !d?.IsCloseVoice, "允许播放", "关闭"),
        inputBox("lineVoiceName", "指定发音人", d?.OverrideSpeaker || ""),
      ) +
      "</details></section>"
    );
  }
  function sentenceWrite(out) {
    const on = (id) => !$("#" + id).parentElement.hidden;
    const current = (id) => $("#" + id).value;
    const num = (id, key) => {
      if (on(id) && current(id) !== "" && +current(id) !== (out[key] ?? 0)) out[key] = +current(id);
    };
    const key = (id, k, type) => {
      if (on(id) && val(id) !== (out[k]?.Key || ""))
        out[k] = { ...(out[k] || { ReferenceType: type }), Key: val(id) || null };
    };
    num("lineDir", "Dir");
    num("lineTime", "Time");
    if (on("lineName") && val("lineName") !== (out.Override_Localization_Name?.InputText || ""))
      out.Override_Localization_Name = val("lineName")
        ? { ...(out.Override_Localization_Name || localText("")), InputText: val("lineName") }
        : null;
    key("narrPicture", "CloseupReference", 1003);
    if (on("lineHead")) out.IsCloseHead = val("lineHead") === "0";
    num("lineMood", "Expression");
    key("lineHeadKey", "OverHeadReferenece", 1001);
    if (on("lineMoodKey") && val("lineMoodKey") !== (out.HeadIconStr || ""))
      out.HeadIconStr = val("lineMoodKey");
    if (on("lineVoice")) out.IsCloseVoice = val("lineVoice") === "0";
    if (on("lineVoiceName") && val("lineVoiceName") !== (out.OverrideSpeaker || ""))
      out.OverrideSpeaker = val("lineVoiceName") || null;
  }
  function helpFor(id, description) {
    const field = $("#" + id);
    if (!field) return;
    const helpId = id + "-help";
    let note = $("#" + helpId);
    if (!note) {
      note = document.createElement("small");
      note.className = "field-explain";
      note.id = helpId;
      field.setAttribute("aria-describedby", helpId);
      field.after(note);
    }
    note.textContent = description;
  }
  function lineHelp() {
    const narr = val("speaker") === "narr",
      style = val("lineType"),
      face = style === "face" && !narr;
    const author = val("speaker");
    const tips = {
      speaker: narr
        ? "旁白用来交代环境或剧情，不指定人物。"
        : author === "trigger"
          ? "由触发这段事件的对象发言。"
          : "选谁来讲这一句。描写环境时选「旁白」。",
      lineType: {
        say: "人物直接说出这句话。",
        inner: "把这句话显示为人物的内心想法。",
        face: "只显示表情图案。原来的台词会保留。",
        remote: "用远程对话框显示台词，例如通话时。",
      }[style],
      expression: "选择人物在场景中做出的表情，例如惊讶或思考。",
      lineText: narr
        ? "写下玩家看到的场景描述。"
        : style === "inner"
          ? "写下人物此刻的想法。"
          : "只填写这句话，不必在前面加名字。",
      lineDir: "这句开始时，人物可以转向左边或右边。",
      lineTime: face
        ? "表情的时长不由这个数字控制。"
        : style === "remote"
          ? "设置远程对话的停留秒数。"
          : "填 0 等玩家点击。填 2 则停留约 2 秒。",
      lineName: "只改这句显示的名字。例如先显示「陌生人」，留空就用人物原名。",
      narrPicture: "填入特写图片的资源名。留空就只显示旁白。",
      lineHead: "隐藏后，这句对白不显示人物头像。",
      lineMood: "从人物已有的头像中选一种表情。",
      lineHeadKey: "填入这句要用的头像资源名。留空就用人物已有的头像。",
      lineMoodKey: "填入头像设置里的关键词。填写后，游戏优先按关键词找表情。",
      lineVoice: "有对应的录音时才会播放。",
      lineVoiceName: "指定这句话使用谁的录音。留空就沿用默认发音人。",
    };
    for (const [id, text] of Object.entries(tips)) helpFor(id, text);
  }
  function sentenceShow() {
    const narr = val("speaker") === "narr",
      face = !narr && val("lineType") === "face",
      normal = !narr && !face && val("lineType") !== "remote";
    const hide = (names, off) => {
      for (const id of names.split(" ")) $("#" + id).parentElement.hidden = off;
    };
    hide("lineType lineDir lineTime lineName lineHead", narr);
    hide("expression", !face);
    hide("lineText", face);
    hide("narrPicture", !narr);
    const head = narr || val("lineHead") === "0";
    hide("lineMood lineMoodKey", head || !normal);
    hide("lineHeadKey", head);
    hide("lineVoiceName", val("lineVoice") === "0");
    lineHelp();
    $(".sentence-more summary").textContent = narr ? "旁白特写和配音" : "名字、头像和配音";
  }
  function lineForm(old, task, caption, ok) {
    const d = old?.Data,
      who = d ? roleValue(d) : role ? "trigger" : "hero",
      show = d?.ShowType === 1 ? "face" : d?.ShowType === 2 ? "remote" : d?.Type === 1 ? "inner" : "say";
    let faces = Object.entries(expressionNames());
    if (d?.ShowType === 1 && !expressionNames()[d.ExpressionBox])
      faces.push([d.ExpressionBox, "原表情"]);
    const fields =
      '<div class="sentence-pair">' +
      selectBox("speaker", "说话人", speakerOptions(who), who) +
      selectBox(
        "lineType",
        "表现方式",
        [
          ["say", "说话"],
          ["inner", "心声"],
          ["face", "只显示表情"],
          ["remote", "远程对话"],
        ],
        show,
      ) +
      "</div>" +
      selectBox("expression", "表情", faces, d?.ExpressionBox ?? 3) +
      wordsBox("lineText", "台词内容", d?.Localization_DesKey?.InputText || "") +
      sentenceFields(d);
    askForm(caption, fields, ok, () => {
      const speaker = val("speaker"),
        kind = speaker === "narr" ? "say" : val("lineType"),
        face = kind === "face";
      if (!face && !need("lineText")) return;
      const row = old
          ? structuredClone(old)
          : { Data: fresh("GamePlayEvent.TimeLine.DialogBoxData"), Opts: [] },
        out = row.Data;
      if (!old) {
        row.Opts = [];
        out.Localization_DesKey = localText(null);
      }
      if (!old || speaker !== who) {
        out.IsNarrator = speaker === "narr";
        out.Target_Role = {
          IsHero: speaker === "hero",
          IsUseTriggerElement: speaker === "trigger",
          TargetNodeKey: null,
          TargetNpcKey: ["hero", "trigger", "narr"].includes(speaker) ? null : speaker,
          ShowType: 2,
        };
        if (!old) out.Override_Localization_Name = null;
      }
      if (!old || kind !== show) {
        out.ShowType = face ? 1 : kind === "remote" ? 2 : 0;
        out.Type = kind === "inner" ? 1 : 0;
      }
      if (face) out.ExpressionBox = +val("expression");
      else (out.Localization_DesKey ??= localText("")).InputText = $("#lineText").value;
      sentenceWrite(out);
      task(row);
    });
    dialog.classList.add("lineform");
    $("#lineTime").step = "any";
    for (let id of ["lineName", "lineVoiceName", "lineHeadKey", "narrPicture", "lineMoodKey"])
      $("#" + id).placeholder = "沿用默认设置";
    $("#lineDir").closest(".sentence-pair").style.marginTop = "-6px";
    for (let id of ["speaker", "lineType", "lineHead", "lineVoice"]) $("#" + id).onchange = sentenceShow;
    sentenceShow();
  }
  function talkStep(send) {
    lineForm(
      null,
      (row) =>
        send({
          __type: tag("GamePlayEvent.TimeLine.NpcEachDialogOption"),
          IgnoreTextModuleLimit: false,
          Dialogs: [row],
        }),
      "添加对白 · 第一句",
      "添加对白",
    );
  }
  function editTalk(n, kind) {
    let talk = n.kind === "talk" ? n : n.par,
      arr = talk.raw.Dialogs || [],
      i = n.kind === "talk" ? arr.length : num(n) - 1 + (kind === "insertline" ? 1 : 0);
    const change = kind === "editline";
    lineForm(
      change ? arr[i] : null,
      (row) =>
        commitEdit(
          () => {
            talk.raw.Dialogs ??= arr;
            arr.splice(i, change ? 1 : 0, row);
          },
          talk.path + ".Dialogs[" + i + "].Data",
        ),
      change ? "编辑第 " + (i + 1) + " 句" : "添加第 " + (i + 1) + " 句",
      change ? "保存台词" : "添加台词",
    );
  }
  function newAnswer(label) {
    return {
      Localization_Description: localText(label),
      Localization_OptionTip: localText(null),
      Button_IconTip: { ReferenceType: 1016, Key: null },
      TraitLocks: { Type: 4, Ids: [] },
      TraitAwards: { Type: 3, Ids: [] },
      Checks: [],
      ConfigFuncs: [],
    };
  }
  function routeForm(n, adding) {
    const top = adding ? n : n.par,
      a = routesOf(top),
      key = top.kind === "choice" ? chPath(top.raw) : top.raw.AllDatas ? "AllDatas" : "CheckOptions",
      random = key === "AllDatas",
      isChoice = top.kind === "choice";
    let at = adding ? a.length : top.branches.indexOf(n),
      title = branchName(top);
    const frm = random
      ? inputBox("weight", "抽取权重", adding ? 1 : n.raw.TarRandomValue, "number") +
        "<p>权重越高，越容易抽中。</p>"
      : isChoice
        ? inputBox("answer", "玩家看到的回答", adding ? "" : n.label) +
          wordsBox("tipline", "选项提示（可留空）", adding ? "" : n.detail)
        : "<p>游戏采用第一条满足条件的分支。新分支会先放在无条件分支之前。添加后可继续设置条件和步骤。</p>";
    if (adding && key === "CheckOptions") {
      const un = a.findIndex((o) => !o.Checks?.length);
      if (un >= 0) at = un;
    }
    askForm((adding ? "添加" : "编辑") + title, frm, adding ? "添加" + title : "保存", () => {
      if ((isChoice && !need("answer")) || (random && !need("weight"))) return;
      const v = adding
        ? isChoice
          ? newAnswer("")
          : random
            ? { TarRandomValue: 1, Opts: [] }
            : { Checks: [], Options: [] }
        : structuredClone(a[at]);
      if (isChoice) {
        (v.Localization_Description ??= localText("")).InputText = val("answer");
        (v.Localization_OptionTip ??= localText(null)).InputText = val("tipline") || null;
      }
      if (random) {
        if (!Number.isInteger(+val("weight")) || +val("weight") < 1) {
          $("#weight").focus();
          return;
        }
        v.TarRandomValue = +val("weight");
      }
      commitEdit(
        () => {
          top.raw[key] ??= a;
          a.splice(at, adding ? 0 : 1, v);
        },
        top.path + "." + key + "[" + at + "]",
      );
    });
  }
  function itemOptions() {
    return Object.entries(item).map(([k, v]) => [k, v]);
  }
  function stockForm(n) {
    const data = structuredClone(n.raw);
    data.Items ??= [];
    data.Golds ??= [];
    askForm(
      "编辑箱内物品",
      '<p>玩家打开箱子后自行拿取。同一物品可以添加多次。</p><div id="items"></div><div class="row">' +
        tool("stockItem", "＋ 物品") +
        tool("stockMoney", "＋ 代币") +
        "</div>",
      "保存内容",
      () => commitEdit(() => Object.assign(n.raw, data), n.path),
    );
    function draw() {
      const el = $("#items");
      el.innerHTML = "";
      for (let [kind, arr] of [
        ["物品", data.Items],
        ["代币", data.Golds],
      ])
        arr.forEach((entry, i) => {
          let coin = kind === "代币",
            line = document.createElement("div");
          line.className = "stockline";
          const opt = coin ? [1, 2, 3, 4, 5].map((k) => [k, token({ TokenType: k })]) : itemOptions();
          if (!coin && !item[entry]) opt.unshift([entry, "物品 " + entry]);
          line.innerHTML =
            '<select aria-label="' +
            kind +
            '">' +
            optsHTML(opt, coin ? entry.TokenType : entry) +
            "</select>" +
            (coin ? '<input type="number" aria-label="数量" value="' + entry.Num + '">' : "") +
            '<button class="opctl danger">移除</button>';
          line.querySelector("select").onchange = (e) => {
            if (coin) entry.TokenType = +e.target.value;
            else arr[i] = +e.target.value;
          };
          if (coin) line.querySelector("input").oninput = (e) => (entry.Num = +e.target.value);
          line.querySelector("button").onclick = () => {
            arr.splice(i, 1);
            draw();
          };
          const tip = document.createElement("small");
          tip.className = "field-explain";
          tip.textContent = coin
            ? "选择资源和玩家可取走的数量。"
            : "每行放一件物品。重复添加可以放入多件。";
          line.append(tip);
          el.append(line);
        });
    }
    $('#modal [data-act="stockItem"]').onclick = () => {
      data.Items.push(+itemOptions()[0]?.[0] || 0);
      draw();
    };
    $('#modal [data-act="stockMoney"]').onclick = () => {
      data.Golds.push({ Num: 1, Res: null, TokenType: 3 });
      draw();
    };
    draw();
  }
  function deleteOrMove(n, delta) {
    const pos = isTalk(n) ? n.rowPath : n.kind === "root" ? n.r.path : n.path;
    const match = pos.match(/^(.*)\[(\d+)\]$/),
      single = n.par?.single || (n.kind === "cond" && n.par?.native?.addCheck?.single);
    const arr = match && resolve(match[1]),
      idx = match ? +match[2] : 0;
    const text = isTalk(n)
      ? "台词"
      : n.kind === "root"
        ? n.r.group === "Triggers" || n.r.steps === "Trigger_Opt"
          ? "触发事件"
          : "互动选项"
        : n.kind === "cond"
          ? "条件"
          : n.kind === "branch"
            ? branchName(n.par)
            : "步骤";
    if (!Array.isArray(arr) && !single) return;

    if (delta === "menu") {
      let buttons = "";

      if (!single && idx > 0) buttons += tool("up:" + n.id, "上移");
      if (!single && idx + 1 < arr.length) buttons += tool("down:" + n.id, "下移");
      if (!n.native && n.kind !== "root" && n.kind !== "branch" && n.kind !== "cond" && !isTalk(n))
        buttons += tool("before:" + n.id, "在前面添加步骤") + tool("after:" + n.id, "在后面添加步骤");
      if (!n.native && n.kind === "branch") buttons += tool("moreRoute:" + n.par.id, "＋ 添加" + text);
      buttons += tool("removeNow:" + n.id, "删除" + text, "danger");
      modal("管理" + text, "<p>" + esc(n.label) + '</p><div class="opmenu">' + buttons + "</div>");
      return;
    }
    if (delta === 0) {
      let s = isTalk(n) ? n.detail : n.label;
      askForm(
        "删除" + text,
        "<p>删除「" +
          esc(s) +
          "」" +
          (n.children.length || n.branches.length ? "和它包含的所有内容" : "") +
          "？</p>" +
          (isTalk(n) && arr.length === 1 ? "<p>会保留空对白段，方便继续添加台词。</p>" : ""),
        "确认删除",
        () => {
          commitEdit(
            () => {
              if (single) {
                let [o, k] = getOwner(pos);
                o[k] = n.native && n.par.native.empty ? { __type: newGameType(n.par.native.empty, n.raw?.__type) } : null;
              } else {
                arr.splice(idx, 1);
                if (!arr.length && n.par?.kind === "root" && n.r.group === "inspect")
                  n.par.raw.ConfigOpts = null;
                if (n.spec?.id === "BattleSkillEvent.BatchDiceStageData" && n.par.raw.ResolutionMode === 2)
                  syncBattleCues(n.par.raw);
              }
            },
            n.par?.path,
            n.kind === "root",
          );
        },
      );
      return;
    }
    if (single) return;
    let to = idx + delta;
    if (to >= 0 && to < arr.length)
      commitEdit(
        () => {
          [arr[idx], arr[to]] = [arr[to], arr[idx]];
        },
        match[1] +
          "[" +
          to +
          "]" +
          (isTalk(n) ? ".Data" : n.kind === "root" && n.r.group === "Tags.Tags" ? ".Config" : ""),
      );
  }

  function diceSetup(original, done) {
    const o = original ? structuredClone(original) : fresh("GamePlayEvent.DiceCheckOption");
    if (!original) {
      o.ConfigResultFuncs = {
        IgnoreGreatResult: false,
        SuccessOpts: [],
        FailOpts: [],
        GreatSuccessOpts: [],
        GreatFailOpts: [],
      };
    }
    askForm(
      original ? "检定设置" : "添加检定",
      selectBox("skillset", "检定技能", Object.entries(skill), o.CheckSkillId) +
        selectBox(
          "luck",
          "允许使用幸运",
          [
            [1, "允许"],
            [0, "不允许"],
          ],
          +o.CanUseLuck,
        ) +
        selectBox(
          "split",
          "结果处理",
          [
            [1, "只区分成功和失败"],
            [0, "单独设置大成功和大失败"],
          ],
          +o.IgnoreGreatResult,
        ) +
        "<p>结果由游戏决定。在各条结果里添加步骤即可。</p>",
      original ? "保存" : "添加检定",
      () => {
        o.CheckSkillId = +val("skillset");
        o.CanUseLuck = !!+val("luck");
        o.IgnoreGreatResult = !!+val("split");
        done(o);
      },
    );
  }
  function entryForm(k) {
    const send = stageSend;
    if (k === "talk") return talkStep(send);
    if (k === "dice") return diceSetup(null, send);

    if (k === "choice")
      return askForm(
        "玩家选择",
        inputBox("a1", "回答一") +
          inputBox("a2", "回答二") +
          "<p>创建后可以添加更多回答，分别设置条件和步骤。</p>",
        "添加选择",
        () => {
          if (need("a1") && need("a2"))
            send({
              __type: tag("GamePlayEvent.ShowSelectPanelOption"),
              Options: [],
              NOptions: [newAnswer(val("a1")), newAnswer(val("a2"))],
              Skills: [],
            });
        },
      );
    if (k === "story")
      return askForm("添加旁白", wordsBox("narrator", "旁白内容", ""), "添加旁白", () => {
        if (need("narrator"))
          send({
            __type: tag("GamePlayEvent.ShowNarratorOption"),
            Localization_Des: localText(val("narrator")),
            ShowReference: { ReferenceType: 0, Key: null },
          });
      });
    if (k === "wait")
      return askForm("等待", inputBox("time", "等待秒数", 0.5, "number"), "添加等待", () => {
        if (need("time")) send({ __type: tag("GamePlayEvent.DelayOption"), Duration: +val("time") });
      });
    if (k === "money")
      return askForm(
        "改变金钱",
        inputBox("number", "金额（负数表示扣除）", 10, "number"),
        "添加步骤",
        () => {
          if (!need("number")) return;
          let o = fresh("GamePlayEvent.ChangeRoleValueOption");
          o.ChangeDatas.push(fresh("GamePlayEvent.ChangeRoleValueOption+ChangeAttrData"));
          o.ChangeDatas[0].EattrType = 106;
          o.ChangeDatas[0].ChangeValue = +val("number");
          send(o);
        },
      );
    if (k === "item")
      return askForm("给予物品", selectBox("reward", "物品", itemOptions()), "添加步骤", () => {
        let o = fresh("GamePlayEvent.Drop.AddItemOption");
        o.Id = +val("reward");
        o.Ids = [];
        send(o);
      });
    if (k === "confirm")
      return askForm(
        "确认提示",
        wordsBox("message", "提示文字", "") +
          inputBox("a1", "第一个按钮", "确认") +
          inputBox("a2", "第二个按钮", "取消"),
        "添加提示",
        () => {
          if (!need("message") || !need("a1") || !need("a2")) return;
          let o = fresh("GamePlayEvent.ShowMsgInfoOption");
          o.LocalizationKey_ShowDes = localText(val("message"));
          o.LocalizationKey_ConfirmDes = localText(val("a1"));
          o.LocalizationKey_CancelDes = localText(val("a2"));
          o.ConfigConfirmOpts = [];
          o.ConfigCancelOpts = [];
          send(o);
        },
      );
    if (k === "group")
      return send({
        __type: tag("GamePlayEvent.Helper.ListOption"),
        ConfigOpts: [],
        ConfigBaseOpts: [],
      });
    if (k === "check")
      return send({
        __type: tag("GamePlayEvent.Check.CheckOption"),
        ConfigChecks: [],
        ConfigSuccessOpts: [],
        ConfigFailOpts: [],
      });
    if (k === "switch")
      return send({
        __type: tag("GamePlayEvent.Check.CheckSwitchOption"),
        CheckOptions: [{ Checks: [], Options: [] }],
      });
    if (k === "random")
      return send({
        __type: tag("GamePlayEvent.WorkShopExtra.CustomRandomOption"),
        AllDatas: [
          { TarRandomValue: 1, Opts: [] },
          { TarRandomValue: 1, Opts: [] },
        ],
      });
    if (k === "reuse") {
      const bank = nodes.filter(reusable);
      const groups = [...new Set(bank.map((n) => type(n.raw)))];
      askForm(
        "复用已有步骤",
        selectBox(
          "what",
          "步骤类型",
          groups.map((g) => [g, meta(bank.find((n) => type(n.raw) === g).raw)?.name || "其他步骤"]),
        ) +
          selectBox("which", "来源", []) +
          '<div id="whatdata"></div><p>复制这个步骤和它的全部下级内容。请核对人物、房间和物品是否适用。</p>',
        "复制并添加",
        () => send(structuredClone(nodes[+val("which")].raw)),
      );
      const describe = () => {
        let m = nodes[+val("which")];
        $("#whatdata").textContent = [
          m.label,
          m.detail,
          ...m.children.slice(0, 3).map((x) => x.detail || x.label),
        ]
          .filter(Boolean)
          .join(" · ");
      };
      $("#which").onchange = describe;
      $("#what").onchange = () => {
        $("#which").innerHTML = optsHTML(
          bank
            .filter((x) => type(x.raw) === val("what"))
            .map((m, i) => [m.id, i + 1 + " · " + m.r.title + " / " + m.label]),
        );
        describe();
      };
      $("#what").onchange();
    }
  }
  return {
    fresh,
    stepDirectory,
    conditionDirectory,
    chooseBuff,
    chooseType,
    editParams,
    parametersOf,
    addTo,
    talkStep,
    editTalk,
    entryForm,
    deleteOrMove,
    routeForm,
    stockForm,
    askForm,
    inputBox,
    wordsBox,
    selectBox,
    helpFor,
    val,
    need,
    localText,
    accept: () => saveForm?.(),
  };
}

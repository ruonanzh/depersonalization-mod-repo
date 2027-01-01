const groundShadowKeys = [0,1,2].map(kind => "PNG_536861646f77000" + kind);
function isGroundShadow(node) {
  return node?.components?.some(c => groundShadowKeys.includes(c.Config?.SpriteTexture?.Key));
}
function drawSceneGuide(ctx, l, s, tx, ty, selected) {
  const x = tx + l.x * s,
    y = ty - l.y * s;
  ctx.save();
  ctx.lineWidth = selected ? 3 : 1.5;
  ctx.strokeStyle = selected ? "#ffcf49" : "white";
  if (l.station) {
    ctx.beginPath();
    ctx.arc(x, y, 10, 0, 2 * Math.PI);
    ctx.fillStyle = "#ffd265";
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#422900";
    ctx.font = "bold 12px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText(l.number || "主", x, y + 4);
    ctx.restore();
    return;
  }
  if (l.points?.length) {
    ctx.beginPath();
    for (const [px, py] of l.points) ctx.lineTo(tx + px * s, ty - py * s);
    ctx.closePath();
    const color =
      l.group === "禁行区域"
        ? "#ff5055"
        : l.group === "互动范围"
          ? "#70c4ff"
          : "#bb9ae9";
    if (
      l.group === "互动范围" ||
      l.component?.enabled === false ||
      l.enabled === false
    )
      ctx.setLineDash([5, 4]);
    if (l.component?.enabled === false || l.enabled === false)
      ctx.globalAlpha = 0.4;
    ctx.fillStyle = color + (selected ? "66" : "35");
    ctx.fill();
    ctx.strokeStyle = color;
    ctx.stroke();
    ctx.restore();
    return;
  }
  if (l.light && l.light.type !== 4) {
    const {type,basis:[a,b,c,d],shape,r,angle} = l.light;
    ctx.save();
    ctx.transform(a*s,-b*s,c*s,-d*s,x,y);
    ctx.beginPath();
    if (type === 1) {
      for (const p of shape) ctx.lineTo(...p);
      ctx.closePath();
    } else if (type === 3 && r > 0) {
      const arc = angle*Math.PI/360;
      if (angle < 360) ctx.moveTo(0,0);
      ctx.arc(0,0,r,Math.PI/2-arc,Math.PI/2+arc);
      ctx.closePath();
    }
    ctx.restore();
    ctx.stroke();
  }
  ctx.fillStyle =
    l.side === "敌方"
      ? "#ac4535"
      : l.side === "我方"
        ? "#176c93"
        : l.group === "灯光"
          ? "#b47b16"
          : "#157362";
  ctx.beginPath();
  ctx.arc(x, y, l.side ? 13 : 6, 0, 2 * Math.PI);
  ctx.fill();
  ctx.stroke();
  if (l.side) {
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.font = "bold 13px sans-serif";
    ctx.fillText(l.index, x, y + 4);
  }
  ctx.restore();
}

// Shared by the scene inspector, its add forms and the template view.
const sceneFieldHelp = {
  场景模板:
    "选择当前分支使用的布景。更换后，房间里的人物和互动仍在原来的位置。",
  电脑镜头大小: "数值越大，能看到的范围越宽，人物看起来越小。",
  手机镜头大小: "为手机设置自定义视野。调整这里不会改变电脑画面。",
  战斗镜头大小: "数值越大，战斗时能看到的区域越大。",
  镜头水平偏移: "正数让战斗镜头向右移，负数向左移。",
  镜头垂直偏移: "正数让战斗镜头向上移，负数向下移。",
  镜头晃动: "开启后，战斗镜头可以晃动。想让画面更稳定时可关闭。",
  战斗场景类型: "选择战场的环境类别，例如教堂或野外。",
  背景音乐: "选择进入这个房间后默认播放的音乐。",
  音乐音量: "只调节这段音乐。0 为静音，1 为原音量。",
  默认战斗房: "在这里发生战斗时，如果下方没有匹配的特殊情况，就使用这个战场。",
  人物: "选择要放在这里的角色。选定后可以单独调整他在房间里的位置。",
  人物外观: "选择这个人物在房间里的样子。单独指定外观后，更换人物也会保留它。",
  显示名称: "给这个房间里的人物另取一个名字。留空时沿用人物原名。",
  出现时隐藏:
    "勾选后，玩家刚进入房间时看不到这个人物。适合让人物在剧情中途登场。",
  人物朝向: "选择人物登场时面向哪边。保留原朝向会沿用模型的方向。",
  水平位置: "左右移动对象。数值越大，位置越靠右。",
  垂直位置: "上下移动对象。数值越大，位置越靠上。",
  横向比例: "调整宽度。1 是原宽，2 是原宽的两倍。",
  纵向比例: "调整高度。要保持原来的形状，请和横向比例一起调。",
  旋转角度: "绕物件的定位点旋转。90 度是四分之一圈。",
  布景图片: "选择要显示的图片。可以按名称搜索，也可以导入自己的图片。",
  放置位置: "选择新图片放在哪一组。选共用分组时，所有分支都能看到它。",
  图片颜色: "给原图染色。选白色可保留图片原来的颜色。",
  不透明度: "0 完全透明，1 完全不透明。只改变显示效果。",
  前后顺序: "同一图层的图片重叠时，数值大的显示在前面。",
  左右翻转: "像照镜子一样交换图片的左右两边。",
  上下翻转: "把图片的顶部和底部对调。",
  自定义图片锚点: "选择图片上对准物件位置的点。比如让树根对准地面。",
  锚点水平位置: "从图片左边算起。0 在左边，0.5 在中间，1 在右边。",
  锚点垂直位置: "从图片底部算起。0 在底部，0.5 在中间，1 在顶部。",
  灯光颜色: "选择照在物件上的光色，例如用暖黄色模拟烛光。",
  灯光贴图: "用图片控制光斑的形状和颜色。透明的地方不发光。",
  亮度: "数值越大，光线越强。",
  照亮半径: "从灯光中心到光线边缘的距离。调大可以照得更远。",
  中心半径: "调整中心亮区的大小。亮区外的光线会逐渐变暗。",
  选择原始框: "几个范围重合时，先选要调整的那一个。",
  启用范围: "关闭后这个范围暂时不起作用，原来的位置和大小仍会保留。",
  对象名称: "给新对象起个容易在左侧列表里找到的名字。",
  图层名称: "可以写「街道」或「河流」等，方便在左侧找到这一层。",
  出生点名称: "给玩家进入房间时出现的位置起名，例如「旅馆正门」。",
  互动名称: "给这次互动或事件起名，方便以后在左侧查找。",
  互动后显示的文字: "触发后给玩家看的旁白，例如「篮子里有一封信」。",
  互动提示名称: "多个操作可以共用这个提示。只有一个操作时，通常显示操作名称。留空时沿用游戏提示。",
  关联人物: "例如把柜台的互动关联到店主。游戏会检查店主是否在场。调查箱子时可以留空。台词由谁说，在对白里设置。",
  作为默认入场位置:
    "玩家进入这个分支时，如果没有指定到达位置，也没有对应的门，就从这里出现。它不决定游戏从哪个房间开始。",
  前往房间: "选择走过这个出口后要进入的房间。",
  到达位置: "填写目标房间里的位置标识。留空时优先走连接两个房间的门。",
  默认关门: "勾选后，这扇门一开始处于关闭状态。",
  目标门: "选择穿过这扇门后，玩家将从哪扇门出来。",
  门按钮名称: "玩家走到门边时看到的操作文字，例如「进入书房」。",
  门按钮说明: "提示玩家门通向哪里，或开门需要什么。",
  触发时机: "选择什么时候检查事件条件，例如进入房间或靠近物件时。",
  持续触发:
    "勾选后，只要距离符合要求，事件就能重复触发。例如玩家站在火堆旁时持续受伤。",
  "触发间隔（秒）":
    "距离条件持续满足时，每隔多少秒触发一次。设为 0 时不额外等待。",
  获得物品: "事件触发后，把选中的物品交给角色。",
};

function setSceneOpacity(sprite, cfg, alpha) {
  sprite.color.a = alpha;
  if (cfg?.SpriteColor) cfg.SpriteColor.a = alpha;
}
function sceneTransform(localPosition) {
  return {
    __type: "Transform",
    localPosition,
    localRotation: { x: 0, y: 0, z: 0, w: 1 },
    localScale: { x: 1, y: 1, z: 1 },
  };
}
function scenePropertyControls(container, edit, l) {
  function element(tag, text, parent = container()) {
    const e = document.createElement(tag);
    e.textContent = text ?? "";
    parent.append(e);
    return e;
  }
  function button(text, fn, read = false) {
    const b = element("button", text);
    b.disabled = !read && !writable;
    b.onclick = fn;
    return b;
  }
  let helpNumber = 0;
  function describe(control, text) {
    if (!text) return;
    const hint = document.createElement("small");
    hint.className = "scene-help";
    hint.id = "scene-help-" + ++helpNumber;
    hint.textContent = text;
    (control.closest("label") || control).after(hint);
    control.setAttribute("aria-describedby", hint.id);
  }
  function input(name, value, type = "text", help = sceneFieldHelp[name]) {
    const label = element("label", name);
    const multi =
      type === "text" &&
      typeof value === "string" &&
      (/[\r\n]/.test(value) || value.length > 35);
    const field = element(multi ? "textarea" : "input", "", label);
    if (!multi) field.type = type;
    else field.rows = 5;
    field.disabled = !writable;
    field.setAttribute("aria-label", name);
    describe(field, help);
    if (type === "checkbox") field.checked = !!value;
    else field.value = value ?? "";
    field.onkeydown = (e) => {
      if (e.key === "Enter" && !multi) field.blur();
    };
    return field;
  }
  function field(name, o, key, options = {}) {
    if (!o || !(key in o)) return;
    let v = o[key];

    const type = typeof v;
    if (!["number", "string", "boolean"].includes(type) && v !== null) return;
    const e = input(
      name,
      type === "number" ? Number(v.toFixed(6)) : v,
      type === "boolean" ? "checkbox" : "text",
      options.help,
    );
    if (type === "number") e.inputMode = "decimal";
    if (type !== "boolean") {
      e.oninput = () => {
        pendingEncoding = true;
        dirty();
      };
      e.onblur = () => {
        if (pendingEncoding) {
          pendingEncoding = false;
          dirty();
        }
      };
      e.onkeydown = (event) => {
        if (
          ((event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "s") ||
          (event.key === "Enter" && e.tagName !== "TEXTAREA")
        )
          e.blur();
      };
    }
    e.onchange = () => {
      const numeric =
        type === "number"
          ? sheetBook.validate(
              { control: options.integer ? "integer" : "decimal", type },
              e.value,
              v,
            )
          : null;
      const n = numeric
        ? numeric.value
        : type === "boolean"
          ? e.checked
          : e.value;
      if (
        numeric &&
        (numeric.level === "error" || n < options.min || n > options.max)
      ) {
        e.value = v;
        pendingEncoding = false;
        dirty();
        notice("请填写范围内的有效数字，已恢复原值。");
        return;
      }
      edit(
        () => {
          if (options.set) options.set(n);
          else o[key] = n;
          v = n;
        },
        undefined,
        options.update ?? (l?.station || l?.component ? "guides" : "data"),
      );
    };
    return e;
  }
  function color(name, c, other) {
    if (!c) return;
    const picker = input(
      name,
      "#" +
        ["r", "g", "b"]
          .map((k) =>
            Math.round(Math.max(0, Math.min(1, c[k])) * 255)
              .toString(16)
              .padStart(2, "0"),
          )
          .join(""),
      "color",
    );
    picker.onchange = () =>
      edit(
        () =>
          ["r", "g", "b"].forEach((k, i) => {
            c[k] = parseInt(picker.value.slice(1 + 2 * i, 3 + 2 * i), 16) / 255;
            if (other) other[k] = c[k];
          }),
        undefined,
        l.component ? "guides" : "asset",
      );
  }
  function link(text, path, kind, key) {
    if (path) button(text + " ↗", () => go(kind, key, path), true);
  }
  function choices(name, table, kind, value, set, hint) {
    const numeric = table === "Charator" || table === "Item";
    const field = {
      name,
      lookup: kind,
      control: "reference",
      type: numeric ? "number" : "string|null",
    };
    const owner = { ReferenceType: sheetBook.types[kind]?.resource };
    const rows = index.options(kind, doc.Data.value, owner);
    const box = input("搜索" + name, "", "search");
    box.placeholder =
      numeric && set ? "按名称搜索，或输入编号后按回车" : "按名称或编号搜索";
    const select = element("select");
    select.setAttribute("aria-label", name);
    const help =
      kind === "sceneBattle" && name !== "默认战斗房"
        ? "从上到下检查，第一组条件全部满足时就使用对应的战场。"
        : kind === "music" && name !== "背景音乐"
          ? "满足下方条件时，房间会切换到这段音乐。"
          : name.startsWith("获得物品") ? sceneFieldHelp.获得物品 : sceneFieldHelp[name];
    describe(select, hint || help);
    if (hint || help)
      box.setAttribute(
        "aria-describedby",
        select.getAttribute("aria-describedby"),
      );
    select.disabled = !writable;
    let current = rows.find(([key]) => key === value),
      extra;
    let draft = (kind === "sceneImage" || kind === "mapBg") && scenePictures.get(value);
    function list() {
      select.replaceChildren(
        new Option(
          draft
            ? "本地图片 · " + draft.naturalWidth + " × " + draft.naturalHeight
            : current
              ? sheetArt.choice(...current)
              : value == null || value === ""
                ? "请选择" + name
                : String(value),
          "",
        ),
      );
      const query = box.value.trim().toLowerCase();
      const options = document.createDocumentFragment();
      for (const row of rows) {
        if (row[0] === value) continue;
        const label = sheetArt.choice(...row);
        if (!query || [...row, label].join(" ").toLowerCase().includes(query))
          options.append(new Option(label, row[0]));
      }
      select.append(options);
    }
    function change(raw) {
      const result = sheetBook.validate(field, raw, value, {
        catalog: index,
        owner,
        character: doc.Data.value,
      });
      if (result.level === "error") {
        box.value = "";
        list();
        notice(result.message);
        return;
      }
      set(result.value);
      if (select.isConnected) {
        value = result.value;
        draft = null;
        current = rows.find(([key]) => key === value);
        box.value = "";
        list();
        if (extra) {
          extra.innerHTML =
            sheetArt.slot("", sheetBook, owner, value, field) +
            links(field, value, owner);
          sheetArt.mount(extra);
        }
      }
      if (result.level === "warning") notice(result.message);
    }
    if (set) {
      select.add(
        new Option(
          current
            ? sheetArt.choice(...current)
            : value == null || value === ""
              ? "请选择" + name
              : String(value),
          "",
        ),
      );
      const prepare = () => {
        if (select.length === 1) list();
      };
      select.onpointerdown = prepare;
      select.onfocus = prepare;
    } else list();
    box.oninput = list;
    box.onkeydown = (e) => {
      if (
        e.key === "Enter" &&
        numeric &&
        set &&
        /^[+-]?\d/.test(box.value.trim())
      )
        change(box.value.trim());
    };
    select.onchange = () => {
      if (select.value && set) change(select.value);
    };
    if (draft) {
      const thumb = element("img");
      thumb.src = draft.src;
      thumb.alt = "待保存的图片";
      thumb.style.cssText =
        "max-width:100%;max-height:80px;object-fit:contain;image-rendering:pixelated";
    } else if (set && !l?.light?.cookie && kind !== "extraAnim") {
      extra = element("div");
      if (value != null && value !== "")
        extra.innerHTML =
          sheetArt.slot("", sheetBook, owner, value, field) +
          links(field, value, owner);
    }
    return select;
  }
  function enumeration(name, obj, key, names, hint) {
    if (!Number.isInteger(obj?.[key])) return;
    const label = element("label", name),
      box = element("select", "", label);
    for (const [i, text] of names.entries()) if (text) box.add(new Option(text, i));
    describe(
      box,
      key === "State"
        ? "选择怎样检查这条记录，例如是否存在，或数值是否达到要求。"
        : key === "Type"
          ? "选择玩家需要持有这些物品，还是需要缺少这些物品。"
          : hint || sceneFieldHelp[name],
    );
    if (!names[obj[key]]) box.add(new Option("保留原设置", obj[key]));
    box.disabled = !writable;
    box.value = obj[key];
    box.onchange = () =>
      edit(
        () => (obj[key] = Number(box.value)),
        undefined,
        key === "State" ? "panel" : "data",
      );
  }
  function audioFields(audio, number) {
    if (audio?.AudioReference)
      choices(
        number ? "满足条件时的音乐 " + number : "背景音乐",
        "resource:1",
        "music",
        audio.AudioReference.Key,
        (k) => edit(() => (audio.AudioReference.Key = k)),
      );
    field(number ? "音乐音量 " + number : "音乐音量", audio, "Volume", {
      min: 0, max: 1, help: sceneFieldHelp.音乐音量,
    });
  }
  return { element, button, describe, input, field, color, link, choices, enumeration, audioFields };
}

function sceneInspector(
  panel,
  {
    mode,
    asset,
    mapTemplate,
    mapLayers = [],
    inspect,
    labelOf,
    redraw,
    animations,
    selected: l,
    nodeType,
    usesOf,
    jump,
    focusPath,
    back,
    relations,
    navigate,
    objects,
    scene,
    trial,
    branch,
    edit,
    operation,
    center,
  },
) {
  panel.replaceChildren();
  panel.scenePicture = null;
  panel.useAsset = null;
  panel.pivot = null;

  const data = model.scene,
    room = data.Room?.value,
    template = data.SceneTemplate?.value,
    object = l?.object;
  let container = panel;
  function section(name, open = true, parent = panel, hint) {
    container = element("details", "", parent);
    container.open = open;
    const summary = element("summary", name, container);
    if (hint) element("span", hint, summary).className = "scene-hint";
    return container;
  }
  const { element, button, describe, input, field, color, link, choices, enumeration, audioFields } =
    scenePropertyControls(() => container, edit, l);
  function note(text) {
    element("small", text);
  }
  function title(text) {
    element("h3", text);
  }
  function roomConditions(row, path, name) {
    const host = element("div");
    host.className = "room-conditions";
    const target = focusPath?.startsWith(path + ".") ? focusPath : undefined;
    if (target) container.open = true;
    mountRoomConditions(host, { row, path, name, edit, objects, focusPath: target });
  }
  function templateControls() {
    if (!scene.scene) return;
    note(
      "当前场景模板 · " +
        scene.scene +
        "（" +
        (scene.origin || "未找到") +
        "）",
    );
    const inherited = !room.ArtBranchConfig?.find((b) => b.BranchId === branch)
      ?.BranchSceneKey;
    if (inherited) note("这个分支沿用第一个分支的场景模板。");
    if (scene.missingScene) return;
    note(
      scene.templateFile
        ? "这里仅预览场景模板。修改模板会影响所有使用它的房间。"
        : "场景模板来自游戏资源。请先复制到当前 Mod 再修改。",
    );
    link("编辑场景模板", scene.templateFile, "sceneTemplate", scene.scene);
    if (l) {
      if (!transfer && room.ArtBranchConfig?.length > 1)
        note("只想改当前分支？请在房间设置里复制场景模板。");
      return;
    }
    section("复制模板", false);
    const name = input("副本名称", scene.scene + "_副本");
    describe(
      name,
      "为新模板取名。复制后只有当前分支使用它，其他房间仍用原模板。请先保存其他修改。",
    );
    button("复制并切换当前分支", async () => {
      if (changed) return notice("请先保存当前修改。");
      if (!name.value.trim() || busy) return;
      setBusy(true);
      try {
        const saved = await request("apply", {
          action: "fork_scene",
          data: raw,
          baseRevision: revision,
          params: { branch, name: name.value.trim() },
        });
        if (!saved.revision) throw Error();
        initial = raw = saved.data;
        revision = saved.revision;
        parse();
        dirty();
        await loadReferences();
        render();
        notice("已创建副本并保存房间。");
      } catch {
        notice(
          "复制失败，请检查名称是否已占用、文件是否已改变，以及是否已绑定 Mod 会话。",
        );
      } finally {
        setBusy(false);
      }
    });
  }
  function localPicture(label, apply, confirm = "确认替换", recommended = null) {
    sheetArt.pngPicker(
      element("div"),
      label,
      confirm,
      recommended,
      async (img, file) => {
        try {
          const key = sheetArt.pngKey();
          scenePictures.set(key, img);
          await apply(key, img, file);
          if (!raw.includes(key)) scenePictures.delete(key);
        } catch (error) {
          notice(error.message);
        }
      },
    );
  }
  const explore = room?.__type?.startsWith("ExploreRoomConfig");
  const transfer = gameTypeName(room?.__type) === "TransferMapConfig";
  const transform = sceneTransform;
  function pictureParts(key, size, group = "Chara", order = 0, resourcePath, typeId = 1021) {
    const color = { r: 1, g: 1, b: 1, a: 1 };
    const type = newGameType(
      resourcePath ? "EasySave_Sprite" : "CustomSpriteRenderEditor",
      room?.__type,
      template?.components?.find((c) => c.__type?.startsWith("RTESceneTemplateConfig,"))?.__type,
    );
    return [
      {
        __type: "UnityEngine.SpriteRenderer,UnityEngine.CoreModule",
        enabled: true,
        size,
        color,
        spriteSortPoint: 1,
        sortingOrder: order,
        sortingLayerName: group,
        flipX: false,
        flipY: false,
        sprite: null,
      },
      resourcePath ? { __type: type, ResPath: resourcePath } : {
        __type: type,
        Config: {
          SpriteTexture: { ReferenceType: typeId, Key: key },
          StartSpriteSize: size,
          ...(group === "Chara" && { IsCustomPivot: true, SpritePivot: {x: 0.5, y: 0} }),
          SortName: group,
          SortOrder: order,
          SpriteColor: color,
          FlipX: false,
          FlipY: false,
          SpriteSizeX: 1,
          SpriteSizeY: 1,
          RenderDrawMode: 0,
        },
      },
    ];
  }
  if (mode) {
    const rootFor = (section, rootName) =>
      objects.find(
        (o) =>
          o.transform?._ES3Ref &&
          (template
            ? o.section === "SceneTemplate" && o.node.name === rootName
            : !o.parent && section.includes(o.section)),
      );
    const path = rootFor(["PathFind"], "PathFindRoot"),
      light = rootFor(["Light", "BattleLight"], "LightRoot");
    if (mode === "add") {
      title("要添加什么？");
      const kinds = ["图片装饰", "贴图动画"];
      if (mapTemplate) kinds.unshift("地图图层");
      if (explore) kinds.push("人物", "互动", "区域事件", "房间出口", "出生点");
      if (path && scene.walkMask) kinds.push("禁行区域");
      if (light) kinds.push("灯光");
      const menu = element("div");
      menu.className = "scene-links";
      for (const kind of kinds) menu.append(button(kind, () => inspect(kind)));
      if (template) note("要给物件添加互动，请在探索房中选中它。");
      else if (scene.scene && (!light || !path)) {
        note("请打开场景模板添加灯光和禁行区域。");
        link("编辑场景模板", scene.templateFile, "sceneTemplate", scene.scene);
      }
      button("取消", () => inspect(), true);
      return;
    }
    const addingLayer = mode === "地图图层";
    button(
      addingLayer ? "取消" : l ? "返回物件" : "返回添加菜单",
      () => inspect(l || addingLayer ? undefined : "add"),
      true,
    );
    title("添加" + mode);
    const spawn = mode === "出生点";
    const interactive = ["互动", "区域事件", "房间出口", "出生点"].includes(
      mode,
    );
    const name = input(
      addingLayer ? "图层名称" : spawn ? "出生点名称" : interactive ? "互动名称" : "对象名称",
      "",
    );
    function place(
      parent,
      label,
      layer,
      components,
      point = center(),
      children = [],
    ) {
      if (!parent) return notice("请选择放置位置。");
      const pos = positionInParent(point, parent.ancestors);
      if (!pos) return notice("无法换算这个位置。");
      return operation({
        op: "add",
        parentRef: sceneRef(parent.node),
        node: {
          name: name.value.trim() || label,
          active: true,
          layer,
          tag: "Untagged",
          children,
          components: [transform(pos), ...components],
        },
      }, asset?.replaceScene);
    }
    if (interactive) {
      const design = objects.find((o) => o.section === "Design" && !o.parent);
      const config = design?.parts.find(
        (c) => gameTypeName(c.__type) === "MapRoomDesignRoot",
      );
      const branches = designBranches(config, branch, new Map());
      const groups = objects.filter(
        (o) => design && o.parent === design && sceneRef(o.node),
      );
      const parent =
        groups.find((o) => branches.get(o.transform?._ES3Ref)?.selected) ??
        groups.find(
          (o) =>
            config?.Common?._ES3Ref &&
            o.transform?._ES3Ref === config.Common._ES3Ref,
        );
      if (!parent) return note("当前房间缺少分支或共用分组，无法添加互动。");
      const actor = object?.parts.find(
        (c) => gameTypeName(c.__type) === "MOD_Data_Npc",
      );
      const bind = actor?.RoleKey || actor?.Key || null;
      const area = mode === "区域事件",
        exit = mode === "房间出口";
      if (actor && !bind)
        return note("该人物没有可绑定的名称。请先设置人物名称。");
      if (l)
        note(
          bind
            ? "绑定人物「" + labelOf(l) + "」。创建后可单独调整互动范围。"
            : "在「" +
                l.name +
                "」的位置添加独立互动。移动图片时，互动不会跟着移动。",
        );
      else note("创建在画面中心，可拖动调整位置。");
      if (!branches.get(parent.transform?._ES3Ref)?.selected)
        note("房间没有独立分组，互动将用于所有分支。");
      if (area) note("玩家靠近时自动触发。创建后可以调整触发距离。");
      const dest = exit ? choices("前往房间", "Room", "room") : null;
      const target = exit
        ? input("到达位置（可选）", "", "text", sceneFieldHelp.到达位置)
        : null;
      const message = exit || spawn ? null : input("互动后显示的文字", "");
      const item =
        exit || spawn ? null : choices("获得物品（可选）", "Item", "item");
      button("创建" + mode, () => {
        const label = name.value.trim(),
          text = message?.value.trim();
        if (!label) return notice("请填写名称。");
        if (exit && !dest.value) return notice("请选择要前往的房间。");
        if (!spawn && !exit && !text && !item.value)
          return notice("请填写要显示的文字，或选择获得的物品。");
        const type = (k) => newGameType(k, config?.__type, room.__type);
        const loc = (InputText) => ({ TarKey: "", SheetKey: "", InputText });
        const hero = {
          IsHero: true,
          IsUseTriggerElement: false,
          TargetNpcKey: null,
          TargetNodeKey: null,
          ShowType: 0,
        };
        const actions = [];
        if (text)
          actions.push({
            __type: type("GamePlayEvent.ShowNarratorOption"),
            Localization_Des: loc(text),
            ShowReference: { ReferenceType: 0, Key: null },
          });
        if (item?.value)
          actions.push({
            __type: type("GamePlayEvent.Drop.AddItemOption"),
            Target_Role: hero,
            Id: Number(item.value),
            Ids: [],
          });
        if (exit)
          actions.push({
            __type: type("GamePlayEvent.Transfer.EnterRoomOption"),
            Target_Role: hero,
            RoomKey: dest.value,
            Target_Node: {
              ...hero,
              IsHero: false,
              TargetNodeKey: target.value.trim() || null,
            },
            RoleDir: 0,
          });
        const tags =
          area || spawn
            ? []
            : [
                {
                  TipTitle: label,
                  Tag: 14,
                  Config: {
                    __type: type("GamePlayTag.TouchTriggerConfig"),
                    IsCloseEnter: false,
                    TagChecks: [],
                    Opts: actions,
                    NeedItems: { Type: 7, Ids: [] },
                    Localization_ButtonName: loc(label),
                    Localization_ButtonDes: loc(null),
                    Button_IconTip: { ReferenceType: 1016, Key: null },
                    IsDouble: true,
                  },
                },
              ];
        const components = [
          {
            __type: type("MOD_Data_Node"),
            BindNpc: bind,
            NodeName: loc(label),
            IsBornNode: spawn,
            SceneItems: [],
            InteractiveTip: area || spawn ? null : { _ES3Ref: "1" },
            InteractivePosDatas: [],
            Trans_Nodes: [],
            SeekerLayer: 1,
            EventData: {
              Scenario: null,
              Search: null,
              RelationEvent: null,
              Tags: { Tags: tags, BaseContent: null },
              Triggers: area
                ? [
                    {
                      Type: 8,
                      Distance: 1,
                      IsContinued: false,
                      TriggerInterval: 0,
                      ConfigChecks: [],
                      ConfigFuncs: actions,
                    },
                  ]
                : [],
            },
          },
        ];
        if (!area && !spawn)
          components.push({
            __type: "UnityEngine.BoxCollider,UnityEngine.PhysicsModule",
            enabled: true,
            isTrigger: false,
            center: { x: 0, y: 0, z: 0 },
            size: { x: 1.4, y: 1.4, z: 0.2 },
          });
        const children =
          area || spawn
            ? []
            : [
                {
                  name: "交互提示",
                  _ES3Ref: "1",
                  active: true,
                  layer: 0,
                  tag: "Untagged",
                  children: [],
                  components: [transform({ x: 0, y: 0.78, z: 0 })],
                },
              ];
        place(
          parent,
          label,
          0,
          components,
          l ? { x: l.x, y: l.y, z: 0 } : center(),
          children,
        );
      });
      return;
    }
    note(
      template
        ? "添加到场景模板后，所有使用它的房间都会显示新物件。"
        : "只添加到当前房间，不修改场景模板。",
    );
    if (mode === "人物") {
      const actor = choices("人物", "Charator", "person");
      button("添加人物", () => {
        if (!actor.value || !name.value.trim())
          return notice("请填写独立的角色名称，并选择人物。");
        operation({
          op: "place_npc",
          roleKey: name.value.trim(),
          roleConfigId: Number(actor.value),
          position: center(),
        });
      });
      return;
    }
    if (addingLayer || mode === "图片装饰" || mode === "贴图动画") {
      const animated = mode === "贴图动画";
      const picture = animated
        ? choices("贴图动画", "ExtraAnim", "extraAnim", null, null, "选择要放进场景的动画。添加后可以切换动画段和预览播放效果。")
        : addingLayer ? !asset && choices("地图背景", "resource:1020", "mapBg")
        : !asset && choices("布景图片", "resource:1021", "sceneImage");
      const parents = objects.filter(
        (o) =>
          sceneRef(o.node) &&
          o.transform?._ES3Ref &&
          (o === object || (template
            ? o.node.name === "ArtRoot" || !o.parent
            : (o.section === "Art" && !scene.scene && !o.parent) ||
              (o.section === "Design" && o.parent && !o.parent.parent))),
      );
      const holder = element("select");
      holder.setAttribute("aria-label", "放置位置");
      const parentLabel = (p) =>
        p === object ? "跟随物件 · " + p.node.name : template
          ? "场景模板"
          : p.section === "Art"
            ? "房间布景"
            : p.node.name === "Common"
              ? "共用分组"
              : p.node.name;
      for (const p of parents) holder.add(new Option(parentLabel(p), p.trail));
      const artRoot = parents.find((o) => o.node.name === "ArtRoot");
      const layerRoot = addingLayer && (template ? artRoot : parents.find(o => o.section === "Art" && !o.parent));
      if (addingLayer && !layerRoot) return notice("请打开底图所属的场景模板。");
      if (object && parents.includes(object)) holder.value = object.trail;
      else if (template && artRoot) {
        holder.value = artRoot.trail;
        holder.remove();
      }
      if (addingLayer) holder.remove();
      if (holder.isConnected) describe(holder, sceneFieldHelp.放置位置);
      const selectedParent = () => layerRoot || parents.find((o) => o.trail === holder.value);
      if (animated) {
        button("添加贴图动画", () => {
          const key = picture.value;
          if (!key) return notice("请选择贴图动画。");
          return place(selectedParent(), key, 0, sceneAnimationParts(key, "", pictureParts(null, {x:0, y:0})));
        });
        return;
      }
      const typeId = asset?.textureType ?? (addingLayer && !asset?.resourcePath ? 1020 : 1021);
      if (asset) {
        const names = new Set(objects.map(o => o.node.name));
        let n = 1, label = asset.name;
        while (names.has(label)) label = asset.name + " " + (++n);
        name.value = label;
        if (asset.layers && template) {
          const [bg] = asset.layers;
          const children = asset.layers.map((layer, order) => {
            const { key, width, height, x, y } = layer;
            const group = !order || /地毯|地垫|血迹|地面标记|壁画|墙上|墙面装饰|挂画|carpet|wall.mount/i.test(layer.name)
              ? "BG" : /前景|屋檐|foreground/i.test(layer.name) ? "Front" : "Chara";
            // Keep the image in place when its sorting point moves to the bottom.
            const point = {
              x: (x + (width - bg.width) / 2) / 64,
              y: (bg.height / 2 - y - (group === "Chara" ? height : height / 2)) / 64,
              z: 0,
            };
            return {
              name: layer.name, active: true, layer: 0, tag: "Untagged", children: [],
              components: [transform(point), ...pictureParts(key,
                { x: width / 64, y: height / 64 }, group, group === "BG" && order ? 1 : 0)],
            };
          });
          return place(selectedParent(), label, 0, [], center(), children);
        }
        return addPicture(asset.key, asset.image);
      }
      button(addingLayer ? "使用所选底图" : "添加装饰物", async () => {
        const key = picture.value;
        if (!key) return notice("请选择图片。");
        if (await addPicture(key)) panel.usedAsset?.(key, typeId);
      });
      function addPicture(key, img, file) {
        const g = asset?.geometry;
        const ppu = typeId === 1020 ? 100 : 64;
        if (file) img.textureType = typeId;
        const size = g
            ? { x: g.rectWidth / g.ppu, y: g.rectHeight / g.ppu }
            : img
            ? { x: img.naturalWidth / ppu, y: img.naturalHeight / ppu }
            : { x: 1, y: 1 };
        const order = addingLayer ? Math.max(-1, ...mapLayers.filter(l => l.depth.group === "BG").map(l => l.depth.order)) + 1 : 0;
        const parts = pictureParts(key, size, addingLayer ? "BG" : "Chara", order, asset?.resourcePath, typeId);
        if (addingLayer) parts[0].sortingLayerID = sceneLightLayers.BG;
        return place(selectedParent(), file?.name.replace(/\.png$/i, "") || key, 0, parts);
      }
      localPicture(addingLayer ? "导入 PNG 添加图层" : "导入 PNG 添加装饰物", addPicture, "确认添加");
      note(addingLayer ? "可以从下方素材库拖入图片。图层移动时，地点不会跟着移动。" : "装饰物不带交互事件。添加后可以调整大小、方向和位置。");
      const ai = element("details");
      element("summary", "AI 生成图片", ai);
      let width, height;
      if (addingLayer) {
        const base = mapLayers.find(l => l.anchor)?.anchor;
        container = ai;
        width = input("宽度（像素）", base?.width ?? 640, "number");
        height = input("高度（像素）", base?.height ?? 360, "number", "设置新图片的尺寸。添加后仍可单独调整这个图层的大小。");
        width.defaultValue = width.value;
        height.defaultValue = height.value;
        container = panel;
      }
      const wish = element("textarea", "", ai);
      wish.setAttribute("aria-label", "绘图要求");
      wish.placeholder = addingLayer ? "例如：雨夜港口，沿海岸布置道路" : "例如：一个装满彩色线团的藤篮，背景透明";
      describe(
        wish,
        "描述你想要的图片。AI 会先生成预览图，等你满意后再添加到场景。",
      );
      const send = button("生成图片", async () => {
        if (changed) return notice("请先保存当前修改，再发送绘图要求。");
        const p = selectedParent();
        if (!p || !name.value.trim() || !wish.value.trim())
          return notice(addingLayer ? "请填写图层名称和绘图要求。" : "请填写对象名称、放置位置和绘图要求。");
        const at = center(),
          scope = template
            ? "场景模板"
            : "分支 " + branch + " · " + parentLabel(p);
        send.disabled = true;
        try {
          const file = $("#filename").dataset.modPath || $("#filename").textContent;
          const point = "父物件编号 " + sceneRef(p.node) + "，场景坐标（" +
            Number(at.x.toFixed(4)) + "，" + Number(at.y.toFixed(4)) + "）";
          const target = addingLayer
            ? "使用 map-art-design（type=map）。请为当前 Mod 的" + file +
              "新增地图图层「" + name.value.trim() + "」。" + point +
              "，尺寸 " + (width.value || width.defaultValue) + "x" + (height.value || height.defaultValue)
            :
              "使用 room-art-design（type=room-object）。请为当前 Mod 的" +
              file +
              "新增一个场景装饰物「" +
              name.value.trim() +
              "」。放置位置：" +
              scope + "，" + point;
          await request("sendPrompt", { text: target + "。\n\n我的要求：" + wish.value.trim() });
          notice("已发送，请在聊天中查看预览。");
        } catch {
          notice("发送失败，请重试。");
        } finally {
          send.disabled = false;
        }
      });
      ai.append(send);
      return;
    }
    if (mode === "禁行区域") {
      const layer =
        scene.walkMask & 64
          ? 6
          : 31 - Math.clz32(scene.walkMask & -scene.walkMask);
      button("添加禁行区域", () =>
        place(path, "禁行区域", layer, [
          {
            __type: "UnityEngine.BoxCollider2D,UnityEngine.Physics2DModule",
            enabled: true,
            isTrigger: false,
            offset: { x: 0, y: 0 },
            size: { x: 1, y: 1 },
            usedByEffector: false,
            sharedMaterial: null,
          },
        ]),
      );
    }
    if (mode === "灯光")
      button("添加灯光", () => {
        const color = { r: 1, g: 1, b: 1, a: 1 };
        const layers = Object.values(sceneLightLayers);
        place(light, "新灯光", 0, [
          {
            __type:
              "UnityEngine.Rendering.Universal.Light2D,Unity.RenderPipelines.Universal.Runtime",
            m_LightType: 3,
            m_Color: color,
            m_Intensity: 1,
            m_PointLightInnerRadius: 0.5,
            m_PointLightOuterRadius: 1,
            m_PointLightInnerAngle: 360,
            m_PointLightOuterAngle: 360,
            m_FalloffIntensity: 0.5,
            m_ApplyToSortingLayers: layers,
          },
          {
            __type: newGameType(
              "CustomLight2D",
              light.parts.find((c) => c.__type?.startsWith("MapRoomLightRoot,"))
                ?.__type,
              room?.__type,
            ),
            Config: {
              LightTag: "",
              LightType: 3,
              LightColor: color,
              LightIntensity: 1,
              LightOrder: 0,
              LightSprite: { ReferenceType: 1021, Key: null },
              RadiusInner: 0.5,
              RadiusOuter: 1,
              InnerSpotAngle: 360,
              OuterSpotAngle: 360,
              FalloffStrength: 0.5,
            },
          },
        ]);
      });
    return;
  }
  if (!l) {
    if (transfer) {
      title("地图底图");
      note("在左边选择图层，或点击画布上的图片。换图会保留地点和事件。");
      templateControls();
      return;
    }
    if (template) {
      title("使用此模板的房间");
      const key = data.Data?.value?.TemplateName;
      const users = (project?.rows ?? []).filter(
        (r) => r.table === "Room" && r.scenes?.some((s) => s.key === key),
      );
      if (users.length) note("保存模板后，以下房间会一起更新。");
      else note("当前 Mod 中没有房间使用此场景模板。");
      for (const r of users)
        link(
          r.module +
            " · " +
            r.key +
            " · 分支 " +
            r.scenes
              .filter((s) => s.key === key)
              .map((s) => s.branch)
              .join("、"),
          r.file,
          r.battleRoom ? "sceneBattle" : "room",
          r.key,
        );
    } else {
      title("房间设置");
      section("基本信息");
      const name = sheetBook.field("Localization_RoomName.InputText"),
        travel = sheetBook.field("IsActiveTransferMap");
      field(name.name, room.Localization_RoomName, "InputText", {
        help: name.help,
      });
      field(travel.name, room, "IsActiveTransferMap", { help: travel.help });
      const b = room.ArtBranchConfig?.find((b) => b.BranchId === branch);
      if (b || room.__type?.startsWith("ExploreRoomConfig"))
        choices(
          "场景模板",
          "SceneTemplate",
          "sceneTemplate",
          b?.BranchSceneKey,
          (k) =>
            edit(
              () => {
                if (b) b.BranchSceneKey = k;
                else
                  (room.ArtBranchConfig ??= []).push({
                    BranchId: branch,
                    BranchSceneKey: k,
                  });
              },
              undefined,
              "structure",
            ),
        );
      templateControls();
      if (explore || room.__type?.startsWith("BattleRoomConfig")) {
        const i = data.Design?.value?.components?.findIndex(c => c.__type?.startsWith("MapRoomDesignRoot,"));
        const rows = data.Design?.value?.components?.[i]?.BranchDatas;
        const j = rows?.findIndex(r => r.Index === branch);
        if (j >= 0) {
          section("房间分支条件", false);
          roomConditions(rows[j], "Design.value.components[" + i + "].BranchDatas[" + j + "]", "分支 " + branch);
        }
      }
      section("镜头", false);
      if (explore && room.CameraSize_PC != null && room.CameraSizeType !== 100)
        note(
          "这个房间使用预设镜头大小。只有使用自定义尺寸时，下面的探索镜头数值才会生效。",
        );
      field("电脑镜头大小", room, "CameraSize_PC", { min: 0.001 });
      field("手机镜头大小", room, "CameraSize_Phone", { min: 0.001 });
      const battle = room.BattleConfig ?? room;
      field("战斗镜头大小", battle, "CameraSize", { min: 0.001 });
      field("镜头水平偏移", battle.CameraOffset, "x");
      field("镜头垂直偏移", battle.CameraOffset, "y");
      if (battle.CameraSize && !battle.CameraOffset)
        button("设置镜头偏移", () =>
          edit(
            () => (battle.CameraOffset = { x: 0, y: 0 }),
            undefined,
            "panel",
          ),
        );
      field("镜头晃动", battle, "IsNoise");
      enumeration("战斗场景类型", battle, "SceneType", [
        "无",
        "教堂",
        "宅邸",
        "花园",
        "野外",
        "下水道",
        "时间裂缝",
      ]);
      if (battle.CameraSize)
        note("虚线按 16∶9 示意镜头范围。实际镜头还会跟随战斗中的角色。");
      const audio = room.Auido?.DefaultAudio;
      const musicRules = room.Auido?.AudioTriggers ?? [];
      if (audio || musicRules.length) section("背景音乐", false);
      audioFields(audio);
      for (const [i, row] of musicRules.entries()) {
        audioFields(row.Audio, i + 1);
        roomConditions(row, "Room.value.Auido.AudioTriggers[" + i + "]", "切换背景音乐");
      }
      const fieldSet = room.Battlefield ?? room;
      if (
        "DefaultBattleScene" in fieldSet &&
        !room.__type?.startsWith("BattleRoomConfig")
      ) {
        section("战斗房", false);
        choices(
          "默认战斗房",
          "Room",
          "sceneBattle",
          fieldSet.DefaultBattleScene,
          (k) => edit(() => (fieldSet.DefaultBattleScene = k)),
        );
        for (const [i, row] of (
          fieldSet.OverrideBattleScenes ?? []
        ).entries()) {
          choices(
            "满足条件时的战斗房 " + (i + 1),
            "Room",
            "sceneBattle",
            row.OverrideBattleScene,
            (k) => edit(() => (row.OverrideBattleScene = k)),
          );
          const path = fieldSet === room ? "Room.value" : "Room.value.Battlefield";
          roomConditions(row, path + ".OverrideBattleScenes[" + i + "]", "切换战斗房");
        }
      }
    }
    if (scene.walkGrids?.length) {
      container = panel;
      title("寻路网格 · " + scene.walkSource);
      for (const g of scene.walkGrids) {
        note(
          "宽 " +
            Number(g.width.toFixed(3)) +
            "，高 " +
            Number(g.height.toFixed(3)) +
            "，每格 " +
            Number(g.step.toFixed(4)) +
            "。" +
            (g.mask
              ? "检测第 " +
                Array.from({ length: 32 }, (_, i) => i)
                  .filter((i) => g.mask & (1 << i))
                  .join("、") +
                " 层的障碍。"
              : "未启用二维障碍检测。"),
        );
        if (!g.aligned) note("该网格有特殊旋转或缩放，仅显示参数。");
      }
      note(
        "网格只显示检测范围和格子大小。修改红色禁行区域并保存后，请停止试玩，再重新试玩检查路线。",
      );
    } else if (data.PathFindScript)
      note("无法读取网格设置，保存时保留原数据。");
    return;
  }
  title(labelOf(l));
  const category = (layer) => layer.animation ? "贴图动画" : layer.group === "交互点" ? nodeType(layer) :
    ({
      互动时的玩家站立位置: "互动时的玩家站立位置",
      互动范围: "互动检测范围",
      禁行区域: "禁行区域",
      人物: "人物",
      灯光: "灯光",
      战斗站位: "战斗站位",
    })[layer.group] || "外观与位置";
  const source =
    l.templateBoundary || (!object && scene.scene)
      ? (scene.origin || "场景模板") + " · " + scene.scene
      : template
        ? "当前 Mod · 场景模板"
        : "当前 Mod · 当前房间";
  element("small", source).className = "scene-origin";
  const nav = element("div");
  nav.className = "scene-links";
  const current = element("strong", transfer ? "地图底图" : category(l), nav);
  current.dataset.group = l.group;
  function relationButton({ layer, nearby, bound, reference }, parent) {
    const b = element(
      "button",
      (reference || (layer.group === "交互点" && (bound || nearby)
        ? bound
          ? "已绑定的互动"
          : object && layer.object?.parent === object ? "子物件中的互动" : "附近的互动"
        : bound && layer.group === "人物"
          ? "已绑定的人物"
          : (nearby ? "附近的" : "") + category(layer))) +
        " · " +
        labelOf(layer) +
        "\u00a0↗",
      parent,
    );
    b.dataset.group = layer.group;
    b.onclick = () => navigate(layer);
  }
  for (const r of relations)
    if (
      (!r.nearby || r.layer.group === "交互点") &&
      !r.layer.internal &&
      (!r.bound || ["人物", "交互点"].includes(r.layer.group)) &&
      (!r.nearby || l.group !== "交互点")
    ) {
      if (!r.layer.station && r.layer.group !== "互动范围") relationButton(r, nav);
    }
  if (
    explore &&
    ["人物", "场景模板", "房间物件", "房间布景"].includes(l.group)
  ) {
    nav.before(button("添加互动", () => inspect("互动")));
    if (relations.some((r) => r.nearby && r.layer.object?.parent !== object && r.layer.group === "交互点"))
      note("附近的互动只按距离列出，不会跟随物件移动。");
  }
  if (l.component?.enabled === false || l.enabled === false)
    note("这个范围已停用。");
  else if (l.group === "互动范围")
    note("蓝色虚线框用于检测附近的角色。能否互动还取决于距离和事件条件。");
  else if (l.group === "禁行区域")
    note(
      "红色区域参与行走计算，可能影响手动移动和自动寻路。保存后请停止并重新试玩，检查实际路线。",
    );
  const animationSort = l.animation && !l.animation.UseSpriteSortConfig;
  if (l.animation) {
    section("动画与播放");
    const c = object?.animation;
    if (c) choices("贴图动画", "ExtraAnim", "extraAnim", c.ConfigName, key => edit(() => {
      c.ConfigName = key;
      c.PlayAnimName = "";
    }, undefined, "animation"), "切换后会播放新动画的默认段。其他物件不受影响。");
    else note("场景模板 · " + l.animation.ConfigName);
    const local = project?.first("ExtraAnim", l.animation.ConfigName);
    if (local) link("编辑贴图动画", local.file, "extraAnim", l.animation.ConfigName);
    else note("当前模组没有这段动画的文件。要修改画面或速度，请先将动画复制到当前模组。");
    if (animationSort) note("这个物件的大小和前后顺序由贴图动画决定。");
    animations.controls(element("div"), l, edit, describe);
    container = panel;
  }
  if (!object) {
    templateControls();
    return;
  }
  const { node, transform: t, parts } = object;
  function stationFields(guide) {
    const s = guide.station;
    note(
      s.IsWorld
        ? "黄点是玩家互动时的固定站位。移动物件后它会留在原地。"
        : "黄点是玩家互动时的站位。移动物件时，黄点会跟着移动。",
    );
    note("拖动黄点可调整站位。三个数都为零时，游戏会跳过这个站位。");
    for (const [axis, key] of [
      ["水平", "x"],
      ["垂直", "y"],
      ["前后", "z"],
    ])
      field("站位" + axis + (s.IsWorld ? "坐标" : "偏移"), s.Pos, key, {
        update: "guides",
        help: s.IsWorld
          ? "设置玩家站在场景中的" + axis + "位置。"
          : "设置玩家相对互动点在" + axis + "方向上的距离。",
      });
    button(s.IsWorld ? "改为跟随物件" : "固定在这里", () =>
      edit(
        () => {
          for (const k of ["x", "y", "z"])
            if (k in s.Pos)
              s.Pos[k] += (s.IsWorld ? -1 : 1) * (object.position[k] ?? 0);
          s.IsWorld = !s.IsWorld;
        },
        undefined,
        "structure",
      ),
    );
    button("删除站位", () =>
      edit(
        () => {
          if (guide.number) guide.component.InteractivePosDatas.splice(guide.number - 1, 1);
          else Object.assign(s.Pos, { x: 0, y: 0, z: 0 });
        },
        undefined,
        "structure",
      ),
    );
  }
  if (l.station) return stationFields(l);
  const npc = parts.find((c) => c.__type?.startsWith("MOD_Data_Npc,"));
  const component = roomEventSource(room?.__type, l.group, parts);
  if (explore && component) {
    const c = component, key = npc ? c.RoleKey : c.Key;
    const type = npc ? "人物" : nodeType(l);
    const info = section(key ? "标识 · " + key : "物件信息", false, panel, type);
    note("物件树名称　" + node.name);
    if (key)
      note(npc ? "剧情和其他互动可以用这个标识找到该人物。" : "剧情可以用这个标识找到这里。它与玩家看到的按钮文字分别设置。");
    else note("这个位置没有单独的剧情标识。");
    if (npc && c.Key) note("剧情引用标识　" + c.Key);
    if (c.IsBornNode || (!npc && !c.BindNpc && c.__type?.split(",")[0] === "MOD_Data_Node" && "IsBornNode" in c)) {
      section("玩家入场位置", !!c.IsBornNode, c.IsBornNode ? panel : info, c.IsBornNode ? "已设为默认" : "未设置");
      field("作为默认入场位置", c, "IsBornNode", { update: "tree" });
    }
    container = panel;
  }
  const target = !npc && !l.animation && scenePictureTarget(object, l, objects);
  const mapLayer = target && (transfer || (mapTemplate && sceneGroupRoot(object)) || l.textureType === 1020);
  if (target) pictureControls(target.Config);
  if (transfer && !mapLayer) return;
  if (!mapLayer && !npc && t?._ES3Ref && sceneGroupRoot(object) && !isGroundShadow(node) &&
      parts.some(c => c.__type?.includes("SpriteRenderer")))
    button("添加子图片", () => inspect("图片装饰"));
  if (object.slots.length > 1)
    note(
      "这个站位同时用于 " +
        object.slots.map((s) => s.side + s.count + "人").join("、") +
        "，移动后都会变化。",
    );
  function vertexFields(vertices, set) {
    vertices.forEach((p, i) => {
      for (const axis of ["x", "y"])
        field(
          "顶点 " + (i + 1) + (axis === "x" ? " 水平" : " 垂直"),
          p,
          axis,
          {
            help: "只移动这个角，连接它的两条边会跟着改变。",
            set: (n) => {
              p[axis] = n;
              set(vertices);
            },
          },
        );
      button("插入中点", () =>
        edit(
          () => {
            const b = vertices[(i + 1) % vertices.length];
            set(
              vertices.toSpliced(i + 1, 0, {
                ...("z" in p ? {z:(p.z+b.z)/2} : {}),
                x: (p.x + b.x) / 2,
                y: (p.y + b.y) / 2,
              }),
            );
          },
          undefined,
          "structure",
        ),
      );
      if (vertices.length > 3)
        button("删除此顶点", () =>
          edit(
            () => set(vertices.toSpliced(i, 1)),
            undefined,
            "structure",
          ),
        );
    });
  }
  if (!l.points && l.light?.type !== 4 && object.parent && t?.localPosition) {
    if (explore && !l.side) {
      section("位置、缩放与旋转", !component, panel,
        [object.position.x, object.position.y].map(v => Number(v.toFixed(2))).join("，")).className = "group-transform";
      const label = container.querySelector(".scene-hint");
      container.onchange = () => {
        label.textContent = [object.position.x, object.position.y].map(v => Number(v.toFixed(2))).join("，");
      };
    } else section("位置");
    const p = object.position;
    field("水平位置", p, "x", {
      update: "geometry",
      set: (x) => moveSceneObject(object, x, p.y),
    });
    field("垂直位置", p, "y", {
      update: "geometry",
      set: (y) => moveSceneObject(object, p.x, y),
    });

    if (!l.side) {
      if (!explore) section("缩放与旋转", false);
      if (!animationSort) {
        field("横向比例", t.localScale, "x", { update: "geometry" });
        field("纵向比例", t.localScale, "y", { update: "geometry" });
      }
      const rot = t.localRotation;
      if (rot && !rot.x && !rot.y)
        field(
          "旋转角度",
          { angle: (Math.atan2(rot.z, rot.w) * 360) / Math.PI },
          "angle",
          {
            update: "geometry",
            set: (a) => {
              rot.z = Math.sin((a * Math.PI) / 360);
              rot.w = Math.cos((a * Math.PI) / 360);
            },
          },
        );
    }
  }
  container = panel;
  if (l.side) return;
  if (component) {
    const refs = usesOf(l);
    if (refs.length) {
      section("引用这里的事件", true, panel, refs.length + " 处");
      if (!npc && nodeType(l) === "定位点") {
        const actor = refs.find(r => r.destination).actor;
        note("剧情让" + (actor || "人物") + "走到这里。移动这个点会改变剧情中的目的地，不会改变人物的出场位置。");
        if (actor && objects.some(o => o.parts.some(c => c.RoleKey === actor)))
          button("查看人物 · " + actor + " ↗", () => jump(actor, "npc"), true);
      }
      for (const ref of refs) {
        const b = button("", () => jump(ref), true);
        b.className = "node-ref";
        element("span", [ref.branch == null ? "共用内容" : "分支 " + ref.branch, ref.name,
          ref.title !== ref.name && ref.title].filter(Boolean).join(" · "), b);
        element("strong", ref.text, b);
        element("span", "查看步骤 ↗", b);
      }
      container = panel;
    }
  }
  if (l.component) {
    const c = l.component;
    if (l.group === "灯光") {
      const cfg = l.custom;
      if (l.backup) note("关闭光影效果，或没有其他全局光生效时，用它照亮整个场景。");
      else if (object.autoSwitch)
        note("游戏会自动开关这个物件。要让这盏灯一直熄灭，请把亮度调为 0。");
      else if (object.parent) {
        field("启用灯光物件", {active: node.active !== false}, "active", {
          help: "关闭后保留亮度，下级物件也会一起隐藏。只想关这盏灯时，可把亮度调为 0。",
          update: "structure",
          set(value) {
            trial.delete(object.trail);
            setLightActive(object, value);
          },
        });
      }
      color("灯光颜色", c.m_Color, cfg?.LightColor);
      const type = c.m_LightType;
      if (!l.light.on && !l.light.off) note("这盏灯或它的上级已停用。");
      else if (!l.light.off) note("关闭光影时，这盏灯会和所属分组一起关闭。");
      function lightField(name, key, other, help, max) {
        field(name, c, key, {
          min: 0, max, help,
          set: (n) => {
            c[key] = n;
            if (cfg && other && other in cfg) cfg[other] = n;
          },
        });
      }
      lightField("亮度", "m_Intensity", "LightIntensity");
      if (type === 3) {
        lightField("照亮半径", "m_PointLightOuterRadius", "RadiusOuter");
        lightField("中心半径", "m_PointLightInnerRadius", "RadiusInner");
        lightField("外圈角度", "m_PointLightOuterAngle", "OuterSpotAngle", "360 度照向四周。调小后，光束会变窄。", 360);
        lightField("内圈角度", "m_PointLightInnerAngle", "InnerSpotAngle", "光束中最亮部分的角度。调小后，两侧会逐渐变暗。", 360);
      }
      if (type === 1 || type === 3)
        lightField("边缘衰减", "m_FalloffIntensity", "FalloffStrength", "数值越大，光线从中心向边缘变暗得越快。", 1);
      if (type === 1) {
        lightField("柔光宽度", "m_ShapeLightFalloffSize", null, "光线在多边形外逐渐变暗的距离。");
        if (c.m_ShapePath) {
          section("光照轮廓", false);
          vertexFields(c.m_ShapePath, points => c.m_ShapePath = points);
          container = panel;
        }
      }
      if (type === 2 && cfg?.LightSprite?.ReferenceType === 1021) {
        const ref = cfg.LightSprite;
        const replace = key => edit(() => ref.Key = key, undefined, "structure");
        panel.useAsset = {key:ref.Key, label:node.name, replace};
        choices("灯光贴图", "resource:1021", "sceneImage", ref.Key, replace);
        if (writable) localPicture("导入本地 PNG", replace);
        if (!scene.lightImages?.some(s => s.key === ref.Key && s.image))
          note("找不到灯光贴图，预览会跳过这盏灯。");
      }
      if (Array.isArray(c.m_ApplyToSortingLayers)) {
        section("照亮哪些图层", false);
        for (const [key,label] of [["Default","默认层"],["BG","背景"],["Chara","人物与物件"],["Front","前景"]]) {
          const id = sceneLightLayers[key];
          field("照亮"+label, {enabled:c.m_ApplyToSortingLayers.includes(id)}, "enabled", {
            help:"勾选后，这盏灯才会照到这一层的图片。",
            set: enabled => {
              if (enabled) c.m_ApplyToSortingLayers.push(id);
              else c.m_ApplyToSortingLayers = c.m_ApplyToSortingLayers.filter(v=>v!==id);
            }
          });
        }
        container = panel;
      }
    } else rangeFields(l);
    if (
      ["灯光", "禁行区域"].includes(l.group) &&
      object.parent &&
      sceneRef(node) &&
      independentGuide(node)
    )
      objectActions(l.group);
    return;
  }
  function rangeFields(guide) {
      const c = guide.component;
      if (guide.components.length > 1) {
        const picker = element("select");
        picker.setAttribute("aria-label", "选择原始框");
        describe(picker, sceneFieldHelp.选择原始框);
        for (const [i, component] of guide.components.entries())
          picker.add(
            new Option("第 " + (i + 1) + " 个框", i, false, component === c),
          );
        picker.onchange = () => {
          guide.component = guide.components[Number(picker.value)];
          guide.componentIndex = guide.object.parts.indexOf(guide.component);
          if (guide === l) return navigate(l);
          fields.replaceChildren();
          const prev = container;
          container = fields;
          rangeFields(guide);
          container = prev;
        };
      }
      const fields = container;
      field("启用范围", c, "enabled", { update: "guides" });
      for (const [key, label] of [
        ["x", "水平"],
        ["y", "垂直"],
        ["z", "前后"],
      ]) {
        field(label + "偏移", c.offset ?? c.center, key, {
          update: "guides",
          help: "沿" + label + "方向移动范围的中心，物件留在原处。",
        });
        field(label + "尺寸", c.size, key, {
          update: "guides",
          min: 0,
          help: "数值越大，范围在" + label + "方向上覆盖得越多。",
        });
      }
      if (c.points) {
        vertexFields(guide.vertices, vertices => {
          if (c["path" + guide.polygon]) c["path" + guide.polygon] = vertices;
          if (!guide.polygon) c.points = vertices.map((p) => ({ ...p }));
        });
      }
      note("选中后拖动边线可移动范围。物件位置保持不变。");
  }
  const sprite = parts.find((c) => c.__type?.includes("SpriteRenderer")),
    cfg = parts.find((c) => c.Config?.SpriteTexture)?.Config;
  if (npc) {
    section("人物与外观", !explore);
    choices("人物", "Charator", "person", npc.RoleConfigId, (id) =>
      edit(
        () => (npc.RoleConfigId = id),
        undefined,
        npc.ModelRes?.Key || npc.OverrideModelName ? "data" : "asset",
      ),
    );
    if (explore && roomModel(npc) !== null)
      choices("人物外观", "RoleModel", "model", npc.OverrideModelName, key =>
        edit(() => { npc.OverrideModelName = key; }, undefined, "structure"));
    if (npc.ModelRes?.Key || npc.OverrideModelName) {
      note("单独指定的外观将覆盖人物默认外观。更换人物时会保留当前外观。");
      button("使用人物默认外观", () =>
        edit(
          () => {
            if (npc.ModelRes) npc.ModelRes.Key = null;
            if (npc.OverrideModelName) npc.OverrideModelName = null;
          },
          undefined,
          "structure",
        ),
      );
    }
    field("显示名称", npc.Localization_OverrideName, "InputText", {
      update: "label",
    });
    field("出现时隐藏", npc, "IsHideCreate", {
      update: l.portrait ? "data" : "asset",
    });
    const dir = element("select");
    dir.setAttribute("aria-label", "人物朝向");
    describe(dir, sceneFieldHelp.人物朝向);
    for (const [i, text] of ["向左", "向右", "保留原朝向"].entries())
      dir.add(new Option(text, i));
    dir.value = npc.OriginDir;
    dir.disabled = !writable;
    dir.onchange = () => {
      const next = Number(dir.value),
        flip = npc.OriginDir !== 2 && next !== 2;
      edit(() => (npc.OriginDir = next), undefined, flip ? "flip" : "asset");
    };
    if (explore) {
      section("初始动作", false);
      npcActions(container, npc, edit, redraw);
    }
    container = panel;
  }
  function pictureControls(cfg) {
    const map = l.textureType === 1020;
    const current = cfg?.SpriteTexture.Key;
    function replace(key, row) {
      const before = raw;
      const type = row?.textureType ?? l.textureType;
      edit(() => replaceScenePicture(object, target, l, key, room?.__type ?? data.Data?.__type, row?.resourcePath, type),
        undefined, scenePictures.has(key) ? "picture" : cfg && !row?.resourcePath ? "asset" : "structure");
      if (before !== raw) {
        panel.usedAsset?.(key, row?.resourcePath ? 1021 : type);
      }
    }
    panel.useAsset = {
      type: l.textureType,
      key: current || (target.ResPath && "path:" + target.ResPath),
      label: node.name,
      allowPath: !!node._ES3Ref,
      replace,
    };
    title("更换图片");
    if (!l.image) note("没有找到原图，仍可选择新图片。");
    else if (!cfg) note("游戏本体 · " + l.name);
    if (mapLayer && l.anchor) note("原图尺寸 " + l.anchor.width + " × " + l.anchor.height + " 像素");
    if (template) note("保存后，所有使用此场景模板的房间都会显示新图。");
    choices(
      map ? "地图背景" : "布景图片",
      map ? "resource:1020" : "resource:1021",
      map ? "mapBg" : "sceneImage",
      current,
      replace,
    );
    if (writable) {
      localPicture("导入本地 PNG", (key, img) => {
        img.textureType = l.textureType;
        replace(key);
      }, "确认替换", map || !cfg ? l.anchor : null);
      if (scenePictures.has(current)) note("新图片尚未保存");
      if (!cfg && !mapLayer) return;
      const art = element("div");
      art.className = "art";
      art.innerHTML =
        '<button data-art-toggle aria-expanded="false">AI 生成图片</button>';
      panel.scenePicture = {
        name: l.name,
        _ES3Ref: target._ES3Ref,
        branch,
        trail: object.trail,
        nameInFile: node.name,
        texture: cfg?.SpriteTexture ?? target.ResPath ?? target.sprite,
        mapPath: mapLayer && sceneComponentPath(object.trail, parts.indexOf(target)),
        mapSize: l.anchor && l.anchor.width + "x" + l.anchor.height,
      };
    }
  }
  if (mapLayer) {
    section("图层顺序");
    note("同一组中，列表上方的图片会遮住下方的图片。");
    const layers = mapLayers.filter(other => other.depth.group === l.depth.group);
    const at = layers.indexOf(l);
    for (const [label, step] of [["上移一层", 1], ["下移一层", -1]]) {
      const move = button(label, () =>
        edit(() => moveMapLayer(layers, l, step), undefined, "structure"));
      move.disabled ||= at < 0 || !layers[at + step];
    }
  } else if (sprite && !animationSort) {
    section("前后遮挡");
    const channel = element("select");
    channel.setAttribute("aria-label", "显示层级");
    describe(channel, "背景始终在人后，前景始终在人前。普通家具选人物与物件，顺序填 0，人物走动时就会自然遮挡。");
    const ids = sceneLightLayers;
    const current = sprite.sortingLayerName ?? cfg?.SortName ?? "Default";
    for (const [key,title] of [["BG","背景"],["Chara","人物与物件"],["Front","前景"]])
      channel.add(new Option(title,key));
    if (current === "Default" || !(current in ids)) channel.add(new Option("保留原层级",current));
    channel.value = current;
    channel.disabled = !writable;
    const originalId = sprite.sortingLayerID;
    channel.onchange = () => edit(() => {
      const group = channel.value;
      sprite.sortingLayerName = group;
      if (originalId != null) sprite.sortingLayerID = ids[group] ?? originalId;
      if (cfg) cfg.SortName = group;
      if (l.depth) l.depth.group = group;
    });
    if (target && cfg && l.textureType !== 1020) {
      function pivot(next, on = true) {
        if (l.anchor && object.parent) {
          const a = l.anchor, old = cfg.IsCustomPivot ? cfg.SpritePivot : a;
          const dx = (next.x - old.x) * a.width, dy = (next.y - old.y) * a.height;
          const [xx,xy,yx,yy] = l.matrix;
          const x = object.position.x + xx * dx - yx * dy;
          const y = object.position.y + xy * dx - yy * dy;
          const offset = positionInParent({x,y,z:object.position.z},object.ancestors);
          moveSceneObject(object,x,y);
          // Keep attached pictures and interaction points stationary too.
          for (const child of node.children || []) {
            const p = child.components?.find(c => c.localPosition)?.localPosition;
            if (p && offset) { p.x -= offset.x; p.y -= offset.y; }
          }
        }
        cfg.IsCustomPivot = on;
        if (on) cfg.SpritePivot = next;
        sprite.spriteSortPoint = 1;
      }
      if (l.anchor && object.parent) {
        panel.pivot = (x,y) => edit(() => pivot({x,y}), undefined, "structure");
        note("拖动场景里的金色圆点，调整人物从哪里开始被挡住。图片会留在原位。");
        button("恢复到底部中心", () => panel.pivot(0.5,0));
      }
      field(
        "自定义图片锚点",
        { IsCustomPivot: !!cfg.IsCustomPivot },
        "IsCustomPivot",
        {
          update: "structure",
          set: (on) => {
            pivot(on ? cfg.SpritePivot ?? {x:0.5,y:0.5} : l.anchor, on);
          },
        },
      );
      if (cfg.IsCustomPivot) {
        for (const [label,key] of [["锚点水平位置","x"],["锚点垂直位置","y"]])
          field(label, cfg.SpritePivot, key, {update:"structure", set:n=>pivot({...cfg.SpritePivot,[key]:n})});
      }
    } else if (!target && !npc && !l.animation) note("无法确认这个物件使用独立静态图片，暂不提供换图。");
  }
  if (sprite) {
    if (animationSort) section("图片外观");
    color("图片颜色", sprite.color, cfg?.SpriteColor);
    field("不透明度", sprite.color, "a", {
      min: 0,
      max: 1,
      set: (n) => {
        l.alpha = n;
        setSceneOpacity(sprite, cfg, n);
      },
    });
    for (const [name, key, other] of [
      ...(animationSort ? [] : [["前后顺序", "sortingOrder", "SortOrder"]]),
      ["左右翻转", "flipX", "FlipX"],
      ["上下翻转", "flipY", "FlipY"],
    ])
      field(name, key === "sortingOrder" ? { sortingOrder: sprite.sortingOrder ?? cfg?.SortOrder ?? 0 } : sprite, key, {
        update: key === "sortingOrder" ? (mapLayer ? "structure" : "data") : "asset",
        integer: key === "sortingOrder",
        set: (n) => {
          if (key === "sortingOrder" && l.depth) l.depth.order = n;
          sprite[key] = n;
          if (cfg) cfg[other] = n;
        },
      });
  }
  if (mapLayer) {
    container = panel;
    if (sceneRef(node) && object.parent) objectActions("图层");
    return;
  }
  if (target?.Config && l.textureType !== 1020 && sceneRef(node) && l.anchor && !isGroundShadow(node)) {
    section("地面阴影", false);
    const shape = element("select");
    shape.setAttribute("aria-label", "阴影形状");
    describe(shape, "阴影会跟着物件移动。添加后选中阴影，可以调整位置、宽度、高度和不透明度。");
    ["椭圆","矩形","圆形"].forEach((s,i)=>shape.add(new Option(s,i)));
    button("添加地面阴影", async () => {
      const kind = Number(shape.value);
      // Stable 1021 keys for three shared, locally generated pixel masks.
      const key = groundShadowKeys[kind];
      if (!scenePictures.has(key) && !index.matches("sceneImage", key).some(m=>m.source==="Mod")) {
        const mask = document.createElement("canvas");
        mask.width = mask.height = 64;
        const g = mask.getContext("2d");
        for (let y=0; y<64; y++) for (let x=0; x<64; x++)
          if (kind===1 || (x-31.5)**2 + (y-31.5)**2 <= 32**2) g.fillRect(x,y,1,1);
        const img = new Image();
        img.src = mask.toDataURL();
        await img.decode();
        scenePictures.set(key,img);
      }
      const a = l.anchor, origin = cfg.IsCustomPivot ? cfg.SpritePivot : a;
      const width = a.width/64, height = a.height/64;
      const tr = transform({x:(.5-origin.x)*width*(sprite.flipX?-1:1),
        y:(sprite.flipY ? origin.y-1 : -origin.y)*height, z:0});
      tr.localScale = {x:width,y:kind===2 ? width : Math.min(width*.4,height*.25),z:1};
      const parts = pictureParts(key,{x:1,y:1},"BG",2);
      parts[0].color.a = .4;
      await operation({op:"add",parentRef:sceneRef(node),node:{
        name:"地面阴影",active:true,layer:0,tag:"Untagged",children:[],components:[tr,...parts],
      }});
    });
  }
  function suggest(label, row, key, options) {
    const control = field(label, row, key, { update: "tree" });
    if (!control || !options.length) return control;
    const list = element("datalist");
    list.id = "scene-options-" + panel.querySelectorAll("datalist").length;
    control.setAttribute("list", list.id);
    for (const [key, text] of options) list.append(new Option(text, key));
    return control;
  }
  function interactionFields(c, group, {options, area, leave}) {
    const guides = relations.filter(r => !r.bound && (r.layer.owner ?? r.layer.object) === object).map(r => r.layer);
    const boxes = guides.filter(g => g.group === "互动范围");
    for (const [i, guide] of boxes.entries()) {
      section((options.length ? "互动检测范围" : area ? "区域事件的检测范围" : "离开时检测的区域") +
        (boxes.length > 1 ? " " + (i + 1) : ""), false, group, "蓝框").className = "inline-range";
      if (options.length) note("玩家靠近时，游戏会检查玩家周围能否碰到蓝框。框越大，越容易从远处发现这里。能否操作还取决于互动条件。蓝框不会挡路。");
      if (area) note("角色进入这个蓝框时，游戏会检查区域事件的条件。");
      if (leave) note("玩家从蓝框内走到外面时，游戏才检查离开事件的条件。靠近和远离事件使用各自设置的距离。");
      container = element("div");
      rangeFields(guide);
    }
    if (!options.length) return;
    container = group;
    if (npc && !boxes.length) note("人物用自身模型检测靠近的玩家。这里没有单独设置蓝框。");
    if (Array.isArray(c.InteractivePosDatas) || c.PosData) {
      const spots = guides.filter(g => g.station && g.component === c);
      const positions = section("互动时的玩家站立位置", false, group, spots.length ? "黄点 · " + spots.length : "无需走到指定点");
      positions.className = "station-wrap";
      note(spots.length
        ? "开始互动时，游戏优先选择玩家所在一侧的站位。可在画布上拖动黄点，也可以展开站位调整位置。"
        : "玩家可以直接互动。要让玩家先站到柜台前或人物旁，再添加站位。");
      for (const [i, guide] of spots.entries()) {
        section("站位 " + (i + 1), false, positions).className = "inline-position";
        stationFields(guide);
      }
      container = positions;
      button("添加站位", () =>
        edit(
          () => {
            const spots = (c.InteractivePosDatas ??= []);
            let x = 0.5;
            while (spots.some((s) => s?.Pos?.x === x && !s.IsWorld && !s.Pos.y))
              x += 0.5;
            spots.push({ IsWorld: false, Pos: { x, y: 0, z: 0 } });
          },
          undefined,
          "structure",
        ),
      );
    }
    if (!c.NodeName && !("BindNpc" in c)) return;
    section(npc ? "互动提示名称" : "互动提示与关联人物", false, group, c.BindNpc || "可选").className = "caption-pane";
    const name = field("互动提示名称", c.NodeName, "InputText", { update: "label" });
    if (name) name.placeholder = "使用默认提示";
    if ("BindNpc" in c) {
      const actor = suggest("关联人物", c, "BindNpc", objects.flatMap(o =>
        o.parts.filter(p => p.__type?.startsWith("MOD_Data_Npc,") && (p.RoleKey || p.Key))
          .map(p => [p.RoleKey || p.Key, p.NodeName?.InputText || o.node.name])));
      if (actor) actor.placeholder = "独立互动，不关联人物";
    }
  }
  if (component) {
    const c = component;
    if ("TargetKey" in c) {
      section("门与出口");
      if (c.SelfKey)
        note("这扇门叫「" + c.SelfKey + "」。目标门决定穿过后从哪里出来。");
      field("默认关门", c, "IsDefaultClose");
      const rooms = (project?.rows ?? []).filter(
        (r) =>
          r.table === "Room" &&
          r.doors?.length &&
          (!room?.ModuleKey || r.module === room.ModuleKey),
      );
      suggest(
        "目标门",
        c,
        "TargetKey",
        rooms.flatMap((r) =>
          r.doors
            .filter((k) => k && k !== c.SelfKey)
            .map((k) => [k, r.name || r.key]),
        ),
      );
      const target = rooms.find((r) => r.doors.includes(c.TargetKey));
      if (target && target.key !== room?.RoomKey)
        link("打开目标房间 · " + target.key, target.file, "room", target.key);
      field("门按钮名称", c.Localization_ButtonName, "InputText");
      field("门按钮说明", c.Localization_ButtonDes, "InputText");
    }
    const actions = sceneNodeActions(c);
    const { options, calls, automatic: triggers } = actions;
    const hint = [options.length && options.length + " 个选项", triggers && triggers + " 个自动事件", calls && calls + " 个剧情调用"].filter(Boolean).join(" · ");
    const group = section(options.length ? "互动与事件" : triggers ? "自动事件" : calls ? "剧情调用" : "事件", !!hint || !!focusPath, panel, hint);
    group.className = "group-events";
    if (calls && !options.length) note("由其他剧情调用。玩家靠近时不会出现互动按钮。");
    if (options.length > 1) note("以下互动设置供 " + options.length + " 个选项共用。");
    if (explore && (options.length || actions.area || actions.leave))
      interactionFields(c, group, actions);
    const slot = element("div", "", group);
    const path = sceneComponentPath(object.trail, parts.indexOf(c));
    const extras = roomExtraRows(c, path);
    const extraTarget = roomExtraTarget(extras, focusPath);
    const mounted = mountRoomEvents(slot, {
      component: c, object, objects, room, branch, name: l.name, path,
      edit, focusPath: extraTarget ? undefined : focusPath, jump, back, renderTrigger, renderIcon,
    });
    if (!hint && !mounted) group.remove();
    if (extras.length) {
      const aux = section(roomExtraTitle(c, extras), !!extraTarget);
      aux.className = "group-events";
      const host = element("div", "", aux);
      aux.ontoggle = () => {
        if (!aux.open || host.shadowRoot) return;
        mountRoomExtras(host, c, {
          name: l.name, path, objects, jump, back,
          focusPath: extraTarget ? focusPath : undefined, document: model.scene,
          edit: change => edit(change, undefined, "events"),
        });
      };
    }
    if (nav.querySelector("button")) {
      section("相关物件", false);
      container.append(nav);
    }
    container = panel;
  }
  function renderTrigger(target, tr) {
    const prev = container;
    container = target;
    const select = roomStoryTrigger(target, tr, edit, field);
    describe(select, sceneFieldHelp.触发时机);
    container = prev;
  }
  function renderIcon(parent, row, path) {
    if (!writable || !row.Button_IconTip || !sceneRef(node)) return;
    const art = element("div", "", parent);
    art.className = "art";
    const toggle = element("button", "选项提示图标 · " + (row.Button_IconTip.Key || "生成图片"), art);
    toggle.dataset.artToggle = "";
    toggle.pictureTarget = {
      name: l.name, _ES3Ref: sceneRef(node), branch,
      field: path + ".Button_IconTip.Key", texture: row.Button_IconTip,
    };
    // The scene mounts its initial image fields. Card-only redraws need the same binding.
    queueMicrotask(() => {
      if (art.isConnected && !toggle.onclick) sheetArt.mountFields(art);
    });
  }
  if (sceneRef(node) && object.parent) {
    container = panel;
    objectActions(l.animation ? "贴图动画" : sprite && !npc ? "装饰物" : null);
  }
  function objectActions(kind) {
    if (kind)
      button("复制" + kind, () =>
        operation({
          op: "clone",
          nodeRef: sceneRef(node),
          parentRef: sceneRef(object.parent.node),
          name: node.name + " 副本",
          position: { ...t.localPosition, x: t.localPosition.x + 0.3 },
        }),
      );
    if (npc || kind)
      button(kind && kind !== "装饰物" ? "删除" + kind : "删除", (e) => {
        e.target.textContent = "确认删除这个对象";
        e.target.onclick = () =>
          operation({ op: "remove", nodeRef: sceneRef(node) });
      });
  }
}

function buffActionNames() {
  return Object.entries(roleActions.names);
}

// EffectShows are timed from the start of the same show, not from the previous clip.
const buffShowNames = {
  "MOD.PlayRoleAnimationData": "人物动作",
  "MOD.PlayRoleEffectData": "人物特效",
  "MOD.PlaySoundData": "音效",
  "MOD.PlayPerformanceAnimData": "表演动作",
  "MOD.PlaySceneEffectData": "场景特效",
  "MOD.PlayCameraShakeData": "镜头抖动",
  "MOD.MoveTargetRolePresentationData": "移动目标",
  "MOD.SetRoleDirectionData": "调整朝向",
  "MOD.PlayHudData": "头顶文字",
};

function buffShowOrder(clips) {
  return clips
    .map((clip, index) => ({ clip, index }))
    .sort((a, b) => (a.clip?.DelayTime ?? 0) - (b.clip?.DelayTime ?? 0));
}

function battleShowChoices(stages, batch) {
  const names = { ...buffShowNames,
    "MOD.PlayHitData": "命中时机",
    "MOD.PlayScreenEffectData": "屏幕特效",
    "MOD.SendVisualEffectEvent": "触发特效事件",
    "MOD.MoveSourceRolePresentationData": "移动发起者",
  };
  if (stages?.length) names["MOD.PlayBatchDiceStageData"] = "执行检定阶段结果";
  // Batch presentations only support visual and sound clips.
  if (batch) {
    delete names["MOD.PlayHitData"];
    delete names["MOD.PlayHudData"];
  }
  return names;
}

function changeBattleCue(clips, cue, key) {
  const other = clips.find(c => gameTypeName(c?.__type) === "MOD.PlayBatchDiceStageData" && c.StageKey === key);
  if (other) other.StageKey = cue.StageKey;
  cue.StageKey = key;
}

function buffShowClip(id, tag, stages) {
  const defaults = {
    "MOD.PlayHitData": {},
    "MOD.PlayBatchDiceStageData": { StageKey: stages?.[0]?.StageKey },
    "MOD.PlayScreenEffectData": { FxPathReference: { ReferenceType: 10001, Key: null }, Duration: 1 },
    "MOD.SendVisualEffectEvent": { FxPathReference: { ReferenceType: 10001, Key: null } },
    "MOD.MoveSourceRolePresentationData": { Mode: 0, Position: 0, Offset: { x: 0, y: 0, z: 0 }, MaxTargetCount: 3 },
    "MOD.PlayRoleAnimationData": { IsSelf: true, Speed: 1, BackToDefault: true },
    "MOD.PlayRoleEffectData": { IsSelf: true, UseSameFx: true, Duration: 1, PointType: 2 },
    "MOD.PlaySoundData": {
      AudioClip: { AudioReference: { ReferenceType: 2, Key: null }, Volume: 1, FadeTime: 1 },
    },
    "MOD.PlayPerformanceAnimData": { IsSelf: true, PlaySpritePerformance: true },
    "MOD.PlaySceneEffectData": { PointType: 1, Duration: 1, OffSet: { x: 0, y: 0, z: 0 } },
    "MOD.PlayCameraShakeData": {
      IsActive: true,
      Type: 0,
      Motion: 0,
      Duration: 0.3,
      Intensity: 1,
      Distance: 0.05,
      Frequency: 8,
    },
    "MOD.MoveTargetRolePresentationData": {
      Mode: 0,
      PointType: 4,
      Offset: { x: 0, y: 0, z: 0 },
      MaxTargetCount: 3,
    },
    "MOD.SetRoleDirectionData": { IsSelf: true, Mode: 0 },
    "MOD.PlayHudData": { HudOption: { TargetType: 0, RandomPool: [] } },
  };
  return { __type: tag(id), DelayTime: 0, ...defaults[id] };
}

// Old files often have a path and a blank resource key. Keep both intact until the player chooses.
function buffShowReference(clip, center = false) {
  const key = center ? "PointFxPathReference" : "FxPathReference",
    path = center ? "PlayCenterPointFxPath" : "FxPath";
  return {
    get Key() {
      return clip[key]?.Key || clip[path] || "";
    },
    set Key(value) {
      const ref = (clip[key] ??= {});
      ref.ReferenceType = 10001;
      ref.Key = value || null;
      if (clip[path]) clip[path] = null;
    },
  };
}

function buffShowFields({ p, o, k, loc, el, b, nested, control, plain, select, explain, update, tag, stages, battle, batch }) {
  const clips = o[k] || [];
  const names = battle ? battleShowChoices(stages, batch) : buffShowNames;
  nested(
    p,
    "演出内容　" + clips.length + " 项",
    loc,
    (body) => {
      // Stage markers follow the stage list. Players only edit their timing here.
      const choices = Object.entries(names).filter(([id]) => id !== "MOD.PlayBatchDiceStageData");
      let id = choices[0][0];
      const row = select(body, "添加演出内容", "clip", id, choices, (key) => (id = key)),
        wrap = el(row, "div", "pref");
      wrap.append(row.querySelector("select"));
      b(wrap, "＋ 添加", () => {
        const root = p.getRootNode(),
          path = loc + "[" + clips.length + "]";
        (o[k] ??= clips).push(buffShowClip(id, tag, stages));
        update();
        const added = [...root.querySelectorAll(".pform details")].find((it) => it.dataset.loc === path);
        if (added) {
          added.open = true;
          added.scrollIntoView({ block: "nearest" });
        }
      });
      explain(row, "各项从同一次演出开始计时。开始时间相同的内容会同时播放。");
      const list = el(body, "div"),
        rows = [];
      for (const { clip, index } of buffShowOrder(clips)) {
        const type = gameTypeName(clip?.__type),
          name = names[type],
          stage = type === "MOD.PlayBatchDiceStageData" && stages?.find(s => s.StageKey === clip.StageKey),
          path = loc + "[" + index + "]",
          title = () => (clip?.DelayTime ?? 0) + " 秒 · " + (stage ? "结算「" + (stage.DisplayName || stage.StageKey) + "」" : name);
        if (!name) {
          const note = type === "MOD.PlayHitData" ? "命中时机" : "其他演出";
          rows[index] = el(list, "p", "phelp", (clip?.DelayTime ?? 0) + " 秒 · " + note + "（保留原设置）");
          continue;
        }
        const { det, hd } = nested(
          list,
          title(),
          path,
          (panel) => {
            control(
              panel,
              clip,
              "DelayTime",
              { k: "DelayTime", t: "float", def: 0, h: "填 0 立即开始。填 0.5 表示演出开始半秒后播放。" },
              path + ".DelayTime",
              type,
              "开始时间（秒）",
            );
            panel.lastElementChild.querySelector("input").addEventListener("change", () => {
              hd.textContent = title();
              buffShowOrder(clips).forEach(({ index }, i) => {
                if (rows[index] !== list.children[i]) list.insertBefore(rows[index], list.children[i]);
              });
            });
            settings(panel, clip, type, path);
            if (stage) return;
            b(
              panel,
              "移除这项",
              () => {
                clips.splice(index, 1);
                update();
              },
              "pbtn del",
            );
          },
          clips.length === 1,
        );
        rows[index] = det;
      }
    },
    true,
  );

  function settings(panel, c, type, path) {
    const field = (k, t, name, h, extra) =>
      control(panel, c, k, { k, t, h, ...extra }, path + "." + k, type, name);
    const toggle = (key, name, help, def = false) => field(key, "bool", name, help, { def });
    const amount = (key, name, help, def = 0) => field(key, "float", name, help, { def });
    const choice = (key, name, pairs, help) => {
      const row = select(panel, name, key, c[key] ?? pairs[0][0], pairs, (value) => {
        c[key] = value;
        update();
      });
      explain(row, help);
    };
    const who = () =>
      choice(
        "IsSelf",
        "作用对象",
        [
          [false, "目标"],
          [true, "发起者"],
        ],
        "选择变化发生在发起演出的人身上，还是本次演出的目标身上。",
      );
    const hit = () => toggle("DamageHitOnly", "只在命中时播放", "游戏提供命中名单时，只有造成伤害才播放。");
    const duration = () => amount("Duration", "持续时间（秒）", "经过这段时间后结束特效。");
    const point = (key) => field(key, "ERolePointType", "人物位置", "选择人物的头顶、身前或其他定位点。");
    const fx = (center = false) => {
      const prefix = center ? "Point" : "";
      toggle(
        prefix + "UseFrameEffect",
        center ? "中央用逐帧特效" : "用逐帧特效",
        "开启后按名称播放逐帧动画，关闭时直接选特效资源。",
      );
      if (c[prefix + "UseFrameEffect"]) {
        field(prefix + "EffectName", "string", "特效名称", "填写这组逐帧特效的名称。");
        field(prefix + "EffectAnimName", "string", "特效动作", "填写这组特效中要播放的动画名称。");
      } else {
        control(
          panel,
          buffShowReference(c, center),
          "Key",
          { k: "Key", t: "string", ref: "roleFx", h: "选择要显示的特效。未重新选择时保留原来的资源。" },
          path + "." + prefix + "FxPathReference.Key",
          type,
          center ? "中央特效" : "特效资源",
        );
      }
    };

    switch (type) {
      case "MOD.PlayHitData":
        el(panel, "p", "phelp", "在这个时间点通知游戏处理命中。只有这段演出带有命中处理时才生效。");
        break;
      case "MOD.PlayBatchDiceStageData": {
        const row = select(panel, "检定阶段", "StageKey", c.StageKey,
          stages.map(s => [s.StageKey, s.DisplayName || s.StageKey]), key => {
            changeBattleCue(clips, c, key);
            update();
          });
        explain(row, "选另一个阶段，两者会交换结算时间。删除检定阶段时，对应的结算时间也会移除。");
        break;
      }
      case "MOD.PlayScreenEffectData":
      case "MOD.SendVisualEffectEvent":
        control(panel, buffShowReference(c), "Key",
          { k: "Key", t: "string", ref: "roleFx", h: "选择要播放或控制的特效。" },
          path + ".FxPathReference.Key", type, "特效资源");
        if (type === "MOD.PlayScreenEffectData") duration();
        else {
          field("EventName", "string", "事件名称", "填写这个特效支持的事件，例如停止播放的指令。");
          toggle("DestroyAfterTriggerEvent", "触发后移除特效", "触发事件后，让这个特效从画面中消失。");
          if (c.DestroyAfterTriggerEvent) amount("WaitTimeBeforeDestroy", "延迟移除（秒）", "触发后等待多久才移除。");
        }
        break;
      case "MOD.MoveSourceRolePresentationData":
        choice("Mode", "移动方式", [[0, "移到首个目标身边"], [1, "移到多个目标的中间"], [2, "回到原位"]],
          "移动发动行动的人。可以在演出结尾再加一项，让他回到原位。");
        if (c.Mode === 2) break;
        if (c.Mode === 1) field("MaxTargetCount", "int", "最多参考几人", "按前几名目标计算中间位置，最多取 3 人。", { def: 3 });
        point("Position");
        field("Offset", "Vector3", "位置偏移", "调整发起者和目标定位点之间的距离。");
        break;
      case "MOD.PlayRoleAnimationData":
      case "MOD.PlayPerformanceAnimData":
        who();
        plain(panel, c, "SpriteAnimName", { t: "string" }, "人物动作", buffActionNames());
        explain(panel.lastElementChild, "选这个人物外观已有的动作，也可以填写自定义动作名。");
        plain(panel, c, "AnimtorName", { t: "string" }, "控制器动画", ["FadeIn", "FadeOut", "Idle", "Hit"]);
        explain(panel.lastElementChild, "需要淡入、淡出等效果时填写相应动画名。只播放人物动作时留空。");
        if (type === "MOD.PlayPerformanceAnimData") {
          toggle("PlaySpritePerformance", "播放人物表演动作", "开启后也播放人物外观中的表演动作。");
          break;
        }
        toggle("SpriteAnimFirst", "优先播放人物动作", "两种动画不能同时播放时，优先使用人物动作。");
        amount("StartTime", "控制器起始进度", "只影响控制器动画。0 从开头播放，0.5 从一半开始。");
        amount("Speed", "播放倍速", "1 是原速，2 是两倍速。", 1);
        toggle("BackToDefault", "结束后恢复默认动作", "播完这段人物动作后，切回人物原本的默认动作。", true);
        toggle("OverrideLoop", "指定是否循环", "关闭时沿用人物动作本身的循环设置。");
        if (c.OverrideLoop) toggle("LoopAnimation", "循环播放", "开启后重复这个动作，关闭时只播放一次。");
        toggle("WaitForCompletion", "等待动作结束", "让演出等这段动作播完。循环动作通常无需等待。");
        break;
      case "MOD.PlaySoundData":
        field("AudioClip", "AudioClipData", "音效设置", "选择声音，调整音量和淡入淡出时间。");
        toggle("IsLoop", "循环播放", "开启后重复播放这个声音。");
        if (c.IsLoop) toggle("StopOnBattleFinish", "战斗结束时停止", "战斗结束后停止循环音效。");
        hit();
        break;
      case "MOD.PlayRoleEffectData":
        who();
        fx();
        duration();
        if (!c.IsSelf)
          toggle(
            "PlayCenterPoint",
            "在目标中央播放",
            "多个目标共用一次特效。只有一个目标时，特效显示在这个人物身上。",
          );
        if (!c.IsSelf && c.PlayCenterPoint) {
          toggle("UseSameFx", "沿用上面的特效", "关闭后可为多个目标选择另一种特效。", true);
          if (c.UseSameFx === false) fx(true);
          toggle(
            "IsGroupCenter",
            "放在双方之间",
            "把特效放在发起者和目标中心点的中间。关闭时只用目标的位置。",
          );
        } else {
          point("PointType");
          toggle("FreezeFacing", "固定朝向", "人物转身时，特效保留原来的左右朝向。");
          toggle("ScaleToBody", "随人物大小缩放", "人物越大，特效也越大。");
        }
        hit();
        break;
      case "MOD.PlaySceneEffectData":
        fx();
        toggle("IsLoop", "循环播放", "开启后重复播放场景特效。");
        if (!c.IsLoop) duration();
        choice(
          "PointType",
          "播放位置",
          [
            [0, "未指定"],
            [1, "场景中央"],
            [2, "发起者位置"],
          ],
          "选择固定位置，或用发起者的位置来放置特效。",
        );
        if (c.PointType === 2) {
          point("RolePointType");
          field("OffSet", "Vector3", "位置偏移", "从人物定位点向各方向移动特效。");
        }
        break;
      case "MOD.PlayCameraShakeData":
        toggle("IsActive", "开启抖动", "关闭时在这个时间点停止镜头抖动。", true);
        if (c.IsActive === false) break;
        toggle("UseCustomParameters", "自定义抖动", "开启后可调整抖动方式和持续时间。");
        if (c.UseCustomParameters)
          field(
            "Motion",
            "CameraShakeMotion",
            "抖动方式",
            "选择游戏自带的抖动，或沿指定方向规律或随机抖动。",
          );
        if (!c.UseCustomParameters || !c.Motion) {
          field(
            "Type",
            "GamePlayEvent.TimeLine.CameraShakeOption+EType",
            "抖动类型",
            "选择普通抖动或手持镜头的晃动效果。",
          );
          if (c.UseCustomParameters)
            amount("Intensity", "强度倍数", "1 表示原来的强度，数值越大晃动越明显。", 1);
        } else {
          amount("DirectionAngle", "方向角度", "0 度水平，90 度竖直。");
          amount("Distance", "抖动幅度", "数值越大，镜头偏移越远。", 0.05);
          amount("Frequency", "抖动频率", "数值越大，镜头晃动越快。", 8);
        }
        if (c.UseCustomParameters) amount("Duration", "持续时间（秒）", "填 0 时抖动持续到演出结束。", 0.3);
        break;
      case "MOD.MoveTargetRolePresentationData":
        choice(
          "Mode",
          "移动方式",
          [
            [0, "移到发起者身边"],
            [1, "回到原位"],
          ],
          "可以先移动目标，稍后再用另一项演出让目标归位。",
        );
        if (c.Mode === 1) break;
        point("PointType");
        field("Offset", "Vector3", "位置偏移", "调整目标和发起者定位点之间的距离。");
        field("MaxTargetCount", "int", "最多移动几人", "有多个目标时，限制同时移动的人数。", { def: 3 });
        toggle("RestoreOnComplete", "演出结束后归位", "演出结束时让目标回到原来的位置。");
        break;
      case "MOD.SetRoleDirectionData":
        who();
        choice(
          "Mode",
          "朝向",
          [
            [0, "朝左"],
            [1, "朝右"],
            [2, "和对方同向"],
            [3, "和对方反向"],
            [4, "面向对方"],
          ],
          "选择固定方向，或根据对方的位置和朝向转身。",
        );
        break;
      case "MOD.PlayHudData":
        if (!c.HudOption) {
          b(panel, "＋ 设置头顶文字", () => {
            c.HudOption = buffShowClip(type, tag).HudOption;
            update();
          });
          break;
        }
        c = c.HudOption;
        path += ".HudOption";
        field(
          "TargetType",
          "BattleSkillEvent.ETargetType",
          "显示对象",
          "选技能使用者时，文字显示在发起者头顶。其他选项根据当前战技选人。",
        );
        toggle("UseRandomPool", "随机选一句", "每次播放时，从备选文字里随机取一句。");
        if (c.UseRandomPool)
          field("RandomPool", "LocalizationBattleSkillKeyData", "备选文字", "每项填写一句话。", {
            list: true,
          });
        else field("LocData", "LocalizationBattleSkillKeyData", "头顶文字", "填写玩家在人物头顶看到的文字。");
        toggle("IsUnBlock", "显示时继续演出", "文字还在显示时，允许后续演出继续播放。");
        break;
    }
  }
}

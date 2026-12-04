import { worldLookup } from "./module-audit-sources.mjs";

const typeOf = (value) => value?.__type?.split(",")[0];
const touch = "GamePlayTag.TouchTriggerConfig";
const parser = "GamePlayEvent.TextParserOption";
const transfer = "GamePlayEvent.Transfer.EnterRoomOption";
const invoke = "GamePlayEvent.Event.ActiveTagRunOption";
const positiveClue = (check) => typeOf(check) === "ClueCheck" && (check.Type ?? 0) === 0;

function hasAction(options) {
  return options?.some(op => typeOf(op) === parser ? hasAction(op.OptLines) : typeOf(op)?.startsWith("GamePlayEvent."));
}

// UnionCheck accepts any branch. All checks within that branch must pass.
// Keep the actual checks in the report so additional prerequisites stay visible.
function clueUse(checks, clue, missingKey) {
  let usesClue = false;
  for (const check of checks) {
    if (typeOf(check) === "UnionCheck") {
      const branches = (check.Checks ?? []).map(branch => clueUse(branch, clue, missingKey));
      if (!branches.some(branch => branch.possible)) return { possible: false };
      usesClue ||= branches.some(branch => branch.possible && branch.usesClue);
    } else if (typeOf(check) === "RecordCheck" && check.Type === 1) {
      const lookup = worldLookup(check);
      if (lookup.key === missingKey && !lookup.acceptsMissing) return { possible: false };
    } else if (typeOf(check) === "ClueCheck" && check.ClueKey === clue) {
      if (!positiveClue(check)) return { possible: false };
      usesClue = true;
    }
  }
  return { possible: true, usesClue };
}

export function interactionIndex() {
  return { clues: new Set(), owners: [], tags: new Map(), calls: [], transfers: [] };
}

export function indexOwner(index, value, type, location) {
  if (!["MOD_Data_Node", "MOD_Data_Npc"].includes(type)) return;
  const owner = { ...location, nodeKey: type === "MOD_Data_Node" ? value.Key : undefined,
    npcKey: type === "MOD_Data_Npc" ? value.RoleKey : undefined, tags: [] };
  index.owners.push(owner);
  return owner;
}

export function indexTag(index, owner, tag, config) {
  // Only these tags are read by the element HUD and TagsConfig.ActiveTagRun.
  if (!owner || !tag.path.startsWith(owner.path + ".EventData.Tags.Tags[")) return;
  const suffix = tag.path.slice(owner.path.length);
  if (!/^\.EventData\.Tags\.Tags\[\d+\]\.Config$/.test(suffix)) return;
  const button = config.Localization_ButtonName;
  const info = { owner, tag, button: button?.InputText || button?.TarKey,
    emptyOptions: config.Opts?.length === 0, hasAction: hasAction(config.Opts),
    showLocked: config.UseNormalLocOnLocked === true };
  index.tags.set(tag, info);
  owner.tags.push(info);
}

// Only count typed actions in option lists. TextParserOption executes OptLines.
// Its Content and editor fields can contain copies of the same commands.
export function indexAction(index, value, type, location, owner, tag, events) {
  if (type !== transfer && type !== invoke) return;
  const { path } = location;
  if (!/\.(?:\w*Opts|OptLines|\w*Funcs)\[\d+\]$/.test(path)) return;
  if (events.some(event => event.type === parser && !path.startsWith(event.path + ".OptLines["))) return;
  if (type === invoke) {
    if (value.Key) {
      // TextParserOption passes its incoming element unchanged to OptLines.
      const parents = tag ? events.filter(event => event.path.startsWith(tag.path + ".Opts[")) : [];
      const sameElement = owner && index.tags.get(tag)?.owner === owner &&
        /^\.Opts\[\d+\](?:\.OptLines\[\d+\])*$/.test(path.slice(tag.path.length)) &&
        parents.every(event => event.type === parser);
      index.calls.push({ location, owner, tag, target: value.Target_Role, title: value.Key, sameElement });
    }
    return;
  }
  if (!value.Target_Role?.IsHero) return;
  const target = value.Target_Node;
  const nodeKey = !target?.IsHero && !target?.IsUseTriggerElement ? target?.TargetNodeKey : undefined;
  index.transfers.push({ ...location, tag, owner, nodeKey, fallbackRoom: value.RoomKey });
}

function targetOf(index, call) {
  const target = call.target;
  if (target?.IsHero) return;
  if (!target || target.IsUseTriggerElement) {
    return call.sameElement ? call.owner : undefined;
  }
  const matches = target.TargetNodeKey ? index.owners.filter(o => o.nodeKey === target.TargetNodeKey)
    : target.TargetNpcKey ? index.owners.filter(o => o.npcKey === target.TargetNpcKey) : [];
  if (matches.length === 1) return matches[0];
}

function describeTransfer(index, edge) {
  const { file, room, path, node, nodeKey, fallbackRoom } = edge;
  const targets = nodeKey ? index.owners.filter(o => o.nodeKey === nodeKey) : [];
  return { file, room, node, path, fromNodeKey: edge.owner?.nodeKey, targetNodeKey: nodeKey,
    targetNodeRoom: targets.length === 1 ? targets[0].room : undefined, fallbackRoom };
}

export function describeWorldGate(index, tag, lookup) {
  const info = index.tags.get(tag);
  if (!info) return { use: "unclassified" };
  const { owner } = info;
  const directCalls = index.calls.filter(call => call.tag !== tag && targetOf(index, call)?.tags
    .find(candidate => candidate.tag.title === call.title) === info).map(call => call.location);
  const evidence = { directCalls };
  const outgoing = index.transfers.filter(edge => edge.tag === tag);
  const incoming = owner.nodeKey && index.owners.filter(o => o.nodeKey === owner.nodeKey).length === 1
    ? index.transfers.filter(edge => edge.nodeKey === owner.nodeKey && edge.room && edge.room !== owner.room) : [];
  if (incoming.length || outgoing.length) evidence.incoming = incoming.map(edge => describeTransfer(index, edge));
  if (tag.type === touch) {
    evidence.normalEntryWhenRecordAbsent = tag.closeEnter || !info.showLocked ? "hidden" : "dependsOnOtherChecks";
  }
  if (info.button) evidence.button = info.button;
  if (tag.type === touch && info.emptyOptions && !info.button && !info.showLocked) {
    const clues = new Set([tag.clue, ...tag.checks.filter(positiveClue).map(check => check.ClueKey)]);
    const consumers = [];
    for (const clue of clues) {
      if (!clue || !index.clues.has(clue)) continue;
      for (const other of owner.tags) {
        if (other === info || other.tag.type !== touch || other.tag.closeEnter || !other.button || !other.hasAction) continue;
        const use = clueUse(other.tag.checks, clue, lookup.key);
        if (use.possible && (use.usesClue || other.tag.clue === clue)) {
          consumers.push({ clue, button: other.button, path: other.tag.path, checks: other.tag.checks });
        }
      }
    }
    if (consumers.length) return { use: "clueHint", consumers, ...evidence };
  }
  if (outgoing.length) {
    return { use: "roomTransfer", outgoing: outgoing.map(edge => describeTransfer(index, edge)), ...evidence };
  }
  return { use: info.hasAction ? "action" : "unclassified", ...evidence };
}

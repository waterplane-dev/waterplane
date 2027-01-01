/**
 * Several items at once: which verbs a group offers, exactly which of the ticked items each acts on, and the sentences
 * for the rest. The number on a button is the number of items its tap acts on, always.
 */
import { retimeEligible } from "../../backlogFilter.ts";
import { pageVerbs, type WaitingItem, type WaitingPlace, type WaitingVerbId } from "../../waiting/index.ts";

/** Not what runs, which each ends its own way, nor what repeats, whose times are its own. */
const PICKABLE: ReadonlySet<WaitingPlace> = new Set(["tap", "self", "notrun", "finished"]);
/** One item has a page with every verb on it. */
export const canPick = (at: WaitingPlace, n: number): boolean => PICKABLE.has(at) && n > 1;

export type PickVerb = "remove" | "putAway" | "bringBack" | "time" | "dropTime" | "line" | "one";
export interface PickAct {
  /** `line` = one after another in each repo, `one` = the item's own verb (`verb`), for the single item it has. */
  id: PickVerb;
  label: string;
  items: readonly WaitingItem[];
  /** Asked by the second tap. */
  confirm?: string;
  /** The question its own verb asks first, put in a dialog as on its row. */
  ask?: string;
  main?: boolean;
  verb?: WaitingVerbId;
}
export interface PickFoot { says: string[]; acts: PickAct[] }

const intentOf = (it: WaitingItem) => (it.row?.subject.source === "intent" ? it.row.subject.intent : null);
const can = (it: WaitingItem, id: WaitingVerbId): boolean => pageVerbs(it).some((v) => v.id === id && !v.blocked);

/** Has it a time that can be taken off? A missed one comes back to life with that; one that may have run never does. */
export function canDropTime(it: WaitingItem): boolean {
  const i = intentOf(it);
  return !!i && it.kind === "work" && i.trigger.kind === "at" && !it.facts.mayHaveRun && it.facts.again !== "closed"
    && (it.group === "tap" || it.group === "self" || it.group === "notrun") && (!it.backlog || retimeEligible(it.backlog));
}
const canTime = (it: WaitingItem): boolean => !!it.backlog && retimeEligible(it.backlog);

/** "2 cannot get a time.", or "None of them can." A verb nobody asked about says nothing. */
function rest(all: number, acts: number, one: string, many: string, none: string): string[] {
  const n = all - acts;
  return !n ? [] : !acts ? [none] : [`${n} ${n === 1 ? one : many}.`];
}

const IN_TURN = "one after another in each repo, not all at once";
const SWITCHED_OFF = "Starting by itself is switched off, so several cannot start one after another. Switch it on, or start them one by one.";

/** One item starts now, by its own verb. Two or more only ever take their turn. */
function starting(at: WaitingPlace, items: readonly WaitingItem[], auto: boolean | null): PickFoot {
  const only = items.length === 1 ? items[0]! : null;
  const word = at === "notrun" ? "try again" : "start now";
  if (only) {
    const verb = at === "notrun" && can(only, "again") ? "again" : "start";
    const own = pageVerbs(only).find((v) => v.id === verb && !v.blocked);
    // A session that waits for its files opens without them: that is a choice for its own page.
    return only.kind !== "launch" && own ? { says: [], acts: [{ id: "one", label: word, items, main: true, verb, ...(own.confirm ? { ask: own.confirm } : {}) }] }
      : { says: [at === "notrun" ? "It cannot be tried again here." : "It cannot be started from here."], acts: [] };
  }
  const go = items.filter((it) => (at === "self" ? canDropTime(it) : can(it, at === "notrun" ? "again" : "inTurn")));
  const already = at === "self" ? items.filter((it) => it.kind === "work" && !go.includes(it)) : [];
  // With the switch off none of them starts: that is the one thing to say. What failed can still go back in line.
  const back = auto === false && at === "notrun";
  if (auto === false && !back && go.length + already.length) return { says: [SWITCHED_OFF], acts: [] };
  const alone = items.length - go.length - already.length;
  const says = [
    ...(back && go.length ? [go.length === 1 ? "One of them goes back in line and then waits for your tap: starting by itself is switched off."
      : "They go back in line and then wait for your tap: starting by itself is switched off."] : go.length ? [go.length === 1 ? "One of them starts when its turn comes." : `They start ${IN_TURN}${at === "self" ? ", and no longer at their time" : ""}.`] : []),
    ...(already.length ? [go.length ? `${already.length} ${already.length === 1 ? "starts" : "start"} that way already.` : "They start by themselves already, when their turn comes."] : []),
    ...(!alone ? [] : at === "notrun" ? rest(items.length, items.length - alone, "cannot be tried again with others", "cannot be tried again together", "These cannot be tried again together.")
      : rest(items.length, items.length - alone, "can only be started alone", "can only be started alone", "These can only be started one by one.")),
  ];
  return { says, acts: go.length ? [{ id: "line", label: at === "notrun" ? `try ${go.length} again` : `start ${go.length}`, items: go, main: true }] : [] };
}

/** What can be done with `items`, all of them ticked and in sight on the page of `at`. */
export function pickFoot(at: WaitingPlace, items: readonly WaitingItem[], o: { online: boolean; auto: boolean | null }): PickFoot {
  const all = items.length;
  if (!all) return { says: ["Tap the ones you mean."], acts: [] };
  const go = at === "finished" ? { says: [], acts: [] } : starting(at, items, o.auto);
  // Away from the desktop only a start is kept: everything else would be about something that has moved on.
  if (!o.online) {
    const kept = go.acts.filter((a) => a.id !== "line" || at !== "self");
    return { says: [...(kept.length ? go.says : []), `The desktop is not connected, so nothing ${kept.length ? "else " : ""}can be done here now.`], acts: kept };
  }
  const acts: PickAct[] = [], says = [...go.says];
  const put = (id: PickVerb, on: readonly WaitingItem[], label: string, confirm?: string) => { if (on.length) acts.push({ id, label, items: on, ...(confirm ? { confirm } : {}) }); };
  if (at === "notrun") {
    const away = items.filter((it) => can(it, "putAway")), timed = items.filter(canDropTime);
    put("putAway", away, `put away ${away.length}`);
    says.push(...rest(all, away.length, "cannot be put away", "cannot be put away", "None of them can be put away."));
    put("dropTime", timed, timed.length === all ? "take the time off" : `take the time off ${timed.length}`);
  } else {
    const gone = items.filter((it) => can(it, "remove"));
    put("remove", gone, `remove ${gone.length}`, `remove ${gone.length} for good?`);
    says.push(...rest(all, gone.length, "cannot be removed here", "cannot be removed here", "None of them can be removed here."));
  }
  if (at === "finished") {
    const back = items.filter((it) => can(it, "bringBack"));
    put("bringBack", back, `bring back ${back.length}`);
    if (back.length && back.length < all) says.push(`Only ${back.length === 1 ? "one of them was" : `${back.length} of them were`} put away and can be brought back.`);
  }
  if (at === "tap" || at === "self") {
    const timed = items.filter(canTime);
    put("time", timed, timed.length === all ? "set a time" : `set a time for ${timed.length}`);
    says.push(...rest(all, timed.length, "cannot get a time", "cannot get a time", "None of them can get a time."));
  }
  return { says, acts: [...acts, ...go.acts] };
}

/**
 * **The page behind the card's `check`: the items that start together, and where their check stands.**
 *
 * Pure (`togetherLogic.test.mjs`): which items are in the group NOW, in what order they start, which move really
 * changes that order, and every sentence `TogetherSheet.tsx` prints about the check. The group is
 * `@waterplane/shared`'s slot (`slotRowsOf` → `findSlot`/`slotsOf`), so the number in the head, the rows under it and
 * the ids a check or a re-time sends are one list, never three.
 *
 * Nothing here starts anything: opening the page spends nothing, and a check is a tap (R-automation-081).
 */
import type { AssessProposal, AssessRun, BacklogItem, BudgetVerdict, Intent, Slot } from "@waterplane/shared";
import {
  RESET_MATCH_MS, datePattern, dayTimeText, findSlot, fmtUsd, inWords, parseSlotKey, periodWord, slotsOf,
} from "@waterplane/shared";
import { agoText, plural } from "../../format.ts";
import { slotCheckOf, slotCheckStart, slotRowsOf, type SlotCheck } from "../../slotCheck.ts";

// ── The group ────────────────────────────────────────────────────────────────

/** What the page was opened on. `added` is the item a timed send just made, when that is how it was opened. */
export interface TogetherAim { check: SlotCheck; added: string | null }

/** An instant as this page says it: "Thu 31 Dec 20:00", the date in the person's own order. */
export function whenAt(at: number, now: number): string {
  return `${new Date(at).toLocaleDateString(undefined, { weekday: "short" })} ${dayTimeText(at, datePattern(), now)}`;
}

export interface TogetherNow {
  /** The group as the list holds it now; null when none of them waits for one moment any more. */
  slot: Slot | null;
  /** Exactly the slot's items, in the order they start. */
  items: BacklogItem[];
}

/**
 * The group this page is about, read off the list as it is NOW. By its moment first (`findSlot`), so an item that
 * was re-timed, started or removed leaves the page and the page stays on the rest. When nothing waits for that
 * moment any more, it follows the items: *move all to another time* leaves them together somewhere else.
 */
export function togetherNow(list: readonly BacklogItem[], aim: TogetherAim): TogetherNow {
  const rows = slotRowsOf(list, aim.check.repoDir);
  const had = new Set(aim.check.ids);
  const held = (s: Slot) => s.ids.filter((id) => had.has(id)).length;
  let slot = findSlot(rows, aim.check.scope.key);
  if (slot && !held(slot)) slot = null;
  if (!slot) {
    for (const s of slotsOf(rows)) if (held(s) >= 2 && (!slot || held(s) > held(slot))) slot = s;
  }
  if (!slot) return { slot: null, items: [] };
  const ids = new Set(slot.ids);
  return { slot, items: startOrder(list.filter((it) => ids.has(it.id))) };
}

/** Where an item runs: a session it is aimed at, or the repo's one line of new sessions. */
const laneOf = (it: BacklogItem): string => it.targetSessionId ?? "";
const fireOf = (it: BacklogItem): number => it.at?.nextAt ?? 0;

/**
 * **The order they start in.** The desktop starts what is due by the list's own order (`order`), one at a time per
 * repo. So the first is whichever is due first, and while it runs the others come due and follow in list order:
 * items a few minutes apart (`RESET_MATCH_MS`, what makes them one group) are a queue, an item set for an hour
 * earlier goes first whatever its place. That is the order of items that wait for each other (`atOnce`); for the
 * others it is only how the list is read.
 */
export function startOrder(items: readonly BacklogItem[]): BacklogItem[] {
  const lanes = new Map<string, BacklogItem[]>();
  for (const it of items) lanes.set(laneOf(it), [...(lanes.get(laneOf(it)) ?? []), it]);
  const placed: { it: BacklogItem; at: number }[] = [];
  for (const lane of lanes.values()) {
    const left = [...lane].sort((a, b) => a.order - b.order);
    let t = -Infinity;
    while (left.length) {
      t = Math.max(t, Math.min(...left.map(fireOf)));
      const [it] = left.splice(left.findIndex((x) => fireOf(x) <= t), 1);
      if (!it) break;
      placed.push({ it, at: t });
      t += RESET_MATCH_MS;
    }
  }
  return placed.sort((a, b) => a.at - b.at || a.it.order - b.it.order).map((p) => p.it);
}

/** What the desktop's own record says about an item, for what the list does not carry. Undefined until it is here. */
export type RowOf = (id: string) => Pick<Intent, "serial" | "auto" | "pinned"> | undefined;

/**
 * The items that do NOT wait for the others: they are for new sessions in this repo and carry no `serial`, so at
 * their time they start whatever else is working in the folder. A timed send has it only with "hold until the
 * desktop is free". Empty when fewer than two share the repo, where there is nothing to wait for.
 */
export function atOnce(items: readonly BacklogItem[], rowOf: RowOf): BacklogItem[] {
  const repo = items.filter((it) => !it.targetSessionId);
  return repo.length > 1 ? repo.filter((it) => { const row = rowOf(it.id); return !!row && !row.serial; }) : [];
}

/** Do they all go through one line, one after another? Not when one is aimed at a session of its own. */
export function oneByOne(items: readonly BacklogItem[], rowOf: RowOf): boolean {
  return items.length > 1 && items.every((it) => laneOf(it) === laneOf(items[0] as BacklogItem) && inLine(it, rowOf));
}
/** It waits for what runs in the same place: a session takes one at a time by nature, a repo only an item that says so. */
const inLine = (it: BacklogItem, rowOf: RowOf): boolean => !!it.targetSessionId || !!rowOf(it.id)?.serial;

/**
 * Which neighbour `up` / `down` trades places with (`backlog.swap`), each only where the trade really changes what
 * starts first: two items on different clocks, in different lines, or that do not wait for each other, keep their
 * order whatever is swapped.
 */
export function movesOf(items: readonly BacklogItem[], idx: number, rowOf: RowOf): { earlier?: string; later?: string } {
  const swapped = (i: number, j: number): string | undefined => {
    const a = items[i], b = items[j];
    if (!a || !b || laneOf(a) !== laneOf(b) || !inLine(a, rowOf) || !inLine(b, rowOf)) return undefined;
    const want = items.map((it) => it.id);
    want[i] = b.id;
    want[j] = a.id;
    const got = startOrder(items.map((it) => (it === a ? { ...a, order: b.order } : it === b ? { ...b, order: a.order } : it)));
    return got.every((it, n) => it.id === want[n]) ? b.id : undefined;
  };
  const earlier = swapped(idx, idx - 1), later = swapped(idx, idx + 1);
  return { ...(earlier ? { earlier } : {}), ...(later ? { later } : {}) };
}

/** The item's own start, when it is not the group's moment ("an hour before the reset" is in the reset's group). */
export function ownStart(it: BacklogItem, slot: Slot, now: number): string | null {
  const at = it.at?.nextAt;
  return at != null && Math.abs(at - slot.at) > RESET_MATCH_MS ? `starts ${whenAt(at, now)}` : null;
}

// ── The words of the head ────────────────────────────────────────────────────

/** The head: N is the items under it. */
export function togetherTitle(n: number): string {
  return n >= 2 ? `${n} start together` : n === 1 ? "Starts alone" : "Nothing waits here";
}

/** When: "Thu 31 Dec 20:00, at the weekly reset · in 5h". Off the live group, or the moment the page was opened on. */
export function togetherWhen(aim: TogetherAim, slot: Slot | null, now: number): string {
  const m = slot ?? parseSlotKey(aim.check.scope.key) ?? aim.check;
  const reset = m.kind === "reset" ? `, at the ${m.period ?? "usage"} reset` : "";
  return `${whenAt(m.at, now)}${reset}${m.at > now ? ` · ${inWords(m.at, now).replace(/ /g, "\u00a0")}` : ""}`;
}

export const TOGETHER_ALONE = "Nothing else starts with it any more.";
export const TOGETHER_NONE = "None of these items waits for this moment any more.";
export const TOGETHER_ORDER = "They start one after another, in this order.";
/** Some or all of them do not wait for the others, and all work in one folder. */
export const togetherAtOnce = (loose: number, n: number): string =>
  `${loose === n ? "They do not wait for each other" : `${loose} of these ${loose === 1 ? "does" : "do"} not wait for the others`}, so several can work in the same folder at the same time.`;
export const TOGETHER_LINE_UP = "start them one after another";
export const TOGETHER_LINED_UP = "They start one after another now.";
/** How many the backlog's own switch holds: it holds an item with a time as well, unless a person let that one go. */
export const heldBySwitch = (items: readonly BacklogItem[], rowOf: RowOf): number =>
  items.filter((it) => { const row = rowOf(it.id); return row ? !!row.auto && !row.pinned : !it.autoFire; }).length;
export function togetherAutoOff(held: number, n: number): string {
  const who = n === 1 ? "it does not start by itself" : held === n ? "none of these starts by itself"
    : held === 1 ? "1 of these does not start by itself" : `${held} of these do not start by themselves`;
  return `Automatic start is switched off in the backlog, so ${who}.`;
}
export const TOGETHER_OFFLINE = "There is no connection. The order, the times and the check wait until it is back.";
export const TOGETHER_ADDED = "just added";

// ── The check of this group ──────────────────────────────────────────────────

export const CHECK_ASK = "ask Claude to check them";
export const CHECK_ASK_AGAIN = "ask Claude to check them again";
export const CHECK_WHAT =
  "It looks for items that contradict each other, an item that is two jobs, and the best order. Nothing changes until you approve it.";
export const CHECK_ASKED = "The check is asked for. Claude starts in a moment.";
export const CHECK_ASKED_HELD = "The check is asked for and waits for the usage budget.";
export const CHECK_ASKED_WAITS = "The check is asked for and waits for its turn.";

/** An older, undecided check in the way: said on the page, and asked about once before it is replaced. */
export interface OlderCheck { text: string; title: string; lines: string[] }

/** A check of these that failed, or that somebody decided. */
export interface LastCheck { text: string; door: string }

export type CheckState =
  /** The button. `last`: a check of these that is over, with the door to it. */
  | { kind: "ready"; last: LastCheck | null }
  /** The usage budget holds it: the reason and from when, and the way to change the budget. */
  | { kind: "held"; text: string; last: LastCheck | null }
  /** Nothing to say here: the page's own line about the connection covers it. */
  | { kind: "offline" }
  | { kind: "asked"; text: string }
  /** Another check is going in this repo; this one can start after it. */
  | { kind: "other"; text: string; door: string | null }
  | { kind: "running"; text: string; door: string }
  | { kind: "found"; text: string; door: string; decide: boolean };

export interface CheckView { state: CheckState; older: OlderCheck | null }

/** What the budget says about the check: the reason, and from when it can run if the reading said. */
export function checkHeldWords(v: BudgetVerdict, startsAt: number | null, now: number): string {
  const why = v.unit === "usd"
    ? `${v.pct == null ? "More than the budget" : fmtUsd(v.pct)} is spent this ${periodWord(v.which)}${v.max == null ? "" : `, and your budget is ${fmtUsd(v.max)}`}`
    : `${v.pct == null ? "too much" : `${v.pct}%`} of the ${periodWord(v.which)} is used${v.max == null ? "" : `, and your budget stops at ${v.max}%`}`;
  const at = v.resumeAt;
  if (at == null || !Number.isFinite(at) || at <= now) return `The usage budget holds the check: ${why}.`;
  const late = startsAt != null && at >= startsAt - RESET_MATCH_MS ? ", which is when these start" : "";
  return `The usage budget holds the check: ${why}. It can run from ${whenAt(at, now)}${late}.`;
}

/** What a finished check of this group found, counted off its proposal; `order` is the start order on the page. */
export function foundParts(p: AssessProposal | null | undefined, order: readonly string[]): string[] {
  if (!p) return [];
  const out: string[] = [];
  const add = (n: number, one: string, many: string) => { if (n > 0) out.push(plural(n, one, many)); };
  add(p.conflicts?.length ?? 0, "contradiction", "contradictions");
  add(p.splits?.length ?? 0, "item that is two jobs", "items that are two jobs");
  add(p.rows.filter((r) => r.verdict === "done" || r.verdict === "obsolete" || r.verdict === "superseded").length,
    "item that is not needed any more", "items that are not needed any more");
  add(p.merges.reduce((n, m) => n + m.ids.length, 0), "item that belongs with another", "items that belong together");
  add(p.news.length, "item that is missing", "items that are missing");
  const ranked = p.rows.filter((r) => r.verdict === "wanted" && r.rank != null && order.includes(r.id))
    .sort((a, b) => (a.rank as number) - (b.rank as number)).map((r) => r.id);
  const now = order.filter((id) => ranked.includes(id));
  if (ranked.some((id, i) => id !== now[i])) out.push("a better order");
  return out;
}

/** The ids a run is about: its cut, or everything it judged. */
const runIds = (r: AssessRun): string[] => r.scopedIds?.length ? r.scopedIds : (r.proposal?.rows ?? []).map((x) => x.id);

/** "19 other items" / "4 items, 2 of them here" / "this repo's backlog" (a whole-repo run still going names no rows). */
function runWhat(r: AssessRun, here: readonly string[]): string {
  const ids = runIds(r);
  if (!ids.length) return "this repo's backlog";
  const both = ids.filter((id) => here.includes(id)).length;
  return both ? `${plural(ids.length, "item")}, ${both} of them here` : `${ids.length} other ${ids.length === 1 ? "item" : "items"}`;
}

/** What the check of this group is waiting for, or has said. One answer, so the page never shows two. */
export function checkView(o: {
  run: AssessRun | null;
  /** The live group, in the order on the page (≥2). */
  check: SlotCheck;
  order: readonly string[];
  /** This repo's rows, for a check that is asked for and has not started. */
  intents: readonly Intent[];
  /** This page's own tap is on its way to the desktop. */
  sent: boolean;
  online: boolean;
  budget: BudgetVerdict | null;
  /** When the first of them starts. */
  startsAt: number | null;
  now: number;
}): CheckView {
  const { run, check, order, now } = o;
  const mine = !!run && run.scope?.kind === "slot" && sameIds(run.scopedIds ?? [], check.ids);
  const start = slotCheckStart(run, check);
  const found = run?.status === "done" ? foundParts(run.proposal, order) : [];
  // A slot check that found nothing has nothing to decide, so it is in nobody's way.
  const older = run && start === "waiting" && !(run.scope?.kind === "slot" && !found.length) ? olderCheck(run, check, now) : null;
  // Said only where it is still a choice: once a new check is asked for it is on its way under that one.
  const view = (state: CheckState): CheckView =>
    ({ state, older: state.kind === "ready" || state.kind === "held" ? older : null });

  if (run?.status === "running") {
    const long = agoWords(now - run.startedAt);
    return mine
      ? view({ kind: "running", text: `Claude is checking them. It started ${long}.`, door: "watch it" })
      : view({ kind: "other", text: `Claude is checking ${runWhat(run, check.ids)}. It started ${long}, and the check of these can start after it.`, door: "watch that one" });
  }
  const waits = o.intents.find((i) => i.cwd === check.repoDir && i.payload.kind === "assess" && i.id !== run?.runId
    && (i.state === "queued" || i.state === "blocked" || i.state === "starting" || i.state === "running"));
  if (waits && waits.payload.kind === "assess" && !sameIds(waits.payload.ids ?? [], check.ids)) {
    return view({ kind: "other", text: "Another check is about to start in this repo. The check of these can start after it.", door: null });
  }
  if (waits || (o.sent && o.online)) {
    return view({ kind: "asked", text: waits?.blockReason === "budget" ? CHECK_ASKED_HELD : waits?.blockReason ? CHECK_ASKED_WAITS : CHECK_ASKED });
  }
  if (run && start === "same") {
    const when = agoWords(now - (run.finishedAt ?? run.startedAt));
    return view(found.length
      ? { kind: "found", text: `Checked ${when}. Claude found ${listed(found)}.`, door: "see it and decide", decide: true }
      : { kind: "found", text: `Checked ${when}. Claude found nothing to change.`, door: "see the check", decide: false });
  }
  if (!o.online) return view({ kind: "offline" });
  const last = !run || !mine ? null
    : run.status === "failed" ? { text: "The last check of these did not finish.", door: "see why" }
      : run.status === "applied" ? { text: `You decided a check of these ${agoWords(now - (run.appliedAt ?? run.finishedAt ?? run.startedAt))}.`, door: "see it" }
        : null;
  if (o.budget?.blocked) return view({ kind: "held", text: checkHeldWords(o.budget, o.startsAt, now), last });
  return view({ kind: "ready", last });
}

/** "41 days ago": `agoText`, with the day written out in these sentences. */
const agoWords = (ms: number): string => agoText(ms).replace(/ d ago$/, " days ago");
const sameIds = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && b.every((id) => a.includes(id));
const listed = (parts: readonly string[]): string => (parts.length < 2 ? parts.join("") : `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}`);

function olderCheck(run: AssessRun, check: SlotCheck, now: number): OlderCheck {
  const what = runWhat(run, check.ids), when = agoWords(now - (run.finishedAt ?? run.startedAt));
  return {
    text: `A check of ${what} from ${when} is still undecided.`,
    title: "Replace the older check?",
    lines: [
      `It read ${what} ${when}, and nobody decided it. Nothing of it was applied.`,
      `The new check reads the ${check.ids.length} that start together.`,
    ],
  };
}

/** The group as the check is sent: exactly the rows on the page. */
export const togetherCheck = (aim: TogetherAim, slot: Slot): SlotCheck => slotCheckOf(aim.check.repoDir, slot);

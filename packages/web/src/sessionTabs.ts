/**
 * **The session-tab strip: what is on it, in what order, and how often you open
 * each one.**
 *
 * The third always-on bar, under the connection strip and the local-runner one
 * (`NetPulseBar` / `LocalRtBar`), and it is their shape for their reason: `App`
 * returns early once per overlay, so a layer that has to exist on every screen
 * cannot live inside it. The strip is mounted beside `App` in `main.tsx`, which
 * means it can neither read `App`'s session list nor call its setters — hence
 * this module. One writer (`noteSessionTabs`, called from `App`'s own render
 * data), one subscription, and taps that leave as events `App` listens for.
 * `link.ts` and `localRt.ts` are the same arrangement; this one is deliberately
 * smaller, because it holds no history and measures nothing.
 *
 * **Why a tab strip at all.** Switching sessions meant Back to the launcher,
 * finding the row in a list grouped by repo, and tapping it — three gestures
 * and a scroll to answer "what was the other thing I had open". The strip makes
 * that one tap from wherever you are, and it is the only surface in the app
 * where sessions sit side by side rather than in a column.
 *
 * **The strip's SHAPE is per device** (`storage.ts`'s `sessionTabs*`), which is
 * `waterplane.netPulse`'s argument and one step plainer: HOW MANY tabs fit is a
 * measurement of the screen in your hand, and a phone's four carried onto a
 * desktop tab is four labels stretched over 1200 px. **Its ORDER is shared by
 * default** (`tabsSynced`): the order mode and the sessions' open history live
 * in two synced keys, so "last opened first" on the phone puts first the
 * session you were last in on the desktop. The race two devices run to bump a
 * counter is settled by MERGING the two histories on adopt (`mergeOpens`),
 * never last-write-wins. A device switched off keeps its own pair, untouched
 * while it was shared, and a pinned file's opens are always this device's.
 *
 * The pure half is here and node-tested (`sessionTabs.test.mjs`); the drawing
 * is `SessionTabsBar.tsx`.
 */
import { useEffect, useRef, useState } from "react";
import { clipClosedText, costChip, glueCompanions, repoLabel, repoShown, trimDefaultBranch, usageChip, type FollowUp, type SessionInfo, type SessionOrigin } from "@waterplane/shared";
// Type-only, so `node --test` running straight over this file never has to load
// a `.tsx`: what a tab's state IS belongs to `sessionFacts.tsx` and may not be
// a second opinion held here.
import type { SessionStatus } from "./sessionFacts";
import { LS, lsBool, lsGet, lsJson, lsNum, lsSet, lsSetBool, lsSetJson } from "./storage.ts";
import { layoutStore, type Layout } from "./core/layout/layout.ts";

// ── What a tab is ────────────────────────────────────────────────────────────

/** One tab, as `App` publishes it. Everything the strip draws and nothing else. */
export interface SessionTab {
  id: string;
  /** A companion shell's parent (`SessionInfo.companionOf`): drawn right after it. */
  companionOf?: string;
  /** The ≤3-word name the host derived, or the session's own `title`. */
  label: string;
  /** Repo name — the strip's colour comes from this (`format.ts`'s `repoHue`). */
  repo: string;
  /**
   * What the session is DOING — `sessionFacts.tsx`'s `sessionStatus()`, which
   * is the ONE definition the row badge, the per-repo roll-up and the status
   * filter already share.
   *
   * It was two booleans of the strip's own (`running` plus a bare `turnActive`)
   * and that is precisely how a tab came to disagree with the row it stands
   * for: a session blocked on a question and a session at the usage limit both
   * drew as plain idle, and so did one whose main loop had stopped while two
   * background agents kept working — the case `sessionStatus` exists to get
   * right. A fourth copy of that ladder was never going to stay in step with
   * the three that are one.
   */
  status: SessionStatus;
  /** When the session was created — the "open sequence" order, and the tie-break. */
  createdAt: number;
  /** The person's star. Read by the tabs list only, like the three below. */
  starred?: boolean;
  /** Who flagged it for follow up; the flag's colour says who, as on the launcher row. */
  flagBy?: FollowUp["by"];
  /** The launcher row's tally (`turnTally`). Absent until a turn is logged. */
  turns?: number;
  /** What it has cost so far, the launcher's figure. Absent when nothing was measured, never `$0`. */
  spent?: string;
  /** What the opt-in row facts read (`rowFacts.ts`); each absent when the session never said. */
  running?: boolean;
  turnActive?: boolean;
  lastTurnAt?: number;
  model?: string;
  contextLeft?: number;
  /** How it was opened (`SessionInfo.origin`); the row says so unless it was the default. */
  origin?: SessionOrigin;
  /** A fan-out's session (R-tabs-022): the label beside its name, and what the run was asked, which is
   *  what tells two runs in one list apart. */
  fanout?: { tag: "fan-out" | "fan-out lead"; asked?: string };
  /** What the opt-in row parts draw (`core/sessions/SessionParts.tsx`), as the session has them. */
  firstPrompt?: string;
  lastPrompt?: string;
  followUp?: FollowUp;
  contextSpark?: SessionInfo["contextSpark"];
}

/** What the host puts before a lead's name; the label beside it already says so. */
const LEAD_PREFIX = /^Lead · /;
/** A row's name in the list: a lead's without the word its label repeats. */
export const rowLabel = (t: Pick<SessionTab, "label" | "fanout">): string => t.fanout?.tag === "fan-out lead" ? t.label.replace(LEAD_PREFIX, "") || t.label : t.label;

/** The fan-out label of one session, or null. A repo's first prompt IS the run's instruction; the lead's
 *  is its brief, so there the instruction is read off the row's own name. */
export function fanoutTag(s: Partial<Pick<SessionInfo, "origin" | "firstPrompt">>): SessionTab["fanout"] | null {
  const o = s.origin;
  // A session reopened after the usage limit keeps the run's row id (`<run>#<n>`), and nothing else about the run.
  const row = o?.kind === "resurrect" ? /^[0-9a-f-]{36}#(\d+|lead)$/.exec(o.itemId ?? "")?.[1] : undefined;
  if (!o || (o.kind !== "fanout" && !row)) return null;
  const lead = !!o.lead || row === "lead";
  const asked = clipClosedText(lead ? o.itemLabel?.replace(LEAD_PREFIX, "") : s.firstPrompt, 44);
  return { tag: lead ? "fan-out lead" : "fan-out", ...(asked ? { asked } : {}) };
}

/**
 * The launcher row's orientation facts for one tab, so the tabs list and the
 * row never print a session two ways. `spent` climbs the row's own ladder,
 * money where it could be priced and tokens otherwise (`SpendSparkline`).
 */
export function tabFacts(
  s: Partial<Pick<SessionInfo, "starred" | "followUp" | "contextSpark" | "running" | "turnActive" | "lastTurnAt" | "model" | "contextLeft" | "origin" | "firstPrompt" | "lastPrompt">>,
  turns: number | null,
): Pick<SessionTab, "starred" | "flagBy" | "turns" | "spent" | "running" | "turnActive" | "lastTurnAt" | "model" | "contextLeft" | "origin" | "fanout" | "firstPrompt" | "lastPrompt" | "followUp" | "contextSpark"> {
  const fanout = fanoutTag(s);
  const spent = costChip(s.contextSpark?.costUsd) ?? usageChip(s.contextSpark?.usageTok);
  return {
    ...(s.running != null ? { running: s.running } : {}),
    ...(s.turnActive ? { turnActive: true } : {}),
    ...(s.lastTurnAt ? { lastTurnAt: s.lastTurnAt } : {}),
    ...(s.model ? { model: s.model } : {}),
    ...(s.contextLeft != null ? { contextLeft: s.contextLeft } : {}),
    ...(s.origin ? { origin: s.origin } : {}),
    ...(fanout ? { fanout } : {}),
    ...(s.starred ? { starred: true } : {}),
    ...(s.followUp ? { flagBy: s.followUp.by, followUp: s.followUp } : {}),
    ...(s.firstPrompt ? { firstPrompt: s.firstPrompt } : {}),
    ...(s.lastPrompt ? { lastPrompt: s.lastPrompt } : {}),
    ...(s.contextSpark ? { contextSpark: s.contextSpark } : {}),
    ...(turns != null ? { turns } : {}),
    ...(spent ? { spent } : {}),
  };
}

/**
 * A FILE pinned to the strip from the file viewer's header (`FilesSheet.tsx`).
 *
 * Not a session and drawn as not one: a file icon in the slot where a
 * session's state mark goes, in its repo's colour. Ordered WITH the sessions,
 * by the same order (`mergeStrip`) — the owner's ask: a pin kept apart at the
 * strip's far end, past the "+N", was a tab nobody scrolled to. A tap opens
 * the file viewer straight on it; its × unpins, which loses nothing — the file
 * is where it was, and the viewer's pin button puts it back.
 */
export interface FileTab {
  repoId: string;
  /** Repo name — the colour, exactly as a session tab's. */
  repo: string;
  /** Worktree-relative path. */
  path: string;
  /** Epoch ms it was pinned — its place in the `open` order, as `createdAt`
   *  is a session's. Absent on a pin stored before this existed, which reads
   *  as longest-ago (the same rule as a migrated open count). */
  at?: number;
}

/** One key per pinned file: the same path in two repos is two tabs. */
export const fileTabKey = (f: { repoId: string; path: string }): string => `${f.repoId}:${f.path}`;

/** A pinned file's row in the opens store, beside the session ids — prefixed
 *  so it can never collide with one. */
export const fileOpenKey = (f: { repoId: string; path: string }): string => `file:${fileTabKey(f)}`;

/** What a file tab wears: the file's own name — the path is in its title. */
export const fileTabLabel = (path: string): string => path.split("/").pop() || path;

/** The stored list, with junk dropped and duplicates folded to the first pin. */
export function cleanFileTabs(raw: unknown): FileTab[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: FileTab[] = [];
  for (const r of raw) {
    if (!r || typeof r !== "object") continue;
    const { repoId, repo, path, at } = r as Partial<FileTab>;
    if (typeof repoId !== "string" || !repoId || typeof path !== "string" || !path) continue;
    const k = fileTabKey({ repoId, path });
    if (seen.has(k)) continue;
    seen.add(k);
    const f: FileTab = { repoId, repo: typeof repo === "string" ? repo : "", path };
    if (typeof at === "number" && Number.isFinite(at) && at > 0) f.at = at;
    out.push(f);
  }
  return out;
}

/** Pin (appended, so a new pin lands at the end) or unpin. Never in place. */
export function setPinned(list: readonly FileTab[], f: FileTab, on: boolean): FileTab[] {
  const k = fileTabKey(f);
  const rest = list.filter((x) => fileTabKey(x) !== k);
  return on ? [...rest, f] : rest;
}

/** How the tabs are laid out left to right. */
export type TabOrder = "open" | "frequent" | "recent";

export const TAB_ORDERS: readonly TabOrder[] = ["open", "frequent", "recent"];

/** What each order is called where a person chooses it, and what it promises. */
export const TAB_ORDER_LABEL: Record<TabOrder, string> = {
  open: "in the order opened",
  frequent: "most opened first",
  recent: "last opened first",
};

/**
 * How many tabs may be asked to fit at once — each tab's FLOOR, `1/N` of the
 * strip (`.stab`'s `min-width`). Fewer open than that, a tab grows to its whole
 * name; N or more, they are N equal tabs and the rest scroll.
 *
 * Two is the floor because one tab is not a strip — it is a title bar that
 * costs a row of screen. Eight is the ceiling because the label is what a tab
 * is FOR: at eight across a 360 px phone a tab is 45 px, which is three
 * characters and a close button, and a strip of unreadable tabs is furniture.
 * The number does not hide anything — everything past it is still there, one
 * horizontal scroll away.
 */
export const TAB_COUNT_MIN = 2;
export const TAB_COUNT_MAX = 8;
/**
 * Three, not four. Four was a guess at "how many fit"; three is what a name
 * worth reading needs — the labels are up to four words now, and at a quarter
 * of a 360 px phone a tab is ~85 px, which is one word and an ellipsis. The
 * number hides nothing either way (the rest scroll), so the default is set by
 * legibility rather than by capacity, and anyone who wants the capacity has the
 * setting.
 */
export const TAB_COUNT_DEFAULT = 3;

/** The strip's own height, published to every screen as `--ui-tabs-h`. Four
 *  more than the flat blocks it replaced: the tabs sit on a rail and the open
 *  one is three pixels taller than the rest, which is what makes it read as the
 *  front tab rather than merely the brightest — and "brightest" is also what a
 *  repo with a vivid hue looks like. Restated in `.sess-tabs`; the two are one
 *  number and `sessionTabs.test.mjs` is where they are held together. */
export const TAB_STRIP_H = 34;

/** What the strip publishes as `--ui-tabs-h`, in CSS px. Zero when it is not
 *  drawn: no sessions, or switched off. The wide workspace draws it too — it
 *  was hidden there once (decision O3: the sidebar already switches sessions),
 *  and the owner asked for it back: the strip is one click between the
 *  sessions in use, where the sidebar is a scroll through every repo. One
 *  function so the drawing and the padding every screen takes from it cannot
 *  disagree. */
export function tabStripHeight(enabled: boolean, anyTabs: boolean): number {
  // `anyTabs` counts pinned files too: a pin with no session open is still a
  // tab, and the strip that holds it must be drawn.
  return enabled && anyTabs ? TAB_STRIP_H : 0;
}

/**
 * How many tabs the strip DRAWS — unlike `count`, this one is a limit.
 *
 * Asked for by the owner: with twenty sessions open a sideways scroll is a
 * strip nobody reaches the end of, and in `recent` order the far end is by
 * construction the sessions you have not been in for longest. Ten by default;
 * the open session is always drawn even when it falls past the cut, and what
 * is cut is SAID at the end of the strip ("+N"), never silently dropped — every
 * session is still in the launcher.
 */
export const TAB_LIMIT_MIN = 2;
export const TAB_LIMIT_MAX = 50;
export const TAB_LIMIT_DEFAULT = 10;

// ── The pure half ────────────────────────────────────────────────────────────

/**
 * What this device remembers about each session being opened: how OFTEN, and
 * WHEN last. Two facts because they order the strip two different ways, and one
 * record because they are written by the same tap — a second store would be a
 * second thing to prune and a second thing to get out of step.
 *
 * The old shape was a bare number. `readOpens` migrates one rather than
 * dropping it: a count is the more expensive of the two to re-earn (it takes
 * weeks of use), and a migrated row simply has no last-opened instant until the
 * next time it is opened — `orderTabs` reads that as "longest ago", which is
 * true of a session nobody has touched since the upgrade.
 */
export interface TabOpen {
  /** Times opened from this device. */
  n: number;
  /** Epoch ms of the last open, or 0 when only a migrated count is known. */
  at: number;
}

export type TabOpens = Record<string, TabOpen>;

/** The stored shape, which may still be the pre-migration bare count. */
export type StoredOpens = Record<string, TabOpen | number>;

/** One stored entry, whatever shape it was written in. Junk reads as nothing. */
export function readOpen(raw: TabOpen | number | undefined): TabOpen | null {
  // A zero count is not a row — it orders nothing and is what a hand-edited or
  // half-written store looks like.
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? { n: raw, at: 0 } : null;
  if (!raw || typeof raw !== "object") return null;
  const n = typeof raw.n === "number" && Number.isFinite(raw.n) ? raw.n : 0;
  const at = typeof raw.at === "number" && Number.isFinite(raw.at) ? raw.at : 0;
  return n || at ? { n, at } : null;
}

/** The whole store, migrated. */
export function migrateOpens(raw: StoredOpens): TabOpens {
  const out: TabOpens = {};
  for (const [id, v] of Object.entries(raw ?? {})) {
    const o = readOpen(v);
    if (o) out[id] = o;
  }
  return out;
}

/**
 * How long the SHARED history remembers an open. It is never pruned against
 * the live session list the way this device's is: two devices that disagree
 * for a moment about which sessions exist would delete and re-merge the same
 * rows back and forth. Age is a rule both sides reach on their own.
 */
export const SHARED_OPENS_TTL_MS = 30 * 86_400_000;

/**
 * Two open histories as one: every session either side has, its LAST open the
 * later of the two and its count the higher (two devices' taps on the same
 * session are not added — each side's count already includes whatever it
 * adopted, so a sum would double it on every exchange). Rows older than
 * `SHARED_OPENS_TTL_MS` are dropped. Keys come out sorted, so one history
 * always serialises to one string and an exchange that changed nothing is
 * recognised as such — the merge converges instead of ping-ponging.
 */
export function mergeOpens(a: TabOpens, b: TabOpens, now: number): TabOpens {
  const out: TabOpens = {};
  const cut = now - SHARED_OPENS_TTL_MS;
  for (const id of [...new Set([...Object.keys(a), ...Object.keys(b)])].sort()) {
    const x = a[id], y = b[id];
    const at = Math.max(x?.at ?? 0, y?.at ?? 0);
    if (at < cut) continue;
    out[id] = { n: Math.max(x?.n ?? 0, y?.n ?? 0), at };
  }
  return out;
}

function parseOpens(raw: string | null): TabOpens {
  try { return migrateOpens(JSON.parse(raw || "{}") as StoredOpens); } catch { return {}; }
}

/**
 * The shared history's `AdoptGuard`: what to write when another device's copy
 * arrives. The merge of both, or nothing (write what arrived) when the merge
 * IS what arrived — anything else is re-pushed, and an unequal string for an
 * equal history would push for ever.
 */
export function adoptOpens(incoming: string, current: string | null, now: number): string | void {
  const merged = JSON.stringify(mergeOpens(parseOpens(incoming), parseOpens(current), now));
  return merged === incoming ? undefined : merged;
}

export function clampTabLimit(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : TAB_LIMIT_DEFAULT;
  return Math.min(TAB_LIMIT_MAX, Math.max(TAB_LIMIT_MIN, v));
}

/**
 * The first `limit` of an ordered strip, plus how many were left off.
 *
 * The open session is never one of them: when it falls past the cut it takes
 * the last drawn slot, so the strip always says something about the screen you
 * are on. Order is otherwise untouched.
 */
export function limitTabs(ordered: readonly SessionTab[], limit: number, activeId: string | null): { shown: SessionTab[]; hidden: number } {
  if (ordered.length <= limit) return { shown: [...ordered], hidden: 0 };
  const shown = ordered.slice(0, limit);
  if (activeId && !shown.some((t) => t.id === activeId)) {
    const active = ordered.find((t) => t.id === activeId);
    if (active) shown[limit - 1] = active;
  }
  return { shown, hidden: ordered.length - shown.length };
}

export function clampTabCount(n: unknown): number {
  const v = typeof n === "number" && Number.isFinite(n) ? Math.round(n) : TAB_COUNT_DEFAULT;
  return Math.min(TAB_COUNT_MAX, Math.max(TAB_COUNT_MIN, v));
}

/** A stored order, or the default — `recent`, because "where was I" is what
 *  the owner reaches for the strip to answer, and with a limit on how many are
 *  drawn it is the order that keeps the sessions you are actually in on it. */
export const TAB_ORDER_DEFAULT: TabOrder = "recent";

export function cleanTabOrder(raw: unknown): TabOrder {
  return (TAB_ORDERS as readonly unknown[]).includes(raw) ? raw as TabOrder : TAB_ORDER_DEFAULT;
}

/**
 * The label a tab wears.
 *
 * `tabTitle` when the host has derived one, and the session's own `title`
 * otherwise — never a blank tab and never an invented name. The repo prefix is
 * dropped from the fallback because the tab is already COLOURED by its repo and
 * sits beside a header naming it: `myapp · main` in 90 px spends half the label
 * restating the stripe down its left edge. What is left is the branch, which is
 * the part that differs between two tabs of the same colour.
 *
 * The prefix comes off only when it is exactly this repo's — a title that is
 * one word, or that names something else, is passed through whole rather than
 * cut at the first separator it happens to contain.
 */
export function tabLabel(s: { tabTitle?: string; title: string }, repo: string, shown: string = repo): string {
  const derived = (s.tabTitle ?? "").trim();
  if (derived) return derived;
  // `myapp · main` is `myapp` before the prefix is looked for, or the strip spends
  // its 90 px on the word every primary checkout shares (`trimDefaultBranch`).
  const title = trimDefaultBranch(s.title);
  const prefix = `${repo} · `;
  if (repo && title.startsWith(prefix) && title.length > prefix.length) return title.slice(prefix.length);
  // The stored title leads with the FOLDER's name; a tab whose label IS the repo says the name it is
  // shown as (`shown`, = `repo` when nobody gave one). The prefix test above stays on the folder name.
  const label = title || repo || "session";
  return label === repo ? shown : label;
}

/**
 * The repo names a tab or its list row may print instead of the KEY (`SessionTab.repo`, the
 * colour's input): the name a person gave a repo, else the key itself. A module value like
 * `format.ts`'s `repoHue` — the strip is mounted beside `App` and cannot read its repos — set by
 * the strip's one writer (`noteSessionTabs`, fed its repos by `useTabStripBridge`) just before it emits, so
 * the render that the emit causes already reads it. Words only; nothing is looked up by a shown name.
 */
let shownRepos: ReadonlyMap<string, string> = new Map();
export function shownRepo(key: string): string { return shownRepos.get(key) ?? key; }

/**
 * The strip, left to right.
 *
 * Three orders, three different questions:
 *
 *  - `open` — the sequence they were started in. It never moves, so a tab's
 *    position is something you can learn and reach without reading it.
 *  - `frequent` — the ones you open most, on the left where the thumb is. Worth
 *    more than a stable position once the strip is longer than it is wide.
 *  - `recent` — the one you were last in, first. The other two are about a
 *    HABIT; this one is about the last ten minutes, which is what "where was I"
 *    actually asks. It is also the only order that moves under you — the tab
 *    you just left walks to the front. It is the default all the same, at the
 *    owner's ask: with a cap on how many are drawn, it is what keeps the
 *    sessions you are in on the strip.
 *
 * **The tie-break is always the open sequence**, under all three: two sessions
 * with the same count (or the same unknown instant) would otherwise swap places
 * on every publish depending on nothing but object order, and a tab that moves
 * when nothing has changed is the failure this whole strip is trying to avoid.
 * A sort on a copy, never in place — the caller's array is `App`'s render data.
 */
export function orderTabs(tabs: readonly SessionTab[], order: TabOrder, opens: TabOpens): SessionTab[] {
  const cmp = rankCmp(order, opens);
  return [...tabs].sort((a, b) => cmp({ key: a.id, createdAt: a.createdAt }, { key: b.id, createdAt: b.createdAt }));
}

/** One comparator per order, over anything with an opens key and a start
 *  instant — so a session and a pinned file are ranked by ONE rule. */
type Ranked = { key: string; createdAt: number };
function rankCmp(order: TabOrder, opens: TabOpens): (a: Ranked, b: Ranked) => number {
  const seq = (a: Ranked, b: Ranked) => a.createdAt - b.createdAt;
  if (order === "open") return seq;
  // A session this device never opened ranks by its START: one a backlog row, a
  // schedule or an agent opened is the newest thing there is, and reading it as
  // longest-ago sank it below every other tab and off the strip's limit. A
  // migrated row (`at: 0`) is still longest-ago: that one WAS opened, long since.
  const last = (r: Ranked) => opens[r.key]?.at ?? r.createdAt;
  if (order === "recent") return (a, b) => last(b) - last(a) || seq(a, b);
  return (a, b) => (opens[b.key]?.n ?? 0) - (opens[a.key]?.n ?? 0) || seq(a, b);
}

/** One drawn tab: a session or a pinned file. */
export type StripTab = { kind: "session"; tab: SessionTab } | { kind: "file"; file: FileTab };

/**
 * The pinned files sorted IN among the sessions, by the strip's own order.
 *
 * `sessions` is already ordered, glued and cut to the limit; the files are
 * ranked by the same comparator (a file's opens row is `fileOpenKey`, its start
 * is when it was pinned) and merged in, ties going to the session. Two things
 * the merge will not do: put a file between a session and the companion shell
 * glued after it, or let the limit cut a file — each pin is there because a
 * person put it there, so the limit stays a count of SESSIONS.
 */
export function mergeStrip(sessions: readonly SessionTab[], files: readonly FileTab[], order: TabOrder, opens: TabOpens): StripTab[] {
  const cmp = rankCmp(order, opens);
  const fs = files
    .map((f) => ({ f, r: { key: fileOpenKey(f), createdAt: f.at ?? 0 } }))
    .sort((a, b) => cmp(a.r, b.r));
  const ids = new Set(sessions.map((t) => t.id));
  const out: StripTab[] = [];
  let j = 0;
  for (const t of sessions) {
    const glued = !!t.companionOf && t.companionOf !== t.id && ids.has(t.companionOf);
    if (!glued) {
      const r = { key: t.id, createdAt: t.createdAt };
      for (let f = fs[j]; f && cmp(f.r, r) < 0; f = fs[j]) { out.push({ kind: "file", file: f.f }); j++; }
    }
    out.push({ kind: "session", tab: t });
  }
  for (let f = fs[j]; f; f = fs[j]) { out.push({ kind: "file", file: f.f }); j++; }
  return out;
}

/** One more open of this session, on this device — the count and the instant. */
export function bumpOpen(opens: TabOpens, id: string, now: number): TabOpens {
  return { ...opens, [id]: { n: (opens[id]?.n ?? 0) + 1, at: now } };
}

/**
 * The counts, minus the sessions that no longer exist.
 *
 * A count kept for an archived conversation orders nothing and never will, and
 * this store is written on every publish — so it is pruned there rather than
 * swept on a timer. Only prunes against a NON-EMPTY list: an empty session list
 * is what this app looks like for the first second after a cold start and
 * through every dead tunnel, and deleting a device's whole ordering history
 * because the socket has not answered yet is a loss with no way back.
 */
export function pruneOpens(opens: TabOpens, liveIds: readonly string[], keep: readonly string[] = []): TabOpens {
  // `keep` (the pinned files' rows) never counts as the list being non-empty:
  // a pin is not evidence the socket has answered.
  if (!liveIds.length) return opens;
  const live = new Set([...liveIds, ...keep]);
  const out: TabOpens = {};
  for (const [id, n] of Object.entries(opens)) if (live.has(id)) out[id] = n;
  return out;
}

/** What the confirm asks before a tab's × closes a session. */
export function tabCloseAsk(label: string, running: boolean): { title: string; lines: string[]; confirmLabel: string } {
  return {
    title: running ? `Close “${label}”?` : `Remove “${label}”?`,
    lines: [
      running
        ? "The CLI process ends and the tab goes. The conversation itself is kept — reopen it under “Recently closed”, or in Archive."
        : "The row goes off the list. The conversation itself is kept — it is in Archive.",
    ],
    confirmLabel: running ? "Close" : "Remove",
  };
}

/**
 * The list's type-to-filter: every word typed must appear (case-insensitive)
 * somewhere in what the row SAYS — its name, its repo, its state in words, a
 * pinned file's path — or in the session's id, the name an agent gives a session. Words, not a fuzzy score: the list keeps the strip's own
 * order, so a row never jumps for matching "better". Empty query = all of them.
 * `statusWord` is the caller's (`STATUS_LABEL` lives in a .tsx this pure file
 * cannot import). `prompts`: the rows show the first and latest prompt, so those are searched too.
 */
export function filterStrip(all: readonly StripTab[], query: string, statusWord: (s: SessionStatus) => string, prompts = false): StripTab[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [...all];
  return all.filter((x) => {
    const hay = (x.kind === "file"
      ? `${fileTabLabel(x.file.path)} ${x.file.repo} ${shownRepo(x.file.repo)} pinned file ${x.file.path}`
      : `${x.tab.label} ${x.tab.repo} ${shownRepo(x.tab.repo)} ${statusWord(x.tab.status)} ${x.tab.fanout ? `${x.tab.fanout.tag} ${x.tab.fanout.asked ?? ""}` : ""} ${prompts ? `${x.tab.firstPrompt ?? ""} ${x.tab.lastPrompt ?? ""}` : ""} ${x.tab.id}`).toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

/** The chord that opens the list from anywhere — Ctrl+E, VS Code's quick
 *  open. Ctrl only: ⌘E belongs to the browser, and Alt is a typed character on
 *  a Mac. Pressed again with the list up it closes it — a toggle. */
export function isTabsListPress(e: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean; shiftKey: boolean; isComposing?: boolean }): boolean {
  return e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && !e.isComposing && e.key.toLowerCase() === "e";
}

// ── The settings, per device ─────────────────────────────────────────────────

/**
 * **The strip's switch is one per LAYOUT**: off at phone width, on at wide, until
 * a person flips the one for the width they are at. On a phone the count is on
 * the top-left button (`core/layout/HomeButton.tsx`); a wide window has the room
 * for the row of tabs.
 */
export function tabsSwitchKey(layout: Layout): string { return layout === "phone" ? LS.sessionTabsPhone : LS.sessionTabs; }
export function tabsDefaultOn(layout: Layout): boolean { return layout !== "phone"; }
export const tabsEnabled = (): boolean => { const l = layoutStore.get(); return lsBool(tabsSwitchKey(l), tabsDefaultOn(l)); };
/** Whether the machine strip holds the "all open tabs" button: on a wide window whose tab strip (where the
 *  button otherwise is) is switched off, while a tab exists. Never on a phone: the top-left button has the count. */
export function tabsListInBar(wide: boolean, enabled: boolean, anyTabs: boolean): boolean { return wide && !enabled && anyTabs; }
export const tabsCount = (): number => clampTabCount(lsNum(LS.sessionTabsCount, TAB_COUNT_DEFAULT));
/** This device follows the shared order — absent is ON (the default). */
export const tabsSynced = (): boolean => lsGet(LS.sessionTabsSync) !== "0";
/** Shared: the shared mode, or — until any device has written one — this device's own. */
export const tabsOrder = (): TabOrder =>
  cleanTabOrder(tabsSynced() ? lsGet(LS.tabOrderShared) ?? lsGet(LS.sessionTabsOrder) : lsGet(LS.sessionTabsOrder));
export const tabsLimit = (): number => clampTabLimit(lsNum(LS.sessionTabsLimit, TAB_LIMIT_DEFAULT));

export function setTabsEnabled(on: boolean): void { lsSetBool(tabsSwitchKey(layoutStore.get()), on); emit(); }
export function setTabsCount(n: number): void { lsSet(LS.sessionTabsCount, String(clampTabCount(n))); emit(); }
export function setTabsOrder(o: TabOrder): void { lsSet(tabsSynced() ? LS.tabOrderShared : LS.sessionTabsOrder, o); emit(); }
export function setTabsSynced(on: boolean): void { lsSet(LS.sessionTabsSync, on ? "1" : "0"); emit(); }
/** Which saver is on — this app's data saver, the phone's, or its battery saver. */
export type SaverKind = "app" | "phone-data" | "battery";

export const SAVER_WORDS: Record<SaverKind, string> = {
  app: "data saver",
  "phone-data": "the phone's data saver",
  battery: "battery saver",
};

/**
 * The saver that is on, or null. ONE predicate for both halves of the offer:
 * a non-null answer may ask, a null one ends the spell so the next one asks
 * again. `battery` is null where nothing can say (a browser, an older APK).
 */
export function saverOn(s: { app: boolean; phoneData: boolean; battery: boolean | null }): SaverKind | null {
  if (s.app) return "app";
  if (s.battery) return "battery";
  if (s.phoneData) return "phone-data";
  return null;
}

/** Offer to stop sharing the tab order: a saver is on, sharing is, and this spell has not asked. */
export function offerUnsync(saver: SaverKind | null, synced: boolean, asked: boolean): boolean {
  return saver !== null && synced && !asked;
}

/** Re-read after another device's copy of a shared key was adopted. */
export function refreshTabs(): void { emit(); }
export function setTabsLimit(n: number): void { lsSet(LS.sessionTabsLimit, String(clampTabLimit(n))); emit(); }

const readFiles = (): FileTab[] => cleanFileTabs(lsJson<unknown>(LS.tabFiles, []));

export const isFilePinned = (repoId: string, path: string): boolean =>
  readFiles().some((f) => fileTabKey(f) === fileTabKey({ repoId, path }));

/** Pin or unpin a file, written straight through — the viewer's pin button. */
export function setFilePinned(f: FileTab, on: boolean, now = Date.now()): void {
  lsSetJson(LS.tabFiles, setPinned(readFiles(), on ? { ...f, at: f.at ?? now } : f, on));
  emit();
}

/** Which pinned file is on screen (`fileTabKey`), or null — the file viewer
 *  says so while it shows one, so that tab, not the session under it, is the
 *  front one. */
export function noteFileOnScreen(key: string | null, now = Date.now()): void {
  if (fileActive === key) return;
  fileActive = key;
  // Being looked at is an open, exactly as a session's attach is — so a file
  // moves in `recent`/`frequent` by the same rule. Unpinned files' rows are
  // pruned on the next publish.
  if (key) lsSetJson(LS.tabOpens, bumpOpen(readOwnOpens(), `file:${key}`, now));
  emit();
}

const readOwnOpens = (): TabOpens => migrateOpens(lsJson<StoredOpens>(LS.tabOpens, {}));

/** The shared SESSION history, or — until any device has written it — this
 *  device's own sessions' rows, so switching sync on starts from what is here. */
function readSharedOpens(): TabOpens {
  const raw = lsGet(LS.tabOpensShared);
  if (raw !== null) return parseOpens(raw);
  return Object.fromEntries(Object.entries(readOwnOpens()).filter(([k]) => !k.startsWith("file:")));
}

/** What the strip sorts on: shared sessions plus this device's files, or all this device's. */
function readOpens(): TabOpens {
  if (!tabsSynced()) return readOwnOpens();
  const files = Object.fromEntries(Object.entries(readOwnOpens()).filter(([k]) => k.startsWith("file:")));
  return { ...files, ...readSharedOpens() };
}

/**
 * Which session just CAME ON SCREEN and is owed an open, or null.
 *
 * Counted off the published active id rather than in `attach`, because not
 * every route onto a session goes through `attach`: Back and forward, a typed
 * hash, the host's `session.focus`, a session this phone created, a queued
 * create adopting its real id and the cold start's restored route all set the
 * active id directly — and a session reached only those ways never moved in
 * `recent`, sitting at the far end of "last opened first" while on screen.
 * Only a LIVE session is counted (a pending lane's id is not one; its real id
 * is counted when it arrives), once per arrival: `counted` is the id last
 * counted, cleared when nothing is on screen, so leaving and coming back is a
 * second open and a re-publish of the same screen is not.
 */
export function openOwed(counted: string | null, active: string | null, liveIds: readonly string[]): string | null {
  if (!active || active === counted) return null;
  return liveIds.includes(active) ? active : null;
}

// ── The store ────────────────────────────────────────────────────────────────

export interface TabsSnapshot {
  enabled: boolean;
  count: number;
  order: TabOrder;
  /** Already ordered and cut to the limit — the strip draws what it is given
   *  and decides nothing. */
  tabs: SessionTab[];
  /** How many sessions the limit left off the strip. */
  hidden: number;
  activeId: string | null;
  /** Pinned files, in the order pinned — never cut by the limit: each one is
   *  there because a person put it there. */
  files: FileTab[];
  /** What is drawn, left to right: `tabs` with `files` merged in by the same
   *  order (`mergeStrip`). */
  strip: StripTab[];
  /** Every open session and pinned file in the strip's own order, NOT cut by
   *  the limit — what the list button at the strip's left edge opens. */
  all: StripTab[];
  /** `fileTabKey` of the file on screen, whether or not it is pinned. */
  fileActive: string | null;
}

let tabs: SessionTab[] = [];
let activeId: string | null = null;
let fileActive: string | null = null;
/** The session `openOwed` last counted — see there. */
let counted: string | null = null;
let snap: TabsSnapshot = { enabled: false, count: TAB_COUNT_DEFAULT, order: TAB_ORDER_DEFAULT, tabs: [], hidden: 0, activeId: null, files: [], strip: [], all: [], fileActive: null };
const listeners = new Set<(s: TabsSnapshot) => void>();

function rebuild(): void {
  const order = tabsOrder();
  const opens = readOpens();
  const ordered = glueCompanions(orderTabs(tabs, order, opens));
  const { shown, hidden } = limitTabs(ordered, tabsLimit(), activeId);
  const files = readFiles();
  snap = {
    enabled: tabsEnabled(),
    count: tabsCount(),
    order,
    tabs: shown,
    hidden,
    activeId,
    files,
    strip: mergeStrip(shown, files, order, opens),
    all: mergeStrip(ordered, files, order, opens),
    fileActive,
  };
}

function emit(): void {
  rebuild();
  for (const fn of listeners) fn(snap);
}
// A crossing between phone and wide reads the other switch.
layoutStore.subscribe(() => emit());

/**
 * **The one writer.** `App` publishes the sessions it is already rendering and
 * which one is open; everything else here derives from that.
 *
 * The counts are pruned on the way through (`pruneOpens`), which is why this is
 * the only place that needs to know a session went away — there is no second
 * listener watching the session list for removals.
 */
export function noteSessionTabs(next: readonly SessionTab[], active: string | null, repos: readonly { repoName: string; where?: string; displayName?: string }[] = []): void {
  // The names the strip may PRINT for each repo key, set before the emit below re-renders it. A tab whose
  // label IS its repo (a primary on its default branch) says the shown name too; the key (`repo`) is untouched.
  shownRepos = new Map(repos.map((r) => [repoLabel(r), repoShown(r)]));
  tabs = next.map((t) => (t.label === t.repo && shownRepos.has(t.repo) ? { ...t, label: shownRepos.get(t.repo)! } : t));
  activeId = active;
  const ids = tabs.map((t) => t.id);
  const opens = readOwnOpens();
  const pruned = pruneOpens(opens, ids, readFiles().map(fileOpenKey));
  const owed = openOwed(counted, active, ids);
  if (!active) counted = null;
  const shared = tabsSynced();
  if (owed) counted = owed;
  // Shared: the open goes to the shared history (sorted, aged — `mergeOpens`),
  // and this device's own rows are only pruned.
  if (owed && shared) { const now = Date.now(); lsSetJson(LS.tabOpensShared, mergeOpens(bumpOpen(readSharedOpens(), owed, now), {}, now)); }
  if (owed && !shared) lsSetJson(LS.tabOpens, bumpOpen(pruned, owed, Date.now()));
  else if (Object.keys(pruned).length !== Object.keys(opens).length) lsSetJson(LS.tabOpens, pruned);
  emit();
}

export function subscribeTabs(fn: (s: TabsSnapshot) => void): () => void {
  listeners.add(fn);
  fn(snap);
  return () => { listeners.delete(fn); };
}

/** `useLink`'s shape: select, compare by identity, re-render only on a change. */
export function useSessionTabs<T>(select: (s: TabsSnapshot) => T): T {
  const sel = useRef(select);
  sel.current = select;
  const [v, setV] = useState<T>(() => select(snap));
  useEffect(() => subscribeTabs((s) => {
    const next = sel.current(s);
    setV((prev) => (Object.is(prev, next) ? prev : next));
  }), []);
  return v;
}

// ── What a tap says, since the strip cannot call `App` ───────────────────────

export const TAB_ATTACH_EVENT = "app:tab-attach";
export const TAB_CLOSE_EVENT = "app:tab-close";
/** A pinned file's tap: `features/images` opens the viewer on it. */
export const TAB_FILE_EVENT = "app:tab-file";

function say(name: string, id: string): void {
  try { window.dispatchEvent(new CustomEvent(name, { detail: { id } })); } catch { /* no DOM */ }
}

export const askTabAttach = (id: string): void => say(TAB_ATTACH_EVENT, id);
export const askTabClose = (id: string): void => say(TAB_CLOSE_EVENT, id);
export function askTabFile(f: FileTab): void {
  try { window.dispatchEvent(new CustomEvent(TAB_FILE_EVENT, { detail: f })); } catch { /* no DOM */ }
}

rebuild();

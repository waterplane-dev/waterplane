/**
 * The player's rules, pure: what is on, where it is, and what each key does to it. `engine.ts` turns the difference between two
 * states into sound; nothing here knows of one.
 *
 * Two numbers are orders to the sound: `start` (begin at `at`/`ms` anew) and `seek` (the same sound, another place). A state
 * that does not raise either one leaves the sound alone.
 *
 * A question put to the voices is an `aside`: its lines sound one by one while the episode keeps its place (`at`, `ms`), and when
 * they are over the episode goes on from the beginning of the line it was stopped in.
 */
import { keyOf, type Chapter, type Episode, type Line, type Talk } from "../shared/wire.mts";

export { keyOf };

/** A chapter that has a sound, in the order it is heard. `index` is its place in `Episode.list`, which the desktop counts by. */
export interface Part { readonly index: number; readonly key: string; readonly title: string; readonly project: string; readonly ms: number; readonly lines: readonly Line[];
  /** It answers a question that was asked while listening (`Talk.id`). */
  readonly talk?: string;
  /** Not a chapter but one line of an `Aside`; `index` is then the line's number, and `back` the line that leads back to the episode. */
  readonly clip?: true;
  readonly back?: true;
}

/** A question and as much of its answer as can be heard. */
export interface Aside {
  readonly talk: string;
  readonly question: string;
  readonly parts: readonly Part[];
  readonly at: number;
  readonly ms: number;
  /** No more of it will come. */
  readonly whole: boolean;
  /** What the episode does afterwards: what it did when the question was asked. */
  readonly then: "play" | "paused" | "ended";
}

export interface Playing {
  readonly id: string;
  readonly title: string;
  readonly parts: readonly Part[];
  readonly at: number;
  /** How far into the chapter. */
  readonly ms: number;
  /** `waiting`: for the next line of an answer. */
  readonly status: "loading" | "playing" | "paused" | "ended" | "problem" | "waiting";
  /** Why it does not sound; only with `problem`. */
  readonly why: string | null;
  /** The sound stands at `ms`: "play" goes on, it does not begin anew. */
  readonly loaded: boolean;
  readonly start: number;
  readonly seek: number;
  readonly aside: Aside | null;
  /** Paused only because somebody is asking something: without a question it goes on by itself. */
  readonly held: boolean;
  /** The answers heard as they were given (`Talk.id`). As chapters they are passed over until the episode is opened anew. */
  readonly heard: readonly string[];
}

/** Where an episode was left. `key` names the chapter: one made by "go deeper" moves the numbers of those behind it. */
export interface Place { readonly key: string; readonly ms: number; readonly at: number }

export type Event =
  | { readonly t: "open"; readonly episode: Episode; readonly from: { readonly index: number; readonly ms: number } | null }
  | { readonly t: "go"; readonly index: number; readonly ms: number }
  | { readonly t: "started" } | { readonly t: "tick"; readonly ms: number } | { readonly t: "over" }
  | { readonly t: "play" } | { readonly t: "pause" } | { readonly t: "toggle" }
  | { readonly t: "step"; readonly by: 1 | -1 } | { readonly t: "back" }
  | { readonly t: "fail"; readonly why: string }
  | { readonly t: "episode"; readonly episode: Episode }
  /** Somebody begins to ask, or leaves it. */
  | { readonly t: "hold" } | { readonly t: "unhold" }
  /** `open`: the episode it is about, for when that is not the one that is on. */
  | { readonly t: "ask"; readonly talk: string; readonly question: string; readonly open: Omit<Extract<Event, { t: "open" }>, "t"> | null }
  /** What there is of an answer. `parts` null: there will be none. */
  | { readonly t: "talk"; readonly talk: string; readonly parts: readonly Part[] | null; readonly whole: boolean }
  | { readonly t: "close" };

export const BACK_MS = 15_000;
/** This far in, "previous" means the beginning of this chapter; before it, the chapter before. */
const AGAIN_MS = 3000;
/** Left this close to a chapter's end, an episode goes on with the next one. */
const NEARLY_MS = 2000;

/** The indexes of a list in the order they are shown and heard: each chapter, then what was asked about it. */
export function playOrder(list: readonly Chapter[]): number[] {
  const out: number[] = [], seen = new Set<number>();
  const add = (i: number): void => {
    if (seen.has(i)) return;
    seen.add(i);
    out.push(i);
    list.forEach((c, k) => { if (c.deeper?.of === i) add(k); });
  };
  list.forEach((c, i) => { if (!c.deeper || !list[c.deeper.of]) add(i); });
  list.forEach((_, i) => add(i)); // chapters that name each other: shown all the same
  return out;
}

export function partsOf(list: readonly Chapter[]): Part[] {
  return playOrder(list).flatMap((index) => {
    const c = list[index];
    return c && c.ms ? [{ index, key: keyOf(c), title: c.title, project: c.project, ms: c.ms, lines: c.lines, ...(c.deeper?.talk ? { talk: c.deeper.talk } : {}) }] : [];
  });
}

/** What an answer's lines are to the player. Up to the first one without a sound: they are heard in their order. */
export function linesOf(talk: Talk): Part[] {
  const n = talk.lines.findIndex((l) => l.ms === null);
  return talk.lines.slice(0, n < 0 ? undefined : n).map((l, index) => ({ index, key: `${talk.id} ${index}`, title: talk.question, project: "", ms: l.ms!, lines: [{ who: l.who, text: l.text, ms: 0 }], talk: talk.id, clip: true as const, ...(l.back ? { back: true as const } : {}) }));
}

const sounding = (s: Playing): boolean => s.status === "playing" || s.status === "loading" || s.status === "waiting";
export const isGoing = (s: Playing | null): boolean => !!s && sounding(s);
/** The chapter it is at, also while a question about it is answered. */
export const partOf = (s: Playing | null): Part | null => s?.parts[s.at] ?? null;
/** What sounds: a line of an answer, else the chapter. Null while the next line is waited for. */
export const soundOf = (s: Playing | null): Part | null => (s?.aside ? s.aside.parts[s.aside.at] ?? null : partOf(s));
export const soundMs = (s: Playing): number => (s.aside ? s.aside.ms : s.ms);
/** The chapter after or before the one it is at, without the answers that were heard when they were given; -1 when there is none. */
function beside(s: Playing, by: 1 | -1): number {
  let at = s.at + by;
  while (s.parts[at]?.talk && s.heard.includes(s.parts[at]!.talk!)) at += by;
  return s.parts[at] ? at : -1;
}
/** After an answer there is always something: the episode. */
export const hasNext = (s: Playing): boolean => !!s.aside || beside(s, 1) >= 0;
/** What will sound after this, as far as it is known: fetched ahead, it begins without a wait. */
export const nextSound = (s: Playing): Part | null => (s.aside ? s.aside.parts[s.aside.at + 1] ?? null : s.parts[beside(s, 1)] ?? null);

/** The place in a list that a kept one means, or null: nothing was kept, or that chapter is gone. */
export function placeIn(parts: readonly Part[], place: Place | null | undefined): { index: number; ms: number } | null {
  if (!place) return null;
  const at = parts.findIndex((p) => p.key === place.key), part = parts[at];
  if (!part) return null;
  if (place.ms < part.ms - NEARLY_MS) return { index: part.index, ms: Math.max(0, place.ms) };
  const next = parts[at + 1];
  return next ? { index: next.index, ms: 0 } : null;
}

/** What to keep of where it is; null = nothing, so that the next play begins at the beginning. */
export function placeOf(s: Playing, now: number): Place | null {
  const part = partOf(s);
  if (!part || s.status === "ended" || (s.at === 0 && s.ms < AGAIN_MS)) return null;
  return { key: part.key, ms: Math.round(s.ms), at: now };
}

/** The line that is spoken at `ms`: the last one that has begun. -1 when the lines carry no times. */
export function lineAt(lines: readonly Line[], ms: number): number {
  let on = -1;
  lines.forEach((l, i) => { if (l.ms !== undefined && l.ms <= ms) on = i; });
  return on < 0 && lines[0]?.ms !== undefined ? 0 : on;
}

/** How long what is left of the episode takes, at this speed. */
export function msLeft(s: Playing, rate: number): number {
  const rest = s.parts.slice(s.at + 1).reduce((n, p) => n + (p.talk && s.heard.includes(p.talk) ? 0 : p.ms), 0);
  return Math.max(0, (partOf(s)?.ms ?? 0) - s.ms + rest) / (rate || 1);
}

/** Where a chapter's words begin: the quiet before them is for one that follows another by itself, not for a tap. */
const wordsAt = (p: Part | undefined): number => p?.lines[0]?.ms ?? 0;

/** Somewhere else. `sound`: play from there, else stay as still as it was. */
function move(s: Playing, at: number, ms: number, sound: boolean): Playing {
  const same = at === s.at && s.loaded;
  if (!sound) return { ...s, at, ms, status: "paused", why: null, loaded: same, seek: same ? s.seek + 1 : s.seek };
  if (same && s.status === "playing") return { ...s, ms, seek: s.seek + 1 };
  return { ...s, at, ms, status: "loading", why: null, loaded: false, start: s.start + 1 };
}

/** An answer of which nothing was heard is a chapter like the others. */
const heardWith = (s: Playing): readonly string[] => (s.aside?.parts.length ? [...s.heard, s.aside.talk] : s.heard);

/** The answer's line it is at begins to sound, or is waited for, or there is none: then the episode goes on. */
function goOn(s: Playing, a: Aside): Playing {
  if (a.parts[a.at]) return { ...s, aside: a, status: "loading", why: null, loaded: false, start: s.start + 1 };
  return a.whole ? leaveAside({ ...s, aside: a }, a.then) : { ...s, aside: a, status: "waiting", why: null, loaded: false };
}

/** Back to the episode: to the beginning of the line it was stopped in, so that no half sentence is the first thing heard. */
function leaveAside(s: Playing, then: Aside["then"] | "stay"): Playing {
  if (!s.aside) return s;
  const out: Playing = { ...s, aside: null, held: false, heard: heardWith(s), loaded: false }, part = partOf(s);
  const ms = (part && part.lines[lineAt(part.lines, s.ms)]?.ms) ?? s.ms;
  return then === "play" ? move(out, s.at, ms, true) : then === "ended" ? { ...out, status: "ended", why: null } : { ...out, ms, status: "paused", why: null };
}

/** Another place in the answer; past its beginning is its beginning. */
function moveAside(s: Playing, a: Aside, by: number): Playing {
  let at = Math.min(a.at, a.parts.length), ms = (at === a.at ? a.ms : 0) + by;
  while (ms < 0 && at > 0) ms += a.parts[--at]!.ms;
  const to = { ...a, at, ms: Math.max(0, ms) };
  if (!a.parts.length) return s;
  if (at === a.at && s.loaded) return { ...s, aside: to, seek: s.seek + 1 };
  return s.status === "paused" ? { ...s, aside: to, loaded: false } : goOn(s, to);
}

function play(was: Playing): Playing {
  if (sounding(was)) return was;
  const s = was.held ? { ...was, held: false } : was;
  if (s.aside && !(s.status === "paused" && s.loaded)) return goOn(s, s.aside);
  if (s.status === "ended") return move({ ...s, loaded: false }, 0, 0, true);
  if (s.status === "paused" && s.loaded) return { ...s, status: "playing" };
  return move({ ...s, loaded: false }, s.at, s.ms, true);
}

const pause = (s: Playing): Playing => (sounding(s) ? { ...s, status: "paused", loaded: s.status === "playing" } : s);

export function step(s: Playing | null, e: Event): Playing | null {
  if (e.t === "open") {
    const parts = partsOf(e.episode.list);
    if (!parts.length) return s;
    const at = e.from ? parts.findIndex((p) => p.index === e.from!.index) : 0;
    return { id: e.episode.id, title: e.episode.title, parts, at: Math.max(0, at), ms: at < 0 || !e.from ? 0 : Math.max(e.from.ms, wordsAt(parts[at])), status: "loading", why: null, loaded: false, start: (s?.start ?? 0) + 1, seek: s?.seek ?? 0, aside: null, held: false, heard: [] };
  }
  if (e.t === "ask" && e.open && s?.id !== e.open.episode.id) {
    // One without any sound has no player, and leaves the one that is on alone.
    const there = step(s, { t: "open", ...e.open });
    return there === s ? s : step({ ...there!, status: "paused" }, { ...e, open: null });
  }
  if (!s || e.t === "close") return null;
  const part = partOf(s);
  switch (e.t) {
    case "go": {
      const at = s.parts.findIndex((p) => p.index === e.index);
      return at < 0 ? s : move(s.aside ? leaveAside(s, "stay") : { ...s, held: false }, at, Math.max(e.ms, wordsAt(s.parts[at])), true);
    }
    case "hold": return sounding(s) ? { ...pause(s), held: true } : s;
    case "unhold": return !s.held ? s : s.status === "paused" ? play(s) : { ...s, held: false };
    case "ask": {
      const then = s.aside ? s.aside.then : s.status === "ended" ? "ended" : sounding(s) || s.held ? "play" : "paused";
      return { ...s, held: false, heard: heardWith(s), status: "waiting", why: null, loaded: false, aside: { talk: e.talk, question: e.question, parts: [], at: 0, ms: 0, whole: false, then } };
    }
    case "talk": {
      const a = s.aside;
      if (!a || a.talk !== e.talk) return s;
      if (!e.parts) {
        const out = leaveAside(s, s.status === "paused" ? "paused" : a.then);
        // Somebody is asking the next thing already: the episode still goes on after that.
        return s.held && a.then === "play" ? { ...out, held: true } : out;
      }
      // "Back to the episode" is said only where the episode then goes on.
      const parts = e.parts.filter((p) => !p.back || a.then === "play");
      if (parts.length === a.parts.length && e.whole === a.whole) return s;
      const next = { ...a, parts, whole: e.whole };
      return s.status === "waiting" ? goOn(s, next) : { ...s, aside: next };
    }
    case "started": return s.status === "loading" ? { ...s, status: "playing", loaded: true } : s;
    case "tick": return s.status !== "playing" ? s : s.aside ? { ...s, aside: { ...s.aside, ms: Math.min(e.ms, soundOf(s)?.ms ?? e.ms) } } : { ...s, ms: Math.min(e.ms, part?.ms ?? e.ms) };
    case "over": return !sounding(s) ? s : s.aside ? goOn(s, { ...s.aside, at: s.aside.at + 1, ms: 0 }) : hasNext(s) ? move(s, beside(s, 1), 0, true) : { ...s, ms: part?.ms ?? s.ms, status: "ended", loaded: false };
    case "play": return play(s);
    case "pause": return pause(s);
    case "toggle": return sounding(s) ? pause(s) : play(s);
    case "step": {
      // Over the rest of an answer, or to its beginning.
      if (s.aside) return e.by === 1 ? leaveAside(s, s.aside.then === "ended" ? "ended" : "play") : moveAside(s, s.aside, -Infinity);
      const by = beside(s, e.by), to = e.by === -1 && (s.ms > AGAIN_MS || by < 0) ? s.at : by;
      return to < 0 ? s : move(s, to, wordsAt(s.parts[to]), s.status !== "paused");
    }
    case "back": {
      if (s.aside) return moveAside(s, s.aside, -BACK_MS);
      const ms = s.ms - BACK_MS, to = beside(s, -1), before = s.parts[to];
      return ms < 0 && before ? move(s, to, Math.max(0, before.ms + ms), s.status !== "paused") : move(s, s.at, Math.max(0, ms), s.status !== "paused");
    }
    case "fail": return { ...s, status: "problem", why: e.why, loaded: false };
    case "episode": {
      if (e.episode.id !== s.id || !part) return s;
      const parts = partsOf(e.episode.list), at = parts.findIndex((p) => p.key === part.key);
      if (at < 0) return s;
      const now = { ...s, title: e.episode.title, parts, at };
      // It had come to its end, and another chapter was spoken since: "go on" is that one.
      return s.status === "ended" && !s.aside && hasNext(now) ? { ...now, at: beside(now, 1), ms: 0, status: "paused", loaded: false } : now;
    }
  }
}

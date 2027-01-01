/**
 * Which repo, when and which model typed words mean, by a list of words and regular expressions the person owns
 * (Settings, "words that fill in the start page"; synced as text, `start.routeWords`). Pure and instant: no model is asked, so it works offline too.
 *
 * The list, as written: one line per meaning, `target: word, two words, prefix*, /regex/`. A line starting with # is a comment.
 * - A target is a repo by either of its names, or an @ meaning (`ROUTE_TARGETS`, `@open usage`, `@model opus`).
 * - A word is matched whole, in any case, and a blank in it also matches a hyphen or an underscore.
 * - A repo's own names always count, without a line.
 *
 * It SUGGESTS (`PromptRoute`): nothing starts without a tap. Words that fit two repos choose neither, they are offered
 * as the two to tap: a wrong repo that looks chosen costs more than a question.
 */
import { PROMPT_ROUTE_SCREENS, promptRouteWords, type PromptRoute, type PromptRouteScreen, type PromptRouteWhen } from "./promptroute.js";
import { zoneOffsetMs } from "./schedule.js";

/** The @ meanings that take no second word. */
export const ROUTE_TARGETS = ["@now", "@free", "@backlog", "@reset", "@repeat", "@tonight", "@tomorrow", "@build"] as const;

/** What the list holds until the person changes it. English and German, each worded so that text ABOUT these things
 *  ("the backlog is empty", "it says tomorrow") does not match: a start put off by mistake is worse than a missed one. */
export const ROUTE_WORDS_DEFAULT = `# Your repos. Their names count already; add what else you call them:
# my-repo: nickname, a feature only it has, invoice*

# When it runs
@tonight: /^(do |run |start )?(this |it )?tonight\\b/, /\\btonight[.!]?$/, /^heute (abend|nacht)\\b/, /\\bheute (abend|nacht)[.!]?$/
@tomorrow: /^tomorrow\\b/, /\\btomorrow( morning)?[.!]?$/, /^morgen( früh)?\\b/, /\\bmorgen( früh)?[.!]?$/
@free: when it's free, when it is free, when it's idle, when nothing is running, when nothing else is running, wenn nichts läuft
@backlog: /^(please )?(add|put|save|move) .{0,40}\\bbacklog\\b/, /\\b(add|put|save|move) (this |it |that )?(to|on|in|into) (the |my )?backlog[.!]?$/, /^backlog\\b/, for later, für später, ins backlog, auf die liste
@reset: before the reset, before the weekly reset, before the limit resets, vor dem reset
@repeat: /^(every|each) (day|night|morning|week|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b/, /^jed(en|e) (tag|nacht|morgen|woche|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonntag)\\b/
# A build, or a screen of this app
@build: /^(build|install) (the |my )?(new )?(app|apk)\\b/, /^(baue|installiere) (die )?app\\b/
@open usage: /^(how much|wie viel)\\b.*\\b(limit|week|left|usage|woche|übrig)\\b/
# Which model the new session runs on
@model opus: /^(start|run|open) .{0,40}\\b(with|on) opus\\b/, /\\b(start|run) (this|it) (with|on) opus\\b/
@model sonnet: /^(start|run|open) .{0,40}\\b(with|on) sonnet\\b/, /\\b(start|run) (this|it) (with|on) sonnet\\b/
@model haiku: /^(start|run|open) .{0,40}\\b(with|on) haiku\\b/, /\\b(start|run) (this|it) (with|on) haiku\\b/
@model fable: /^(start|run|open) .{0,40}\\b(with|on) fable\\b/, /\\b(start|run) (this|it) (with|on) fable\\b/
`;

/** Past these a line, a word or a regex is refused in words (`bad`), never cut: half a regex means something else. */
export const ROUTE_WORDS_MAX_LINES = 300;
const MAX_WORDS = 60;
const MAX_WORD_CHARS = 200;

export interface RouteRule { target: string; words: { text: string; re: RegExp }[] }
export interface RouteWords { rules: RouteRule[]; /** What is not used, by its line (1 is the first), and why. */ bad: { line: number; text: string; why: string }[] }

const esc = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const START = "(?<![\\p{L}\\p{N}])", END = "(?![\\p{L}\\p{N}])";

/** The parts between commas; a comma inside /…/ belongs to the regex. */
function splitWords(s: string): string[] {
  const out: string[] = [];
  let at = 0;
  while (at < s.length) {
    const lead = /^[\s,]*/.exec(s.slice(at))?.[0].length ?? 0;
    at += lead;
    if (at >= s.length) break;
    const re = s[at] === "/" ? /^\/(?:\\.|[^\\/])+\/i?(?=\s*(?:,|$))/.exec(s.slice(at)) : null;
    const end = re ? at + re[0].length : s.indexOf(",", at) < 0 ? s.length : s.indexOf(",", at);
    out.push(s.slice(at, end).trim());
    at = end;
  }
  return out.filter(Boolean);
}

/** One word or /regex/ as a matcher, or the reason it cannot be one. */
export function routeWord(text: string): RegExp | string {
  if (text.length > MAX_WORD_CHARS) return `longer than ${MAX_WORD_CHARS} characters`;
  if (text.startsWith("/")) {
    const m = /^\/(.+)\/i?$/.exec(text);
    if (!m?.[1]) return "a regex needs a / at both ends";
    // A repeated group that repeats inside can take minutes on a long text, and this runs while somebody types.
    if ((m[1].match(/\([^()]*\)[*+{]/g) ?? []).some((g) => /[*+}]/.test(g.slice(0, g.lastIndexOf(")"))))) return "a repeat inside a repeated group can hang the page";
    try {
      const re = new RegExp(m[1], "iu");
      return re.test("") ? "it matches every text" : re;
    } catch { return "not a regex this phone can read"; }
  }
  const open = text.endsWith("*"), parts = (open ? text.slice(0, -1) : text).split(/[\s_-]+/).filter(Boolean);
  if (!parts.some((p) => /[\p{L}\p{N}]/u.test(p))) return "no letters in it";
  return new RegExp(`${START}${parts.map(esc).join("[\\s_-]+").replace(/['’]/g, "['’]")}${open ? "" : END}`, "iu");
}

const AT_OPEN = /^@open +(\w+)$/, AT_MODEL = /^@model +([a-z][a-z0-9.-]{1,39})$/;
function targetFault(t: string): string | null {
  if (!t) return "nothing before the colon";
  if (!t.startsWith("@")) return null;
  if ((ROUTE_TARGETS as readonly string[]).includes(t) || AT_MODEL.test(t)) return null;
  const screen = AT_OPEN.exec(t)?.[1];
  return screen && (PROMPT_ROUTE_SCREENS as readonly string[]).includes(screen) ? null
    : screen ? `no such screen; there are ${PROMPT_ROUTE_SCREENS.join(", ")}` : "no such meaning; the note under the box lists them";
}

/** The list as written, as matchers. What cannot be used is named in `bad`, and the rest still works. */
export function parseRouteWords(text: string): RouteWords {
  const rules: RouteRule[] = [], bad: RouteWords["bad"] = [];
  let used = 0;
  text.split(/\r?\n/).forEach((raw, i) => {
    const t = raw.trim(), refuse = (what: string, why: string): void => { bad.push({ line: i + 1, text: what, why }); };
    if (!t || t.startsWith("#")) return;
    if (++used > ROUTE_WORDS_MAX_LINES) { refuse(t, `past the limit of ${ROUTE_WORDS_MAX_LINES} lines`); return; }
    const colon = t.indexOf(":");
    if (colon < 0) { refuse(t, "no colon after the name"); return; }
    const head = t.slice(0, colon).trim(), target = head.startsWith("@") ? head.toLowerCase().replace(/\s+/g, " ") : head, fault = targetFault(target);
    if (fault) { refuse(head, fault); return; }
    const words: RouteRule["words"] = [];
    splitWords(t.slice(colon + 1)).forEach((w, n) => {
      const re = n >= MAX_WORDS ? `past the limit of ${MAX_WORDS} words a line` : routeWord(w);
      if (typeof re === "string") refuse(w, re); else words.push({ text: w, re });
    });
    if (words.length) rules.push({ target, words });
  });
  return { rules, bad };
}

/** The list with more words in it: behind those its repo has already, or as a new line under the last
 *  repo's (with none yet: under the comment the list opens with). Every other line stays as
 *  it was written. */
export function addRouteWords(text: string, add: readonly { target: string; words: readonly string[] }[]): string {
  const lines = text.trimEnd().split(/\r?\n/);
  for (const a of add) {
    if (!a.words.length) continue;
    const at = lines.findIndex((l) => !l.trim().startsWith("#") && l.includes(":") && plain(l.slice(0, l.indexOf(":"))) === plain(a.target));
    if (at < 0) {
      const last = lines.findLastIndex((l) => /^\s*[^#@\s][^:]*:/.test(l)), rest = lines.findIndex((l) => !l.trim().startsWith("#"));
      lines.splice(last >= 0 ? last + 1 : rest < 0 ? lines.length : rest, 0, `${a.target}: ${a.words.join(", ")}`);
    }
    else {
      let was = (lines[at] ?? "").trimEnd();
      while (was.endsWith(",")) was = was.slice(0, -1).trimEnd();
      lines[at] = `${was}${was.endsWith(":") ? " " : ", "}${a.words.join(", ")}`;
    }
  }
  return `${lines.join("\n").trim()}\n`;
}

/** `POST /api/routewords`: the list as it is, for words to add to it. A model writes them on a tap; the person adds them. */
export interface RouteWordsAsk { text: string }
/** `ok: false` carries a sentence for the person. Nothing to add is `add: []`. */
export type RouteWordsAnswer = { ok: true; add: { target: string; words: string[] }[] } | { ok: false; why: string };

/** A repo or a session title as it may be typed or dictated: `picture-app`, "picture app", "PictureApp". */
function nameRe(name: string): RegExp | null {
  const parts = name.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2").split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  return parts.join("").length < 3 ? null : new RegExp(`${START}${parts.map(esc).join("[\\s._-]*")}${END}`, "giu");
}
const plain = (s: string): string => s.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

export interface RouteWorld {
  /** Used last first. `names`: as shown, and its folder's. */
  repos: readonly { id: string; names: readonly string[] }[];
  /** Open sessions words can be given to, never a shell. */
  sessions: readonly { id: string; title: string; repoId: string }[];
}

/** The repos of a list line that names none of these: said beside the list, since such a line never does anything. */
export function unknownRouteRepos(words: RouteWords, repos: RouteWorld["repos"]): string[] {
  const known = new Set(repos.flatMap((r) => r.names.map(plain)));
  return [...new Set(words.rules.map((r) => r.target).filter((t) => !t.startsWith("@") && !known.has(plain(t))))];
}

/** The repos whose names stand in the words. A name inside a longer one that also stands there ("notes" in "notes web") is not meant. */
function namedIn(text: string, repos: RouteWorld["repos"]): string[] {
  const hits = repos.flatMap((r) => r.names.flatMap((n) => {
    const re = nameRe(n);
    return re ? [...text.matchAll(re)].map((m) => ({ id: r.id, from: m.index, to: m.index + m[0].length })) : [];
  }));
  return [...new Set(hits.filter((h) => !hits.some((o) => o.id !== h.id && o.from <= h.from && o.to >= h.to && o.to - o.from > h.to - h.from)).map((h) => h.id))];
}

/** A clock time said as one: "at 9:30", "at 7 pm", "um 21 uhr". A bare number is a number. */
function clockIn(text: string, dayNamed: boolean): { h: number; m: number } | null {
  const m = /(?:\bat|\bum|\bgegen)\s+(\d{1,2})(?:[:.](\d\d))?\s*(am|pm|uhr)?(?![\p{L}\p{N}])/iu.exec(text);
  if (!m || (!dayNamed && !m[2] && !m[3])) return null;
  const pm = m[3]?.toLowerCase(), h = Number(m[1]) % (pm === "am" || pm === "pm" ? 12 : 100) + (pm === "pm" ? 12 : 0), min = Number(m[2] ?? 0);
  return h < 24 && min < 60 ? { h, m: min } : null;
}

const two = (n: number): string => String(n).padStart(2, "0");
/** The hours the time list's own "tonight" and "tomorrow" stand for. */
const EVENING = 20, MORNING = 9;

/** The words as a suggestion. `sure` is true only when exactly one repo fits; several fitting ones come back unsure, best first. */
export function routeByWords(text: string, words: RouteWords, world: RouteWorld, o: { now: number; tz?: string }): PromptRoute {
  const t = promptRouteWords(text).normalize("NFKC");
  const hit = (r: RouteRule): number => r.words.filter((w) => w.re.test(t)).length;
  const meant = words.rules.filter((r) => r.target.startsWith("@") && hit(r)).map((r) => r.target);

  const title = world.sessions.filter((s) => s.title.trim().split(/\s+/).length > 1 && plain(s.title).length >= 10 && nameRe(s.title)?.test(t));
  const session = title.length === 1 ? title[0] : undefined;
  const score = new Map<string, number>();
  for (const r of words.rules) {
    const n = r.target.startsWith("@") ? 0 : hit(r), at = plain(r.target);
    // Two repos of one name are two repos: both are offered.
    if (n) for (const x of world.repos) if (x.names.some((y) => plain(y) === at)) score.set(x.id, (score.get(x.id) ?? 0) + n);
  }
  const named = namedIn(t, world.repos), byWord = [...score].sort((a, b) => b[1] - a[1]).map(([id]) => id);
  const fits = session ? [session.repoId] : named.length ? named : byWord;
  const all = [...new Set([...fits, ...named, ...byWord])];

  const at = (d: { h: number; m: number }, day: 0 | 1): string => {
    const local = (ms: number): string => new Date(ms + ((o.tz ? zoneOffsetMs(o.tz, ms) : null) ?? -new Date(ms).getTimezoneOffset() * 60_000)).toISOString();
    const clock = `${two(d.h)}:${two(d.m)}`, today = local(o.now);
    // A time that has passed today is tomorrow's.
    const next = day === 1 || today.slice(11, 16) >= clock;
    // A date on the calendar, stepped as one: no zone is in it any more.
    const date = new Date(`${today.slice(0, 10)}T00:00Z`);
    if (next) date.setUTCDate(date.getUTCDate() + 1);
    return `${date.toISOString().slice(0, 10)}T${clock}`;
  };
  const tomorrow = meant.includes("@tomorrow"), tonight = meant.includes("@tonight"), clock = clockIn(t, tomorrow || tonight || meant.includes("@repeat"));
  let when: PromptRouteWhen = "now", start: string | undefined;
  if (meant.includes("@now")) when = "now";
  else if (meant.includes("@backlog")) when = "backlog";
  else if (meant.includes("@repeat")) { when = "repeat"; if (clock) start = at(clock, 0); }
  else if (meant.includes("@reset")) when = "reset";
  else if (meant.includes("@free")) when = "free";
  else if (tonight || tomorrow) {
    when = "at";
    // "tonight at 9" is nine in the evening.
    const c = clock && tonight && clock.h > 0 && clock.h < 12 && clock.h >= 5 ? { ...clock, h: clock.h + 12 } : clock;
    start = at(c ?? { h: tomorrow ? MORNING : EVENING, m: 0 }, tomorrow ? 1 : 0);
  }

  const screen = meant.map((m) => AT_OPEN.exec(m)?.[1]).find(Boolean) as PromptRouteScreen | undefined;
  const model = meant.map((m) => AT_MODEL.exec(m)?.[1]).find(Boolean);
  const act = screen ? "open" : meant.includes("@build") ? "build" : "run";
  return {
    do: act, repoIds: all.slice(0, 3), sure: fits.length === 1, ...(session ? { sessionId: session.id } : {}),
    when, ...(start ? { at: start } : {}), ...(model ? { model } : {}), ...(screen ? { screen } : {}),
  };
}

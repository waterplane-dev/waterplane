/** What the Podcast screen says, pure. Times read as a person says them: "today", "Friday", and a date only past a week. */
import { localDaysBetween } from "@waterplane/shared";
import type { Choices, EpisodeHead, Job, ProjectWork, Source, SpanId, Status, WriterChoice, WriterWords } from "../shared/wire.mts";

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;
export const count = (n: number, one: string, many = `${one}s`): string => `${n} ${n === 1 ? one : many}`;
const two = (n: number): string => String(n).padStart(2, "0");
const clock = (d: Date): string => `${two(d.getHours())}:${two(d.getMinutes())}`;
export const timeWord = (ts: number): string => clock(new Date(ts));

/** "today", "yesterday", "Friday"; past six days `date` has the word, in the person's own pattern. */
export function dayWord(ts: number, now: number, date: (ts: number) => string): string {
  const n = localDaysBetween(ts, now);
  return n === 0 ? "today" : n === 1 ? "yesterday" : n > 1 && n < 7 ? DAYS[new Date(ts).getDay()]! : date(ts);
}
export const momentWord = (ts: number, now: number, date: (ts: number) => string): string => `${dayWord(ts, now, date)} ${clock(new Date(ts))}`;

export const minutesWord = (ms: number): string => (ms < 60_000 ? "under a minute" : count(Math.round(ms / 60_000), "minute"));
/** In a row beside other facts. */
export const minWord = (ms: number): string => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);
export function clockWord(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${two(s % 60)}`;
}

/** Facts in one line, each kept whole: a phone's narrow row breaks between two of them, not between a number and its unit. */
export const facts = (parts: readonly string[]): string => parts.filter(Boolean).map((p) => (p.length <= 30 ? p.replaceAll(" ", "\u00a0") : p)).join(" · ");
const length = (h: EpisodeHead): string => (h.ms ? minutesWord(h.ms) : "to read");
/** Under the newest title: "9 minutes · 2 projects · since Friday 05:00". */
export const sinceLine = (h: EpisodeHead, now: number, date: (ts: number) => string): string =>
  h.here ? facts([length(h), "from one session", momentWord(h.madeAt, now, date)]) : facts([length(h), count(h.projects.length, "project"), `since ${momentWord(h.from, now, date)}`]);
/** Under an older one: the day it was made, for that is how it is remembered. */
export const olderLine = (h: EpisodeHead, now: number, date: (ts: number) => string): string =>
  facts([dayWord(h.madeAt, now, date), h.here ? "from one session" : count(h.projects.length, "project"), length(h)]);

/** Under a session a chapter was told from: whether a tap finds it running, and when it answered (the last time within the episode's span, so never "last"). `state` null = no way back. */
export const sourceLine = (s: Source, state: "open" | "closed" | null, now: number, date: (ts: number) => string): string =>
  state ? facts([state === "open" ? "open now" : "closed", s.at ? `answered ${momentWord(s.at, now, date)}` : ""])
    : "Can't be opened: its folder isn't in your repo list.";

export const SPAN_WORDS: Record<SpanId, string> = { last: "since the last episode", yesterday: "since yesterday", days3: "3 days", week: "a week" };
/** After "projects with work". */
export const SPAN_LINE: Record<SpanId, string> = { last: "since the last episode", yesterday: "since yesterday", days3: "in the last 3 days", week: "in the last week" };

export const workWords = (p: ProjectWork): string =>
  facts([p.turns ? count(p.turns, "answer") : "", p.commits ? count(p.commits, "commit") : ""]);

const sentence = (s: string): string => (/[.!?]$/.test(s.trim()) ? s.trim() : `${s.trim()}.`);

// ── who writes, where the words go, what it costs: said before each tap that pays ──

/** How the desktop names a writer when none can write; `goes` is then the reason. */
const NOBODY = "Nobody right now";
export const canWrite = (w: WriterWords): boolean => w.name !== NOBODY;
export const writerOf = (s: Status, choice: WriterChoice): WriterWords | undefined => s.writers.find((w) => w.choice === choice);
/** Why this one cannot write, or null. */
export function writerWhy(s: Status, choice: WriterChoice): string | null {
  const w = writerOf(s, choice);
  return w && !canWrite(w) ? sentence(w.goes) : null;
}
const goesLine = (w: WriterWords): string => sentence(w.goes);
const UNPRICED = "What it costs is not known.";
const payLine = (w: WriterWords, cost: string | null): string => `${w.name} writes it${cost ? ` for ${cost}.` : `. ${UNPRICED}`} ${goesLine(w)}`;
/** "about $0.50": the sum alone, out of the desktop's sentence; null when it has none. */
export const sumOf = (w: WriterWords): string | null => /^about \$\d+(?:\.\d+)?/.exec(w.price ?? "")?.[0] ?? null;
/** Above the key that makes an episode, which has the sum on it: where the words go, and the price only where the key cannot have it. */
export const footLine = (w: WriterWords): string => [goesLine(w), sumOf(w) ? "" : w.price ? sentence(`It costs ${w.price}`) : UNPRICED].filter(Boolean).join(" ");
/** An episode, before a switch. */
export const episodeCall = (w: WriterWords): string => payLine(w, sumOf(w) ?? w.price);
/** One more chapter. About $0.30 with Opus; Sonnet costs half of that, and another model's price is not known. */
export const chapterCall = (w: WriterWords): string => payLine(w, !w.price ? null : /opus/i.test(w.name) ? "about $0.30" : "less than $0.30");
/** A short episode about one conversation. Measured 2026-12-29 on answers of 350 and 2,200 words: $0.08 and $0.12 with Opus, $0.04 with Sonnet. */
export const hereCall = (w: WriterWords): string => payLine(w, !w.price ? null : /opus/i.test(w.name) ? "about $0.10" : "less than $0.10");
/** An answer to a question; `goes`: with where the words go, for where that is not said yet. */
export const questionCall = (w: WriterWords, goes = true): string =>
  `${w.name} answers${!w.price ? `. ${UNPRICED}` : /opus/i.test(w.name) ? " for about $0.25." : " for less than $0.25."}${goes ? ` ${goesLine(w)}` : ""}`;

/** What is folded away under "more": the voices, the writer, and the person's own words. */
export const moreLine = (c: Choices, w: WriterWords | undefined): string =>
  facts([c.voices === "two" ? "two voices" : "one voice", w && canWrite(w) ? w.name : "", c.note.trim() ? `“${c.note.trim()}”` : ""]);

/** What the desktop is doing now. */
export function stepWord(job: Extract<Job, { state: "running" }>): string {
  if (job.step === "gathering") return "Collecting what was done";
  if (job.step === "writing") return job.what === "deeper" ? "Writing the answer" : "Writing the episode";
  return job.of > 1 ? `Speaking chapter ${Math.min(job.done + 1, job.of)} of ${job.of}` : "Speaking it";
}
/** Between a question and its first line. */
export const WAITING = "Looking it up…";
/** Between a tap and the voice. */
export const GETTING = "Getting the sound…";
export const sinceWord = (since: number): string => `since ${timeWord(since)}`;

export const sizeWord = (bytes: number): string => (bytes >= 1e6 ? `${Math.round(bytes / 1e6)} MB` : `${Math.max(1, Math.round(bytes / 1e3))} KB`);
export const SPEEDS = [0.8, 1, 1.2, 1.4, 1.6, 1.8, 2] as const;
export const speedOf = (v: unknown): number => SPEEDS.find((s) => s === v) ?? 1;

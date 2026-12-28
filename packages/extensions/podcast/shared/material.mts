/**
 * What happened, as the text the writer reads: per project its conversations, its decision records and its commits.
 * Pure. Two days of work can be more than one call should carry, so it is cut to a budget, the least telling first:
 * the long form of commits, turns nobody's words opened, long pastes, the middles of long answers, the commit lists, and last the
 * decision records and the person's own words. What went is said in one sentence, never kept quiet.
 */
import type { PluginRepoWork, PluginWorkTurn } from "@waterplane/shared";

/** The most one episode's material may have, in characters: about 130,000 tokens. */
export const BUDGET_CHARS = 350_000;
const HOUR_MS = 3_600_000;
/** The trial's two days were 126,000 characters and cost what the screen says; a longer span may carry more. */
export const budgetFor = (spanMs: number): number => Math.round(Math.min(BUDGET_CHARS, Math.max(130_000, (spanMs / HOUR_MS) * 3125)));

export interface Fitted { readonly text: string; readonly leftOut: string | null }

/** Longer than anybody types: the rest of such a message is something pasted. */
const PASTE_CHARS = 1500;
const ANSWER_FLOOR = 800, NOTE_FLOOR = 600, ASK_FLOOR = 300;

interface Turn { readonly sessionId: string; readonly at: number; readonly ask: string; readonly own: boolean; readonly answer: string }
interface Commit { readonly at: number; readonly subject: string; readonly body: string }
interface Note { readonly path: string; readonly text: string }
interface Project { readonly name: string; turns: Turn[]; commits: Commit[]; readonly notes: readonly Note[] }
interface Caps { ask: number; answer: number; note: number }

/** What a program put in the place of a person's words: a skill's text, a command, a summary of an earlier window. */
const PROGRAM = /^\s*(?:<(?:command|local-command|task-notification)|Base directory for this skill|This session is being continued from a previous)/;
const TRAILER = /^(?:co-authored-by|claude-session|signed-off-by|reviewed-by|change-id):/i;

const clean = (s: string): string => s.replace(/\r\n?/g, "\n").split("\n").map((l) => l.trimEnd()).join("\n").replace(/\n{3,}/g, "\n\n").trim();
const turnOf = (t: PluginWorkTurn): Turn => ({ sessionId: t.sessionId, at: t.at, own: t.byPerson && !PROGRAM.test(t.ask), ask: clean(t.ask), answer: clean(t.answer) });
const bodyOf = (s: string): string => clean(s.split("\n").filter((l) => !TRAILER.test(l)).join("\n")).replace(/\n+/g, " ");

const GAP = "\n[… left out …]\n";
/** The start and the end of a text: an answer opens with what it is and ends with what is open. */
export function middleOut(text: string, max: number): string {
  if (text.length <= max) return text;
  const room = Math.max(0, max - GAP.length), head = Math.ceil(room * 0.6), tail = room - head;
  return `${text.slice(0, head).trimEnd()}${GAP}${tail ? text.slice(-tail).trimStart() : ""}`;
}

const two = (n: number): string => String(n).padStart(2, "0");
const stamp = (at: number): string => { const d = new Date(at); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };

/** How the material names a conversation, and how the writer names it back. */
export const labelOf = (sessionId: string): string => sessionId.slice(0, 8);
const turnText = (t: Turn, c: Caps): string =>
  `### ${stamp(t.at)}, conversation ${labelOf(t.sessionId)}\n${t.own ? `OWNER: ${middleOut(t.ask, c.ask)}` : "(background work reported back)"}\nAGENT: ${middleOut(t.answer, c.answer)}`;
const commitText = (c: Commit): string => `- ${stamp(c.at)} ${c.subject}${c.body ? `: ${c.body}` : ""}`;

function projectText(p: Project, c: Caps): string {
  const out = [`# Project: ${p.name}`];
  if (p.turns.length) out.push("## Conversations, oldest first (the owner's words, then the agent's final answer)", ...p.turns.map((t) => turnText(t, c)));
  if (p.notes.length) out.push("## Decision records written or changed", ...p.notes.map((n) => `### ${n.path}\n${middleOut(n.text, c.note)}`));
  if (p.commits.length) out.push("## Changes to the code, newest first", ...p.commits.map(commitText));
  return out.join("\n");
}

/** The largest cap in `floor..top` that fits, `floor` when none does. */
function largest(floor: number, top: number, fits: (cap: number) => boolean): number {
  if (top <= floor || fits(top)) return top;
  let lo = floor, hi = top;
  while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (fits(mid)) lo = mid; else hi = mid; }
  return lo;
}

const some = (n: number, one: string, many: string): string => (n === 1 ? `one ${one}` : `${n.toLocaleString("en-US")} ${many}`);
const listed = (xs: readonly string[]): string => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);

export function material(work: readonly PluginRepoWork[], budget = BUDGET_CHARS): Fitted {
  const projects: Project[] = work.map((w) => ({
    name: w.name.replace(/\s+/g, " ").trim(),
    turns: w.turns.map(turnOf).filter((t) => t.answer || (t.own && t.ask)),
    commits: w.commits.map((c) => ({ at: c.at, subject: c.subject.replace(/\s+/g, " ").trim(), body: bodyOf(c.body) })),
    notes: w.notes.map((n) => ({ path: n.path, text: clean(n.text) })),
  }));
  const caps: Caps = { ask: Infinity, answer: Infinity, note: Infinity };
  const text = (): string => projects.map((p) => projectText(p, caps)).join("\n\n");
  let size = text().length;
  const over = (): boolean => size > budget;
  const gone: string[] = [];

  /** Drop from one list, oldest first over all projects, until it fits. Answers how many went. */
  const drop = <T extends { readonly at: number }>(pick: (p: Project) => readonly T[], cost: (x: T) => number, take: (p: Project, out: ReadonlySet<T>) => void): number => {
    const all = projects.flatMap((p) => pick(p).map((x) => ({ p, x }))).sort((a, b) => a.x.at - b.x.at);
    const out = new Set<T>();
    let left = size;
    for (const { x } of all) { if (left <= budget) break; out.add(x); left -= cost(x); }
    if (out.size) { for (const p of projects) take(p, out); size = text().length; }
    return out.size;
  };
  /** Shorten one kind of text to the longest length that fits, and never below `floor`. */
  const shorten = (kind: keyof Caps, lengths: readonly number[], floor: number): number => {
    const top = Math.max(0, ...lengths);
    if (top <= floor) return 0;
    const at = (cap: number): number => { caps[kind] = cap; return text().length; };
    caps[kind] = largest(floor, Math.min(caps[kind], top), (cap) => at(cap) <= budget);
    size = text().length;
    return lengths.filter((n) => n > caps[kind]).length;
  };
  const turns = (): Turn[] => projects.flatMap((p) => p.turns);
  const asks = (): number[] => turns().filter((t) => t.own).map((t) => t.ask.length);

  if (over()) {
    const n = drop((p) => p.commits.filter((c) => c.body), (c) => c.body.length + 2, (p, out) => { p.commits = p.commits.map((c) => (out.has(c) ? { ...c, body: "" } : c)); });
    if (n) gone.push(`the details of ${some(n, "commit", "commits")}`);
  }
  if (over()) {
    const n = drop((p) => p.turns.filter((t) => !t.own), (t) => turnText(t, caps).length + 1, (p, out) => { p.turns = p.turns.filter((t) => !out.has(t)); });
    if (n) gone.push(some(n, "background turn", "background turns"));
  }
  let pasted = 0;
  if (over()) { pasted = shorten("ask", asks(), PASTE_CHARS); if (pasted) gone.push(`the middle of ${some(pasted, "long message", "long messages")}`); }
  if (over()) { const n = shorten("answer", turns().map((t) => t.answer.length), ANSWER_FLOOR); if (n) gone.push(`the middle of ${some(n, "long answer", "long answers")}`); }
  if (over()) {
    const n = drop((p) => p.commits, (c) => commitText(c).length + 1, (p, out) => { p.commits = p.commits.filter((c) => !out.has(c)); });
    if (n) gone.push(some(n, "commit", "commits"));
  }
  if (over()) { const n = shorten("note", projects.flatMap((p) => p.notes.map((x) => x.text.length)), NOTE_FLOOR); if (n) gone.push(`the middle of ${some(n, "decision record", "decision records")}`); }
  if (over()) { const n = shorten("ask", asks(), ASK_FLOOR); if (n && !pasted) gone.push(`the middle of ${some(n, "message", "messages")}`); }
  if (over()) {
    const n = drop((p) => p.turns, (t) => turnText(t, caps).length + 1, (p, out) => { p.turns = p.turns.filter((t) => !out.has(t)); });
    if (n) gone.push(`${some(n, "of the oldest turns", "of the oldest turns")}`);
  }
  // Only decision records without end are left to be too long.
  const whole = text();
  return { text: whole.length > budget ? middleOut(whole, budget) : whole, leftOut: gone.length ? `There was more than one episode can take in, so this was left out: ${listed(gone)}.` : null };
}

/**
 * The finished turns of ONE Claude Code session log since a moment, for `api.recentWork` (plugin API 2.26).
 *
 * What a prompt is stays `transcriptlog.ts`'s to say; this adds only who opened a turn the reader does not draw
 * (a background task, another session, another agent) and folds the records into ask + final words:
 *  - the answer is the text after the turn's LAST tool call; a turn with none (running, interrupted) is left out;
 *  - words the CLI took in while a turn was still working belong to that turn, whoever sent them: a person's are
 *    added to the ask, a background report just goes on with it;
 *  - the CLI's own summary after a compaction opens nothing: the turn it interrupted goes on.
 */
import { open } from "node:fs/promises";
import type { PluginWorkTurn } from "@waterplane/shared";
import { localCommandOf, promptOf, queuedPromptOf, resultText } from "../transcript/transcriptlog.js";
import { absorbedOpeners } from "../transcript/transcriptturns.js";
import { eachLine, startBefore } from "./logread.js";

/** Longest ask and answer handed on; what is longer is a pasted file, not something to retell. */
const ASK_MAX = 20_000, ANSWER_MAX = 60_000;

type Ev =
  | { k: "open"; at: number; ask: string; byPerson: boolean; aside?: boolean }
  | { k: "queued"; at: number; ask: string; byPerson: boolean; uuid: string }
  | { k: "text"; at: number; text: string }
  | { k: "tool" }
  | { k: "stopped" };

const timeOf = (rec: any): number => Date.parse(String(rec?.timestamp ?? ""));
const REMINDER = /<system-reminder>[\s\S]*?(?:<\/system-reminder>|$)/g;
export const withoutReminders = (s: string): string => s.replace(REMINDER, "").replace(/\n{3,}/g, "\n\n").trim();

/** The `<command-message>` a skill's command is written with first; `localCommandOf` reads the envelope behind it. */
const COMMAND_LEAD = /^\s*<command-message>[^<]*<\/command-message>\s*(?=<command-name>)/;
/** What the CLI writes in the person's place when they stopped it. */
const STOPPED = /^\[Request interrupted by user/;
const SYSTEM_OPENER = /^\s*<(task-notification|agent-message|cross-session-message)[\s>]/;

/** Who opened a turn with this `user` record and with which words, or null when it opens none. `aside`: a command the
 *  CLI answers itself (`/effort`), which a person may type while a turn works. */
export function openerOf(rec: any): { ask: string; byPerson: boolean; aside?: boolean } | null {
  if (rec?.type !== "user" || rec.isSidechain || rec.isCompactSummary === true) return null;
  const content = rec.message?.content;
  if (Array.isArray(content) && content.some((p: any) => p?.type === "tool_result")) return null;
  const text = resultText(content), kind = rec.origin?.kind;
  // The CLI says who sent it (`origin`); an older one is known by its envelope alone.
  if ((typeof kind === "string" && kind !== "human") || rec.promptSource === "system" || (!rec.isMeta && SYSTEM_OPENER.test(text))) {
    return { ask: withoutReminders(text), byPerson: false };
  }
  const local = localCommandOf(rec);
  if (local !== null) return { ask: local, byPerson: true, aside: true };
  const own = promptOf(rec)
    ?? (COMMAND_LEAD.test(text) ? localCommandOf({ ...rec, message: { content: text.replace(COMMAND_LEAD, "") } }) : null);
  if (own !== null) return { ask: withoutReminders(own), byPerson: true };
  // A reminder before the person's words makes the whole record read as plumbing.
  const rest = !rec.isMeta && /^\s*<system-reminder>/.test(text) ? withoutReminders(text) : "";
  return rest && !/^</.test(rest) ? { ask: rest, byPerson: true } : null;
}

/** One log line as what it means for a turn; null for everything else. `"headless"`: this log is no conversation. */
function eventsOf(line: string): Ev[] | "headless" | null {
  const user = line.includes('"type":"user"');
  if (!user && !line.includes('"type":"assistant"') && !line.includes('"queued_command"')) return null;
  if (user && line.includes('"type":"tool_result"') && line.includes('"tool_use_id"')) return null;
  let rec: any;
  try { rec = JSON.parse(line); } catch { return null; }
  if (!rec || rec.isSidechain) return null;
  if (typeof rec.entrypoint === "string" && rec.entrypoint.startsWith("sdk")) return "headless";
  const at = timeOf(rec);
  if (!Number.isFinite(at)) return null;
  if (rec.type === "attachment") {
    const q = queuedPromptOf(rec), kind = rec.attachment?.origin?.kind;
    if (q === null) return null;
    const byPerson = !(typeof kind === "string" && kind !== "human") && !SYSTEM_OPENER.test(q);
    return [{ k: "queued", at, ask: withoutReminders(q), byPerson, uuid: String(rec.uuid ?? "") }];
  }
  if (rec.type === "user") {
    const o = openerOf(rec);
    return !o ? null : STOPPED.test(o.ask) ? [{ k: "stopped" }] : [{ k: "open", at, ...o }];
  }
  // The CLI's stand-in for a call that failed or was refused is not the agent's words.
  if (rec.type !== "assistant" || rec.isApiErrorMessage === true || rec.message?.model === "<synthetic>") return null;
  const content = rec.message?.content, out: Ev[] = [];
  for (const p of Array.isArray(content) ? content : []) {
    if (p?.type === "tool_use") out.push({ k: "tool" });
    else if (p?.type === "text" && String(p.text ?? "").trim()) out.push({ k: "text", at, text: String(p.text).trim() });
  }
  return out.length ? out : null;
}

interface Folded { ask: string | null; byPerson: boolean; answer: string; at: number }

/** Records folded into turns, oldest first. `ask` is null for words whose opener lies before what was read. `open`: the
 *  conversation is working, so what the last turn has said so far is not its answer. */
export function foldTurns(events: readonly Ev[], absorbed: ReadonlySet<string>, open = false): Folded[] {
  const out: Folded[] = [];
  const now: { turn: { ask: string | null; byPerson: boolean; parts: string[]; at: number } | null } = { turn: null };
  const close = (): void => {
    const t = now.turn;
    if (t?.parts.length) out.push({ ask: t.ask, byPerson: t.byPerson, answer: t.parts.join("\n\n"), at: t.at });
    now.turn = null;
  };
  const start = (ask: string | null, byPerson: boolean): NonNullable<typeof now.turn> => {
    close();
    return (now.turn = { ask, byPerson, parts: [], at: 0 });
  };
  for (const e of events) {
    const t = now.turn, unanswered = !!t && !t.parts.length;
    if (e.k === "queued") {
      if (!absorbed.has(e.uuid)) continue;
      if (!t || !unanswered) start(e.ask, e.byPerson);
      else if (e.byPerson) { t.ask = t.byPerson && t.ask ? `${t.ask}\n\n${e.ask}` : e.ask; t.byPerson = true; }
    } else if (e.k === "open") {
      if (!(unanswered && (e.aside || !e.byPerson))) start(e.ask, e.byPerson);
    } else if (e.k === "stopped") {
      now.turn = null;
    } else if (e.k === "tool") {
      (t ?? start(null, false)).parts = [];
    } else {
      const to = t ?? start(null, false);
      to.parts.push(e.text);
      to.at = e.at;
    }
  }
  if (!open) close();
  return out;
}

export interface TurnSpan { readonly from: number; readonly to: number; /** The conversation is working right now: its last turn is not finished. */ readonly open?: boolean }

/** The finished turns of one log whose last words fall in the span. Throws only what the file system throws. */
export async function turnsOfLog(path: string, sessionId: string, span: TurnSpan): Promise<PluginWorkTurn[]> {
  const fh = await open(path, "r");
  try {
    const { size } = await fh.stat();
    let back: number | undefined;
    for (let tries = 0; ; tries++) {
      const start = await startBefore(fh, size, span.from, back);
      const events: Ev[] = [], openers: string[] = [];
      let headless = false;
      await eachLine(fh, start, size, (line) => {
        const evs = eventsOf(line);
        if (evs === "headless") { headless = true; return false; }
        if (!evs) return;
        for (const e of evs) {
          events.push(e);
          if (e.k === "queued" || e.k === "open") openers.push(line);
        }
        return;
      });
      if (headless) return [];
      const mine = foldTurns(events, absorbedOpeners(openers), span.open).filter((t) => t.at >= span.from && t.at <= span.to);
      // The first turn may have been opened before the part that was read: look further back, twice as far each time.
      if (start > 0 && mine[0]?.ask === null && tries < 3) { back = (size - start) * 4; continue; }
      return mine.map((t) => ({ sessionId, at: t.at, ask: (t.ask ?? "").slice(0, ASK_MAX), byPerson: t.byPerson, answer: t.answer.slice(0, ANSWER_MAX) }));
    }
  } finally { await fh.close().catch(() => {}); }
}

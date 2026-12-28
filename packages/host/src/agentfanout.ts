/**
 * `/api/agent/fanout/<runId>` — what a fan-out's lead session reads and steers its run with
 * (R-automation-080, `fanoutlead.ts`).
 *
 *   GET  …?session=              every target: state, open question, last reply (`&brief=1`: the lead's brief again)
 *   GET  …/read?session=&target= one target's last turns
 *   POST …/send?session=                  words into targets' open sessions (`FanoutManager.followUp`)
 *   POST …/answer                one choice box, through the answer gate
 *   POST …/stop                  interrupt a running turn
 *
 * Same caller gate as `agentintents.ts` (loopback, not proxied, not a browser), and the caller names
 * its own session: only the run's lead is answered. That keeps a target from steering its siblings by
 * mistake; it is not a boundary against a hostile local process, which could name any id.
 *
 * It holds no typing verb of its own. Words go through the run's follow-up, a box through
 * `gateAnswer`, a stop through `stopTurn`, so each keeps the refusals it has everywhere else.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DecisionLogEntry, SessionInfo, TranscriptDoc } from "@waterplane/shared";
import { agentCallerRefusal } from "./agentintents.js";
import { FANOUT_LEAD_ANSWERER, gateAnswer, isBlockedText } from "./answergate.js";
import { archivedTranscript } from "./archive.js";
import type { FanoutManager } from "./fanout.js";
import type { Notify } from "./notifytypes.js";
import type { SessionManager } from "./sessions.js";
import { budgetEscScreenBlocker, stopTurn } from "./sourceverbs.js";
import { LEAD_NOTES_MAX, liveSession, type FanoutLead, type LeadRun, type LeadTarget } from "./fanoutlead.js";

const BASE = "/api/agent/fanout/";
const VERBS = new Set(["read", "send", "answer", "stop"]);
const SEND_MAX = 20_000;

export interface AgentFanoutDeps {
  sessions: {
    get(id: string): SessionInfo | null;
    successorOf(id: string): string | null;
    getTranscript(id: string): TranscriptDoc | "unchanged" | null;
    liveGrid(id: string): string;
  };
  lead: Pick<FanoutLead, "runs" | "targets" | "noteRead">;
  followUp(runId: string, text: string, dirs: string[]): Promise<object | { error: string }>;
  /** Reopen a target whose session closed itself: null, or why it could not be. */
  wake(target: LeadTarget): Promise<string | null>;
  /** The answer gate, as the lead (`gateAnswer`). */
  answer(sessionId: string, choice: number, why: string, box: string): Promise<{ ok: boolean; reason?: string }>;
  stop(sessionId: string): Promise<{ ok: boolean; why: string }>;
  json(res: ServerResponse, data: unknown, status?: number): void;
  readJson(req: IncomingMessage): Promise<any>;
}

/** The route's verbs on the real managers: each is the one road that act already has. */
export function leadRouteDeps(
  sessions: SessionManager, fanout: FanoutManager, log: { decision?: (row: DecisionLogEntry) => void; notify?: Notify },
): Omit<AgentFanoutDeps, "json" | "readJson"> {
  return {
    sessions, lead: fanout.lead,
    followUp: (runId, text, dirs) => fanout.followUp(runId, text, dirs),
    wake: (t) => t.asleep ? fanout.wake(t.asleep) : Promise.resolve(null),
    answer: (sid, choice, why, box) => gateAnswer(
      { sessions, decision: (row) => log.decision?.(row), notify: (kind, p) => log.notify?.(kind, p) }, FANOUT_LEAD_ANSWERER, sid, choice, why, box),
    stop: (sid) => stopTurn(sessions, sid, () => budgetEscScreenBlocker(sessions.liveGrid(sid))),
  };
}

const clip = (s: string, max: number): string => s.length <= max ? s : `…${s.slice(s.length - max + 1)}`;

/** The last `turns` turns as prompt and prose, newest last. Tool calls are counted, not shown. */
export function readTurns(doc: TranscriptDoc | "unchanged" | null, turns: number, max: number): { prompt: string; reply: string; tools: number }[] {
  if (!doc || doc === "unchanged") return [];
  const last = doc.turns.filter((t) => !t.marker).slice(-turns);
  const each = Math.floor(max / Math.max(1, last.length));
  return last.map((t) => ({
    prompt: t.prompt.length > 600 ? `${t.prompt.slice(0, 599)}…` : t.prompt,
    // The END of a reply is where the result is.
    reply: clip(t.blocks.flatMap((b) => (b.kind === "text" ? [b.text] : [])).join("\n\n").trim(), each),
    tools: t.toolCount,
  }));
}

/** Why words cannot go to this target now, or null. */
export function sendRefusal(t: LeadTarget): string | null {
  switch (t.state) {
    case "starting": return "it has not started yet";
    case "working": return "it is mid-turn: you are told when it ends, or stop it first";
    case "box": return "a question is open on its screen: answer that first";
    case "dialog": return "a dialog is open that only the person can answer";
    case "held": return "it is paused by the account's limit";
    default: return t.sessionId || t.asleep ? null : "its session is no longer open";
  }
}

/**
 * A prose question has no box for the gate to refuse, so the words that answer it are checked here
 * (R-automation-080). Read off the screen's closing lines: `asking.text` is one sentence, and "Shall I
 * go ahead?" does not say what comes before it.
 */
function askRefusal(sessions: AgentFanoutDeps["sessions"], id: string): string | null {
  const asking = sessions.get(id)?.asking;
  if (!asking || !(isBlockedText(sessions.liveGrid(id)) || isBlockedText(asking.text))) return null;
  return "it asks about something destructive or secret: the person answers that";
}

/** `true` when the request was this route's (answered, or refused). */
export async function handleAgentFanout(req: IncomingMessage, res: ServerResponse, path: string, url: URL, d: AgentFanoutDeps): Promise<boolean> {
  if (!path.startsWith(BASE)) return false;
  const no = (status: number, error: string): true => { d.json(res, { ok: false, error }, status); return true; };
  const refusal = agentCallerRefusal(req.socket.remoteAddress, req.headers);
  if (refusal) return no(403, refusal);
  const [rawId = "", verb = "", ...rest] = path.slice(BASE.length).split("/");
  let runId = "";
  try { runId = decodeURIComponent(rawId); } catch { /* an unreadable id is an unknown run */ }
  if (rest.length || (verb && !VERBS.has(verb))) return no(404, `no such call; use ${[...VERBS].join(", ")}, or none to read every repo`);
  const write = verb !== "" && verb !== "read";
  if (req.method !== (write ? "POST" : "GET")) return no(405, `${verb || "reading a run"} is a ${write ? "POST" : "GET"}`);
  const run = d.lead.runs().find((r) => r.runId === runId);
  if (!run) return no(404, "no fan-out with a lead has that id");
  const body = write ? await d.readJson(req) : null;
  const caller = String(url.searchParams.get("session") ?? body?.session ?? "");
  const lead = liveSession(d.sessions, run.lead.sessionId);
  if (!caller || !lead || liveSession(d.sessions, caller)?.id !== lead.id) return no(403, "only this run's lead session may use it: pass your own session id");

  const all = d.lead.targets(run);
  if (!verb) { d.json(res, overview(run, all, d, url.searchParams.get("brief") === "1")); d.lead.noteRead(runId, all); return true; }

  if (verb === "send") return send(run, all, body, d, res, no);
  const n = Number(write ? body?.target : url.searchParams.get("target"));
  const t = all.find((x) => x.n === n);
  if (!t) return no(400, `"target" is a repo's number, 1 to ${all.length}`);
  if (verb === "read" && (t.sessionId || t.asleep)) {
    const turns = Math.min(10, Math.max(1, Math.floor(Number(url.searchParams.get("turns")) || 1)));
    d.json(res, { ok: true, ...shown(t), turns: readTurns(docOf(t, d), turns, 20_000) });
    return true;
  }
  if (!t.sessionId) return no(409, `${t.repo}: its session is not open${t.detail ? ` (${t.detail})` : ""}`);
  if (d.sessions.get(t.sessionId)?.remoteControl === false) return no(409, `${t.repo}: the person switched remote control off for that session`);
  if (verb === "stop") {
    if (t.state !== "working") return no(409, `${t.repo}: no turn is running there`);
    const r = await d.stop(t.sessionId);
    d.json(res, { ok: r.ok, [r.ok ? "note" : "error"]: r.why }, r.ok ? 200 : 409);
    return true;
  }
  if (!t.box) return no(409, `${t.repo}: no choice box is open there`);
  if (body?.box !== t.box.id) return no(409, `${t.repo}: the question on its screen is not the one you read. Read it again`);
  const r = await d.answer(t.sessionId, Number(body?.choice), String(body?.why ?? ""), t.box.id);
  d.json(res, r.ok ? { ok: true } : { ok: false, error: r.reason ?? "not answered" }, r.ok ? 200 : 409);
  return true;
}

/** A target's conversation: the live session's, or its log on disk once the session closed itself. */
function docOf(t: LeadTarget, d: AgentFanoutDeps): TranscriptDoc | "unchanged" | null {
  if (t.sessionId) return d.sessions.getTranscript(t.sessionId);
  return t.asleep?.claudeSessionId ? archivedTranscript(t.asleep.cwd, t.asleep.claudeSessionId) : null;
}

/** A target as the lead sees it: `news` and `settledAt` are the host's own bookkeeping. */
function shown(t: LeadTarget): Omit<LeadTarget, "news" | "settledAt" | "asleep"> {
  const { news: _news, settledAt: _at, asleep: _row, ...rest } = t;
  return rest;
}

function overview(run: LeadRun, all: LeadTarget[], d: AgentFanoutDeps, brief: boolean): object {
  // One call must stay readable for a 36-repo sweep, so the replies share one allowance.
  const each = Math.min(1_500, Math.max(200, Math.floor(24_000 / Math.max(1, all.length))));
  return {
    ok: true,
    targets: all.map((t) => {
      const reply = t.state !== "starting" ? readTurns(docOf(t, d), 1, each)[0]?.reply : undefined;
      return { ...shown(t), ...(reply ? { lastReply: reply } : {}) };
    }),
    ...(brief && run.lead.payload.kind === "prompt" ? { brief: run.lead.payload.steps[0] } : {}),
    updatesLeft: Math.max(0, LEAD_NOTES_MAX - run.notes.length),
  };
}

async function send(run: LeadRun, all: LeadTarget[], body: any, d: AgentFanoutDeps, res: ServerResponse, no: (s: number, e: string) => true): Promise<true> {
  const text = typeof body?.text === "string" ? body.text.trim() : "";
  if (!text) return no(400, '"text" is what to send');
  // Typed as is into another agent's composer: a key press or claude's `!` (a shell line with no
  // permission box) would do what only the person may do there.
  if (/[\x00-\x08\x0b-\x1f\x7f-\x9f]/.test(text)) return no(400, '"text" holds control characters; send plain text');
  if (/^[!/]/.test(text)) return no(400, 'words only: a line starting with "!" or "/" is a command, and the person sends those');
  if (text.length > SEND_MAX) return no(400, `"text" is ${text.length} characters, and ${SEND_MAX} is the most`);
  const want: unknown = body?.targets;
  const picked = want === "all" ? all : Array.isArray(want) ? all.filter((t) => want.includes(t.n)) : [];
  if (!picked.length || (Array.isArray(want) && picked.length !== new Set(want).size)) return no(400, `"targets" is "all" or a list of repo numbers, 1 to ${all.length}`);
  const notSent: { n: number; repo: string; why: string }[] = [];
  const go: LeadTarget[] = [];
  for (const t of picked) {
    const why = sendRefusal(t) ?? askRefusal(d.sessions, t.sessionId!)
      ?? (d.sessions.get(t.sessionId!)?.remoteControl === false ? "the person switched remote control off for that session" : null)
      ?? await d.wake(t);
    if (why) notSent.push({ n: t.n, repo: t.repo, why }); else go.push(t);
  }
  if (go.length) {
    const r = await d.followUp(run.runId, text, go.map((t) => t.dir));
    if ("error" in r) return no(409, String(r.error));
  }
  d.json(res, {
    ok: go.length > 0, sentTo: go.map((t) => t.n), ...(notSent.length ? { notSent } : {}),
    ...(go.length ? { note: "on its way; you are told when it ends" } : { error: "sent to nobody" }),
  }, go.length ? 200 : 409);
  return true;
}

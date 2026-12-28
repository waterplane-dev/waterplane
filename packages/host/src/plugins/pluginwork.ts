/**
 * `PluginWorkApi` (plugin API 2.26): the work on this desktop as an in-repo extension may read it, and the two things it may
 * ask for. Wiring only: the work itself is `recentwork.ts`, a long text `pluginwrite.ts`.
 *
 * Every method is refused to an external plugin by a THROWN sentence, and answers empty (or a refusal sentence) once its
 * activation is switched off or replaced. Nothing here types into a session or answers a box.
 */
import type { PluginLastAnswer, PluginSessionNow, PluginWorkApi, SessionInfo, TranscriptDoc, TranscriptTurn } from "@waterplane/shared";
import { BRAND, promptFingerprint } from "@waterplane/shared";
import { isBlocked } from "../answergate.js";
import { conversationTabNames } from "../archive.js";
import { resolveBackend } from "../backends/index.js";
import { recentWork, type RecentWorkDeps } from "../recentwork.js";
import { withoutReminders } from "../recentwork/turnlog.js";
import { discoverTargets } from "../repos.js";
import { shownTitleForCwd } from "../reponames.js";
import type { PluginEntry, PluginRegistry } from "./pluginregistry.js";
import { tileSessionTitle } from "./plugintile.js";
import { writeFor, writerInfoOf } from "./pluginwrite.js";

/** How long one extension's call of another may take: a clip of several minutes is spoken in one. */
const PEER_CALL_MS = 10 * 60_000;

const hasTurns = (s: SessionInfo): boolean => { try { return resolveBackend(s.backend).caps.turns !== false; } catch { return false; } };

/** What one live session is doing. `working` includes one the host itself will carry on (a limit's reset, a retry, a
 *  sign-in): it does not wait for the next prompt. */
export function sessionNow(s: SessionInfo): PluginSessionNow {
  const p = s.prompt ?? null;
  const state = p || s.awaitingInput ? "asks" as const
    : s.turnActive || s.limit?.blocked || s.netRetry || s.signInWait ? "working" as const
      : s.asking ? "asks" as const : "done" as const;
  const since = state === "working" ? (s.turnActive ? s.turnStartedAt : s.limit?.blockedSince || s.signInWait?.since || s.lastTurnAt)
    // A box opens inside a turn, where the last silence may still be the one before it.
    : p || s.awaitingInput ? ((s.idleSince ?? 0) >= (s.turnStartedAt ?? 0) ? s.idleSince : null)
      : s.asking?.at ?? s.idleSince ?? s.lastTurnAt;
  return {
    id: s.id, title: tileSessionTitle(s), repoDir: s.cwd,
    repoName: shownTitleForCwd(s.cwd, s.title).split(" \u00b7 ")[0]!.trim() || s.cwd.split("/").pop() || s.cwd,
    state, since: since ?? null,
    box: p ? {
      question: p.ask ?? p.question,
      options: p.options.map((o) => ({ index: o.index, label: o.label })),
      fingerprint: promptFingerprint(p), multi: p.multi === true, personOnly: isBlocked(p),
    } : null,
  };
}

const RANK = { asks: 0, done: 1, working: 2 } as const;
export function sessionsNowOf(list: readonly SessionInfo[]): PluginSessionNow[] {
  return list.filter((s) => s.running && !s.companionOf && hasTurns(s)).map(sessionNow)
    .sort((a, b) => RANK[a.state] - RANK[b.state] || (b.since ?? 0) - (a.since ?? 0));
}

const said = (t: TranscriptTurn): boolean => t.blocks.some((b) => b.kind === "text" && b.text.trim());
/** The newest turn with an answer that is over: a turn still running, a command the CLI answered itself and the mark of a
 *  compaction are passed over. */
export function lastAnswerOf(doc: TranscriptDoc | "unchanged" | null, working: boolean, startedAt = 0): PluginLastAnswer | null {
  if (!doc || doc === "unchanged") return null;
  const turns = doc.turns.filter((t) => !t.local && !t.marker);
  // Not when the log's newest turn is older than the one that runs: the new prompt has not reached the log yet, or
  // a background report opened it, which the reader draws under the turn before.
  if (working && (turns.at(-1)?.sentAt ?? Infinity) >= startedAt - 5000) turns.pop();
  const t = turns.reverse().find(said);
  if (!t) return null;
  return {
    turnId: t.id, at: t.endedAt ?? t.sentAt ?? doc.updatedAt, ask: withoutReminders(t.prompt),
    blocks: t.blocks.map((b) => (b.kind === "text" ? { type: "text" as const, text: b.text } : { type: "other" as const })),
  };
}

/** `readFile`: a checkout's file through the API's own guards (`repoScope`). */
export function workApi(reg: PluginRegistry, e: PluginEntry, live: () => boolean, readFile: RecentWorkDeps["readFile"]): PluginWorkApi {
  const { sessions } = reg.deps, id = e.manifest.id, name = e.manifest.name;
  /** True while this activation counts; an external plugin's call throws. */
  const mine = (what: string): boolean => {
    if (!e.builtin) throw new Error(`${name} is not part of ${BRAND.displayName}: only an in-repo extension may ${what}`);
    return live();
  };
  const off = `${name} is switched off.`;
  return {
    recentWork: async (q) => (mine("read what was worked on") ? recentWork({
      targets: () => (reg.deps.targets ? reg.deps.targets() : discoverTargets(reg.deps.root)),
      readFile,
      working: () => new Set(sessions.list().filter((s) => s.turnActive && s.claudeSessionId).map((s) => s.claudeSessionId!)),
      names: () => conversationTabNames(sessions.list(), sessions.listClosed()),
    }, q) : []),
    sessionsNow: () => (mine("list what the sessions are doing") ? sessionsNowOf(sessions.list()) : []),
    lastAnswer: async (sid) => {
      if (!mine("read a session's last answer")) return null;
      const s = typeof sid === "string" ? sessions.get(sid) : null;
      return s && hasTurns(s) ? lastAnswerOf(sessions.getTranscript(sid, 0, "lite"), !!s.turnActive || !!s.prompt, s.turnStartedAt) : null;
    },
    write: async (req) => (mine("have a long text written")
      ? writeFor(id, { meter: (m) => reg.deps.meter(m), ...(reg.deps.complete ? { complete: reg.deps.complete } : {}) }, req)
      : { ok: false, why: off }),
    writerInfo: (writer) => (mine("ask who writes") ? writerInfoOf(writer) : { why: off }),
    callPlugin: async (pluginId, method, args) => {
      if (!mine("call another extension")) return { ok: false, error: off };
      if (pluginId === id) return { ok: false, error: `${name} cannot call itself` };
      if (reg.entries.some((x) => x.manifest.id === pluginId && !x.builtin)) return { ok: false, error: `"${pluginId}" is not part of ${BRAND.displayName}, so ${name} cannot call it` };
      return reg.call(pluginId, method, args, undefined, PEER_CALL_MS);
    },
  };
}

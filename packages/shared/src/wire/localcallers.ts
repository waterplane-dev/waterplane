/**
 * WHO used the local runner — `GET /api/localusage/callers`.
 *
 * `/api/ps` names what is loaded and never for whom, and a session's own model
 * is only half the answer: a claude session that runs a script against Ollama
 * uses it too, and so does a server that belongs to no session. The host reads
 * the callers off the runner's open connections (`host/localcallers.ts`).
 *
 * Every field that could not be read is ABSENT. A caller nobody could tell
 * apart is not in the list at all: a wrong session is worse than a missing one.
 */
export interface LocalCaller {
  /** `host` = the desktop app's own call (a summary, a warm-up). */
  kind: "session" | "program" | "host";
  /** Stable for one caller, for a list's key. */
  key: string;
  /** The session as it is known now: a reopened one's new id. */
  sessionId?: string;
  /** Claude's conversation id, so an ended session can still be read. */
  conversationId?: string;
  title?: string;
  /** Where it runs. */
  cwd?: string;
  /** What connected, when that was not the session's own CLI: `python bench.py`, never its arguments. */
  program?: string;
  /** Model → when it was last seen using it (epoch ms). Only uses a logged request confirms. */
  models: Record<string, number>;
  /** The last confirmed use whose model could not be told. */
  unknownAt?: number;
  /** The session's own assistant runs on this local model. */
  runsOn?: string;
  /** The session is open now. */
  live?: true;
  /** Connected at the newest reading. `model` is null while several are loaded. Connected is not yet "used", so a program is only listed once it was. */
  now?: { model: string | null };
}

export interface LocalCallersAvailable {
  available: true;
  /** Nothing before this was recorded. */
  since: number;
  /** Why callers cannot be read here (no lsof, no server log). Sessions that run on a local model are still listed. */
  why?: string;
  rows: LocalCaller[];
}
export type LocalCallersDoc = LocalCallersAvailable | { available: false; reason: string };

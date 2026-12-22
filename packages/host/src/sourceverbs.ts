/**
 * The two verbs a backend's own server can do instead of a key (plugin API 2.20): stop the turn
 * (`TurnSource.stop`) and run a typed command (`CommandSource.run`). Both fall back to what the host did
 * before: Esc, and typing. A backend without them never reaches a server here.
 */
import { channelUp, liveSourceFor } from "./livesources.js";

interface Writes { write(id: string, data: string): boolean }

export const stopsThroughSource = (id: string): boolean => {
  const l = liveSourceFor(id);
  return !!l && channelUp(l) && typeof l.sources.turns?.stop === "function";
};

/**
 * Stop the running turn: the CLI's server, else ONE Esc. The sentence says which, or why neither worked.
 * `escBlocker` is asked just before that Esc (never before the server): a sentence means the key is not sent.
 */
export async function stopTurn(sessions: Writes, id: string, escBlocker?: () => string | null): Promise<{ ok: boolean; why: string }> {
  const l = liveSourceFor(id);
  if (l && stopsThroughSource(id)) {
    try { if ((await l.sources.turns!.stop!(l.session)).ok) return { ok: true, why: "The running turn was stopped." }; } catch { /* Esc then */ }
  }
  const blocked = escBlocker?.();
  if (blocked) return { ok: false, why: blocked };
  return sessions.write(id, "\x1b") ? { ok: true, why: "The running turn was interrupted (one Esc)." }
    : { ok: false, why: "not stopped: that session takes no input" };
}

/** A plugin's words on their way to the phone: one line, no control characters, short. */
const words = (s: string): string => s.replace(/[\p{Cc}\s]+/gu, " ").trim().slice(0, 300);

/** Run a typed `/command` through the CLI's own server; null = type it. */
export function sourceCommand(id: string, text: string): Promise<{ ok: boolean; reason?: string } | null> | null {
  const l = /^\/\S/.test(text) ? liveSourceFor(id) : null;
  const run = l && channelUp(l) ? l.sources.commands?.run : undefined;
  if (!l || typeof run !== "function") return null;
  return Promise.resolve().then(() => run.call(l.sources.commands, l.session, text))
    .then((r) => (r ? { ok: r.ok === true, ...(typeof r.reason === "string" && r.reason ? { reason: words(r.reason) } : {}) } : null))
    .catch((e) => ({ ok: false, reason: words(e instanceof Error ? e.message : String(e)) }));
}

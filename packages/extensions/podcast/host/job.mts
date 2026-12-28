/**
 * The one job there is at a time, and the words about it. A job belongs to its `Run`: once stopped, whatever it was
 * waiting for comes back to nobody, and nothing of it is written any more.
 */
import type { AskedOn, Job } from "../shared/wire.mjs";
import { Refusal, sentenceOf } from "./refusal.mjs";

export type Step = "gathering" | "writing" | "speaking";
/** Thrown where a stopped run would go on. Said to nobody. */
class Stopped extends Error {}

export interface Run {
  readonly signal: AbortSignal;
  readonly what: "episode" | "deeper";
  /** Throws once the run was stopped. Asked after every wait and before every write. */
  live(): void;
  step(step: Step, done?: number, of?: number): void;
  /** The episode the run writes to, and what takes it back when the person stops it. */
  writes(episodeId: string, undo: () => void): void;
  /** Its failure is told by whoever waits for it, and the job is idle again instead of failed. */
  tellsItself(yes: boolean): void;
}

export interface Jobs {
  state(): Job;
  busy(): boolean;
  /** The episode a running job writes to. */
  writing(): string | null;
  /** Throws the sentence while one runs. */
  refuse(): void;
  /** Starts one, or refuses while one runs. Resolves when it is over: done, stopped, or the error that ended it. `on`: what a failure is about. */
  start(what: Run["what"], work: (run: Run) => Promise<void>, on?: AskedOn): Promise<"done" | "stopped" | Error>;
  /** A tap: stop it and take back what it wrote. Also clears a failure that was read. */
  cancel(): void;
  /** The extension goes off: stop it and leave its words where they are. */
  stop(): void;
}

export function createJobs(now: () => number, changed: () => void): Jobs {
  interface Mine { readonly stop: AbortController; job: Extract<Job, { state: "running" }>; undo: () => void; quiet: boolean }
  let on: Mine | null = null;
  let failed: Extract<Job, { state: "failed" }> | null = null;

  const refuse = (): void => {
    if (on) throw new Refusal(on.job.what === "episode" ? "An episode is being made right now. Wait for it, or stop it first." : "A chapter is being added to an episode right now. Wait for it, or stop it first.");
  };

  return {
    refuse,
    state: () => on?.job ?? failed ?? { state: "idle" },
    busy: () => on !== null,
    writing: () => on?.job.episodeId ?? null,
    async start(what, work, about) {
      refuse();
      const me: Mine = { stop: new AbortController(), job: { state: "running", step: "gathering", done: 0, of: 0, since: now(), what, episodeId: null }, undo: () => undefined, quiet: false };
      on = me; failed = null;
      changed();
      const live = (): void => { if (me.stop.signal.aborted) throw new Stopped(); };
      try {
        await work({
          signal: me.stop.signal, what, live,
          step(step, done = 0, of = 0) { live(); me.job = { ...me.job, step, done, of }; changed(); },
          writes(episodeId, undo) { me.job = { ...me.job, episodeId }; me.undo = undo; },
          tellsItself(yes) { me.quiet = yes; },
        });
        return "done";
      } catch (e) {
        if (me.stop.signal.aborted) return "stopped";
        if (!me.quiet) failed = { state: "failed", why: sentenceOf(e), at: now(), what, ...(about ? { on: about } : {}) };
        return e instanceof Error ? e : new Error("not an error");
      } finally {
        if (on === me) { on = null; changed(); }
      }
    },
    cancel() {
      const me = on;
      failed = null; on = null;
      me?.stop.abort();
      try { me?.undo(); } finally { changed(); }
    },
    stop() { on?.stop.abort(); on = null; },
  };
}

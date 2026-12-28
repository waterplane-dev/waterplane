/**
 * The line in front of the voice: one clip is made at a time, in the order they were asked for.
 *
 * A phone that starts another reading no longer wants the clips of the last one, so its asks for any other
 * reading are dropped the moment the new one's first ask arrives: those waiting, and the one being made, which is
 * ended. Only that FIRST ask drops: two unpaired devices, or two tabs of one phone, share a caller key, and if a
 * dropped one asking again dropped the other in turn, neither would ever get a clip made. Another phone's asks are
 * untouched. A voice sample ("hear it") is no reading: samples replace samples and readings replace readings,
 * never each other. An ask `behind` is nobody's reading (a sound file being made piece by piece): it runs only when
 * no other ask waits, drops nothing and is dropped by nothing but `stop` and its own maker's signal. Several files
 * made at once take turns here, piece for piece. Pure: no process, no clock.
 */
import { Refusal } from "./refusal.mjs";

/** What a dropped ask is rejected with. Not a sentence for a person: the phone that gets it has moved on. */
export const SUPERSEDED = "superseded";
/** Asks one phone may have waiting: it asks two ahead, so more than this is something gone wrong. */
export const MAX_WAITING = 6;
/** Readings of one caller remembered as not new. Far more than are ever read at once under one key. */
const KNOWN_READINGS = 16;

interface Ask {
  readonly caller: string;
  readonly reading: string;
  readonly sample: boolean;
  readonly behind: boolean;
  readonly stop: AbortController;
  readonly start: () => Promise<void>;
  readonly reject: (e: Error) => void;
}

export interface ClipQueue {
  /** Wait in line, then run `job`. Rejects with `SUPERSEDED`, or a sentence when this caller has too many waiting. */
  ask<T>(caller: string, reading: string, job: (signal: AbortSignal) => Promise<T>, sample?: boolean): Promise<T>;
  /** Run `job` when no ask of a person is waiting. One job is what a person's ask can wait for. `cancel` aborted:
   *  the job leaves the line, or is ended when it runs, and the promise rejects with `cancel`'s reason. */
  behind<T>(job: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal): Promise<T>;
  /** Is a clip being made or waited for? */
  busy(): boolean;
  /** Drop everything, ending what runs, with this sentence. */
  stop(why: string): void;
}

export function createQueue(maxWaiting = MAX_WAITING): ClipQueue {
  let waiting: Ask[] = [];
  let running: Ask | null = null;
  const known = new Map<string, string[]>();
  /** Is this the caller's first ask for this reading? */
  const isNew = (key: string, reading: string): boolean => {
    const seen = known.get(key) ?? [];
    if (seen.includes(reading)) return false;
    known.set(key, [...seen, reading].slice(-KNOWN_READINGS));
    return true;
  };

  const drop = (a: Ask, why: string) => { a.reject(new Refusal(why)); a.stop.abort(); };
  const next = () => {
    if (running) return;
    const a = waiting.splice(Math.max(0, waiting.findIndex((w) => !w.behind)), 1)[0];
    if (!a) return;
    running = a;
    // The next one starts when this one's work is really over, also when its asker was already told off.
    void a.start().finally(() => { running = null; next(); });
  };

  const enter = <T,>(ask: Pick<Ask, "caller" | "reading" | "sample" | "behind">, job: (signal: AbortSignal) => Promise<T>, cancel?: AbortSignal): Promise<T> =>
    new Promise<T>((resolve, reject) => {
      if (cancel?.aborted) { reject(cancel.reason); return; }
      const stop = new AbortController();
      const done = () => cancel?.removeEventListener("abort", cancelled);
      const entry: Ask = {
        ...ask, stop,
        reject: (e) => { done(); reject(e); },
        start: () => Promise.resolve().then(() => job(stop.signal)).then((v) => { done(); resolve(v); }, (e) => { done(); reject(e); }),
      };
      const cancelled = () => {
        waiting = waiting.filter((a) => a !== entry);
        reject(cancel!.reason);
        stop.abort();
      };
      cancel?.addEventListener("abort", cancelled, { once: true });
      waiting.push(entry);
      next();
    });

  return {
    behind: (job, cancel) => enter({ caller: "", reading: "", sample: false, behind: true }, job, cancel),
    ask<T>(caller: string, reading: string, job: (signal: AbortSignal) => Promise<T>, sample = false): Promise<T> {
      const first = isNew(`${sample ? "sample" : "reading"} ${caller}`, reading);
      const old = (a: Ask) => !a.behind && first && a.caller === caller && a.sample === sample && a.reading !== reading;
      for (const a of waiting.filter(old)) drop(a, SUPERSEDED);
      waiting = waiting.filter((a) => !old(a));
      if (running && old(running)) drop(running, SUPERSEDED);
      if (waiting.filter((a) => !a.behind && a.caller === caller).length >= maxWaiting) {
        return Promise.reject(new Refusal("This phone is already waiting for several clips. Try again in a moment."));
      }
      return enter({ caller, reading, sample, behind: false }, job);
    },
    busy: () => running !== null || waiting.length > 0,
    stop(why) {
      const all = waiting;
      waiting = [];
      for (const a of all) drop(a, why);
      if (running) drop(running, why);
    },
  };
}

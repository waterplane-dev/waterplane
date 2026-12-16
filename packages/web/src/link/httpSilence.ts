import type { WireHandle } from "./stallRecorder.ts";

/**
 * Is HTTP dead on the route in force while its socket lives?
 *
 * Seen on the APK's LAN route (2026-12-16): for four minutes every request hung with no byte sent
 * while the one WebSocket, opened earlier, ponged in 12 ms. The LAN route only ever fell back when
 * the SOCKET failed, so the app stayed on "cached copy" until a reload. The browser's connection
 * pool is per address, so moving to the tailnet address gets a fresh one.
 *
 * The rule: `SILENT_FUSES` desktop requests that STARTED after the last answer (or route move) all
 * ran out their fuse. One answer of any status clears it, so one slow endpoint never counts.
 * `linkStalls.ts` hands every request in through `watchSilence`.
 */
export const SILENT_FUSES = 2;

/** Only a relative `/api/` address rides the route in force: an absolute one names its own host
 *  (the LAN probe, another desktop), and anything else is the app's own files. */
export function ridesRoute(url: string): boolean {
  return url.startsWith("/api/");
}

export class HttpSilence {
  private since = -Infinity;
  private fuses = 0;
  /** Who is told (one: the LAN route, `lanLink.ts`). */
  heard: (() => void) | null = null;

  /** The route moved: what ran on the old one says nothing about the new one. */
  reset(now: number): void {
    this.since = now;
    this.fuses = 0;
  }

  /** A request ended. True when the route now counts as silent. */
  ended(e: { started: number; now: number; answered: boolean; fused: boolean }): boolean {
    if (e.started < this.since) return false;
    if (e.answered) { this.reset(e.now); return false; }
    if (!e.fused) return false; // a caller's cancel or a transport error, not a silence
    return ++this.fuses >= SILENT_FUSES;
  }
}

const silence = new HttpSilence();

/** `fn` runs when requests to the desktop go unanswered while its socket is healthy. One listener:
 *  the LAN route (`lanLink.ts`). */
export function onHttpSilent(fn: () => void): void { silence.heard = fn; }
/** The route moved: start counting afresh. */
export function httpRouteMoved(): void { silence.reset(Date.now()); }

/** `wire`, also judged for silence. `healthy`: is the socket up and ponging now? */
export function watchSilence(url: string, wire: WireHandle, healthy: (now: number) => boolean): WireHandle {
  if (!ridesRoute(url)) return wire;
  const started = Date.now();
  let ended = false;
  return {
    progress: wire.progress,
    end: (o) => {
      wire.end(o);
      if (ended) return;
      ended = true;
      const now = Date.now();
      if (silence.ended({ started, now, answered: o.answered, fused: o.fuseMs != null }) && healthy(now)) silence.heard?.();
    },
  };
}

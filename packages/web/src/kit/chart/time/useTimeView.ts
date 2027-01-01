/**
 * Which stretch of time the desktop's charts show: a span, how far back, and a zoom inside it. One of these per screen,
 * so every chart on it moves together. Zoomed, the desktop is asked again for just that stretch, in finer steps.
 */
import { useEffect, useRef, useState } from "react";
import { recordStart } from "./steps.ts";
import type { TimeSpan } from "./timeGeom.ts";
import { agentWindow, olderExists, spanMs, stepAgentWindow, type AgentSpanKey } from "../../../agentCount";
import { useRemoteResource, type RemoteResource } from "../../../useRemoteResource";

export interface TimeView {
  key: AgentSpanKey;
  /** Null is now, which moves on; else the instant the window ends at. */
  end: number | null;
  zoom: TimeSpan | null;
  setKey: (k: AgentSpanKey) => void;
  setZoom: (z: TimeSpan | null) => void;
  /** One window older or newer; newer past the present is now. */
  step: (dir: -1 | 1) => void;
  now: () => void;
}

export function useTimeView(first: AgentSpanKey = "24h"): TimeView {
  const [v, set] = useState<{ key: AgentSpanKey; end: number | null; zoom: TimeSpan | null }>({ key: first, end: null, zoom: null });
  return {
    ...v,
    setKey: (key) => set({ key, end: null, zoom: null }),
    setZoom: (zoom) => set((o) => ({ ...o, zoom })),
    step: (dir) => set((o) => ({ key: o.key, end: stepAgentWindow(o.end, spanMs(o.key), dir, Date.now()), zoom: null })),
    now: () => set((o) => ({ key: o.key, end: null, zoom: null })),
  };
}

const LIVE_MS = 60_000;
/** Over a month and more a step is hours long, and every read opens as many day files: a minute would show nothing new. */
const LONG_LIVE_MS = 10 * LIVE_MS;

/** What was asked for and did not arrive: another stretch (`span`), or the zoomed one in finer steps (`fine`). */
export type HistoryDoubt = "span" | "fine" | null;
/** A read that ended without an answer. With older data beside it, that data is what was on screen before. */
const failed = (r: { state: string; inflight: boolean }) => !r.inflight && (r.state === "error" || r.state === "offline");

/**
 * A recorded history for the view's window: `whole` is what the charts span, `doc` what they draw (the zoomed stretch once
 * it has arrived, the whole one until then: `coarse`). At the live edge it is read again every minute, as often as the
 * desktop writes, while somebody can see it. `enabled` false: nothing on the screen needs it.
 */
export function useHistory<T extends { from: number; to: number; oldest: number | null }>(
  name: string, view: TimeView, read: (from: number, to: number, signal: AbortSignal) => Promise<T>, enabled = true,
): { res: RemoteResource<T>; doc: T | null; whole: TimeSpan | null; older: boolean; coarse: boolean; doubt: HistoryDoubt; again: () => void } {
  const live = view.end === null;
  const res = useRemoteResource<T>(`${name}:${view.key}:${view.end ?? "now"}`, async (signal) => {
    const w = agentWindow(view.end, spanMs(view.key), Date.now());
    const d = await read(w.from, w.to, signal), start = recordStart(d);
    return start == null ? d : read(start, w.to, signal);
  }, { enabled, cache: live ? { shape: 1 } : false });
  const z = view.zoom;
  const fine = useRemoteResource<T | null>(`${name}:zoom:${z ? `${z.from}-${z.to}` : "none"}`, (signal) => (z ? read(z.from, z.to, signal) : Promise.resolve(null)), { enabled, cache: false });
  const reload = useRef(res.reload);
  reload.current = res.reload;
  const every = spanMs(view.key) > spanMs("7d") ? LONG_LIVE_MS : LIVE_MS;
  useEffect(() => {
    if (!enabled || !live || z) return;
    let read = Date.now();
    const look = () => { if (!document.hidden && Date.now() - read >= every - 1000) { read = Date.now(); reload.current({ quiet: true }); } };
    const t = setInterval(look, every);
    document.addEventListener("visibilitychange", look);
    return () => { clearInterval(t); document.removeEventListener("visibilitychange", look); };
  }, [enabled, live, z, every]);
  const whole = res.data;
  const close = z && fine.data && Math.abs(fine.data.from - z.from) < 2 && Math.abs(fine.data.to - z.to) < 2 ? fine.data : null;
  const doubt: HistoryDoubt = !whole ? null : failed(res) ? "span" : z && !close && failed(fine) ? "fine" : null;
  return {
    res, doc: close ?? whole, whole: whole && { from: whole.from, to: whole.to }, older: !!whole && olderExists(whole.from, whole.oldest),
    coarse: !!z && !close, doubt, again: () => (doubt === "fine" ? fine : res).reload({ quiet: true }),
  };
}

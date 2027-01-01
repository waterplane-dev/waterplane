/**
 * What the list needs beyond the desktop's pushes: the usage pace, read when the screen opens and kept, also over a
 * restart; and a copy of the desktop's work on this phone, so an app started without a connection still shows what was
 * there. Nothing of the demo is kept: its made-up work would stand in the real list.
 */
import type { Intent, WeekBurnStatus } from "@waterplane/shared";
import { api } from "../../api";
import { getResCache, putResCache } from "../../offlineCache";
import { refreshPeerJobs } from "../../peersSlot";
import { core, isDemo, watchConnStatus } from "../../sdk";
import { intentsToKeep } from "./dataLogic";
import { keptIntents, pace } from "./store";

const INTENTS = { key: "waiting:intents", shape: 1 };
/** The pace sheet keeps the same answer under this key: one copy. */
const PACE = { key: "weekburn:status", shape: 1 };
const KEEP_MS = 30_000;

async function readPace(): Promise<void> {
  if (core().conn.status !== "open") return;
  try { const p = await api.getWeekBurn(); pace.set(p); if (!isDemo()) void putResCache(PACE.key, PACE.shape, p); } catch { /* the last reading stays */ }
}

/** The screen opened: what only a question to the desktop can tell. */
export function readOnOpen(): void { void readPace(); refreshPeerJobs(); }

export function bootKeep(): () => void {
  const off = watchConnStatus((s) => { if (s === "open" && core().nav.overlay === "waiting") readOnOpen(); });
  if (isDemo()) return off;
  void getResCache<Intent[]>(INTENTS.key, INTENTS.shape).then((c) => { if (c && Array.isArray(c.value)) keptIntents.set(c.value); }).catch(() => undefined);
  void getResCache<WeekBurnStatus>(PACE.key, PACE.shape).then((c) => { if (c && !pace.get()) pace.set(c.value); }).catch(() => undefined);
  const saved: { of: readonly Intent[] } = { of: core().world.intents };
  const save = (): void => {
    const now = core().world.intents;
    if (now === saved.of) return;
    saved.of = now;
    void putResCache(INTENTS.key, INTENTS.shape, intentsToKeep(now));
  };
  const t = window.setInterval(save, KEEP_MS);
  const hide = (): void => { if (document.visibilityState === "hidden") save(); };
  document.addEventListener("visibilitychange", hide);
  return () => { off(); window.clearInterval(t); document.removeEventListener("visibilitychange", hide); };
}

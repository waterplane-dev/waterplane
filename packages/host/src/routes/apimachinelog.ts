/**
 * `GET /api/host/machine?from=&to=` — this desktop over a window (epoch ms; default the last hour): CPU, memory, disk,
 * GPU, which local models were loaded and what they answered, as `machinelog.ts` recorded it, in equal steps
 * (`shared/machinelog.ts`). Read-only. Not on the passive allowlist.
 */
import { MACHINE_KEEP_DAYS } from "@waterplane/shared";
import { machineLogSlot } from "../machinelog.js";
import { json } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

/** The widest window asked for, with room past the keep: a span-length limit, elapsed. */
const MAX_SPAN_MS = (MACHINE_KEEP_DAYS + 10) * 24 * 3_600_000;

export const MACHINE_LOG_ROUTES: readonly ApiEntry[] = [
  route("GET", "/api/host/machine", async ({ res, url }) => {
    const log = machineLogSlot.peek();
    if (!log) { json(res, { ok: false, error: "This desktop does not record its readings (switched off, or the host is still starting)." }, 503); return true; }
    const now = Date.now();
    const num = (k: string) => { const v = Number(url.searchParams.get(k)); return Number.isFinite(v) && v > 0 ? v : null; };
    const to = Math.min(num("to") ?? now, now + 60_000), from = num("from") ?? to - 3_600_000;
    if (!(from < to) || to - from > MAX_SPAN_MS) { json(res, { ok: false, error: `from must be before to, and at most ${MACHINE_KEEP_DAYS + 10} days apart.` }, 400); return true; }
    json(res, await log.history(from, to));
    return true;
  }),
];

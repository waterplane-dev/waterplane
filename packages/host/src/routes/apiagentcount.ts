/**
 * `GET /api/host/agentcount?from=&to=` — how many agents ran at once on this
 * desktop over a window (epoch ms; default the last hour), as `agentcountlog.ts`
 * recorded it, cut into equal steps (`shared/agentcount.ts`). Read-only. Not on
 * the passive allowlist (`passive.ts` default-denies): a kids' device has no use
 * for it.
 */
import { AGENT_KEEP_DAYS } from "@waterplane/shared";
import { agentCountSlot } from "../agentcountlog.js";
import { json } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

/** The widest window asked for, with room past the keep: a span-length limit, elapsed. */
const MAX_SPAN_MS = (AGENT_KEEP_DAYS + 10) * 24 * 3_600_000;

export const AGENT_COUNT_ROUTES: readonly ApiEntry[] = [
  route("GET", "/api/host/agentcount", async ({ res, url }) => {
    const log = agentCountSlot.peek();
    if (!log) { json(res, { ok: false, error: "This desktop is not recording the agent count (a doctor run, or the host is still starting)." }, 503); return true; }
    const now = Date.now();
    const num = (k: string) => { const v = Number(url.searchParams.get(k)); return Number.isFinite(v) && v > 0 ? v : null; };
    const to = Math.min(num("to") ?? now, now + 60_000);
    const from = num("from") ?? to - 3_600_000;
    if (!(from < to) || to - from > MAX_SPAN_MS) { json(res, { ok: false, error: `from must be before to, and at most ${AGENT_KEEP_DAYS + 10} days apart.` }, 400); return true; }
    json(res, await log.history(from, to));
    return true;
  }),
];

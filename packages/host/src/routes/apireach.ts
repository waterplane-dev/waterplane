/**
 * The reach guard's two routes (`reachguard.ts`):
 *
 *  - `GET /api/host/outages` — the outage log for *This desktop*. Not on the
 *    passive allowlist (`passive.ts` default-denies): a kids' device has no
 *    use for the desktop's outages.
 *  - `POST /api/host/reach-guard/poke` — LOCAL PROCESS ONLY, and not a browser
 *    (`agentCallerRefusal`: loopback, not proxied, no `Origin`/`Sec-Fetch-Site`).
 *    The body is never read: the host re-reads the guard's own state file and
 *    pushes or resolves from that. 204 either way.
 */
import { agentCallerRefusal } from "../agentintents.js";
import { onGuardPoke, readOutageReport } from "../reachguard.js";
import { json } from "./apiio.js";
import { route, type ApiEntry } from "./apitable.js";

export const REACH_ROUTES: readonly ApiEntry[] = [
  route("GET", "/api/host/outages", async ({ res }) => {
    json(res, await readOutageReport());
    return true;
  }),
  route("POST", "/api/host/reach-guard/poke", async ({ req, res }, ctx) => {
    const refused = agentCallerRefusal(req.socket.remoteAddress, req.headers);
    if (refused) { json(res, { ok: false, error: refused }, 403); return true; }
    req.resume();
    try {
      const { notify, resolveAttention } = ctx;
      if (notify && resolveAttention) await onGuardPoke({ notify, resolveAttention: (k, n) => { resolveAttention(k, n); } });
    } catch { /* a poke must never break the host */ }
    res.writeHead(204).end();
    return true;
  }),
];

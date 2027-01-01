/**
 * The jobs this desktop sent to another one, read off its ledger (`GET /api/peerjobs`, trusted path, read-only) and
 * handed to the Backlog as plain rows (`peersSlot.ts`). Read when a session starts or stops waiting for a job, when the
 * Backlog opens, once a minute while a job is open, and when the link comes up on a phone that has seen one: most
 * desktops never send a job, and are not asked. The rows are not cached: one names the asker's prompt, and its state is
 * only true while it is fresh.
 */
import { api } from "../../api";
import { activeHost } from "../../hosts";
import { getResCache, putResCache } from "../../offlineCache";
import { peerJobs, type PeerJobsDoor } from "../../peersSlot";
import { core, watchConnStatus } from "../../sdk";
import type { WaitingPeerJob } from "../../waiting";
import { openPeerSession, pairableHosts } from "./actions";
import { noHostText, peerTagFacts, peerWaitSign, waitingJobOf } from "./logic";

const LOOK_MS = 10_000;
const AGAIN_MS = 60_000;
const SEEN = { key: "peerjobs:seen", shape: 1 };
const look = { at: 0, sign: "", busy: false, seen: false };

export async function readPeerJobs(): Promise<void> {
  if (look.busy || core().conn.status !== "open") return;
  look.busy = true;
  look.at = Date.now();
  try {
    const rows = await api.peerJobs(), now = Date.now();
    peerJobs.set(rows.map((r) => waitingJobOf(r, now)));
    if (rows.length && !look.seen) { look.seen = true; void putResCache(SEEN.key, SEEN.shape, true); }
  }
  catch { /* the last reading stays; the Backlog says how old things are */ }
  finally { look.busy = false; }
}

/** The job's session on the other desktop. False when this device does not know that desktop: said in a toast. */
function openJob(j: WaitingPeerJob): boolean {
  const tag = peerTagFacts({ peerWait: {
    peer: j.peer, jobId: j.jobId, state: j.state, since: j.since,
    ...(j.peerSessionId ? { peerSessionId: j.peerSessionId } : {}), ...(j.peerBase ? { peerBase: j.peerBase } : {}),
  } }, pairableHosts(), activeHost()?.id ?? null, Date.now());
  if (!tag?.target) { core().say.toast(noHostText(j.peer)); return false; }
  openPeerSession(tag, j.peer);
  return true;
}

export const peerJobsDoor: PeerJobsDoor = { refresh: () => void readPeerJobs(), open: openJob };

export function bootPeerJobs(): () => void {
  const off = watchConnStatus((s) => { if (s === "open" && look.seen) void readPeerJobs(); });
  void getResCache<boolean>(SEEN.key, SEEN.shape).then((c) => { if (c?.value) { look.seen = true; void readPeerJobs(); } }).catch(() => undefined);
  const t = window.setInterval(() => {
    if (document.visibilityState !== "visible") return;
    const sign = peerWaitSign(core().world.sessions);
    const open = peerJobs.get().some((j) => !j.closed);
    if (sign === look.sign && !(open && Date.now() - look.at >= AGAIN_MS)) return;
    look.sign = sign;
    void readPeerJobs();
  }, LOOK_MS);
  return () => { off(); window.clearInterval(t); };
}

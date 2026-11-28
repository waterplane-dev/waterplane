/**
 * **Words typed on a `pending:<createAck>` screen that nothing can reach any more** — the decision
 * loop, over effects the caller hands in.
 *
 * A draft is keyed by the screen it was written on, and a pending screen's id
 * lives only as long as its queued create: the X drops it, a retry mints a new
 * one, and an open acked while the person stood elsewhere is adopted without
 * them (`adoptPendingSession` carries the draft only from the screen on top).
 * In each case the words stayed under an id no screen will ever load again —
 * reported 2026-11-12 as words written offline after `+ now` that were simply
 * gone. So a draft under a pending id that `isLive` no longer names becomes a
 * PAD NOTE, and is cleared only once the pad holds it; a refusal leaves it
 * where it is to be tried again. `pending:later:` is excluded: that screen is
 * per repo and finds its draft again by design.
 *
 * `outbox.ts`'s `rescueStrandedPendingDrafts` reads the drafts and adoptions once and passes its own
 * `saveDraft` and `rescueAuto`; the calls happen here in the same order, one draft at a time.
 */
import { draftToRescue, RESCUE_WHY } from "@waterplane/shared";
import type { RescueOutcome } from "../../rescueFile.ts";
import { parsePendingId } from "./pendingId.ts";
import { adoptedSession, type Adoptions } from "./adoptions.ts";

export interface StrandedEffects {
  /** Does a screen still stand on this pending id? */
  isLive: (screenId: string) => boolean;
  /** The repo the pending screen was for, if known. */
  cwdOf: (screenId: string) => string | undefined;
  /** `outbox.ts`'s `saveDraft` (redirects a write on an adopted pending id to its session); `false` = refused. */
  saveDraft: (sessionId: string, text: string) => boolean;
  /** `outbox.ts`'s `rescueAuto`: file the words as a held backlog row, else the pad. */
  rescue: (p: { text: string; steps?: string[]; cwd?: string | null; why: string }) => RescueOutcome;
}

export type StrandedTally = {
  moved: number;
  refused: number;
  adopted: { sessionId: string; n: number }[];
  filed: { cwd: string; n: number; offline: boolean }[];
};

export function rescueStranded(drafts: Readonly<Record<string, string>>, adoptions: Adoptions, fx: StrandedEffects): StrandedTally {
  let moved = 0, refused = 0;
  const adopted: { sessionId: string; n: number }[] = [];
  const filed: { cwd: string; n: number; offline: boolean }[] = [];
  for (const [id, text] of Object.entries(drafts)) {
    if (!parsePendingId(id) || fx.isLive(id)) continue;
    const keep = draftToRescue(text, "");
    if (!keep) { fx.saveDraft(id, ""); continue; }
    // The session DID open: the words belong in its draft box, not on the pad.
    const sid = adoptedSession(adoptions, id);
    if (sid) {
      if (fx.saveDraft(id, text)) {
        const hit = adopted.find((a) => a.sessionId === sid);
        if (hit) hit.n++; else adopted.push({ sessionId: sid, n: 1 });
      } else refused++;
      continue;
    }
    // Never opened: the words go to THAT repo's backlog as a rescued row (`rescueFile.ts`),
    // and the draft is cleared only once the row is queued (or the pad holds it).
    const out = fx.rescue({ ...keep, cwd: fx.cwdOf(id), why: RESCUE_WHY.neverOpened });
    if (out.where === "pad" && out.refusal) { refused++; continue; }
    fx.saveDraft(id, "");
    if (out.where === "pad") { moved++; continue; }
    const hit = filed.find((f) => f.cwd === out.cwd);
    if (hit) { hit.n++; hit.offline ||= out.offline; } else filed.push({ cwd: out.cwd, n: 1, offline: out.offline });
  }
  return { moved, refused, adopted, filed };
}

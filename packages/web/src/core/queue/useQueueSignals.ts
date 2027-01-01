import { useEffect } from "react";
import { noteStuckSends } from "../../link";
import { setReloadGuard } from "../../ws";
import { annotatorBusy } from "../../features/images";
import { useStore } from "../../sdk/store";
import { confirmedDone, filed } from "../../waiting";
import { waitingListNow } from "../../waitingWork";
import { notDelivered } from "../waitingCounts";
import type { QueueApi } from "./useQueue";

export interface UseQueueSignalsCtx {
  allBufsRef: QueueApi["uploads"]["allBufsRef"];
}

/**
 * What the queue tells the rest of the page: the stuck-sends count for the
 * connection strip, and the reload veto while words or markup exist nowhere
 * else (docs/notes/app-architecture.md). Two of App's effects, verbatim and in
 * their order.
 */
export function useQueueSignals(ctx: UseQueueSignalsCtx) {
  const { allBufsRef } = ctx;
  /**
   * The connection strip's one red reading: sends that gave up and that nobody
   * has dealt with.
   *
   * PUSHED into `link.ts` rather than read out of the queue by it, which is the
   * rule that file states about itself: it is POSTed to the host once a minute
   * and prompt text is not telemetry, so it may hold the number and never the
   * rows. Counted in the Backlog's own reading, after every render of App: a
   * message somebody dealt with is out of it by itself (the two marks, for a tap nothing else tells App about).
   */
  useStore(filed); useStore(confirmedDone);
  useEffect(() => { noteStuckSends(notDelivered(waitingListNow()).length); });

  // The watchdog's hard reload is safe for everything the app persists — and
  // fatal for the one thing it cannot: an image being marked up exists only as
  // canvas state until it is sent. Veto the reload while that is on screen (or
  // while a batch is still being encoded and parked); the socket is not worth
  // the user's markup, and the watchdog re-arms itself. Both halves read live.
  useEffect(() => {
    setReloadGuard(() => annotatorBusy() || allBufsRef.current.size > 0);
    return () => setReloadGuard(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- mount-only: the guard closure reads `allBufsRef` live, so it never needs re-arming
  }, []);
}

/**
 * What stands beside a line that says "this copy is old" or "this could not be read": a sign that something is being
 * tried, and the one tap that tries again. PURE; `ReadAgain.tsx` draws it.
 *
 *  - a read is out: the spinner alone, since a second tap would ask the same question twice;
 *  - the link is up and nothing is out: `refresh`;
 *  - the link is down: the app keeps dialling by itself, so it says so, and `refresh` dials at once instead of waiting
 *    out a dial that hangs. The read itself follows on its own when the link is back (`useRemoteResource`).
 */
export interface ReadAgainView { spin: boolean; words: string | null; verb: string | null }

export const READ_AGAIN = "refresh";

export function readAgainView(i: { online: boolean; inflight: boolean; tapped: boolean }): ReadAgainView {
  if (!i.online) return { spin: true, words: i.tapped ? "trying now…" : "connecting…", verb: i.tapped ? null : READ_AGAIN };
  return i.inflight ? { spin: true, words: null, verb: null } : { spin: false, words: null, verb: READ_AGAIN };
}

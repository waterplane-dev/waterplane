/** The backlog feature's pure half: what it says about a run of the assessment. Pinned by `logic.test.mjs`. */
import type { AssessRun } from "@waterplane/shared";
import type { GoThroughState } from "../../waitingWork.ts";

/** The receipt for a run of `assess.run`, scoped or whole. */
export function assessRunToast(scoped: readonly string[] | undefined): string {
  return scoped
    ? `reading the repo to judge ${scoped.length === 1 ? "this one" : `these ${scoped.length}`} — this takes a while; the proposal lands here`
    : "reading the repo — this takes a while; the proposal lands here";
}

/** Each repo's run as the Backlog's one link about it: going, found something nobody has decided on, failed, or nothing. */
export function goThroughStates(runs: ReadonlyMap<string, Pick<AssessRun, "status">>): Map<string, GoThroughState> {
  return new Map([...runs].map(([dir, r]): [string, GoThroughState] => [dir, r.status === "running" ? "running" : r.status === "done" ? "undecided" : r.status === "failed" ? "failed" : "none"]));
}

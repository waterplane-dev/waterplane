/** "Ask Claude to go through these", for the Backlog's link (`waitingWork.ts` `goThrough`): what it says per repo, and its two taps. */
import { goThrough } from "../../waitingWork";
import { openAssessResult, runAssessment } from "./actions";
import { goThroughStates } from "./logic";
import { assessRuns } from "./store";

export function bootGoThrough(): () => void {
  const say = (): void => {
    const states = goThroughStates(assessRuns.get());
    // Quiet: the link itself says that Claude is at it. It reads the repo and suggests; nothing changes before a person approves it.
    goThrough.set({ states: () => states, ask: (repo, ids) => runAssessment(repo.worktreePath, ids, null, true) != null, see: openAssessResult });
  };
  say();
  const off = assessRuns.subscribe(say);
  return () => { off(); goThrough.set(null); };
}

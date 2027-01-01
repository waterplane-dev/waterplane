/** The one item of "use up the week", and what it says in the list of one repo. */
import { when } from "./times.ts";
import type { WaitingInput, WaitingItem } from "./types.ts";
import { cut } from "./whyNot.ts";

export const PACE_TITLE = "Use up the week";
export function paceLine(p: NonNullable<WaitingInput["pace"]>, now: number): string {
  const n = p.running.length;
  if (n) return `at work in ${n} repo${n === 1 ? "" : "s"}`;
  const at = p.plan?.startAt;
  const often = p.prefs.recurring ? "every week" : "this week only";
  return at && at > now ? `next ${when(at, now)}, ${often}` : often;
}

/** R-automation-076: in the list of one repo the pace item says what it does there. */
export function inOneRepo(items: readonly WaitingItem[], repo: string | null, now: number): readonly WaitingItem[] {
  if (!repo) return items;
  return items.map((it) => {
    const p = it.pace;
    if (!p) return it;
    const r = p.running.find((x) => x.repoDir === repo);
    const added = r?.posted ? `${r.posted} item${r.posted === 1 ? "" : "s"} added here` : "";
    const line = !r ? `picked here, ${paceLine({ ...p, running: [] }, now)}`
      : r.live ? `at work here${added ? `, ${added}` : ""}`
        : r.stoppedText ? `stopped here: ${cut(r.stoppedText, 50)}` : added || "done here for this week";
    return { ...it, line };
  });
}

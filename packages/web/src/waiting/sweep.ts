/**
 * One prompt to several repos, told by its repos: the item that made them is settled the moment they exist. While a
 * repo starts or runs it is running. While none does and some are left, it stands where what holds the next one puts it.
 */
import { ORIGIN_FANOUT_TARGET, type FanoutRun, type Intent } from "@waterplane/shared";
import { failedAt, finished, intentGroup, isSettled, type Placed } from "./group.ts";
import { finishedLine, intentLine, type LineWorld } from "./line.ts";
import { ago } from "./times.ts";
import type { WaitingGroup, WaitingOutcome } from "./types.ts";

export interface SweepPlace extends Placed<WaitingGroup> {
  /** The repo whose turn is next, while none is at work. */
  next?: Intent;
}

const count = (run: FanoutRun, ...states: readonly string[]): number => run.targets.filter((t) => states.includes(t.status)).length;

/** Null = it has no repos yet: then its own item says what it waits for. */
export function sweepPlace(run: FanoutRun, intents: readonly Intent[], o: { now: number; putAway: boolean; auto?: boolean | null }): SweepPlace | null {
  if (!run.targets.length) return null;
  const failed = count(run, "failed");
  if (failed + count(run, "done") === run.targets.length) return failed ? failedAt(run.finishedAt ?? run.startedAt, o.now, o.putAway) : finished("done");
  if (count(run, "starting", "running")) return { group: "running" };
  const next = intents.find((i) => i.groupId === run.id && i.origin === ORIGIN_FANOUT_TARGET && !isSettled(i));
  return next ? { ...intentGroup(next, o), next } : null;
}

export function sweepLine(run: FanoutRun, p: { group: WaitingGroup; outcome?: WaitingOutcome; next?: Intent }, w: LineWorld): string {
  const n = run.targets.length, over = count(run, "done", "failed");
  const at = run.finishedAt ?? run.startedAt;
  if (p.next) {
    const line = intentLine(p.next, p, w);
    if (!over) return line;
    // "added 2 h ago" is no reason: then the count alone is the news.
    return `${over} of ${n} repos finished${line.startsWith("added") ? "" : `, next: ${line}`}`;
  }
  if (p.group === "running") return `${over} of ${n} repos finished`;
  const failed = count(run, "failed");
  return failed ? `${failed} of ${n} repos failed, ${ago(at, w.now)}` : finishedLine(p.outcome ?? "done", at, w.now);
}

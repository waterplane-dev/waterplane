/** A job sent to another desktop: its group and its line. */
import { failedAt, finished, type Placed } from "./group.ts";
import { NAME_MAX, finishedLine, quoted } from "./line.ts";
import { ago, since } from "./times.ts";
import type { WaitingGroup, WaitingOutcome, WaitingPeerJob } from "./types.ts";
import { cut, whyNot } from "./whyNot.ts";

/** `unreachable` is no verdict: the job may well be running there, and nobody here can see how it ends. */
const PEER_GROUP: Record<WaitingPeerJob["state"], "running" | "self" | "notrun" | "done"> = {
  queued: "self", waiting: "self", limit: "self", running: "running", unreachable: "running",
  failed: "notrun", refused: "notrun", done: "done",
};

export function peerGroup(j: WaitingPeerJob, now: number): Placed<WaitingGroup> {
  const g = (PEER_GROUP as Partial<Record<string, (typeof PEER_GROUP)["done"]>>)[j.state] ?? "self";
  if (g === "done") return finished("done");
  if (g === "notrun") return failedAt(j.endedAt ?? j.since, now, false);
  return j.closed ? finished("calledoff") : { group: g };
}

export function peerLine(j: WaitingPeerJob, p: { group: WaitingGroup; outcome?: WaitingOutcome }, now: number): string {
  const on = `on ${cut(j.peer, NAME_MAX)}`;
  const at = j.endedAt ?? j.since;
  switch (p.group) {
    case "running": return j.state === "unreachable" ? `${quoted(j.peer)} cannot be reached, so its end is not known` : `${on} since ${since(j.since, now)}`;
    case "self": return j.state === "limit" ? `${on}, when the usage limit resets` : `${on}, when it is free`;
    case "notrun": {
      const why = j.detail ? whyNot(j.detail) : j.state === "refused" ? "said no" : "it failed there";
      return `${on}: ${why}, ${ago(at, now)}`;
    }
    default: return `${finishedLine(p.outcome ?? "done", at, now)} ${on}`;
  }
}

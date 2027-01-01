/** Putting things in order: a row moved in a list, and what that means for the messages of one session in the send queue. */
import type { OutboxEntry } from "../../outbox";
import type { WaitingItem } from "../../waiting/index.ts";

/** `keys` with the one at `from` standing at `to`. */
export function moved(keys: readonly string[], from: number, to: number): string[] {
  const out = [...keys];
  if (from < 0 || from >= out.length || to < 0 || to >= out.length) return out;
  out.splice(to, 0, ...out.splice(from, 1));
  return out;
}

/** What is not sent yet, per session or piece of work it goes to, in the order it goes out. */
export interface Lane { id: string; entry: OutboxEntry; items: WaitingItem[] }
const entryOf = (it: WaitingItem): OutboxEntry | null => (it.row?.subject.source === "queue" ? it.row.subject.entry : null);
export function lanesOf(items: readonly WaitingItem[], outbox: readonly OutboxEntry[]): Lane[] {
  const at = new Map(outbox.map((e, i) => [e.ackId, i]));
  const place = (it: WaitingItem) => at.get(it.id) ?? outbox.length;
  const out = new Map<string, Lane>();
  for (const it of [...items].sort((a, b) => place(a) - place(b))) {
    const entry = entryOf(it);
    if (!entry) continue;
    const lane = out.get(entry.sessionId) ?? { id: entry.sessionId, entry, items: [] };
    lane.items.push(it);
    out.set(lane.id, lane);
  }
  return [...out.values()];
}

/** One on its way to the desktop right now, and one that gave up, stay where they are. */
export const canMove = (it: WaitingItem): boolean => entryOf(it)?.status === "queued";

/**
 * The single steps up (`moveQueued(id, -1)`) that bring one session's entries into the order of `want`. Each message
 * takes the pictures it names along, which are entries of their own in front of it; everything else keeps its seat.
 */
export function laneSteps(lane: readonly string[], want: readonly { id: string; files: readonly string[] }[]): string[] {
  const here = new Set(lane);
  const order = want.flatMap((w) => [...w.files, w.id]).filter((id) => here.has(id));
  const moves = new Set(order);
  const next = order[Symbol.iterator]();
  const target = lane.map((id) => (moves.has(id) ? next.next().value! : id));
  const now = [...lane], steps: string[] = [];
  target.forEach((id, i) => {
    for (let j = now.indexOf(id); j > i; j--) { steps.push(id); now[j] = now[j - 1]!; now[j - 1] = id; }
  });
  return steps;
}

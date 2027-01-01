/** Verbs of the list of notes that could not leave the pad. The moving itself is the queue's (`core/queue/usePadMove.ts`), which binds here. */
import { core } from "../../sdk";
import { sameLeft } from "./logic";
import { padLeft, type PadLeft } from "./store";

interface Mover { retry(): Promise<void>; putAway(): void }
const bound: { mover: Mover | null } = { mover: null };
export function bindPadLeft(mover: Mover): () => void {
  bound.mover = mover;
  return () => { bound.mover = null; };
}

export function setPadLeft(next: PadLeft): void {
  if (!sameLeft(padLeft.get(), next)) padLeft.set(next);
}

export function openPadLeft(): void {
  core().say.track("overlay:padleft");
  core().nav.open("pad");
}

/** Ends when the desktop has answered, or could not be asked. */
export async function tryPadAgain(): Promise<void> {
  core().say.track("action:padleft.retry");
  await bound.mover?.retry();
}

export function putAwayUnread(): void {
  core().say.track("action:padleft.putaway");
  if (!bound.mover) return;
  bound.mover.putAway();
  setPadLeft({ ...padLeft.get(), unread: null });
}

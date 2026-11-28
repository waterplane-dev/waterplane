/**
 * The send queue as a store, so a component far from App can read it
 * (`useQueueEntries()` in the SDK) without App re-plumbing the list.
 *
 * **The store is the truth.** `createStore.set` assigns before it returns, so
 * the flusher, which runs on the line after a send is queued, reads the new
 * row at once; a React updater would apply later and hide it. `outboxRef`
 * below is a read-only view of `outboxStore.get()`: handlers keep reading
 * `outboxRef.current`, nothing can assign it.
 *
 * `writeOutbox` is the ONE writer — `saveOutbox → outboxStore.set →
 * reportShellQueueDepth → publishRelayPlan`, in that order — and it never sets
 * through an updater function: one writer computes the next list from the
 * current one, then writes it (one writer, one derivation). The seed below is
 * the only other `set`.
 *
 * Seeded by the hook on its first render rather than at import, because
 * `outbox.ts` reads `localStorage` and the SDK's hooks (which import this) are
 * also imported by node tests that have none.
 */
import { createStore } from "../../sdk/store.ts";
import type { SendBlockReason } from "@waterplane/shared";
import type { OutboxEntry } from "../../outbox";

export const outboxStore = createStore<OutboxEntry[]>([]);

/** The queue as handlers read it: always the store's current list, never assignable. */
export const outboxRef: { readonly current: OutboxEntry[] } = {
  get current() { return outboxStore.get(); },
};

/**
 * When the last write of the queue to localStorage was refused (quota, private
 * mode), or null while the last write held. The queue itself keeps working in
 * memory either way — this only says the on-disk copy is stale, so a reload
 * would lose what is queued. `writeOutbox` is its one writer; nothing words it
 * yet.
 */
export const persistFailedAtStore = createStore<number | null>(null);

/**
 * Which rung of the ladder refused each queued entry, by ackId — the flusher's
 * own verdict, written by `flushOutbox` and nowhere else.
 */
export const blockedStore = createStore<ReadonlyMap<string, SendBlockReason>>(new Map());

/**
 * How many of this queue's rows the background relay had sent, as of the last claim
 * (`relayOwner.ts`) — null when it sent none. The reconnect question words it
 * ("sent from the background: N"); the claim in `useQueue` is its one writer.
 */
export const relaySentStore = createStore<number | null>(null);

let seeded = false;
/** Load the persisted queue into the store, once per page. */
export function seedOutbox(load: () => OutboxEntry[]): void {
  if (seeded) return;
  seeded = true;
  outboxStore.set(load());
}

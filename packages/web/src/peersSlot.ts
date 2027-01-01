/**
 * Where the Hosts sheet finds the peers sheet. Features never import each
 * other (`local/feature-boundary`), so `features/peers` hands its component to
 * this top-level slot at boot and `features/hosts` draws whatever is in it —
 * the same shape as `sessionBudgetDoor.ts`. Empty (a build without the
 * feature) ⇒ the Hosts sheet draws no entry.
 */
import type { ComponentType } from "react";
import { createStore, useStore } from "./sdk/store.ts";
import type { WaitingPeerJob } from "./waiting/index.ts";

export interface PeersSheetProps { onClose: () => void }

const slot = createStore<{ Sheet: ComponentType<PeersSheetProps> } | null>(null);

export function setPeersSheet(Sheet: ComponentType<PeersSheetProps> | null): void {
  slot.set(Sheet ? { Sheet } : null);
}

export function usePeersSheet(): ComponentType<PeersSheetProps> | null {
  return useStore(slot)?.Sheet ?? null;
}

/**
 * Jobs this desktop sent to another one, as plain rows: `features/peers` reads the ledger and writes them here, the
 * Backlog screen turns each into an item. Empty ⇒ no such items. A failed read keeps what was last read.
 */
export const peerJobs = createStore<readonly WaitingPeerJob[]>([]);

/** What the feature can do with them. `open`: the job's session on the other desktop; false = nothing opened (it said why). */
export interface PeerJobsDoor { refresh: () => void; open: (job: WaitingPeerJob) => boolean }
const door = createStore<PeerJobsDoor | null>(null);

export function setPeerJobsDoor(d: PeerJobsDoor | null): void { door.set(d); }
export const refreshPeerJobs = (): void => door.get()?.refresh();
export const openPeerJob = (job: WaitingPeerJob): boolean => door.get()?.open(job) ?? false;

/**
 * Which `/effort ultracode` and `/fast` sends the footer has not answered yet, per session. A module store: turning
 * fast on closes the popover, and reopening it must not offer the same send again.
 */
import { createStore, useStoreSelect } from "../../sdk/store.ts";

const WAIT_MS = 30_000;
export interface Asked { from: boolean | undefined; at: number }
const asked = createStore<Readonly<Record<string, Asked>>>({});

export function markAsked(key: string, from: boolean | undefined): void {
  const at = Date.now();
  asked.set((m) => ({ ...m, [key]: { from, at } }));
  setTimeout(() => asked.set((m) => {
    if (m[key]?.at !== at) return m;
    const { [key]: _gone, ...rest } = m;
    return rest;
  }), WAIT_MS);
}

export const useAsked = (key: string): Asked | null => useStoreSelect(asked, (m) => m[key] ?? null);

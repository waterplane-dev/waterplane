/**
 * The install allow-list's in-memory copy: ONE store, seeded lazily by its loader and re-read
 * (`reread`) on every write here and every copy adopted from another phone (the settings event).
 * The loader is handed in so a node test can run it without `localStorage`; nothing is read at import.
 */
import { createStore, type Store } from "../../sdk/store";

export interface InstallAllowState {
  store: Store<string[]>;
  /** Re-read the stored list into the store (an equal list still emits: `load` returns a new array). */
  reread(): void;
  /** The current list, read once on first use. */
  get(): string[];
}

export function createInstallAllow(load: () => string[]): InstallAllowState {
  const store = createStore<string[]>([]);
  let seeded = false;
  return {
    store,
    reread() { seeded = true; store.set(load()); },
    get() { if (!seeded) { seeded = true; store.set(load()); } return store.get(); },
  };
}

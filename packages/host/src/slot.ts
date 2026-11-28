/**
 * The one place a module-level mutable singleton may live: a named, registered,
 * resettable cell. A store installed by `main.ts` is a slot holding the store; a
 * module with several injected functions keeps ONE typed record in ONE slot.
 *
 * No imports on purpose: env-free, jsonstore-free, safe in any ESM cycle.
 *
 * Read a slot at CALL time (inside a function body), never at module top level.
 * `peek()` keeps today's contract: null when unset, the documented silent no-op.
 * After `slotBootBegin()` (the daemon only; tests and CLI tools never call it)
 * a `peek()` on an unset slot declared `boot: true` warns once and is listed
 * in `slotBootReport().early`. Return values never change.
 * Why and how: docs/notes/host-architecture.md, "Module singletons: slot.ts".
 */
export interface Slot<T> {
  readonly name: string;
  /** null uninstalls, as every `setX(null)` does today. */
  set(v: T | null): void;
  /** Null when unset. */
  peek(): T | null;
  /** Throws when unset: for new code where null is a bug. */
  get(): T;
  /** Today's `shared ??= new X(root)`. */
  getOr(make: () => T): T;
  /** Deps records: swap some fields, keep the rest. Installs `patch` as the record when unset and no `initial`. */
  update(patch: Partial<T>): void;
  /** Back to `initial()` (a fresh call) or unset. The test seam. */
  reset(): void;
}

interface Internal {
  readonly name: string;
  readonly boot: boolean;
  isSet(): boolean;
  reset(): void;
}

// A Set, not a map by name: a cache-busted re-import makes a second slot of the same name.
const live = new Set<Internal>();
let booting = false;
const early = new Set<string>();

export function slot<T>(name: string, o: { initial?: () => T; boot?: boolean } = {}): Slot<T> {
  const initial = o.initial;
  const boot = o.boot === true;
  let value: T | null = initial ? initial() : null;
  const s: Slot<T> = {
    name,
    set(v) {
      value = v;
    },
    peek() {
      if (value === null && boot && booting && !early.has(name)) {
        early.add(name);
        console.warn(`[slot] ${name} read before install`);
      }
      return value;
    },
    get() {
      if (value === null) throw new Error(`[slot] ${name} read before install`);
      return value;
    },
    getOr(make) {
      if (value === null) value = make();
      return value;
    },
    update(patch) {
      value = { ...(value ?? ({} as T)), ...patch };
    },
    reset() {
      value = initial ? initial() : null;
    },
  };
  live.add({ name, boot, isSet: () => value !== null, reset: s.reset });
  return s;
}

/** Tests: every slot back to its initial state. */
export function resetSlots(): void {
  for (const s of live) s.reset();
  early.clear();
  booting = false;
}

/** main.ts only: from here an early read of a `boot` slot warns. */
export function slotBootBegin(): void {
  booting = true;
  early.clear();
}

/** main.ts only, end of boot: which `boot` slots were read early, which are still unset. */
export function slotBootReport(): { early: string[]; missing: string[] } {
  const missing: string[] = [];
  for (const s of live) if (s.boot && !s.isSet()) missing.push(s.name);
  return { early: [...early], missing };
}

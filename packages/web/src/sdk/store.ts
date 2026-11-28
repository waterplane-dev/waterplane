/**
 * A feature's state, outside App: one value, one emit, read with `useStore`.
 *
 * The shape `link.ts` and `toast.ts` already use, made generic so a feature
 * does not hand-roll a third subscribe/emit pair. Host-fed data a feature owns
 * (a sheet's list, a run's output) lives in one of these and **has ONE writer**
 * — the feature's own message handlers or its exported actions, never a
 * component — so "who changed this" always has one answer.
 *
 * `set` with an equal value (`Object.is`) emits nothing. That is what lets a
 * handler return `prev` to keep a chatty push from re-rendering anything, the
 * same rule `build.output` follows in App.
 *
 * **A store whose VALUE is a function must be set through an updater**
 * (`s.set(() => fn)`): a bare `s.set(fn)` is read as an updater and CALLS `fn`.
 */
import { useRef, useSyncExternalStore } from "react";

export interface Store<T> {
  get(): T;
  set(next: T | ((prev: T) => T)): void;
  subscribe(fn: () => void): () => void;
}

export function createStore<T>(initial: T): Store<T> {
  let value = initial;
  const subs = new Set<() => void>();
  return {
    get: () => value,
    set(next) {
      const v = typeof next === "function" ? (next as (prev: T) => T)(value) : next;
      if (Object.is(v, value)) return;
      value = v;
      // A copy: a listener that unsubscribes itself mid-emit must not skip the
      // next one along.
      for (const fn of [...subs]) fn();
    },
    subscribe(fn) {
      subs.add(fn);
      return () => { subs.delete(fn); };
    },
  };
}

/** Re-render when the store's value changes. The server snapshot is the same
 *  read: the pin tests server-render sheets, and without one React throws. */
export function useStore<T>(s: Store<T>): T {
  return useSyncExternalStore(s.subscribe, s.get, s.get);
}

/** A sheet's `keep` over the stores its `onLeave` clears (any store: each gets back its own value): their values now, and
 *  the closure that puts them back. Set through an updater, so a function value
 *  is restored rather than called. */
export function keepStores(...stores: Store<any>[]): () => () => void {
  return () => {
    const vals = stores.map((s) => s.get());
    return () => stores.forEach((s, i) => s.set(() => vals[i]));
  };
}

/** What `useStore` and `useStoreSelect` need of a store: held (`createStore`) or computed (`createView`). */
export interface Readable<T> {
  get(): T;
  subscribe(fn: () => void): () => void;
}

/** The getSnapshot behind `useStoreSelect`: caches the selected result per store value (and per
 *  selector), so two reads without a change return the identical value, as StrictMode needs. */
export function selectReader<T, U>(s: Readable<T>, current: () => (v: T) => U): () => U {
  let have = false;
  let lastV: T;
  let lastSel: ((v: T) => U) | undefined;
  let lastR: U;
  return () => {
    const v = s.get();
    const sel = current();
    if (have && Object.is(v, lastV) && sel === lastSel) return lastR;
    const r = sel(v);
    // An equal result keeps the old identity, so a new store value that selects the same thing is no change.
    if (!(have && Object.is(r, lastR))) lastR = r;
    have = true;
    lastV = v;
    lastSel = sel;
    return lastR;
  };
}

/** Re-render only when `select(value)` changes (Object.is). The selector is read from a ref, so an
 *  inline arrow does not resubscribe; the last result is cached per snapshot, so StrictMode's double
 *  getSnapshot sees one value. The server snapshot is the same read, as in `useStore`. */
export function useStoreSelect<T, U>(s: Readable<T>, select: (v: T) => U): U {
  const ref = useRef(select);
  ref.current = select;
  const held = useRef<{ s: Readable<T>; fn: () => U } | null>(null);
  if (!held.current || held.current.s !== s) held.current = { s, fn: selectReader(s, () => ref.current) };
  const getSnapshot = held.current.fn;
  return useSyncExternalStore(s.subscribe, getSnapshot, getSnapshot);
}

/** A store whose value is COMPUTED from a module's private fields, on demand. `get()` calls `build`
 *  once and keeps the result until `touch()`; `touch()` drops it and emits. With nobody subscribed,
 *  `touch()` builds nothing. `onWatch(n)` reports the subscriber count on every change of it. */
export interface View<T> extends Readable<T> { touch(): void }

export function createView<T>(build: () => T, o?: { onWatch?(n: number): void }): View<T> {
  let built = false;
  let value: T;
  const subs = new Set<() => void>();
  return {
    get() {
      if (!built) { value = build(); built = true; }
      return value;
    },
    touch() {
      built = false;
      for (const fn of [...subs]) fn();
    },
    subscribe(fn) {
      // A wrapper per call: the same fn subscribed twice is two watchers.
      const f = () => fn();
      subs.add(f);
      o?.onWatch?.(subs.size);
      return () => {
        if (subs.delete(f)) o?.onWatch?.(subs.size);
      };
    },
  };
}

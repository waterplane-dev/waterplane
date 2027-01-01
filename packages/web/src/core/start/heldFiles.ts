/**
 * Pictures and files picked in the start box before any repo is known. An upload needs a repo (its inbox), so they
 * wait here, on this phone, and go into the send queue only at the start (`startSend.ts`).
 *
 * The bytes are in IndexedDB, in the `uploads` store under `start:` (`isStartHeld`): a marked picture exists nowhere
 * else, so a reload may not lose it. The store below is what the box draws; it is written only after the bytes are
 * down, and a picture this browser could not keep stays in memory and says so. `HeldDb` is handed in so node can test it.
 */
import { START_HELD, isStartHeld } from "../../idb.ts";
import { createStore } from "../../sdk/store.ts";
import { readable } from "../queue/uploadBytes.ts";

export interface HeldFile {
  /** The IndexedDB key; sorts in the order the files were picked. */
  id: string;
  name: string;
  blob: Blob;
  /** What was marked on it, beside its path in the words. */
  note?: string;
  /** False: only in memory, gone with a reload. */
  kept: boolean;
}
/** A blob of its own bytes, in memory: on a full phone the picked one may stop being readable at any moment. */
const inMemory = async (b: Blob): Promise<Blob> => new Blob([await b.arrayBuffer()], { type: b.type });
type Stored = Pick<HeldFile, "name" | "blob" | "note">;

export interface HeldDb {
  get(key: string): Promise<Stored | null>;
  set(key: string, v: Stored): Promise<unknown>;
  del(key: string): Promise<unknown>;
  keys(): Promise<string[]>;
}

export interface HeldInput {
  blob: Blob | Promise<Blob>;
  name: string;
  note?: string | Promise<string | undefined>;
  /** Shrinks the bytes to what will be sent and settles the note on that size; throws when it cannot be read. */
  prepare?(raw: Blob, name: string, note: string | undefined): Promise<Stored>;
}

export function createHeldFiles(db: HeldDb, now: () => number = Date.now) {
  const files = createStore<readonly HeldFile[]>([]);
  /** Files still being read or written: a start waits for them. */
  const busy = createStore(0);
  let last = 0;
  const work = new Set<Promise<unknown>>();
  const put = (f: HeldFile): void => files.set([...files.get().filter((x) => x.id !== f.id), f].sort((a, b) => (a.id < b.id ? -1 : 1)));
  const track = <T>(p: Promise<T>): Promise<T> => {
    busy.set(busy.get() + 1);
    const done = p.finally(() => { work.delete(done); busy.set(busy.get() - 1); });
    work.add(done);
    return done;
  };

  /** Take one file. `id`: put it in the place of one that is held (marked again). Null: its bytes could not be read. */
  function hold(input: HeldInput, id?: string): Promise<HeldFile | null> {
    // The key is given at the tap, so a slow first picture still comes before a quick second one.
    last = Math.max(now(), last + 1);
    const key = id ?? `${START_HELD}${String(last).padStart(15, "0")}`;
    return track((async () => {
      let v: Stored;
      try {
        const raw = await input.blob, note = await input.note;
        v = input.prepare ? await input.prepare(raw, input.name, note) : { blob: raw, name: input.name, ...(note ? { note } : {}) };
      } catch { return null; }
      await db.set(key, v);
      const kept = await readable((await db.get(key))?.blob);
      // Unreadable now is said now, at the pick, and not at the start.
      if (!kept) try { v = { ...v, blob: await inMemory(v.blob) }; } catch { return null; }
      const f: HeldFile = { ...v, id: key, kept };
      put(f);
      return f;
    })());
  }

  /** Room again on the phone? What is only in memory is written once more; the box asks when it comes back on screen. */
  async function keep(): Promise<void> {
    for (const f of files.get().filter((x) => !x.kept)) {
      await db.set(f.id, { name: f.name, blob: f.blob, ...(f.note ? { note: f.note } : {}) });
      if (!(await readable((await db.get(f.id))?.blob))) continue;
      if (files.get().includes(f)) put({ ...f, kept: true });
      else if (!files.get().some((x) => x.id === f.id)) await db.del(f.id); // taken out or sent meanwhile
    }
  }

  async function drop(ids: readonly string[]): Promise<void> {
    files.set(files.get().filter((f) => !ids.includes(f.id)));
    for (const id of ids) await db.del(id);
  }
  /** Back from an Undo: the same bytes under the same keys. */
  async function restore(list: readonly HeldFile[]): Promise<void> {
    for (const f of list) { put(f); await db.set(f.id, { name: f.name, blob: f.blob, ...(f.note ? { note: f.note } : {}) }); }
  }
  /** What a reload left on disk. */
  async function load(): Promise<void> {
    for (const key of (await db.keys()).filter(isStartHeld)) {
      const v = files.get().some((f) => f.id === key) ? null : await db.get(key);
      if (v?.blob) put({ id: key, name: v.name, blob: v.blob, ...(v.note ? { note: v.note } : {}), kept: true });
    }
  }
  let first: Promise<void> | null = null;
  /** Everything this box holds is in `files`: what a reload left on disk, read once per page, and every file taken since.
   *  The words are there at once after a reload and the files are not, so a start may not count them before this. */
  async function settled(): Promise<void> {
    await (first ??= load());
    while (work.size) await Promise.allSettled([...work]);
  }

  return { files, busy, hold, keep, drop, restore, load, settled };
}
export type HeldFiles = ReturnType<typeof createHeldFiles>;

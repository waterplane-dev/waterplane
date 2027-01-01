/**
 * The bytes behind a queued upload: in IndexedDB, or in memory on a phone whose storage is full.
 *
 * Memory is the exception, taken only while the desktop is reachable: a reload loses it, and the row then fails with
 * its reason ("the file's bytes are no longer on this device"), as any upload whose bytes are gone.
 */
import { idbDel, idbGet, idbSet } from "../../idb.ts";

export interface BytesDb {
  get(key: string): Promise<Blob | null>;
  set(key: string, v: Blob): Promise<unknown>;
  del(key: string): Promise<unknown>;
}

/** Can the bytes really be read? On a full phone the browser may hand out a blob whose bytes are gone. */
export const readable = async (b: Blob | null | undefined): Promise<boolean> => {
  if (!b) return false;
  try { return b.size === 0 || (await b.slice(0, 1).arrayBuffer()).byteLength === 1; } catch { return false; }
};

export function createUploadBytes(db: BytesDb) {
  /** Raw bytes, not a Blob: a Blob may itself be paged out to the disk that is full. */
  const memory = new Map<string, { bytes: ArrayBuffer; type: string }>();
  return {
    /** False: kept nowhere, so nothing may promise that the file is on its way. */
    async park(key: string, blob: Blob, online: boolean): Promise<boolean> {
      await db.set(key, blob);
      // Read back: a write is best-effort by design (private mode, a full disk).
      if (await readable(await db.get(key))) return true;
      if (!online) return false;
      try { memory.set(key, { bytes: await blob.arrayBuffer(), type: blob.type }); return true; } catch { return false; }
    },
    read(key: string): Promise<Blob | null> {
      const m = memory.get(key);
      return m ? Promise.resolve(new Blob([m.bytes], { type: m.type })) : db.get(key);
    },
    async drop(key: string): Promise<void> { memory.delete(key); await db.del(key); },
  };
}

const STORE = "uploads";
/** The one the queue uses. */
export const uploadBytes = createUploadBytes({ get: (k) => idbGet<Blob>(STORE, k), set: (k, v) => idbSet(STORE, k, v), del: (k) => idbDel(STORE, k) });

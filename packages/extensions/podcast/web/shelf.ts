/** The chapters' sounds this phone holds, in memory for as long as the app runs: each is fetched once, and the ones heard longest ago
 *  go when there are too many. Fetching, and making an address of the bytes, are the caller's. */
export type Fetched = { readonly url: string } | { readonly error: string };
interface Held { readonly url: string; readonly bytes: number }

/** About four hours of speech. */
const MAX_BYTES = 120e6;

export function createShelf(deps: { url(b: Blob): string; free(url: string): void; max?: number }) {
  const held = new Map<string, Held>(), coming = new Map<string, Promise<Fetched>>();
  const max = deps.max ?? MAX_BYTES;
  const trim = (keep: string): void => {
    let sum = [...held.values()].reduce((n, h) => n + h.bytes, 0);
    for (const [k, h] of held) {
      if (sum <= max) return;
      if (k === keep) continue;
      held.delete(k);
      deps.free(h.url);
      sum -= h.bytes;
    }
  };
  return {
    has: (key: string): boolean => held.has(key),
    /** Never rejects when `load` does not. A failure is not kept: the next ask tries again. */
    async get(key: string, load: () => Promise<Blob | { error: string }>): Promise<Fetched> {
      const here = held.get(key);
      if (here) { held.delete(key); held.set(key, here); return { url: here.url }; }
      const on = coming.get(key);
      if (on) return on;
      const p = (async (): Promise<Fetched> => {
        const b = await load();
        if ("error" in b) return b;
        const url = deps.url(b);
        held.set(key, { url, bytes: b.size });
        trim(key);
        return { url };
      })();
      coming.set(key, p);
      try { return await p; } finally { coming.delete(key); }
    },
  };
}

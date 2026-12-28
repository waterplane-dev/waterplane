/**
 * What each phone leaves on the desktop before its app is cleared (`LS.phoneKept`, synced): one entry per phone, by an id that outlives the clearing
 * (`ShellSave.keepId`). Taken back once, by that phone's freshly begun app; another phone never gets it, and writing never drops another's. Pure.
 */
import { LS, lsGet, lsKeys, lsSet } from "../storage.ts";
import { CLEARED } from "./clearing.ts";

export interface KeptDoc { at: number; keys: Record<string, string> }
type Phones = Record<string, KeptDoc>;
/** Under the desktop's own limit for one setting (`MAX_SETTING_BYTES`), with room for its record. */
export const KEPT_MAX = 900_000;
const GOOD_FOR_MS = 90 * 86_400_000;
/** The largest things that are choices rather than words: left out first when there is too much. */
const FIRST_OUT = ["cmdHistory", "gitExplainLast", "sendMemory", "snippetRecent"] as const satisfies readonly (keyof typeof LS)[];
const KEPT = (Object.keys(CLEARED) as (keyof typeof LS)[]).filter((k) => CLEARED[k] === "kept");
const size = (text: string): number => new TextEncoder().encode(text).length;
const textOf = (phones: Phones): string => JSON.stringify({ v: 2, phones: Object.fromEntries(Object.keys(phones).sort().map((id) => [id, phones[id]])) });

export function phonesOf(raw: string | null | undefined): Phones {
  try {
    const m = JSON.parse(raw || "null") as { v?: unknown; phones?: Phones } | null;
    if (m?.v !== 2 || !m.phones || typeof m.phones !== "object") return {};
    return Object.fromEntries(Object.entries(m.phones).filter(([, d]) => typeof d?.at === "number" && !!d.keys && typeof d.keys === "object"));
  } catch { return {}; }
}

/** Old entries go, then the oldest until it fits (`own` last of all). The same text for the same entries on every phone, or two would push at each other for ever. */
function fit(phones: Phones, now: number, own?: string): string {
  const ids = Object.keys(phones).filter((id) => now - phones[id]!.at <= GOOD_FOR_MS)
    .sort((a, b) => Number(a === own) - Number(b === own) || phones[a]!.at - phones[b]!.at || a.localeCompare(b));
  for (;;) {
    const text = textOf(Object.fromEntries(ids.map((id) => [id, phones[id]!])));
    if (!ids.length || size(text) <= KEPT_MAX) return text;
    ids.shift();
  }
}

/** This phone's entry, or null when it does not fit even alone and without the large choices. */
export function keptEntry(get: (key: string) => string | null, now: number): { doc: KeptDoc; n: number } | null {
  const keys: Record<string, string> = {};
  for (const k of KEPT) { const v = get(LS[k]); if (v !== null) keys[k] = v; }
  for (const out of [null, ...FIRST_OUT]) {
    if (out) delete keys[out];
    if (size(textOf({ ["0".repeat(32)]: { at: now, keys } })) <= KEPT_MAX) return { doc: { at: now, keys }, n: Object.keys(keys).length };
  }
  return null;
}

/** The newest map with this phone's entry in it: nobody else's is changed. */
export const keptWith = (current: string | null, id: string, doc: KeptDoc, now: number): string => fit({ ...phonesOf(current), [id]: doc }, now, id);

/** The adopt guard (`settings.ts`), per entry as the pad merges per note: the newer of each phone's two. Returns `incoming` itself when it lacks nothing. */
export function mergeKept(incoming: string, current: string | null, now: number): string {
  const theirs = phonesOf(incoming), all = { ...theirs };
  for (const [id, d] of Object.entries(phonesOf(current))) if (!all[id] || d.at > all[id].at) all[id] = d;
  const out = fit(all, now);
  return out === fit(theirs, now) ? incoming : out;
}

/** What to write back, by storage key; null = nothing here is for this app. `since`: when this app's storage began (0 = in use before). */
export function keptFor(raw: string | null, o: { id: string; since: number; now: number }): { at: number; keys: [string, string][] } | null {
  const d = o.id ? phonesOf(raw)[o.id] : undefined;
  if (!d || !(o.since > d.at) || o.now - d.at > GOOD_FOR_MS) return null;
  // Only names this build still counts as a phone's own choice: whatever else stands in the entry, a sign-in or a desktop is never written from it.
  return { at: d.at, keys: KEPT.flatMap((k) => (typeof d.keys[k] === "string" ? [[LS[k], d.keys[k]] as [string, string]] : [])) };
}

export const storageEmpty = (): boolean => !lsKeys().length;
/** At every start: when did this app's storage begin? In use before anybody asked = "0", which takes nothing back. */
export function markPhoneSince(empty: boolean, now: number): void {
  if (lsGet(LS.phoneSince) === null) lsSet(LS.phoneSince, empty ? String(now) : "0");
}

/**
 * **The prompt pad's notes, moved into the backlogs once** (R-queue-030).
 *
 * The pad is gone. Every note still on it becomes an ordinary held row in the
 * backlog of its own repo (the default workspace when it names none). Several
 * phones hold the same pad, some of them on an older bundle and some offline
 * for weeks, so "once only" is the HOST's decision (`host/padmove.ts`): a phone
 * asks, and takes a note off its pad only when the host has named it.
 *
 * What both ends must agree on is here: which words a note IS (`padWordsHash`),
 * the ask and the answer, how a moved note leaves the pad (`retireMoved`), and
 * the mark on the row (`padOrigin`). Pure; no clock.
 */
import { removeNotes, type PadDoc, type PadNote, PAD_TOMB_CAP, PAD_TOMB_TTL_MS } from "./pad.js";

export interface PadMoveAsk { notes: PadNote[] }
/** One note the host has filed, now or earlier: which words (`hash`), and the row they are. */
export interface PadMoved { id: string; hash: string; repoDir: string; itemId: string }
export interface PadMoveRefusal { id: string; why: string }
/** Exactly what is in a backlog and what is not. A note in neither list was not understood: it stays. */
export interface PadMoveAnswer { moved: PadMoved[]; refused: PadMoveRefusal[] }

/** The most notes one request may carry; the phone sends smaller batches (`padMoveBatches`). */
export const PAD_MOVE_MAX = 100;
const BATCH_NOTES = 40;
const BATCH_BYTES = 256 * 1024;

/** The whole chain, first step included, as the pad holds it. */
export const padSteps = (n: Pick<PadNote, "text" | "steps">): string[] => [n.text, ...(n.steps ?? [])];

/** Has the note anything to move? Blank ones never existed as words. */
export const padHasWords = (n: Pick<PadNote, "text" | "steps">): boolean => padSteps(n).some((s) => !!s.trim());

/**
 * WHICH WORDS these are: a note edited later keeps its id, and is a new thing to
 * move. Not a security hash: 53 bits plus the length, no crypto because a phone
 * on plain http has none. The repo and the date are left out: neither is words.
 */
export function padWordsHash(n: Pick<PadNote, "text" | "steps">): string {
  const s = JSON.stringify(padSteps(n));
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return `${(4294967296 * (2097151 & b) + (a >>> 0)).toString(36)}-${s.length.toString(36)}`;
}

/** The notes still to move, newest first (the order they get in the backlog), cut into requests. Two versions of
 *  one note go in two: the host reads a request as one pad, and a pad holds an id once. */
export function padMoveBatches(notes: readonly PadNote[]): PadNote[][] {
  const out: PadNote[][] = [];
  let cur: PadNote[] = [], bytes = 0, ids = new Set<string>();
  for (const n of [...notes].filter(padHasWords).sort((a, b) => b.ts - a.ts || (a.id < b.id ? -1 : 1))) {
    const size = JSON.stringify(n).length;
    if (cur.length && (cur.length >= BATCH_NOTES || bytes + size > BATCH_BYTES || ids.has(n.id))) { out.push(cur); cur = []; bytes = 0; ids = new Set(); }
    cur.push(n);
    ids.add(n.id);
    bytes += size;
  }
  if (cur.length) out.push(cur);
  return out;
}

/**
 * Take the notes the host named off the pad: only where the words on the pad NOW
 * are the words it filed. A note edited since stays, for the next round.
 *
 * **The tombstone is stamped as old as it can be, not `now`.** A delete stamped
 * `now` also swallows an edit made earlier on a phone that was offline, words
 * nobody has filed (`mergePad` rule 3). Stamped with the note's own `ts` it covers
 * exactly the words that moved, and any later edit survives the merge and is moved
 * as a note of its own. Two things push the stamp up:
 *   - the TTL: a tombstone 30 days older than the newest stamp is forgotten, and
 *     the note comes back from the next stale copy. So it is never older than half
 *     the TTL before the newest stamp;
 *   - the cap: `mergePad` keeps the newest `PAD_TOMB_CAP`. When these would not all
 *     fit, the newest stamp of the pad keeps them in, or an open older bundle would
 *     hand the same notes back for ever. Never `now`: an edit made a minute ago on
 *     another phone is newer than everything here is, and older than `now`.
 * An edit older than that stamp is still swallowed by the merge. The phone that holds
 * it sees that (`adoptPad`'s `dropped`) and asks the host, which files it as a row of
 * its own. A note that comes back anyway costs a request: the host answers with the
 * row it has.
 */
export function retireMoved(doc: PadDoc, moved: readonly Pick<PadMoved, "id" | "hash">[]): PadDoc {
  const filed = new Map<string, Set<string>>();
  for (const m of moved) filed.set(m.id, (filed.get(m.id) ?? new Set()).add(m.hash));
  const gone = doc.notes.filter((n) => filed.get(n.id)?.has(padWordsHash(n)));
  if (!gone.length) return doc;
  const latest = Math.max(0, ...doc.notes.map((n) => n.ts), ...doc.tombs.map((t) => t.gone));
  const tight = doc.tombs.length + gone.length > PAD_TOMB_CAP;
  const floor = tight ? latest : latest - PAD_TOMB_TTL_MS / 2;
  return gone.reduce((d, n) => removeNotes(d, [n.id], Math.max(n.ts, floor)), doc);
}

// ── The mark on the row ──────────────────────────────────────────────

const ORIGIN = "pad:";
/** Room for any folder a desktop has; `cleanIntentRow` cuts every other origin at 40. */
const ORIGIN_MAX = 1024;
/** `Intent.origin` of a row that was a pad note: the note's own date, and the folder it was written for when the row
 *  is not in it (its repo is gone), because a picture its words name by path is still in there. */
export const padOrigin = (ts: number, folder?: string): string => `${ORIGIN}${Math.max(0, Math.round(ts)) || 0}${folder ? `:${folder}` : ""}`;

const split = (origin: string | undefined): [date: string, folder: string] | null => {
  if (!origin?.startsWith(ORIGIN)) return null;
  const s = origin.slice(ORIGIN.length), at = s.indexOf(":");
  return at < 0 ? [s, ""] : [s.slice(0, at), s.slice(at + 1)];
};

/** When the note was written, off the row's origin; 0 = it never said; null = not a pad note's row. */
export function padOriginAt(origin: string | undefined): number | null {
  const s = split(origin);
  if (!s) return null;
  const at = Number(s[0]);
  return Number.isFinite(at) && at > 0 ? at : 0;
}

/** The folder the note was written for, where the row is somewhere else. */
export const padOriginFolder = (origin: string | undefined): string | undefined => split(origin)?.[1] || undefined;

/** What the store keeps of an origin. */
export const cutOrigin = (origin: string): string => origin.slice(0, origin.startsWith(ORIGIN) ? ORIGIN_MAX : 40);

/** The sentence on the row. `day` is the phone's own date format. */
export function fromPadWords(at: number, day: (ts: number) => string, folder?: string): string {
  return `from the Pad${at > 0 ? `, ${day(at)}` : ""}${folder ? `, written for ${folder}` : ""}`;
}

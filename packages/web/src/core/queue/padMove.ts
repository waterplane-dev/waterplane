/**
 * **The prompt pad's notes, on their way out** (R-queue-030): the phone's half of `shared/padmove.ts`.
 *
 * The host files each note once as a held backlog row and names what it filed; only then does a note
 * leave this phone, and only if its words are still the ones that were filed. Every other ending (no
 * link, an older host, a refusal, a full phone) changes nothing here, and the next connect asks again.
 * Asking twice is free: the host answers with the row it already has.
 *
 * A note can be in three places (`PadHeld`): the pad; the list of words a merge dropped (`padKeep.ts`);
 * and the draft the old editor left behind when the app was closed in the middle of a note.
 *
 * Pure over what the caller hands in; `usePadMove.ts` is the effect.
 */
import {
  padCovers, padHasWords, padMoveBatches, padWordsHash, retireMoved,
  type PadDoc, type PadMoveAnswer, type PadMoved, type PadNote,
} from "@waterplane/shared";

/** The old editor's draft: `id` "new" or a note's, `words` its steps separated by \f. */
export interface PadEditorDraft { id: string; words: string; cwd: string }
/** Everything of the pad this phone still holds. */
export interface PadHeld { doc: PadDoc; asks: PadNote[]; draft: PadEditorDraft | null }

export const padKeyOf = (n: PadNote): string => `${n.id} ${padWordsHash(n)}`;

/**
 * The draft as a note, and the note on the pad it stands for. An edit keeps the note's id. The saved words leave
 * with it only if the draft still has all of them; else both move, for the draft was never saved. A new note gets an
 * id made from its words: asked twice, it is the same note. No date: nobody wrote down when it was typed.
 */
function draftOf(h: PadHeld): { note: PadNote; replaces?: PadNote } | null {
  if (!h.draft) return null;
  const { id, words, cwd } = h.draft, [text = "", ...steps] = words.split("\f");
  const note: PadNote = { id: "", text, ts: 0, ...(steps.length ? { steps } : {}), ...(cwd ? { cwd } : {}) };
  if (!padHasWords(note)) return null;
  if (!id || id === "new") return { note: { ...note, id: `draft-${padWordsHash(note)}` } };
  const saved = h.doc.notes.find((n) => n.id === id);
  if (saved && padWordsHash(saved) === padWordsHash(note)) return { note: saved, replaces: saved }; // opened, not changed
  return { note: { ...note, id, ...(!cwd && saved?.cwd ? { cwd: saved.cwd } : {}) }, ...(saved && padCovers(note, saved) ? { replaces: saved } : {}) };
}

/** What is to be moved, each thing once. */
export function heldNotes(h: PadHeld): PadNote[] {
  const d = draftOf(h);
  const all = [...(d ? [d.note] : []), ...h.doc.notes.filter((n) => n !== d?.replaces), ...h.asks];
  return [...new Map(all.filter(padHasWords).map((n) => [padKeyOf(n), n])).values()];
}

/** The same without what the host named, by note AND words: whatever was edited meanwhile stays. */
export function withoutMoved(h: PadHeld, moved: readonly Pick<PadMoved, "id" | "hash">[]): PadHeld {
  const named = new Set(moved.map((m) => `${m.id} ${m.hash}`));
  const d = draftOf(h), took = !!d && named.has(padKeyOf(d.note));
  const old = took && d.replaces ? [{ id: d.replaces.id, hash: padWordsHash(d.replaces) }] : [];
  return {
    doc: retireMoved(h.doc, [...moved, ...old]),
    asks: h.asks.some((n) => named.has(padKeyOf(n))) ? h.asks.filter((n) => !named.has(padKeyOf(n))) : h.asks,
    draft: took ? null : h.draft,
  };
}

export interface PadMoveEnv {
  /** The desktop's pad has been merged in here on this connection. Until then a note deleted on another phone may still stand here. */
  ready(): boolean;
  read(): PadHeld;
  /** False = this phone's storage refused it. */
  write(next: PadHeld, was: PadHeld): boolean;
  /** The raw pad, kept once before the first note leaves. False = no room for it. */
  keepRaw(): boolean;
  /** `POST /api/pad/move`. `error` = it refused the whole request, in its own words; null = it is too old to know it. Throws when no answer came. */
  send(notes: PadNote[]): Promise<PadMoveAnswer | { error: string } | null>;
  /** For the notice. Told BEFORE the notes leave the phone: a reload in between says it twice, never not at all. */
  landed(moved: PadMoved[]): void;
  /** What stays on this phone and why, by `padKeyOf`: the whole list each time. */
  stuck(why: ReadonlyMap<string, string>): void;
}

export const NO_ROOM = "this phone's storage is full, and a copy of the pad is kept first";
export const NO_ROOM_LEFT = "this phone's storage is full";
/** Said only while the link stands: without one there is nothing to say. */
export const NO_ANSWER = "the desktop gave no answer";

export function createPadMover(env: PadMoveEnv) {
  let linked = false, busy = false, again = false, failed = false, fresh = false, unanswered = false;
  /** Refused on this connection, by note and words: not asked about again until the next one. */
  const refused = new Map<string, string>();
  const waiting = () => heldNotes(env.read()).filter((n) => !refused.has(padKeyOf(n)));

  /** The round ends here and the next connect tries again. `why` = what to say of all that is left; null = nothing. */
  function stop(why: string | null): void {
    failed = true;
    unanswered = why === NO_ANSWER;
    if (why !== null) env.stuck(new Map([...refused, ...waiting().map((n) => [padKeyOf(n), why] as const)]));
  }

  async function round(): Promise<void> {
    if (waiting().length && !env.keepRaw()) return stop(NO_ROOM);
    for (const batch of padMoveBatches(waiting())) {
      let a: PadMoveAnswer | { error: string } | null;
      try { a = await env.send(batch); } catch { return stop(linked ? NO_ANSWER : null); }
      if (a && "error" in a) return stop(a.error);
      if (!Array.isArray(a?.moved) || !Array.isArray(a.refused)) return stop(null);
      const asked = new Set(batch.map(padKeyOf)), byId = new Map(batch.map((n) => [n.id, n]));
      // Only what was asked about, and only under the words that were sent.
      const moved = a.moved.filter((m) => asked.has(`${m.id} ${m.hash}`));
      if (moved.length) {
        env.landed(moved);
        // Read again: the pad may have changed while the desktop was filing.
        const was = env.read();
        if (!env.write(withoutMoved(was, moved), was)) return stop(NO_ROOM_LEFT);
      }
      for (const r of a.refused) { const n = byId.get(r.id); if (n) refused.set(padKeyOf(n), String(r.why)); }
    }
    env.stuck(new Map(refused));
  }

  async function kick(): Promise<void> {
    if (busy) { again = true; return; }
    if (!linked || failed || !env.ready()) return;
    busy = true;
    try { await round(); } finally { busy = false; }
    // Reconnected while an ask of the old link was still running out: its failure is not this link's.
    if (fresh) { fresh = false; failed = false; refused.clear(); }
    if (again) { again = false; await kick(); }
  }

  /** A new connection, or a person's "try again": everything that failed or was refused is asked again. */
  function connected(): Promise<void> { linked = true; if (busy) fresh = true; else { failed = false; refused.clear(); } return kick(); }

  return {
    /** The pad changed, or the desktop caught up with it. */
    kick,
    connected,
    /** Without a link there is nothing to ask. */
    retry: (): Promise<void> => (linked ? connected() : Promise.resolve()),
    disconnected(): void {
      linked = false;
      if (unanswered) { unanswered = false; env.stuck(new Map(refused)); } // the link was going: not the desktop's failure
    },
  };
}

// ── What the notice says ─────────────────────────────────────────────

/** Rows of the moves the person has not answered yet, and the rows they have been told about. */
export interface PadMovedDoc { rows: { repoDir: string; itemId: string }[]; told: string[] }
const TOLD_KEEP = 1000;

export function parsePadMoved(raw: unknown): PadMovedDoc {
  const r = (raw && typeof raw === "object" ? raw : {}) as { rows?: unknown; told?: unknown };
  return {
    rows: Array.isArray(r.rows) ? r.rows.filter((x) => typeof x?.repoDir === "string" && typeof x.itemId === "string").map((x) => ({ repoDir: x.repoDir, itemId: x.itemId })) : [],
    told: Array.isArray(r.told) ? r.told.filter((x): x is string => typeof x === "string") : [],
  };
}

/** A row named again (a stale copy of the pad came back) is not news. */
export function withMoved(doc: PadMovedDoc, moved: readonly PadMoved[]): PadMovedDoc {
  const known = new Set([...doc.told, ...doc.rows.map((r) => r.itemId)]);
  const add = moved.filter((m) => !known.has(m.itemId) && !!known.add(m.itemId)).map((m) => ({ repoDir: m.repoDir, itemId: m.itemId }));
  return add.length ? { ...doc, rows: [...doc.rows, ...add] } : doc;
}

/** "ok": the rows are told. */
export const withAnswered = (doc: PadMovedDoc): PadMovedDoc => ({ rows: [], told: [...doc.told, ...doc.rows.map((r) => r.itemId)].slice(-TOLD_KEEP) });

/** Per repo, most first: one button each, because the backlog shows one repo at a time. */
export function movedByRepo(doc: PadMovedDoc): { repoDir: string; ids: string[] }[] {
  const by = new Map<string, string[]>();
  for (const r of doc.rows) by.set(r.repoDir, [...(by.get(r.repoDir) ?? []), r.itemId]);
  return [...by].map(([repoDir, ids]) => ({ repoDir, ids })).sort((a, b) => b.ids.length - a.ids.length);
}

/** `left`: something of the pad is still on this phone (`features/padleft` says what, right under this), so these are not all of it. */
export const padMovedWords = (n: number, left: boolean): string => {
  const which = left ? (n === 1 ? "One of its notes is" : `${n} of its notes are`) : n === 1 ? "Its note is" : `Its ${n} notes are`;
  return `The Pad is gone. ${which} in the backlogs, and nothing runs until you tap it.`;
};

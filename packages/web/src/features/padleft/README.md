# padleft: what could not leave the retired pad

The prompt pad is gone: the desktop filed its notes into the backlogs (`core/queue/padMove.ts`). A note
it could not take, or could not be asked about, stays on this phone. This feature is where such a note
can be read: a standing line on the launcher, and a sheet with exactly those notes.

**Owns**

- `PadLeftLine.tsx`: the line, mounted by `core/launcher/PadMovedRow.tsx`. It has no "ok": it goes by
  itself with the last note.
- `PadLeftSheet.tsx`: each note whole, its reason, the repo it was written for, a copy button. One "try
  again" above the list. Also the text of a pad that could not be read as notes, as it was stored.
- `store.ts`, `actions.ts`: `setPadLeft` is the one writer, called by `core/queue/usePadMove.ts`, which
  also binds the retry and the putting away (`bindPadLeft`).
- `logic.ts`: the line's words. Pinned by `logic.test.mjs`.

**Rules**: read only. A note is never edited or deleted here, for the desktop has not got its words yet.
Offline there is no "try again" but a sentence.
Requirement: R-queue-030. Track ids: `overlay:padleft`, `action:padleft.retry`, `action:padleft.putaway`.

/**
 * **The prompt pad's notes into the backlogs, once** (R-queue-030): the host's half of `shared/padmove.ts`.
 *
 * Several phones hold the same pad and any of them may ask, twice, at once, or after a reply that never
 * arrived. So the phone decides nothing: it sends its notes and takes off the pad only what this names.
 * "Once" is per note id AND its words (`padWordsHash`): a note edited later on another phone is a new one.
 *
 * ── The order of the writes ─────────────────────────────────────────────────
 *
 *   0. where it goes. No repo and no workspace: refused in words, nothing written, the note stays.
 *   1. the raw note is appended to `pad-archive.jsonl` (fsync).
 *   2. the ledger (`pad-moves.json`) gets the note's key with the row id it WILL have.
 *   3. the row is posted under that id. `IntentManager.post` answers only once it is on disk.
 *   4. the ledger marks the key as filed.
 *   5. the phone is told, and only then removes the note.
 *
 * The row id is made from the key, never minted. So whatever a crash leaves behind is asked, not guessed:
 *   - after 1 or 2: no row anywhere, so it is filed now (after 1 the archive holds the line twice, which is a
 *     copy too many of a copy);
 *   - after 3: the row is found by its id in the store, or, had a person deleted it meanwhile, in
 *     `intents-archive.jsonl`, where every row goes that leaves the store. It is named, not filed again;
 *   - after 4: the ledger answers alone, also years later when the row is long gone. Also when the row is in neither the
 *     store nor `intents-archive.jsonl`: that is a store lost whole (`intents.json` unreadable at a boot), or a row a
 *     person deleted while the disk was full, for a delete does not wait for its line in that file (`intents/disk.ts`
 *     `archive`). Nothing on disk tells the two apart, and filing again would bring back what somebody deleted. The
 *     words are in `pad-archive.jsonl`, and a lost store says so by itself, for these rows as for all others.
 * A ledger that was lost whole is the "after 3" case for every note. One that cannot be READ refuses
 * everything: not knowing is not "never moved". At no point does a note exist nowhere: until 5 it is on the pad.
 *
 * Requests run one after another (`tail`): two phones in the same second must not both find "no row".
 *
 * The rows are ordinary and held: `manual` (rung 1, only a tap starts them), at the bottom of the repo's
 * list, untitled, with `origin` `pad:<date>`, and the folder the note was written for when the row is not in it: a
 * picture its words name by path (`.claude/inbox/...`) is still in there. Not `rescued`: that is a red alarm for words saved a moment ago.
 * Who wrote the words stays unknown (`promptby.ts`): an HTTP request proves no person.
 */
import { createHash } from "node:crypto";
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, realpathSync, renameSync, statSync } from "node:fs";
import { dirname, join, sep } from "node:path";
import {
  INTENT_MAX_STEPS, PAD_MOVE_MAX, padHasWords, padOrigin, padSteps, padWordsHash, parsePad,
  type BacklogItem, type Intent, type PadMoveAnswer, type PadMoved, type PadNote, type RepoTarget,
} from "@waterplane/shared";
import { isPlainObject, readJsonGuardedDetail, writeJsonAtomic } from "./jsonstore.js";
import { slot } from "./slot.js";
import { workspaceOfCwd } from "./workspace.js";
import { writeAll } from "./writeall.js";

/** Both in the state dir, both named in `hoststore.ts`. */
export const PAD_LEDGER_FILE = "pad-moves.json";
export const PAD_ARCHIVE_FILE = "pad-archive.jsonl";
/** Notes remembered; the oldest go first. A pad holds 400, and a forgotten note is still found by its row. */
export const PAD_LEDGER_KEEP = 5000;
/** The archive turns over here and one older file is kept: 16 MB, more than thirty full pads. */
export const PAD_ARCHIVE_MAX = 8 * 1024 * 1024;

interface Moved { repoDir: string; itemId: string; at: number; filed?: true }

export interface PadMoveDeps {
  stateDir: string;
  /** The repos and workspaces there are now (`discoverTargets`). */
  targets(): Promise<readonly Pick<RepoTarget, "worktreePath" | "kind">[]>;
  /** `ensureDefaultWorkspace`: asked only when a note names no repo and no workspace exists. */
  makeWorkspace(): Promise<{ path: string } | { error: string }>;
  /** `addClientBacklogItem`, the one client path into `backlog.add`. */
  add(p: { repoDir: string; text: string; steps?: readonly string[]; id: string; origin: string; manual: true; last: true }): Promise<{ ok: false } | { ok: true; item: BacklogItem }>;
  /** `IntentManager.get`. */
  row(id: string): Pick<Intent, "id" | "cwd"> | undefined;
  now?(): number;
}

export interface PadMover { move(notes: unknown): Promise<PadMoveAnswer | { error: string }> }

/** The row a note becomes: the same id for the same words, whoever asks and whenever. */
export const padItemId = (id: string, hash: string): string => `pad-${createHash("sha256").update(`${id}\n${hash}`).digest("hex").slice(0, 20)}`;

/** One spelling per folder (`/var` is `/private/var`); a folder that is gone keeps the one it has. */
const real = (dir: string): string => { try { return realpathSync(dir); } catch { return dir; } };

const keyOf = (id: string, hash: string): string => `${id} ${hash}`;

function readLedger(file: string): Map<string, Moved> | null {
  const r = readJsonGuardedDetail<{ moves?: unknown }>(file, {}, isPlainObject, { keepUnreadable: true });
  if (r.corrupt?.unreadable) return null;
  const out = new Map<string, Moved>();
  if (isPlainObject(r.value.moves)) {
    for (const [k, v] of Object.entries(r.value.moves as Record<string, Partial<Moved> | null>)) {
      if (typeof v?.repoDir !== "string" || typeof v.itemId !== "string") continue;
      out.set(k, { repoDir: v.repoDir, itemId: v.itemId, at: Number(v.at) || 0, ...(v.filed === true ? { filed: true as const } : {}) });
    }
  }
  return out;
}

function writeLedger(file: string, moves: ReadonlyMap<string, Moved>): void {
  const keep = [...moves].slice(-PAD_LEDGER_KEEP);
  writeJsonAtomic(file, { v: 1, moves: Object.fromEntries(keep) });
}

/** Append and flush: the copy must be on disk before anything else counts on it. */
function archive(file: string, lines: readonly unknown[]): void {
  if (!lines.length) return;
  mkdirSync(dirname(file), { recursive: true });
  if (existsSync(file) && statSync(file).size > PAD_ARCHIVE_MAX) renameSync(file, file.replace(/\.jsonl$/, ".1.jsonl"));
  const fd = openSync(file, "a", 0o600);
  try { writeAll(fd, Buffer.from(lines.map((l) => JSON.stringify(l) + "\n").join(""), "utf8")); fsyncSync(fd); } finally { closeSync(fd); }
}

/** The pad rows that have LEFT the store: id → repo. Null = the archive is there and cannot be read. */
function leftRows(stateDir: string): Map<string, string> | null {
  const out = new Map<string, string>();
  const file = join(stateDir, "intents-archive.jsonl");
  if (!existsSync(file)) return out;
  let text: string;
  try { text = readFileSync(file, "utf8"); } catch { return null; }
  for (const line of text.split("\n")) {
    if (!line.includes('"id":"pad-')) continue;
    try {
      const r = JSON.parse(line) as Partial<Intent>;
      if (typeof r.id === "string" && r.id.startsWith("pad-")) out.set(r.id, r.cwd ?? "");
    } catch { /* one torn line is one row */ }
  }
  return out;
}

export function createPadMover(deps: PadMoveDeps): PadMover {
  const now = deps.now ?? Date.now;
  const ledgerFile = join(deps.stateDir, PAD_LEDGER_FILE);
  const archiveFile = join(deps.stateDir, PAD_ARCHIVE_FILE);

  /** Where each note goes, or why nowhere; `was` = the folder it was written for, if that is another one. Asked before anything is written. */
  async function homes(notes: readonly PadNote[]): Promise<Map<string, { dir: string; was?: string } | { why: string }>> {
    const targets = await deps.targets();
    const dirs = targets.map((t) => ({ dir: t.worktreePath, real: real(t.worktreePath) }));
    let workspace: { dir: string } | { why: string } | null = null;
    const out = new Map<string, { dir: string; was?: string } | { why: string }>();
    for (const n of notes) {
      const cwd = n.cwd ?? "";
      // The repo itself; a topic folder of a workspace; or a folder inside a repo, such as a worktree since removed.
      const at = real(cwd), is = (d: string, w: string) => w === d || w.startsWith(d + sep);
      const dir = !cwd ? undefined
        : workspaceOfCwd(cwd)?.topic && existsSync(cwd) ? cwd
          : dirs.filter((d) => is(d.dir, cwd) || is(d.real, at)).sort((a, b) => b.real.length - a.real.length)[0]?.dir;
      if (dir) { out.set(n.id, { dir, ...(real(dir) !== at ? { was: cwd } : {}) }); continue; }
      if (!workspace) {
        const have = targets.find((t) => t.kind === "workspace")?.worktreePath;
        const made = have ? { path: have } : await deps.makeWorkspace().catch((e: unknown) => ({ error: String((e as Error)?.message ?? e) }));
        workspace = "error" in made ? { why: `It names no repo of this desktop, and no workspace could be made for it: ${made.error}` } : { dir: made.path };
      }
      out.set(n.id, cwd && "dir" in workspace ? { ...workspace, was: cwd } : workspace);
    }
    return out;
  }

  async function run(raw: unknown): Promise<PadMoveAnswer | { error: string }> {
    if (!Array.isArray(raw)) return { error: "There were no notes in the request. Nothing was moved." };
    if (raw.length > PAD_MOVE_MAX) return { error: `At most ${PAD_MOVE_MAX} notes go in one request. Nothing was moved.` };
    // The pad's own reader: whatever a phone's pad would not call a note is not one here either.
    const notes = parsePad(JSON.stringify(raw)).notes;
    const moves = readLedger(ledgerFile);
    if (!moves) return { error: "The desktop could not read its record of the notes moved before. Nothing was moved." };
    const moved: PadMoved[] = [];
    const refused: PadMoveAnswer["refused"] = [];
    const open: { n: PadNote; hash: string; key: string; itemId: string; steps: string[] }[] = [];
    for (const n of notes) {
      const hash = padWordsHash(n), key = keyOf(n.id, hash), done = moves.get(key);
      const steps = padSteps(n).filter((s) => s.trim());
      if (done?.filed) moved.push({ id: n.id, hash, repoDir: done.repoDir, itemId: done.itemId });
      else if (!padHasWords(n)) refused.push({ id: n.id, why: "It has no words in it." });
      else if (steps.length > INTENT_MAX_STEPS) refused.push({ id: n.id, why: `It has ${steps.length} steps, and a backlog item holds ${INTENT_MAX_STEPS}.` });
      else open.push({ n, hash, key, itemId: padItemId(n.id, hash), steps });
    }
    if (!open.length) return { moved, refused };

    const left = leftRows(deps.stateDir);
    if (!left) return { error: "The desktop could not read its list of finished work. Nothing was moved." };
    const home = await homes(open.map((o) => o.n));
    const go: ((typeof open)[number] & { dir: string; was?: string })[] = [];
    for (const o of open) {
      const h = home.get(o.n.id)!;
      const cwd = deps.row(o.itemId)?.cwd ?? left.get(o.itemId);
      if (cwd !== undefined) moves.set(o.key, { repoDir: cwd, itemId: o.itemId, at: now(), filed: true }); // step 3 was reached before
      else if ("why" in h) refused.push({ id: o.n.id, why: h.why });
      else go.push({ ...o, ...h });
    }
    try {
      archive(archiveFile, go.filter((o) => !moves.has(o.key)).map((o) => ({ at: now(), hash: o.hash, itemId: o.itemId, note: o.n })));
      for (const o of go) moves.set(o.key, { repoDir: o.dir, itemId: o.itemId, at: now() });
      writeLedger(ledgerFile, moves);
    } catch (e) {
      return { error: `The desktop could not save a copy of the notes first (${String((e as Error).message)}). Nothing was moved.` };
    }
    for (const o of go) {
      const r = await deps.add({
        repoDir: o.dir, text: o.steps[0]!, ...(o.steps.length > 1 ? { steps: o.steps } : {}),
        id: o.itemId, origin: padOrigin(o.n.ts, o.was), manual: true, last: true,
      });
      // The store is asked, not the answer: only a row that is there may take a note off the pad.
      const row = deps.row(o.itemId);
      if (row) moves.set(o.key, { repoDir: row.cwd, itemId: o.itemId, at: now(), filed: true });
      else refused.push({ id: o.n.id, why: r.ok ? `The desktop did not take it: ${r.item.error ?? "it could not be written down"}` : "Its folder is outside the folders this desktop works in." });
    }
    // Failing here costs nothing: the rows are on disk, and the next request finds them by their ids.
    try { writeLedger(ledgerFile, moves); } catch (e) { console.error(`[padmove] the record of moved notes was not saved: ${String((e as Error).message)}`); }
    for (const o of open) {
      const m = moves.get(o.key);
      if (m?.filed) moved.push({ id: o.n.id, hash: o.hash, repoDir: m.repoDir, itemId: m.itemId });
    }
    return { moved, refused };
  }

  let tail: Promise<unknown> = Promise.resolve();
  return {
    move(notes) {
      const next = tail.then(() => run(notes));
      tail = next.catch(() => {});
      return next;
    },
  };
}

/** One per daemon, so that every request waits its turn (`routes/apipadmove.ts`). */
export const padMoverSlot = slot<PadMover>("padMover");

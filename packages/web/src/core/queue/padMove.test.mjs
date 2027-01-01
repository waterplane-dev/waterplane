/**
 * The prompt pad's notes leaving the phone (`padMove.ts`), R-queue-030: over a fake desktop that keeps
 * the host's promise (once per note and words) and can lose its answers. The desktop's own half, with
 * the crashes, is `packages/host/test/padmove.test.mjs`; the merge rules `packages/shared/test/padmove.test.mjs`.
 *
 *     node --test packages/web/src/core/queue/padMove.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { mergePad, padWordsHash, upsertNote } from "@waterplane/shared";
import { createPadMover, heldNotes, movedByRepo, padMovedWords, parsePadMoved, withAnswered, withMoved, NO_ANSWER, NO_ROOM } from "./padMove.ts";

const NOW = 1_800_000_000_000, DAY = 86_400_000;
const note = (id, text = `words of ${id}`, more = {}) => ({ id, text, ts: NOW - DAY, ...more });
const doc = (...notes) => ({ notes, tombs: [] });
const ids = (d) => d.notes.map((n) => n.id).sort();

function desktop() {
  const rows = new Map();
  const d = { rows, asks: [], loseReply: 0, refuse: new Map(), during: null };
  d.move = async (notes) => {
    d.asks.push(notes.map((n) => n.id));
    const moved = [], refused = [];
    for (const n of notes) {
      const why = d.refuse.get(n.id);
      if (why) { refused.push({ id: n.id, why }); continue; }
      const hash = padWordsHash(n), key = `${n.id} ${hash}`;
      if (!rows.has(key)) rows.set(key, { repoDir: n.cwd ?? "/ws", itemId: `pad-${rows.size}`, words: [n.text, ...(n.steps ?? [])] });
      const r = rows.get(key);
      moved.push({ id: n.id, hash, repoDir: r.repoDir, itemId: r.itemId });
    }
    d.during?.();
    if (d.loseReply > 0) { d.loseReply--; throw new Error("the link went down"); }
    return { moved, refused };
  };
  return d;
}

function phone(host, pad, over = {}) {
  const p = { pad, asks: [], draft: null, raw: null, ready: true, log: [], stuck: [], notice: parsePadMoved(null), canWrite: true };
  const held = () => ({ doc: p.pad, asks: p.asks, draft: p.draft });
  p.mover = createPadMover({
    ready: () => p.ready,
    read: held,
    write: (d) => { if (!p.canWrite) return false; p.log.push("write"); p.pad = d.doc; p.asks = d.asks; p.draft = d.draft; return true; },
    keepRaw: () => { p.raw ??= JSON.stringify(p.pad); return true; },
    send: (n) => host.move(n),
    landed: (m) => { p.log.push("landed"); p.notice = withMoved(p.notice, m); },
    stuck: (why) => { p.stuck = heldNotes(held()).flatMap((n) => { const w = why.get(`${n.id} ${padWordsHash(n)}`); return w ? [{ id: n.id, why: w }] : []; }); },
    ...over,
  });
  return p;
}

test("every note moves once, the raw pad is kept first, and the notice is written before a note leaves", async () => {
  const h = desktop();
  const p = phone(h, doc(note("a", "one", { cwd: "/r" }), note("b"), note("chain", "1", { steps: ["2", "3"] })));
  const raw = JSON.stringify(p.pad);
  await p.mover.connected();
  assert.deepEqual(p.pad.notes, []);
  assert.equal(p.raw, raw);
  assert.deepEqual(p.log, ["landed", "write"]);
  assert.deepEqual([...h.rows.values()].map((r) => r.words).find((w) => w.length > 1), ["1", "2", "3"]);
  await p.mover.connected();
  assert.equal(h.asks.length, 1, "an empty pad asks nothing");
});

test("400 notes go in several requests and each arrives once", async () => {
  const h = desktop();
  const p = phone(h, doc(...Array.from({ length: 400 }, (_, i) => note(`n${i}`))));
  await p.mover.connected();
  assert.deepEqual(p.pad.notes, []);
  assert.equal(h.rows.size, 400);
  assert.ok(h.asks.length > 5 && h.asks.every((a) => a.length <= 40));
  assert.equal(p.notice.rows.length, 400);
});

test("no link, a lost reply, an older host: nothing changes, and the next connect ends with one row each", async () => {
  const h = desktop();
  const p = phone(h, doc(note("a"), note("b")));
  p.ready = false;
  await p.mover.connected();
  assert.equal(h.asks.length, 0, "not before the desktop holds this very pad");
  p.ready = true; h.loseReply = 1;
  const before = p.pad;
  await p.mover.connected();
  assert.equal(p.pad, before, "filed there, and still here");
  await p.mover.kick();
  assert.equal(h.asks.length, 1, "it waits for the next connect");
  await p.mover.connected();
  assert.deepEqual(p.pad.notes, []);
  assert.equal(h.rows.size, 2);
  const old = phone({ move: async () => ({ ok: true }) }, doc(note("a")));
  await old.mover.connected();
  assert.equal(old.pad.notes.length, 1, "an answer that names nothing moves nothing");
});

test("reconnected while the old link's ask was still running out: the new link asks by itself", async () => {
  const h = desktop();
  const p = phone(h, doc(note("a")));
  h.loseReply = 1;
  h.during = () => { h.during = null; void p.mover.connected(); };
  await p.mover.connected();
  assert.deepEqual(p.pad.notes, []);
  assert.equal(h.rows.size, 1);
});

test("an edit while the desktop is filing stays, and goes as a note of its own right after", async () => {
  const h = desktop();
  const p = phone(h, doc(note("a", "one"), note("b", "two")));
  h.during = () => { h.during = null; p.pad = upsertNote(p.pad, { ...note("a", "one, and more"), ts: NOW }); void p.mover.kick(); };
  await p.mover.connected();
  assert.deepEqual(p.pad.notes, []);
  assert.deepEqual([...h.rows.values()].map((r) => r.words[0]).sort(), ["one", "one, and more", "two"]);
});

test("two phones at once, one of them with an older edit nobody had seen: one row per words, both pads end empty", async () => {
  const h = desktop();
  const base = doc(note("a", "one", { ts: NOW - 9 * DAY }), note("b", "two"));
  const x = phone(h, base);
  const y = phone(h, upsertNote(base, note("a", "one, reworked", { ts: NOW - 2 * DAY })));
  await Promise.all([x.mover.connected(), y.mover.connected()]);
  const merged = mergePad(x.pad, y.pad);
  assert.deepEqual(merged.notes, []);
  assert.deepEqual([...h.rows.values()].map((r) => r.words[0]).sort(), ["one", "one, reworked", "two"]);
  // The same edit on a phone that was offline during the move: the merge keeps it, the next round files it.
  const h2 = desktop(), x2 = phone(h2, base);
  await x2.mover.connected();
  x2.pad = mergePad(x2.pad, upsertNote(base, note("a", "one, reworked", { ts: NOW - 2 * DAY })));
  assert.deepEqual(ids(x2.pad), ["a"]);
  await x2.mover.kick();
  assert.deepEqual([...h2.rows.values()].map((r) => r.words[0]).sort(), ["one", "one, reworked", "two"]);
});

test("a note an older bundle writes later moves too; a stale copy that comes back is asked about, not told again", async () => {
  const h = desktop();
  const p = phone(h, doc(note("a")));
  await p.mover.connected();
  p.notice = withAnswered(p.notice);
  p.pad = { ...p.pad, notes: [note("a"), note("late", "from the old app", { ts: NOW + 1 })] };
  await p.mover.kick();
  assert.deepEqual(p.pad.notes, []);
  assert.equal(h.rows.size, 2);
  assert.equal(p.notice.rows.length, 1, "only the new one is news");
});

test("a refused note stays, is named with the reason, and is not asked about again until the next connect", async () => {
  const h = desktop();
  h.refuse.set("a", "no workspace could be made");
  const p = phone(h, doc(note("a"), note("b")));
  await p.mover.connected();
  assert.deepEqual(ids(p.pad), ["a"]);
  assert.deepEqual(p.stuck, [{ id: "a", why: "no workspace could be made" }]);
  await p.mover.kick();
  assert.equal(h.asks.length, 1);
  h.refuse.clear();
  await p.mover.connected();
  assert.deepEqual(p.pad.notes, []);
  assert.deepEqual(p.stuck, [], "and the line goes by itself");
});

test("a phone with no room: without the copy nothing is asked; with a refused write the notes stay and one row stands", async () => {
  const h = desktop();
  const full = phone(h, doc(note("a")), { keepRaw: () => false });
  await full.mover.connected();
  assert.equal(h.asks.length, 0);
  assert.equal(full.stuck[0].why, NO_ROOM);
  const p = phone(h, doc(note("a")));
  p.canWrite = false;
  await p.mover.connected();
  assert.equal(p.pad.notes.length, 1);
  p.canWrite = true;
  await p.mover.connected();
  assert.deepEqual(p.pad.notes, []);
  assert.equal(h.rows.size, 1);
  assert.equal(p.notice.rows.length, 1, "told once");
});

test("an answer that names other words, or a note nobody sent, moves nothing", async () => {
  const p = phone({ move: async () => ({ moved: [{ id: "a", hash: "x", repoDir: "/r", itemId: "i" }, { id: "z", hash: "y", repoDir: "/r", itemId: "j" }], refused: [] }) }, doc(note("a")));
  await p.mover.connected();
  assert.deepEqual(ids(p.pad), ["a"]);
  assert.equal(p.notice.rows.length, 0);
});

test("the notice: a button per repo, most first; ok keeps them from being told again; a broken record is an empty one", () => {
  const m = (itemId, repoDir) => ({ id: itemId, hash: "h", itemId, repoDir });
  const d = withMoved(parsePadMoved("junk"), [m("1", "/a"), m("2", "/b"), m("3", "/b"), m("3", "/b")]);
  assert.deepEqual(movedByRepo(d), [{ repoDir: "/b", ids: ["2", "3"] }, { repoDir: "/a", ids: ["1"] }]);
  const done = withAnswered(d);
  assert.deepEqual(done.rows, []);
  assert.equal(withMoved(done, [m("2", "/b")]), done);
  assert.match(padMovedWords(51, false), /Pad is gone\. Its 51 notes are in the backlogs/);
  assert.match(padMovedWords(1, false), /Its note is in/);
  // Some are still on the phone, and the line under the card says so: these are not all of them.
  assert.match(padMovedWords(3, true), /Pad is gone\. 3 of its notes are in the backlogs/);
  assert.match(padMovedWords(1, true), /One of its notes is in/);
});

test("words a merge dropped are asked about: filed ones are named, others become a row; two versions of one note both go (R-queue-030)", async () => {
  const h = desktop();
  const p = phone(h, doc(note("a", "one")));
  await p.mover.connected();
  // Offline for weeks: what the merge would have dropped here is the note as it was filed, and two reworks of it.
  p.asks = [note("a", "one"), note("a", "one, reworked"), note("a", "one, reworked again")];
  await p.mover.connected();
  assert.deepEqual(p.asks, []);
  assert.deepEqual([...h.rows.values()].map((r) => r.words[0]).sort(), ["one", "one, reworked", "one, reworked again"]);
  assert.ok(h.asks.slice(1).every((a) => new Set(a).size === a.length), "never two versions in one request");
});

test("the old editor's draft: a new note moves once, whatever is lost on the way, and stays until it is named (R-queue-030)", async () => {
  const h = desktop();
  const p = phone(h, doc());
  p.draft = { id: "new", words: "first\fthen this", cwd: "/r" };
  h.loseReply = 1;
  await p.mover.connected();
  assert.ok(p.draft, "no answer, no clearing");
  await p.mover.connected();
  assert.equal(p.draft, null);
  assert.deepEqual([...h.rows.values()], [{ repoDir: "/r", itemId: "pad-0", words: ["first", "then this"] }]);
});

test("the draft of an edit: it replaces the note when it still has the note's words, else both move (R-queue-030)", async () => {
  const words = async (saved, draft) => {
    const h = desktop(), p = phone(h, doc(note("a", saved, { cwd: "/r" })));
    p.draft = { id: "a", words: draft, cwd: "" };
    await p.mover.connected();
    assert.deepEqual([p.pad.notes, p.draft], [[], null]);
    assert.ok([...h.rows.values()].every((r) => r.repoDir === "/r"), "the edit is for the note's own repo");
    return [...h.rows.values()].map((r) => r.words[0]).sort();
  };
  assert.deepEqual(await words("one", "one and more"), ["one and more"]);
  assert.deepEqual(await words("one two three", "something else"), ["one two three", "something else"]);
  assert.deepEqual(await words("one", "one"), ["one"], "opened and not changed");
  const gone = desktop(), q = phone(gone, doc());
  q.draft = { id: "a", words: "its note was deleted", cwd: "" };
  await q.mover.connected();
  assert.equal(gone.rows.size, 1);
});

test("the whole request refused: every note is named with the desktop's sentence; an older desktop says nothing (R-queue-030)", async () => {
  const say = async (answer) => { const p = phone({ move: async () => answer }, doc(note("a"), note("b"))); await p.mover.connected(); return p; };
  const p = await say({ error: "the list of moved notes cannot be read" });
  assert.deepEqual(p.stuck.map((s) => s.why), Array(2).fill("the list of moved notes cannot be read"));
  assert.equal(p.pad.notes.length, 2);
  assert.deepEqual((await say(null)).stuck, []);
});

test("no answer is said while the link stands, and unsaid when the link goes; try again asks at once (R-queue-030)", async () => {
  const h = desktop();
  const p = phone(h, doc(note("a")));
  h.loseReply = 1;
  await p.mover.connected();
  assert.deepEqual(p.stuck, [{ id: "a", why: NO_ANSWER }]);
  p.mover.disconnected();
  assert.deepEqual(p.stuck, []);
  await p.mover.retry();
  assert.equal(h.asks.length, 1, "no link, nothing asked");
  h.loseReply = 1; h.during = () => { h.during = null; p.mover.disconnected(); };
  await p.mover.connected();
  assert.deepEqual(p.stuck, [], "it was the link");
  h.refuse.set("a", "no room");
  await p.mover.connected();
  assert.equal(p.stuck[0].why, "no room");
  h.refuse.clear();
  await p.mover.retry();
  assert.deepEqual([p.pad.notes, p.stuck], [[], []]);
});

test("the last refused note gone from the pad: its line goes too", async () => {
  const h = desktop();
  h.refuse.set("a", "no");
  const p = phone(h, doc(note("a")));
  await p.mover.connected();
  p.pad = doc();
  await p.mover.kick();
  assert.deepEqual(p.stuck, []);
});

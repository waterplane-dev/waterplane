// The prompt pad's notes become backlog rows once (`padmove.ts`), R-queue-030, over the REAL intent
// store and backlog in a temp state dir. The sessions are fake; nothing here may start any row.
//
// What a crash leaves behind is built by taking files away: each test keeps exactly what was on disk
// after one of the writes in the module's header, opens the store again, and asks a second time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { padOriginAt, padOriginFolder, padWordsHash, INTENT_MAX_STEPS, PAD_MOVE_MAX } from "@waterplane/shared";

const { IntentManager } = await import("../dist/intents/manager.js");
const { BacklogManager } = await import("../dist/backlog.js");
const { addClientBacklogItem } = await import("../dist/agentintents.js");
const { NEVER_RESTORE } = await import("../dist/cli/statesnap.js");
const { passiveAllows } = await import("../dist/passive.js");
const { createPadMover, padItemId, PAD_ARCHIVE_FILE, PAD_LEDGER_FILE } = await import("../dist/padmove.js");

const SEP14 = Date.UTC(2026, 8, 14);
const note = (id, text = `words of ${id}`, more = {}) => ({ id, text, ts: SEP14, ...more });

/** A desktop: repos on disk, a state dir, the real store. `open()` is a daemon start. */
function desk(t, { workspace = true } = {}) {
  const root = mkdtempSync(join(tmpdir(), "waterplane-padmove-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const stateDir = join(root, ".waterplane");
  const repo = join(root, "alpha"), ws = join(root, "Workspace");
  mkdirSync(repo); mkdirSync(ws); mkdirSync(stateDir);
  const fired = [];
  const exec = (k) => async (row) => { fired.push([k, row.id]); return { ok: true, detail: "" }; };
  const targets = [{ worktreePath: repo, kind: "repo" }, ...(workspace ? [{ worktreePath: ws, kind: "workspace" }] : [])];
  const d = { root, stateDir, repo, ws, fired, targets, made: 0, madeAnswer: { error: "the disk is full" } };
  d.open = (over = {}) => {
    const store = new IntentManager({
      root, stateDir, sessions: () => [], sessionAlive: () => false, repoSession: () => null, repoAnySession: () => false,
      autoSlotsFree: () => 5, autoSlotsDetail: () => "", revivedSessionFor: () => null, diedAtLimit: () => false, stopCount: () => 0,
      isHooked: () => false, sessionIdleMs: () => 99_000, sessionHasPrompt: () => false, idleWindowMs: () => 1000, groupConcurrency: () => 6,
      knownDirs: async () => new Set([repo, ws]), budgetBlocked: () => false, autoFire: () => true, logVerdict: () => "unknown",
      executors: { freshSession: exec("fresh"), sweep: exec("sweep"), deliver: exec("deliver"), workItem: exec("work"), build: exec("build"), assess: exec("assess") },
      onChange: () => {},
    });
    const backlog = new BacklogManager(root, {}, store, { get: () => undefined, drop() {} });
    const containRepoDir = async (dir) => (typeof dir === "string" && dir.startsWith(root) ? dir : null);
    const mover = createPadMover({
      stateDir, targets: async () => d.targets, makeWorkspace: async () => { d.made++; return d.madeAnswer; },
      add: (p) => addClientBacklogItem({ containRepoDir, backlog }, p), row: (id) => store.get(id), ...over,
    });
    return { store, backlog, mover, rows: () => store.list().filter((r) => r.id.startsWith("pad-")) };
  };
  d.file = (name) => join(stateDir, name);
  d.archive = () => readFileSync(d.file(PAD_ARCHIVE_FILE), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  return d;
}

test("a note becomes one held row in its repo: its words, its chain, its own date, no alarm mark, and nothing starts it", async (t) => {
  const d = desk(t);
  const h = d.open();
  const text = `  leading space, umlauts äöü 🙂\n\n${"long ".repeat(9000)}end  `;
  const chain = note("c", "first", { cwd: d.repo, steps: ["second", "  third\n"] });
  const r = await h.mover.move([note("a", text, { cwd: d.repo }), chain]);
  assert.deepEqual(r.refused, []);
  assert.deepEqual(r.moved.map((m) => [m.id, m.repoDir, m.hash]), [["a", d.repo, padWordsHash({ text })], ["c", d.repo, padWordsHash(chain)]]);
  const [a, c] = r.moved.map((m) => h.store.get(m.itemId));
  assert.equal(a.payload.steps[0], text, "unchanged and uncut");
  assert.deepEqual(c.payload.steps, ["first", "second", "  third\n"]);
  for (const row of [a, c]) {
    assert.equal(row.manual, true);
    assert.equal(row.rescued, undefined);
    assert.equal(row.state, "queued");
    assert.equal(padOriginAt(row.origin), SEP14);
  }
  await new Promise((res) => setTimeout(res, 50));
  assert.deepEqual(d.fired, [], "auto is on and a slot is free, and it still waits for a tap");
  assert.deepEqual(d.archive().map((l) => l.note), [note("a", text, { cwd: d.repo }), chain]);
});

test("old notes go under what is already waiting, newest note first", async (t) => {
  const d = desk(t);
  const h = d.open();
  const mine = h.backlog.add("typed today", d.repo);
  await h.mover.move([note("n3", "x", { cwd: d.repo }), note("n2", "y", { cwd: d.repo })]);
  const order = [...h.store.list()].sort((x, y) => x.order - y.order).map((r) => r.payload.steps[0]);
  assert.deepEqual(order, ["typed today", "x", "y"]);
  assert.ok(mine.id);
});

test("asked again, from two phones at once, and after a daemon restart: the same answer, one row, one archive line", async (t) => {
  const d = desk(t);
  const h = d.open();
  const notes = [note("a", "one", { cwd: d.repo }), note("b", "two")];
  const [x, y] = await Promise.all([h.mover.move(notes), h.mover.move([...notes].reverse())]);
  assert.deepEqual([...y.moved].reverse(), x.moved);
  assert.deepEqual(await h.mover.move(notes), x);
  const again = d.open();
  assert.deepEqual(await again.mover.move(notes), x);
  assert.equal(again.rows().length, 2);
  assert.equal(d.archive().length, 2);
});

test("a note edited after it was moved is a new one; the words filed first stay filed", async (t) => {
  const d = desk(t);
  const h = d.open();
  const first = await h.mover.move([note("a", "one", { cwd: d.repo })]);
  const second = await h.mover.move([note("a", "one, reworked", { cwd: d.repo })]);
  assert.notEqual(first.moved[0].itemId, second.moved[0].itemId);
  assert.deepEqual(h.rows().map((r) => r.payload.steps[0]).sort(), ["one", "one, reworked"]);
});

for (const [stage, keep, wantArchive] of [
  ["1, the archive", { archive: true }, 2],
  ["2, the ledger's intent", { archive: true, ledger: "open" }, 1],
  ["3, the row", { archive: true, ledger: "open", rows: true }, 1],
  ["4, the ledger's receipt", { archive: true, ledger: "filed", rows: true }, 1],
]) {
  test(`a crash after write ${stage}: the next request ends with one row and the same answer`, async (t) => {
    const d = desk(t);
    const notes = [note("a", "one", { cwd: d.repo })];
    const want = await d.open().mover.move(notes);
    if (!keep.rows) rmSync(d.file("intents.json"), { force: true });
    if (!keep.ledger) rmSync(d.file(PAD_LEDGER_FILE));
    if (keep.ledger === "open") {
      const l = JSON.parse(readFileSync(d.file(PAD_LEDGER_FILE), "utf8"));
      for (const v of Object.values(l.moves)) delete v.filed;
      writeFileSync(d.file(PAD_LEDGER_FILE), JSON.stringify(l));
    }
    const h = d.open();
    assert.deepEqual(await h.mover.move(notes), want);
    assert.deepEqual(h.rows().map((r) => r.payload.steps[0]), ["one"]);
    assert.equal(d.archive().length, wantArchive);
  });
}

test("the crash between two rows of one batch: the filed one is named, the other is filed", async (t) => {
  const d = desk(t);
  let n = 0;
  const h = d.open();
  const dying = createPadMover({
    stateDir: d.stateDir, targets: async () => d.targets, makeWorkspace: async () => ({ error: "" }), row: (id) => h.store.get(id),
    add: async (p) => { if (++n === 2) throw new Error("killed"); return { ok: true, item: h.backlog.add(p.text, p.repoDir, undefined, undefined, undefined, p) }; },
  });
  const notes = [note("a", "one", { cwd: d.repo }), note("b", "two", { cwd: d.repo })];
  await assert.rejects(dying.move(notes));
  assert.equal(h.rows().length, 1);
  const r = await d.open().mover.move(notes);
  assert.deepEqual(r.moved.map((m) => m.id), ["a", "b"]);
  assert.equal(d.open().rows().length, 2);
  assert.deepEqual((await dying.move(notes)).moved.map((m) => m.id), ["a", "b"], "and a failed request does not block the ones behind it");
});

test("the row was deleted or finished, and the ledger lost too: the note is not filed a second time", async (t) => {
  const d = desk(t);
  const h = d.open();
  const notes = [note("a", "one", { cwd: d.repo })];
  const want = await h.mover.move(notes);
  h.store.remove(want.moved[0].itemId);
  assert.equal(h.rows().length, 0);
  assert.deepEqual(await h.mover.move(notes), want, "the ledger alone answers");
  rmSync(d.file(PAD_LEDGER_FILE));
  const later = d.open();
  assert.deepEqual(await later.mover.move(notes), want, "the archive of finished work answers");
  assert.equal(later.rows().length, 0);
});

test("a note with no repo, a gone repo or one elsewhere goes to the workspace; a removed worktree's goes to its repo", async (t) => {
  const d = desk(t);
  const h = d.open();
  symlinkSync(d.repo, join(d.root, "alias"));
  const r = await h.mover.move([
    note("alias", "w", { cwd: join(d.root, "alias") }), note("none"), note("gone", "x", { cwd: join(d.root, "deleted") }), note("outside", "y", { cwd: "/etc" }),
    note("wt", "z", { cwd: join(d.repo, ".claude", "worktrees", "fix") }),
  ]);
  assert.deepEqual(Object.fromEntries(r.moved.map((m) => [m.id, m.repoDir])), { alias: d.repo, none: d.ws, gone: d.ws, outside: d.ws, wt: d.repo });
  assert.equal(d.made, 0);
  // A picture its words name by path is still in the folder it was written for, so the row says which that was.
  const from = Object.fromEntries(r.moved.map((m) => [m.id, padOriginFolder(d.open().store.get(m.itemId).origin)]));
  assert.deepEqual(from, { alias: undefined, none: undefined, gone: join(d.root, "deleted"), outside: "/etc", wt: join(d.repo, ".claude", "worktrees", "fix") });
});

test("the row and the archive of finished work are both gone, and the record says filed: it is not filed again", async (t) => {
  // The store was lost, or a person deleted the row while the disk was full: the two look the same (module header).
  const d = desk(t);
  const notes = [note("a", "one", { cwd: d.repo })];
  const want = await d.open().mover.move(notes);
  rmSync(d.file("intents.json"), { force: true });
  const h = d.open();
  assert.deepEqual(await h.mover.move(notes), want);
  assert.equal(h.rows().length, 0);
  assert.deepEqual(d.archive().map((l) => l.note.text), ["one"], "the words are in the archive of raw notes");
});

test("a version rollback leaves the record of moved notes alone", () => {
  for (const f of [PAD_LEDGER_FILE, PAD_ARCHIVE_FILE, "pad-archive.1.jsonl"]) assert.ok(NEVER_RESTORE.has(f), f);
});

test("no workspace: one is made; if that fails the note is refused in words, nothing is written, and the others still go", async (t) => {
  const d = desk(t, { workspace: false });
  const h = d.open();
  const r = await h.mover.move([note("lost"), note("a", "one", { cwd: d.repo })]);
  assert.deepEqual(r.moved.map((m) => m.id), ["a"]);
  assert.equal(r.refused[0].id, "lost");
  assert.match(r.refused[0].why, /no workspace could be made.*the disk is full/);
  assert.deepEqual(d.archive().map((l) => l.note.id), ["a"]);
  d.madeAnswer = { path: d.ws };
  assert.equal((await h.mover.move([note("lost")])).moved[0].repoDir, d.ws, "the next round takes it");
});

test("a chain longer than a row holds is refused, never cut; blank notes and too many notes are refused in words", async (t) => {
  const d = desk(t);
  const h = d.open();
  const long = note("long", "0", { cwd: d.repo, steps: Array.from({ length: INTENT_MAX_STEPS }, (_, i) => `s${i}`) });
  const r = await h.mover.move([long, note("blank", "  ")]);
  assert.deepEqual(r.moved, []);
  assert.deepEqual(r.refused.map((x) => x.id).sort(), ["blank", "long"]);
  assert.match(r.refused.find((x) => x.id === "long").why, /41 steps/);
  assert.match((await h.mover.move(Array.from({ length: PAD_MOVE_MAX + 1 }, (_, i) => note(`n${i}`)))).error, /At most 100/);
  assert.ok((await h.mover.move("nope")).error);
  assert.equal(h.rows().length, 0);
});

test("a store that takes no more rows refuses the rest, and they go in later", async (t) => {
  const d = desk(t);
  const h = d.open();
  for (let i = 0; i < 498; i++) h.store.post({ id: `w${i}`, cwd: d.repo, payload: { kind: "prompt", steps: ["w"] }, target: { kind: "repo", fresh: true }, trigger: { kind: "now" }, manual: true });
  const notes = Array.from({ length: 4 }, (_, i) => note(`n${i}`, `n${i}`, { cwd: d.repo }));
  const r = await h.mover.move(notes);
  assert.equal(r.moved.length, 2);
  assert.match(r.refused[0].why, /did not take it.*500/);
  for (let i = 0; i < 10; i++) h.store.remove(`w${i}`);
  assert.equal((await h.mover.move(notes)).moved.length, 4);
  assert.equal(h.rows().length, 4);
  assert.equal(d.archive().length, 4, "a refused note is not archived twice");
});

test("a record that cannot be read refuses everything: not knowing is not 'never moved'", async (t) => {
  const d = desk(t);
  mkdirSync(d.file(PAD_LEDGER_FILE)); // reading a directory fails, as a permission would
  const h = d.open();
  assert.match((await h.mover.move([note("a")])).error, /could not read its record/);
  assert.equal(h.rows().length, 0);
  assert.equal(existsSync(d.file(PAD_ARCHIVE_FILE)), false);
});

test("the row id is made from the note and its words, so it can never be minted twice", () => {
  assert.equal(padItemId("a", "h"), padItemId("a", "h"));
  assert.notEqual(padItemId("a", "h"), padItemId("a", "h2"));
  assert.match(padItemId("a", "h"), /^pad-[0-9a-f]{20}$/);
});

test("a passive (kids') phone is refused the route", () => {
  assert.equal(passiveAllows("POST", "/api/pad/move"), false);
});

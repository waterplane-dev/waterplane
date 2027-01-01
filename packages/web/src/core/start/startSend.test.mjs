/**
 * The way from the start page's box into the queue loses nothing: files held on disk, parked first, words let go last.
 *
 *     node --test packages/web/src/core/start/startSend.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { createHeldFiles } = await import("./heldFiles.ts");
const { PARK_REFUSED, handOver, wordsWith } = await import("./startSend.ts");
const { sentRow, undoSteps } = await import("./startUndo.ts");

function fakeDb(o = {}) {
  const m = new Map();
  return { m, get: async (k) => m.get(k) ?? null, set: async (k, v) => { if (!o.full) m.set(k, v); }, del: async (k) => { m.delete(k); }, keys: async () => [...m.keys()] };
}
const png = (s) => new Blob([s], { type: "image/png" });

test("R-tabs-026 a held file is on disk, comes back after a reload in its order, and goes when it is taken out", async () => {
  const db = fakeDb();
  db.m.set("1234-ack", { name: "queued.png", blob: png("q") }); // a queued upload in the same store
  const h = createHeldFiles(db, () => 100);
  let slow;
  const first = h.hold({ blob: new Promise((r) => { slow = r; }), name: "a.png", note: "red box" });
  await h.hold({ blob: png("b"), name: "b.png" });
  slow(png("a"));
  await first;
  assert.deepEqual(h.files.get().map((f) => f.name), ["a.png", "b.png"], "the order of the taps, not of the bytes");
  const again = createHeldFiles(db);
  await again.load();
  assert.deepEqual(again.files.get().map((f) => [f.name, f.note, f.kept]), [["a.png", "red box", true], ["b.png", undefined, true]]);
  const id = again.files.get()[0].id;
  await again.hold({ blob: png("a2"), name: "a.png", note: "two" }, id);
  assert.deepEqual(again.files.get().map((f) => f.note), ["two", undefined], "marked again: the same place");
  await again.drop([id]);
  assert.equal(db.m.has(id), false);
  assert.equal(db.m.has("1234-ack"), true, "a queued upload is not this box's to touch");
});

test("R-tabs-026 a start right after a reload waits for what the disk still holds", async () => {
  const db = fakeDb();
  await createHeldFiles(db).hold({ blob: png("a"), name: "a.png" });
  const again = createHeldFiles(db);
  await again.settled();
  assert.deepEqual(again.files.get().map((f) => f.name), ["a.png"]);
  // Once per page: one that went with a start does not come back from the disk.
  again.files.set([]);
  await again.settled();
  assert.deepEqual(again.files.get(), []);
});

test("a full disk keeps the file in memory and says so; an unreadable one is no file", async () => {
  const h = createHeldFiles(fakeDb({ full: true }));
  assert.equal((await h.hold({ blob: png("a"), name: "a.png" })).kept, false);
  assert.equal(await h.hold({ blob: Promise.reject(new Error("gone")), name: "x.png" }), null);
  assert.equal(h.files.get().length, 1);
  assert.equal(h.busy.get(), 0);
});

test("R-tabs-026 a full phone still sends while the desktop is reachable: the bytes go from memory, and are gone with them", async () => {
  const { createUploadBytes } = await import("../queue/uploadBytes.ts");
  const up = createUploadBytes(fakeDb({ full: true }));
  assert.equal(await up.park("1", png("abc"), false), false, "offline nothing holds it, so nothing is promised");
  assert.equal(await up.park("1", png("abc"), true), true);
  const b = await up.read("1");
  assert.deepEqual([await b.text(), b.type], ["abc", "image/png"]);
  await up.drop("1");
  assert.equal(await up.read("1"), null);
  const db = fakeDb(), ok = createUploadBytes(db);
  assert.equal(await ok.park("2", png("x"), false), true);
  assert.equal(db.m.has("2"), true, "room on the disk: the disk keeps it");
  const broken = Object.assign(png("z"), { slice: () => ({ arrayBuffer: async () => { throw new Error("NotReadable"); } }), arrayBuffer: async () => { throw new Error("NotReadable"); } });
  assert.equal(await up.park("3", broken, true), false);
  const h = createHeldFiles(fakeDb({ full: true }));
  assert.equal(await h.hold({ blob: broken, name: "z.png" }), null, "said at the pick, not at the start");
  const o = { full: true }, d2 = fakeDb(o), h2 = createHeldFiles(d2);
  const f2 = await h2.hold({ blob: png("abc"), name: "a.png" });
  assert.equal(f2.kept, false);
  o.full = false;
  await h2.keep();
  assert.equal(h2.files.get()[0].kept, true, "space was freed: it is on the disk and the box stops warning");
  assert.equal(d2.m.has(f2.id), true);
});

const files = [{ id: "start:1", name: "a.png", blob: png("a"), note: "red box", kept: true }, { id: "start:2", name: "b.pdf", blob: png("b"), kept: true }];
const steps = (over = {}) => {
  const log = [];
  return { log, park: async (f, lane) => { log.push(`park ${f.name} ${lane}`); return { relPath: `.claude/inbox/${f.name}`, ackId: `u-${f.name}` }; },
    unpark: (a) => log.push(`back ${a}`), ref: (p, n) => (n ? `${p} (${n})` : p), send: (t) => { log.push(`send ${t}`); return true; }, ...over };
};

test("R-tabs-026 files are parked in the lane of the send, their paths follow the words, and only then the words go", async () => {
  const s = steps();
  const r = await handOver({ text: " fix this ", files, lane: "create:/dev/a" }, s);
  assert.deepEqual(s.log, ["park a.png create:/dev/a", "park b.pdf create:/dev/a", "send fix this\n.claude/inbox/a.png (red box)\n.claude/inbox/b.pdf"]);
  assert.equal(r.ok, true);
  assert.equal(wordsWith("", [".claude/inbox/a.png"]), ".claude/inbox/a.png");
});

test("R-tabs-026 one file that cannot be parked: nothing is sent, the parked one is taken back, and it is said", async () => {
  const s = steps();
  s.park = async (f) => { s.log.push(`park ${f.name}`); if (f.name === "b.pdf") throw new Error("full"); return { relPath: "p", ackId: "u-a.png" }; };
  assert.deepEqual(await handOver({ text: "x", files, lane: "l" }, s), { ok: false, why: PARK_REFUSED });
  assert.deepEqual(s.log, ["park a.png", "park b.pdf", "back u-a.png"]);
});

test("a refused send takes the files back; a send that went for a part keeps them for the words that stay", async () => {
  const s = steps({ send: async () => false });
  assert.deepEqual(await handOver({ text: "x", files, lane: "l" }, s), { ok: false });
  assert.deepEqual(s.log.slice(-2), ["back u-a.png", "back u-b.pdf"]);
  const p = steps({ send: () => ({ keep: ["/dev/b"] }) });
  assert.deepEqual((await handOver({ text: "x", files: [], lane: "l" }, p)).partly, ["/dev/b"]);
});

test("R-tabs-024 Undo is there only while every row can still be taken back", () => {
  const q = (ackId, status) => ({ ackId, status });
  const backlog = sentRow({ ackId: "1", mode: "backlog" });
  assert.deepEqual(undoSteps([backlog], [q("1", "queued")], new Map(), []), [{ from: "queue", ackId: "1" }]);
  assert.equal(undoSteps([backlog], [q("1", "pending")], new Map(), []), null, "on the wire right now");
  assert.equal(undoSteps([backlog], [], new Map(), []), null, "delivered, and the desktop has not named it");
  assert.deepEqual(undoSteps([backlog], [], new Map([["1", { ok: true, runId: "b7" }]]), []), [{ from: "desktop", id: "b7", clear: { t: "backlog.remove", id: "b7" } }]);
  const timed = sentRow({ ackId: "2", mode: "op", op: { t: "schedule.save", entry: { id: "e1" } } });
  assert.deepEqual(undoSteps([timed], [], new Map(), []), [{ from: "desktop", id: "e1", clear: { t: "schedule.remove", id: "e1" } }]);
  assert.equal(undoSteps([timed], [], new Map(), [{ id: "e1", state: "running" }]), null, "begun");
  const session = sentRow({ ackId: "3", mode: "op", op: { t: "session.create" } });
  assert.deepEqual(undoSteps([session], [q("3", "queued")], new Map(), []), [{ from: "queue", ackId: "3" }]);
  assert.equal(undoSteps([session], [], new Map(), []), null, "a session that started is not undone");
  assert.equal(undoSteps([backlog, session], [q("1", "queued")], new Map(), []), null, "half an undo is none");
  assert.equal(undoSteps([], [], new Map(), []), null);
});

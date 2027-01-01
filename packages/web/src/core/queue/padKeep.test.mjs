/**
 * What of the prompt pad could be lost on this phone (`padKeep.ts`), over the real sync (`settings.ts`) and storage: the
 * edit a merge drops, the desktop's copy of an earlier link, a pad that cannot be read, a refused request. R-queue-030.
 *
 *     node --test packages/web/src/core/queue/padKeep.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { parsePad, retireMoved, padWordsHash, serializePad, upsertNote } from "@waterplane/shared";

// The whole connection hangs on it, and its timers would keep this file alive.
registerHooks({ resolve: (spec, ctx, next) => (spec === "./link" ? { url: "data:text/javascript,export const deviceId = () => 'd1'", shortCircuit: true } : next(spec, ctx)) });

const store = new Map(), full = new Set();
globalThis.localStorage = {
  get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null, getItem: (k) => store.get(k) ?? null,
  setItem: (k, v) => { if (full.has(k)) throw new Error("quota"); store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); },
};
globalThis.window = Object.assign(new EventTarget(), { localStorage: globalThis.localStorage, location: { origin: "http://x", hostname: "x", search: "", hash: "", pathname: "/" } });
globalThis.location = window.location;
globalThis.document = Object.assign(new EventTarget(), { visibilityState: "visible" });
const { LS } = await import("../../storage.ts");
const settings = await import("../../settings.ts"), sync = await import("../../syncState.ts");
await import("../../outbox.ts"); // registers the guard
settings.installSettingsSync(() => {}); // without a sender a push tries again for ever
const { dropUnreadPad, loadPadAsks, loadUnreadPad, savePadAsks } = await import("./padKeep.ts");
const { movePad } = await import("../../webapi/webapiPad.ts");

const NOW = Date.now(), DAY = 86_400_000;
const note = (id, text, ts = NOW - 40 * DAY) => ({ id, text, ts });
const doc = (...notes) => ({ notes, tombs: [] });
const moved = (d) => retireMoved(d, d.notes.map((n) => ({ id: n.id, hash: padWordsHash(n) })));
/** The desktop's document arrives, as on every connect. */
const connect = (d, ts = NOW) => { sync.setSyncOnline(true); settings.mergeSettingsDoc({ [LS.pad]: { value: typeof d === "string" ? d : serializePad(d), ts } }); };
const pad = () => parsePad(store.get(LS.pad) ?? "[]");
const texts = (l) => l.map((n) => n.text).sort();
let n = 0;
beforeEach(() => { store.clear(); full.clear(); savePadAsks([]); dropUnreadPad(); sync.setSyncOnline(false); n++; });

test("an edit made offline, older than the move or of the same moment, is kept to be asked about (R-queue-030)", () => {
  for (const ts of [NOW - 9 * DAY, NOW - 40 * DAY, NOW - 41 * DAY]) {
    const id = `a${n++}`, base = doc(note(id, "one"));
    store.set(LS.pad, serializePad(doc(note(id, "one, reworked on the train", ts))));
    connect(moved(base));
    assert.deepEqual(texts([...pad().notes, ...loadPadAsks()]), ["one, reworked on the train"], `written ${(NOW - ts) / DAY} days ago`);
    savePadAsks([]);
  }
});

test("words the desktop was heard to hold and somebody then deleted or reworked by hand are not asked about", () => {
  const id = `k${n}`, later = Date.now() + 60_000;
  connect(doc(note(id, "bought it"), note(`${id}b`, "old words")));
  assert.deepEqual(texts(pad().notes), ["bought it", "old words"]);
  connect({ notes: [note(`${id}b`, "new words", later)], tombs: [{ id, gone: later }] }, NOW + 1);
  assert.deepEqual([texts(pad().notes), loadPadAsks()], [["new words"], []]);
});

test("the move's own delete never passes for one by hand, also not for words the desktop was heard to hold (R-queue-030)", () => {
  // The desktop held the edit for a moment; then a phone that had moved the note before pushed its own copy over it.
  const id = `m${n}`, edit = doc(note(id, "one, reworked"));
  connect(edit);
  connect(moved(doc(note(id, "one"))), NOW + 1);
  assert.deepEqual(texts([...pad().notes, ...loadPadAsks()]), ["one, reworked"]);
});

test("a phone with no room for the list still holds it while the page lives", () => {
  const id = `f${n}`;
  full.add(LS.padAsk);
  store.set(LS.pad, serializePad(doc(note(id, "mine", NOW - 41 * DAY))));
  connect(moved(doc(note(id, "theirs"))));
  assert.deepEqual(texts(loadPadAsks()), ["mine"]);
});

test("what the desktop held before the link went down proves nothing: every connect waits for its own copy (R-queue-030)", () => {
  connect(doc(note(`h${n}`, "one")));
  assert.equal(settings.desktopHeard.get(), true);
  assert.ok(settings.desktopHolds(LS.pad));
  sync.setSyncOnline(false);
  assert.equal(settings.desktopHeard.get(), false);
  assert.equal(settings.desktopHolds(LS.pad), undefined);
  sync.setSyncOnline(true);
  assert.equal(settings.desktopHeard.get(), false, "connected is not yet heard");
  settings.mergeSettingsDoc({});
  assert.equal(settings.desktopHeard.get(), true, "also when it holds no pad at all");
});

test("a pad that cannot be read is put aside before anything replaces it, once (R-queue-030)", () => {
  const torn = '[{"id":"a","text":"half of a no';
  store.set(LS.pad, torn);
  connect(upsertNote(doc(), note(`u${n}`, "from the desktop", NOW)));
  assert.equal(loadUnreadPad(), torn);
  assert.deepEqual(texts(pad().notes), ["from the desktop"]);
  store.set(LS.pad, torn);
  connect(upsertNote(doc(), note(`u${n}`, "from the desktop, later", NOW + 1)), NOW + 1);
  assert.equal(loadUnreadPad(), torn, "not twice");
  dropUnreadPad();
  assert.equal(loadUnreadPad(), null);
});

test("the desktop's refusal comes back in its own words; 404 is an older desktop; no words or no answer throws (R-queue-030)", async () => {
  const answer = (status, body) => { globalThis.fetch = async () => new Response(body, { status }); return movePad([note("a", "x")]); };
  assert.deepEqual(await answer(500, '{"error":"the list of moved notes cannot be read"}'), { error: "the list of moved notes cannot be read" });
  assert.equal(await answer(404, '{"error":"not found"}'), null);
  assert.deepEqual(await answer(200, '{"moved":[],"refused":[]}'), { moved: [], refused: [] });
  await assert.rejects(answer(502, "<html>"));
  globalThis.fetch = async () => { throw new TypeError("Failed to fetch"); };
  await assert.rejects(movePad([note("a", "x")]));
});

/** "Keep my things first": words leave their box only once something else has them, and "kept" is said only of what the desktop answered for. */
import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";

// The app's modules name each other without an ending, as the bundler takes them.
registerHooks({ resolve(spec, ctx, next) {
  if (spec === "./link") return { url: "data:text/javascript,export const deviceId = () => 'd1'", shortCircuit: true }; // the whole connection hangs on it, and only a page can load that
  if (!/^\.\.?\//.test(spec) || !ctx.parentURL || /\.(m?[jt]sx?|json)$/.test(spec)) return next(spec, ctx);
  for (const end of [".ts", ".tsx", "/index.ts"]) { const u = new URL(spec + end, ctx.parentURL); if (existsSync(fileURLToPath(u)) && statSync(fileURLToPath(u)).isFile()) return { url: u.href, shortCircuit: true }; }
  return next(spec, ctx);
} });

const store = new Map();
globalThis.localStorage = { get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null, getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
globalThis.window = Object.assign(new EventTarget(), { localStorage: globalThis.localStorage });
Object.defineProperty(globalThis, "navigator", { value: { userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8 Build/A) Chrome/1", onLine: true }, configurable: true });
const { LS } = await import("../storage.ts"), { bindCore } = await import("../core/api.ts"), { bindRescue } = await import("../outbox.ts"), { rescueQueue } = await import("../rescueFile.ts");
const { outboxStore } = await import("../core/queue/store.ts"), sync = await import("../syncState.ts"), settings = await import("../settings.ts"), { keepThings, installKeptBack, keepWait } = await import("./keepThings.ts");
const { draftMoved } = await import("../core/compose/draftStore.ts"), { parkedKeyFor } = await import("@waterplane/shared");

keepWait.ms = 1500; // over the push's own wait
const w = { status: "open", filed: [], take: true };
bindCore({ conn: { get status() { return w.status; } }, world: { sessions: [{ id: "s1", cwd: "/r/shop" }] }, say: { toast: () => {} } });
bindRescue((f) => { w.filed.push(f); return w.take ? false : null; }, () => null);
const ID = "c".repeat(32);
const shell = (id = ID) => { globalThis.Capacitor = { Plugins: { ShellSave: { keepId: async () => ({ id }) } } }; };
const raw = store.set.bind(store);
store.set = (k, v) => { if (w.full === k) throw new Error("quota"); return raw(k, v); };
// The app's own sync, against a desktop that echoes each write back when it answers.
settings.installSettingsSync((m) => { if (w.answers && m.t === "settings.set") settings.applyRemoteSetting(m.key, m.value, m.ts); });
sync.setSyncOnline(true);
/** What the desktop says it holds, as a connect does. */
const desktopHas = (key, value, ts = 9e15) => settings.mergeSettingsDoc({ [key]: { value, ts } });
beforeEach(() => { store.clear(); settings.mergeSettingsDoc({}); sync.resetSyncState(); sync.setSyncOnline(true); outboxStore.set([]); shell(); Object.assign(w, { status: "open", filed: [], take: true, answers: true, full: null }); rescueQueue.reaim = null; });

test("without the desktop nothing is moved", async () => {
  w.status = "closed"; raw(LS.composeDrafts, '{"s1":"half a thought"}');
  assert.match(await keepThings(async () => 0), /not connected, so nothing was moved/);
  assert.equal(store.get(LS.composeDrafts), '{"s1":"half a thought"}'); assert.ok(!store.has(LS.phoneKept));
});

test("drafts go to their repo's backlog marked and held, then leave the box; the phone's choices go beside them", async () => {
  raw(LS.composeDrafts, '{"s1":"half a thought"}'); raw(LS.theme, "dark"); raw(LS.deviceToken, "SECRET");
  const r = await keepThings(async () => 0);
  assert.deepEqual(w.filed.map((f) => [f.text, f.repoDir, f.hold, /storage/.test(f.rescued.why)]), [["half a thought", "/r/shop", true, true]]);
  assert.deepEqual(r, { words: 1, choices: 1, still: [] });
  assert.ok(!(store.get(LS.composeDrafts) ?? "").includes("half a thought")); assert.ok(!store.get(LS.phoneKept).includes("SECRET"));
});

test("the send sheet's untouched copy of a box's words is not a second draft to keep", async () => {
  raw(LS.composeSheets, '{"send.compose":"every monday","other":"typed here"}'); raw(LS.sheetCopies, '{"send.compose":"every monday"}');
  // Neither has a repo here, so what counts as a draft stays, and each is said.
  const r = await keepThings(async () => 0);
  assert.equal(r.still.filter((x) => x.startsWith("A draft stays here")).length, 1, "only the typed one");
});

test("a waiting prompt is moved to its repo's backlog; one that may be on its way stays, and that is said", async () => {
  const row = (ackId, o = {}) => ({ ackId, sessionId: "s1", cwd: "/r/shop", text: ackId, ts: 1, status: "queued", ...o });
  outboxStore.set([row("a"), row("b")]);
  rescueQueue.reaim = (id, to) => { assert.deepEqual([to.cwd, to.mode], ["/r/shop", "backlog"]); if (id === "b") return false; outboxStore.set(outboxStore.get().filter((e) => e.ackId !== id)); return true; };
  const r = await keepThings(async () => 0);
  assert.equal(r.words, 1); assert.equal(r.still.length, 1); assert.match(r.still[0], /1 message could not be handed over yet and is only here/);
});

test("what the desktop did not answer for is not called kept", async () => {
  w.answers = false; raw(LS.theme, "dark");
  const r = await keepThings(async () => 0);
  assert.equal(r.choices, 0); assert.match(r.still.join(), /not confirmed this phone's settings/);
});

test("a settings write the phone could not make is not called kept, though the desktop was 'synced' before", async () => {
  raw(LS.theme, "dark"); desktopHas(LS.phoneKept, ""); w.full = LS.phoneKept;
  const r = await keepThings(async () => 0);
  assert.equal(r.choices, 0); assert.match(r.still.join(), /storage is full/);
});

test("a desktop whose time stamp is ahead has not confirmed anything by that", async () => {
  w.answers = false; raw(LS.theme, "dark");
  desktopHas(LS.phoneKept, "");
  sync.noteSynced(LS.phoneKept, 9e15);
  const r = await keepThings(async () => 0);
  assert.equal(r.choices, 0); assert.match(r.still.join(), /not confirmed this phone's settings/);
});

test("the pad is called there only when the desktop was heard to hold it", async () => {
  w.answers = false; raw(LS.pad, '{"notes":[1]}'); sync.noteSynced(LS.pad, 9e15);
  assert.match((await keepThings(async () => 0)).still.join(), /not confirmed the old pad notes/);
  desktopHas(LS.pad, '{"notes":[1]}', 1);
  assert.ok(!(await keepThings(async () => 0)).still.join().includes("pad"));
});

test("an app that cannot give the settings back says so, and writes nothing", async () => {
  globalThis.Capacitor = { Plugins: {} }; raw(LS.theme, "dark");
  const r = await keepThings(async () => 0);
  assert.equal(r.choices, 0); assert.match(r.still.join(), /cannot give a phone its settings back/); assert.ok(!store.has(LS.phoneKept));
});

test("words parked for another desktop are all seen, and an empty box is not words", async () => {
  raw(LS.hosts, JSON.stringify([{ id: "host1", name: "Here", base: "http://a" }, { id: "host2", name: "Tower", base: "http://b" }])); raw(LS.hostActive, "host1");
  for (const [k, v] of [[LS.composeDrafts, '{"s":""}'], [LS.compose, ""], [LS.outbox, "[]"]]) raw(parkedKeyFor(k, "host2"), v);
  assert.ok(!(await keepThings(async () => 0)).still.join().includes("Tower"));
  for (const k of [LS.backlogDraft, LS.fanoutText, LS.dictations, LS.outbox, LS.compose]) {
    for (const x of [LS.backlogDraft, LS.fanoutText, LS.dictations, LS.outbox, LS.compose]) store.delete(parkedKeyFor(x, "host2"));
    raw(parkedKeyFor(k, "host2"), k === LS.compose ? "plain words" : '[{"name":"words"}]');
    assert.match((await keepThings(async () => 0)).still.join(), /Unsent words for Tower/, k);
  }
});

test("a moved session draft is told to the box that shows it", async () => {
  raw(LS.composeDrafts, '{"s1":"half a thought"}');
  await keepThings(async () => 0);
  assert.deepEqual(draftMoved.get(), { id: "s1", text: "half a thought" });
});

test("a freshly begun app takes its own entry once", async () => {
  const map = JSON.stringify({ v: 2, phones: { [ID]: { at: Date.now() - 1000, keys: { theme: "dark" } } } });
  const toasts = []; bindCore({ conn: { get status() { return w.status; } }, world: { sessions: [] }, say: { toast: (t) => toasts.push(t) } });
  raw(LS.phoneSince, String(Date.now())); raw(LS.phoneKept, map);
  const off = installKeptBack(); await new Promise((r) => setTimeout(r, 10));
  assert.equal(store.get(LS.theme), "dark"); assert.ok(store.has(LS.phoneTaken)); assert.equal(store.get(LS.phoneKept), map, "the map stays: other phones are in it");
  store.set(LS.theme, "light"); off(); installKeptBack()(); await new Promise((r) => setTimeout(r, 10));
  assert.equal(store.get(LS.theme), "light"); assert.equal(toasts.length, 1);
});

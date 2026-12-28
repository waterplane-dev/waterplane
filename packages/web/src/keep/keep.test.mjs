/** What survives clearing this app's storage (`keep/`): every key has an answer, nothing that signs in is ever copied, and one phone's choices come back once, to it alone. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SYNCED_SETTING_KEYS } from "@waterplane/shared";

const store = new Map();
globalThis.localStorage = { get length() { return store.size; }, key: (i) => [...store.keys()][i] ?? null, getItem: (k) => store.get(k) ?? null, setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } };
globalThis.window = { localStorage: globalThis.localStorage };
const { LS } = await import("../storage.ts"), { CLEARED, STAYS_LOST } = await import("./clearing.ts");
const { KEPT_MAX, keptEntry, keptFor, keptWith, markPhoneSince, mergeKept, phonesOf, storageEmpty } = await import("./keptDoc.ts");

const NOW = 1_800_000_000_000, A = "a".repeat(32), B = "b".repeat(32), HERE = { id: A, since: NOW + 1000, now: NOW + 5000 };
const text = (o, id = A, now = NOW, current = null) => keptWith(current, id, keptEntry(from(o), now).doc, now);
const from = (o) => (k) => o[k] ?? null;

test("every key has one answer, and the synced ones are exactly those the desktop has", () => {
  assert.deepEqual(Object.keys(LS).filter((k) => !(k in CLEARED)), []);
  assert.deepEqual(Object.keys(CLEARED).filter((k) => CLEARED[k] === "desktop").map((k) => LS[k]).sort(), [...SYNCED_SETTING_KEYS].sort());
  assert.ok(STAYS_LOST.some((t) => /sign-in/.test(t)));
});

test("a sign-in, a key, the list of desktops and an extension's store never go into the document, nor come out of one", () => {
  const all = Object.fromEntries(Object.values(LS).map((k) => [k, "SECRET"]));
  const { keys } = keptEntry((k) => all[k] ?? "SECRET", NOW).doc, never = Object.keys(CLEARED).filter((k) => CLEARED[k] !== "kept");
  for (const k of ["deviceToken", "tokenSeal", "appLockBlob", "hosts", "hostBase", "lanIdentity", "deviceId", "phoneTaken"]) assert.ok(never.includes(k), k);
  assert.deepEqual(Object.keys(keys).filter((k) => CLEARED[k] !== "kept"), []);
  const forged = JSON.stringify({ v: 2, phones: { [A]: { at: NOW, keys: { theme: "dark", deviceToken: "x", hosts: "[]", hostBase: "http://evil", "extdev.a.b": "x", busySend: 7 } } } });
  assert.deepEqual(keptFor(forged, HERE).keys, [[LS.theme, "dark"]]);
});

test("a phone gets its own entry back on a freshly begun app, and no other phone does", () => {
  const map = text({ [LS.theme]: "dark", [LS.textScale]: "1.2" });
  assert.deepEqual(keptFor(map, HERE).keys.sort(), [[LS.textScale, "1.2"], [LS.theme, "dark"]].sort());
  for (const o of [{ since: 0 }, { since: NOW - 1 }, { id: B }, { id: "" }, { now: NOW + 91 * 86_400_000 }]) assert.equal(keptFor(map, { ...HERE, ...o }), null, JSON.stringify(o));
  for (const bad of [null, "", "{", "[]", '{"v":2}', '{"v":2,"phones":{"x":1}}', `{"v":1,"at":${NOW},"model":"Pixel 8","keys":{"theme":"dark"}}`]) assert.equal(keptFor(bad, HERE), null, String(bad));
});

test("two phones keep their things and neither loses the other's, whoever wrote last", () => {
  const a = text({ [LS.theme]: "dark" }), b = text({ [LS.theme]: "light" }, B, NOW + 1);
  const both = mergeKept(b, a, NOW + 2);
  assert.deepEqual(Object.keys(phonesOf(both)).sort(), [A, B]);
  assert.equal(mergeKept(a, b, NOW + 2), both, "the same text on both phones");
  assert.equal(mergeKept(both, a, NOW + 2), both, "nothing to add: nothing to push back");
  assert.equal(mergeKept("", "", NOW), "");
  assert.deepEqual(Object.keys(phonesOf(text({}, B, NOW + 3, a))).sort(), [A, B], "a write changes only its own entry");
  assert.equal(phonesOf(mergeKept(text({ [LS.theme]: "new" }, A, NOW + 9), a, NOW + 9))[A].keys.theme, "new");
});

test("old entries go; too large a map drops the oldest of the others first", () => {
  const old = text({ [LS.theme]: "dark" }, B, NOW - 91 * 86_400_000);
  assert.deepEqual(Object.keys(phonesOf(text({}, A, NOW, old))), [A]);
  const big = text({ [LS.fileRemarks]: "x".repeat(KEPT_MAX / 2) }, B, NOW + 50); // a clock ahead of this phone's
  const out = text({ [LS.fileRemarks]: "y".repeat(KEPT_MAX / 2) }, A, NOW, big);
  assert.deepEqual(Object.keys(phonesOf(out)), [A]); assert.ok(out.length <= KEPT_MAX);
});

test("too much is cut by leaving out large choices, never remarks a person typed; and what still does not fit is said", () => {
  const big = "x".repeat(KEPT_MAX);
  assert.deepEqual(keptEntry(from({ [LS.cmdHistory]: big, [LS.fileRemarks]: "my words", [LS.theme]: "dark" }), NOW).doc.keys, { theme: "dark", fileRemarks: "my words" });
  assert.equal(keptEntry(from({ [LS.fileRemarks]: big }), NOW), null);
});

test("an app that was in use before anybody asked takes nothing back", () => {
  assert.ok(storageEmpty()); markPhoneSince(true, NOW); assert.equal(store.get(LS.phoneSince), String(NOW));
  markPhoneSince(false, NOW + 9); assert.equal(store.get(LS.phoneSince), String(NOW), "the first word stands");
  store.clear(); markPhoneSince(false, NOW); assert.equal(store.get(LS.phoneSince), "0");
});

import test from "node:test";
import assert from "node:assert/strict";
import { TimeoutError } from "@waterplane/shared";
import { noTurnsWhy, turnsRead } from "./turnsRead.ts";

const doc = (...ids) => ({ sessionId: "s", source: "jsonl", turns: ids.map((id) => ({ id })), updatedAt: 1 });
const never = (what) => () => { throw new Error(`${what} was asked`); };
const fails = (e) => async () => { throw e; };

test("link up: the desktop's document, with no age, and the saved copy is not read", async () => {
  assert.deepEqual(await turnsRead({ up: true, live: async () => doc("a", "b"), saved: never("the copy") }), { turns: [{ id: "a" }, { id: "b" }], savedAt: null });
});

test("link down: the desktop is not asked, the saved copy comes with when it was saved", async () => {
  const saved = async () => ({ value: doc("a"), savedAt: 1700 });
  assert.deepEqual(await turnsRead({ up: false, live: never("the desktop"), saved }), { turns: [{ id: "a" }], savedAt: 1700 });
});

test("link up but the desktop does not answer: the saved copy with its age, never passed off as current", async () => {
  const saved = async () => ({ value: doc("a"), savedAt: 1700 });
  for (const e of [new TimeoutError(12_000, "transcript"), new Error("500 transcript")])
    assert.deepEqual(await turnsRead({ up: true, live: fails(e), saved }), { turns: [{ id: "a" }], savedAt: 1700 });
});

test("nothing anywhere is a sentence, and which one says who had nothing", async () => {
  const none = { saved: async () => null };
  const offline = "The desktop can't be reached, and this phone has no saved copy of this session.";
  assert.deepEqual(await turnsRead({ up: false, live: never("the desktop"), ...none }), { why: offline });
  assert.deepEqual(await turnsRead({ up: true, live: fails(new TypeError("Failed to fetch")), ...none }), { why: offline });
  assert.deepEqual(await turnsRead({ up: true, live: fails(new Error("404 transcript")), ...none }), { why: "Nothing is recorded for this session yet." });
  assert.match(noTurnsWhy(new Error("500 transcript")), /^The desktop could not read/);
  assert.doesNotMatch(noTurnsWhy(new Error("500 transcript")), /500/, "no status code in a person's sentence");
});

test("a phone whose storage cannot be opened still gets the sentence", async () => {
  assert.ok("why" in await turnsRead({ up: false, live: never("the desktop"), saved: fails(new Error("no IndexedDB")) }));
});

test("a session with no turns yet is an empty list, not a refusal", async () => {
  assert.deepEqual(await turnsRead({ up: true, live: async () => doc(), saved: never("the copy") }), { turns: [], savedAt: null });
});

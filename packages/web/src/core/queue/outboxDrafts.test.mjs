/** The draft maps' pure half (`outboxDrafts.ts`). node --test packages/web/src/core/queue/outboxDrafts.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { appendFirstStep, withDraft } from "./outboxDrafts.ts";

/** What `saveDraft`/`saveSheetDraft` wrote before the split: a set or delete IN PLACE. */
function inPlace(all, key, text) {
  if (text) all[key] = text;
  else delete all[key];
  return all;
}

test("withDraft stores the same bytes the in-place write did, for a set, an overwrite and a delete", () => {
  const base = () => ({ a: "one", b: "two", c: "three" });
  for (const [key, text] of [["b", "TWO"], ["d", "four"], ["b", ""], ["zz", ""], ["a", "one"]]) {
    assert.equal(JSON.stringify(withDraft(base(), key, text)), JSON.stringify(inPlace(base(), key, text)), `${key}=${JSON.stringify(text)}`);
  }
});

test("withDraft never touches the map it was given, and keeps every other draft", () => {
  const all = { s1: "words", s2: "more words" };
  const next = withDraft(all, "s1", "");
  assert.deepEqual(all, { s1: "words", s2: "more words" }, "the read copy is unchanged");
  assert.deepEqual(next, { s2: "more words" });
  assert.deepEqual(withDraft({}, "s3", "x"), { s3: "x" });
});

test("withDraft has no cap: a thousand drafts are a thousand drafts", () => {
  let all = {};
  for (let i = 0; i < 1000; i++) all = withDraft(all, `k${i}`, `t${i}`);
  assert.equal(Object.keys(all).length, 1000);
  assert.equal(all.k0, "t0", "the oldest is still there");
});

test("appendFirstStep appends to step one only; the chain after \\f survives", () => {
  assert.equal(appendFirstStep("look", "@a.jpg"), "look @a.jpg");
  assert.equal(appendFirstStep("look ", "@a.jpg"), "look @a.jpg", "no double space after whitespace");
  assert.equal(appendFirstStep("look\n", "@a.jpg"), "look\n@a.jpg");
  assert.equal(appendFirstStep("", "@a.jpg"), "@a.jpg", "an empty draft becomes the ref");
  assert.equal(appendFirstStep("one\ftwo\fthree", "@a.jpg"), "one @a.jpg\ftwo\fthree");
  assert.equal(appendFirstStep("\ftwo", "@a.jpg"), "@a.jpg\ftwo", "an empty first step with a chain behind it");
});

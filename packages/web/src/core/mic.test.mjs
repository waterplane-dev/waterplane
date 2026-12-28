import test from "node:test";
import assert from "node:assert/strict";
import { claimMic, micOpen, watchMic } from "./mic.ts";

/** What a watcher hears while `fn` runs. */
function heard(fn) {
  const out = [];
  const off = watchMic((open) => out.push(open));
  try { fn(); } finally { off(); }
  return out;
}

test("open from the claim to the give-back; a watcher hears each change once and nothing at the start", () => {
  assert.equal(micOpen(), false);
  assert.deepEqual(heard(() => {
    const done = claimMic();
    assert.equal(micOpen(), true);
    done();
    assert.equal(micOpen(), false);
  }), [true, false]);
});

test("two microphones: closed only when the last one is let go", () => {
  assert.deepEqual(heard(() => {
    const a = claimMic(), b = claimMic();
    a();
    assert.equal(micOpen(), true, "the other one still records");
    b();
  }), [true, false]);
  assert.equal(micOpen(), false);
});

test("a give-back called twice (an error, then the end it causes) never takes another's claim", () => {
  const a = claimMic(), b = claimMic();
  a(); a();
  assert.equal(micOpen(), true);
  b();
  assert.equal(micOpen(), false);
});

test("a claim held across two captures leaves no gap: a long dictation rolling into its next clip stays open", () => {
  assert.deepEqual(heard(() => {
    const first = claimMic(), bridge = claimMic();
    first();
    const second = claimMic();
    bridge();
    second();
  }), [true, false]);
});

test("an unsubscribed watcher hears nothing more, and one that joins late starts from what is so now", () => {
  const done = claimMic();
  assert.deepEqual(heard(done), [false]);
  const seen = [];
  watchMic((open) => seen.push(open))();
  claimMic()();
  assert.deepEqual(seen, []);
});

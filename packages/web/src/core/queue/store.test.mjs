/**
 * The queue store is the truth and `outboxRef` is a read-only view of it:
 * a row is visible to the flusher the moment `set` returns (and inside a
 * subscriber), and the view object never changes identity.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { outboxStore, outboxRef } from "./store.ts";

const row = (ackId) => ({ ackId, status: "queued" });

test("outboxRef.current is the new list as soon as set returns", () => {
  const list = [row("a1")];
  outboxStore.set(list);
  assert.equal(outboxRef.current, list);
});

test("a subscriber sees the new list through outboxRef", () => {
  const list = [row("b1")];
  let seen = null;
  const off = outboxStore.subscribe(() => { seen = outboxRef.current; });
  try { outboxStore.set(list); } finally { off(); }
  assert.equal(seen, list);
});

test("a write made inside a subscriber is what the next reader sees", () => {
  const first = [row("c1")];
  const second = [row("c1"), row("c2")];
  let wrote = false;
  const off = outboxStore.subscribe(() => {
    if (!wrote && outboxRef.current === first) { wrote = true; outboxStore.set(second); }
  });
  try { outboxStore.set(first); } finally { off(); }
  assert.equal(outboxRef.current, second);
});

test("the view's identity never changes and it cannot be assigned", () => {
  const view = outboxRef;
  outboxStore.set([row("d1")]);
  assert.equal(outboxRef, view);
  assert.throws(() => { "use strict"; outboxRef.current = []; }, TypeError);
});

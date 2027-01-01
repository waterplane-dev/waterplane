import test from "node:test";
import assert from "node:assert/strict";
import { askRouteWords, dropRouteWordsAnswer, routeWordsAsked } from "./routeWordsAsk.ts";

test("one ask at a time, and its answer waits until it is used or turned down", async () => {
  let done, asks = 0;
  const ask = () => { asks++; return new Promise((r) => { done = r; }); };
  const first = askRouteWords("", ask);
  await askRouteWords("", ask);
  assert.equal(asks, 1);
  assert.deepEqual(routeWordsAsked.get(), { asking: true, answer: null });
  dropRouteWordsAnswer();
  assert.equal(routeWordsAsked.get().asking, true, "a dropped answer does not call off the one being written");
  const answer = { ok: true, add: [{ target: "a", words: ["b"] }] };
  done(answer); await first;
  assert.deepEqual(routeWordsAsked.get(), { asking: false, answer });
  dropRouteWordsAnswer();
  assert.equal(routeWordsAsked.get().answer, null);
});

test("an ask that throws leaves the button usable", async () => {
  await assert.rejects(askRouteWords("", () => Promise.reject(new Error("x"))));
  assert.deepEqual(routeWordsAsked.get(), { asking: false, answer: null });
});

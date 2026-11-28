/**
 * `sendCut.ts` — a chain or sweep the queue refused PART-WAY. Pinned: nothing
 * queued keeps every word in the box; k queued keeps ONLY the rest (so a second
 * Send can never queue steps 1..k again), a chain that went now keeps its rest
 * on `when it's free` so it files behind what is pinned, and the sentence names
 * exactly which part went.
 *
 *     node --test packages/web/src/core/send/sendCut.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { chainCut, seedAfterCut, sweepCut } from "./sendCut.ts";

const SESSION = { kind: "session", sessionId: "s1", cwd: "/r/a" };
const steps = ["one", "two", "three", "four"];
const chain = (when) => ({ prompts: steps, target: SESSION, when, sequential: false });

test("a chain refused before anything was queued keeps all of it", () => {
  const cut = chainCut(chain({ kind: "idle" }), steps, 0);
  assert.equal(cut.result, false);
  assert.match(cut.said, /nothing was sent; its words are still in the box/);
});

test("a chain refused at step 3 keeps only steps 3–4, never the two already queued", () => {
  const cut = chainCut(chain({ kind: "idle" }), steps, 2);
  assert.deepEqual(cut.result, { prompts: ["three", "four"], target: SESSION, when: { kind: "idle" } });
  assert.equal(cut.said, "steps 1–2 of 4 queued; steps 3–4 could not be — only those are left in the box");
});

test("a chain that went NOW keeps its rest on when it's free, behind the pinned steps", () => {
  const cut = chainCut(chain({ kind: "now" }), steps, 3);
  assert.deepEqual(cut.result, { prompts: ["four"], target: SESSION, when: { kind: "idle" } });
  assert.equal(cut.said, "steps 1–3 of 4 queued; step 4 could not be — only that is left in the box, set to when it's free so the order holds");
  assert.equal(chainCut(chain({ kind: "now" }), steps, 1).said.startsWith("step 1 of 4 queued; steps 2–4"), true);
});

test("a sweep refused at the third repo aims the box at the repos not reached, with the whole chain", () => {
  const dirs = ["/r/a", "/r/b", "/r/c", "/r/d"];
  const i = { prompts: ["x", "y"], target: { kind: "repos", dirs, budget: { usd: 2 } }, when: { kind: "now" }, sequential: true };
  const cut = sweepCut(i, ["x", "y"], dirs, 2);
  assert.deepEqual(cut.result, { prompts: ["x", "y"], target: { kind: "repos", dirs: ["/r/c", "/r/d"], budget: { usd: 2 } }, when: { kind: "now" } });
  assert.equal(cut.said, "queued in 2 of 4 repos; the other 2 could not be — the box now aims only at those");
  assert.equal(sweepCut(i, ["x"], dirs, 0).result, false);
  assert.match(sweepCut(i, ["x"], dirs, 3).said, /the other 1 could not be — the box now aims only at that one/);
});

test("the seed after a part-way send names no source to retire twice and clears no box twice", () => {
  const seed = { prompts: ["a"], ackId: "a1", padId: "p1", onPosted: () => {}, cwdHint: "/r/a", origin: "From the pad" };
  const keep = { prompts: ["c"], target: { kind: "repo", cwd: "/r/a" }, when: { kind: "idle" } };
  const next = seedAfterCut(seed, keep);
  assert.deepEqual(next.prompts, ["c"], "only the rest: a remount on an empty slot must not bring back the queued steps");
  assert.deepEqual(next.target, keep.target);
  assert.deepEqual(next.when, keep.when);
  assert.equal(next.ackId, undefined);
  assert.equal(next.padId, undefined);
  assert.equal(next.onPosted, undefined);
  assert.equal(next.cwdHint, "/r/a");
  assert.equal(next.origin, "From the pad");
});

test("useSend's loops answer a part-way refusal with the cut, never a bare false", async () => {
  const { readFileSync } = await import("node:fs");
  const src = readFileSync(new URL("./useSend.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(src, /could not be queued — its words are still in the box"\); return false;/);
  assert.match(src, /if \(q === null\) \{ const cut = chainCut\(i, steps, sent\); showToast\(cut\.said\); return cut\.result; \}/);
  assert.match(src, /if \(q === null\) \{ const cut = sweepCut\(i, steps, i\.target\.dirs, added\); showToast\(cut\.said\); return cut\.result; \}/);
});

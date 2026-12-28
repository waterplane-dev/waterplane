// Read aloud's line in front of the voice: one clip at a time, in order; a phone that starts another reading
// drops its own asks for the last one and nobody else's.
import test from "node:test";
import assert from "node:assert/strict";
import { load } from "./lib.mjs";

const { createQueue, MAX_WAITING, SUPERSEDED } = await load("host/queue");
const turn = () => new Promise((r) => setImmediate(r));

/** Jobs that end when told to. */
function jobs() {
  const log = [], open = new Map();
  return {
    log, open,
    job: (name) => (signal) => new Promise((resolve, reject) => {
      log.push(name);
      signal.addEventListener("abort", () => { log.push(`${name} ended`); reject(new Error("killed")); });
      open.set(name, () => resolve(name));
    }),
  };
}

test("one at a time, in the order asked, across phones", async () => {
  const q = createQueue(), j = jobs();
  const a = q.ask("p1", "r1", j.job("a")), b = q.ask("p2", "r9", j.job("b")), c = q.ask("p1", "r1", j.job("c"));
  await turn();
  assert.deepEqual(j.log, ["a"]); assert.equal(q.busy(), true);
  j.open.get("a")(); assert.equal(await a, "a"); await turn();
  assert.deepEqual(j.log, ["a", "b"]);
  j.open.get("b")(); await b; await turn(); j.open.get("c")(); await c; await turn();
  assert.deepEqual(j.log, ["a", "b", "c"]); assert.equal(q.busy(), false);
});

test("a new reading drops that phone's older asks, the running one too, and starts when that one is really over", async () => {
  const q = createQueue(), j = jobs();
  const old = [q.ask("p1", "r1", j.job("a")), q.ask("p1", "r1", j.job("b"))];
  const other = q.ask("p2", "r1", j.job("other"));
  await turn();
  const now = q.ask("p1", "r2", j.job("new"));
  for (const p of old) await assert.rejects(p, { message: SUPERSEDED });
  await turn();
  assert.deepEqual(j.log, ["a", "a ended", "other"], "b never ran; the other phone keeps its place");
  j.open.get("other")(); await other; await turn(); j.open.get("new")(); assert.equal(await now, "new");
});

test("two askers under one key that ask a dropped clip again do not drop each other for ever", async () => {
  const q = createQueue(), j = jobs();
  const first = q.ask(":tailscale", "tablet", j.job("tablet"));
  await turn();
  const second = q.ask(":tailscale", "phone", j.job("phone"));
  await assert.rejects(first, { message: SUPERSEDED });
  const again = q.ask(":tailscale", "tablet", j.job("tablet again"));
  await turn();
  assert.deepEqual(j.log, ["tablet", "tablet ended", "phone"], "the one that asked again waits its turn");
  j.open.get("phone")(); assert.equal(await second, "phone"); await turn();
  j.open.get("tablet again")(); assert.equal(await again, "tablet again");
});

test("a phone may have six asks waiting; the seventh is refused in words, another phone is not", async () => {
  const q = createQueue(), j = jobs(), all = [];
  for (let i = 0; i <= MAX_WAITING; i++) all.push(q.ask("p1", "r1", j.job(`n${i}`)));
  await assert.rejects(q.ask("p1", "r1", j.job("too many")), /already waiting for several clips/);
  all.push(q.ask("p2", "r1", j.job("p2")));
  await turn();
  q.stop("Switched off.");
  for (const p of all) await assert.rejects(p, { message: "Switched off." });
  await turn(); assert.deepEqual(j.log, ["n0", "n0 ended"]); assert.equal(q.busy(), false);
});

test("a job that fails, even at once, hands on its own words and the line goes on", async () => {
  const q = createQueue();
  const bad = q.ask("p1", "r1", () => { throw new Error("no voice"); });
  const good = q.ask("p1", "r1", async () => 7);
  await assert.rejects(bad, { message: "no voice" });
  assert.equal(await good, 7);
});

test("a voice sample and a reading never drop each other; samples replace samples", async () => {
  const q = createQueue(), j = jobs();
  const clip = q.ask("p1", "r1", j.job("clip"));
  await turn();
  const one = q.ask("p1", "voice-1", j.job("sample one"), true);
  const next = q.ask("p1", "r1", j.job("next clip"));
  await turn();
  assert.deepEqual(j.log, ["clip"], "one at a time, and the clip goes on");
  const two = q.ask("p1", "voice-2", j.job("sample two"), true);
  await assert.rejects(one, { message: SUPERSEDED });
  const other = q.ask("p1", "r2", j.job("another reading"));
  await assert.rejects(clip, { message: SUPERSEDED });
  await assert.rejects(next, { message: SUPERSEDED });
  await turn(); j.open.get("sample two")(); assert.equal(await two, "sample two");
  await turn(); j.open.get("another reading")(); assert.equal(await other, "another reading");
});

test("samples and readings share a phone's bound on waiting asks", async () => {
  const q = createQueue(), all = [];
  const never = () => new Promise(() => {});
  for (let i = 0; i <= MAX_WAITING; i++) all.push(q.ask("p1", "r1", never));
  await assert.rejects(q.ask("p1", "voice-1", never, true), /already waiting for several clips/);
});

test("a job behind runs only when no ask waits, is dropped by no reading, and ends with stop", async () => {
  const q = createQueue(), order = [], gates = [];
  const job = (name) => () => new Promise((done) => { order.push(name); gates.push(done); });
  const step = async () => { gates.shift()(); await new Promise((r) => setImmediate(r)); };
  const running = q.ask("a", "r1", job("a1"));
  const file = q.behind(job("file"));
  const b = q.ask("b", "r2", job("b"));
  await new Promise((r) => setImmediate(r));
  for (let i = 0; i < 3; i++) await step();
  await Promise.all([running, file, b]);
  assert.deepEqual(order, ["a1", "b", "file"]);
  // A new reading of the same caller key drops nothing that is behind, and a full line of them counts for nobody.
  const held = q.behind(job("held")), many = Array.from({ length: 8 }, () => q.behind(job("more")));
  const mine = q.ask("", "new", job("mine"));
  const all = Promise.all([held, ...many, mine].map((p) => assert.rejects(p, /off now/)));
  await new Promise((r) => setImmediate(r));
  assert.equal(q.busy(), true);
  q.stop("off now");
  await all;
});

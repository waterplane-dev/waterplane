/** ownspend.ts: every call the host buys is counted once, under its feature (R-usage-033). */
import test from "node:test";
import assert from "node:assert/strict";
import { chmodSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { OwnSpend, startOwnSpend } = await import("../dist/ownspend.js");
const { callsOfLog, readPastCalls } = await import("../dist/ownspend/pastcalls.js");
const { Meter } = await import("../dist/meter.js");
const { runHeadlessClaude } = await import("../dist/sidecar/sidecarclaude.js");

const root = () => mkdtempSync(join(tmpdir(), "own-spend-"));
const envelope = { type: "result", result: "ok", total_cost_usd: 0.25, usage: { input_tokens: 2, output_tokens: 10, cache_read_input_tokens: 30, cache_creation_input_tokens: 400 }, modelUsage: { "claude-haiku-5-5": { costUSD: 0.01 }, "claude-opus-5-6": { costUSD: 0.24 } } };

async function runWith(stdout, req) {
  const dir = root(), bin = join(dir, "claude");
  writeFileSync(join(dir, "out"), stdout);
  writeFileSync(bin, `#!/bin/sh\ncat >/dev/null\ncat "${join(dir, "out")}"\n`);
  chmodSync(bin, 0o755);
  const was = process.env.WATERPLANE_CLAUDE_BIN;
  process.env.WATERPLANE_CLAUDE_BIN = bin;
  try { return await runHeadlessClaude({ cwd: dir, args: ["-p", "--model", "haiku"], prompt: "x", timeoutMs: 10_000, maxBuffer: 1e6, ...req }); }
  finally { if (was === undefined) delete process.env.WATERPLANE_CLAUDE_BIN; else process.env.WATERPLANE_CLAUDE_BIN = was; }
}

test("R-usage-033: the headless seam counts a named feature with the CLI's own dollars, plain and streamed, and no other call", async () => {
  const s = new OwnSpend(root(), true);
  startOwnSpend(s);
  await runWith(JSON.stringify(envelope), { feature: "tabname" });
  await runWith(`{"type":"system"}\n${JSON.stringify(envelope)}\n`, { feature: "assess", onOut: () => {} });
  await runWith(JSON.stringify(envelope), {});
  await runWith("not an envelope", { feature: "tabname" });
  assert.deepEqual(s.doc().rows.map((r) => [r.f, r.m, r.calls, r.inTok, r.outTok, r.cacheRead, r.cacheWrite, r.usd]), [
    ["tabname", "claude-opus-5-6", 1, 2, 10, 30, 400, 0.25], ["assess", "claude-opus-5-6", 1, 2, 10, 30, 400, 0.25],
  ]);
});

test("a metered call: the cached part comes out of the input again, and one that does not say is marked", () => {
  const m = new Meter(root()), ts = Date.now();
  m.record({ service: "claude", model: "opus", kind: "plugin:podcast", inTok: 1000, outTok: 10, cacheRead: 100, cacheWrite: 890, usd: 0.5, ts });
  m.record({ service: "claude", model: "haiku", kind: "promptroute", inTok: 1000, outTok: 10, ts });
  m.record({ service: "x", model: "mystery", kind: "plugin:other", inTok: 5, outTok: 5, ts });
  const [pod, route, other] = m.own.doc().rows;
  assert.deepEqual([pod.inTok, pod.cacheRead, pod.cacheWrite, pod.usd, pod.est], [10, 100, 890, 0.5, undefined]);
  assert.ok(route.usd > 0 && route.est === 1);
  assert.deepEqual([other.usd, other.unpriced], [0, 1]);
});

test("the rows survive a restart, and the meter's old events are taken in once only", () => {
  const dir = root(), old = [{ ts: 5, service: "claude", model: "haiku", kind: "plugin:vault", inTok: 10, outTok: 1, costUsd: 0 }];
  new OwnSpend(dir, true, old).record({ feature: "commit", model: "m", inTok: 1, outTok: 1, cacheRead: 0, cacheWrite: 0, usd: 1, ts: 9 });
  assert.deepEqual(new OwnSpend(dir, true, old).doc().rows.map((r) => [r.f, r.calls]), [["plugin:vault", 1], ["commit", 1]]);
});

const logOf = (first, at, cwd = "/home/u/app") => [
  { type: "user", entrypoint: "sdk-cli", cwd, timestamp: at, message: { role: "user", content: first } },
  ...[1, 2].map(() => ({ type: "assistant", message: { id: "a", model: "claude-haiku-5-5", usage: { input_tokens: 1, output_tokens: 2, cache_read_input_tokens: 0, cache_creation_input_tokens: 7 } } })),
].map((r) => JSON.stringify(r)).join("\n");

test("an old log is ours by its first words, before the start, outside a temp folder; a repeated record counts once", () => {
  const at = "2026-12-01T10:00:00Z", before = Date.parse("2026-12-02");
  const tab = "Name what this coding session is about, in three words";
  assert.deepEqual(callsOfLog(logOf(tab, at), before).map((c) => [c.feature, c.outTok, c.cacheWrite]), [["tabname", 2, 7]]);
  assert.equal(callsOfLog(logOf("fix the bug", at), before).length, 0);
  assert.equal(callsOfLog(logOf(tab, "2026-12-03T10:00:00Z"), before).length, 0);
  assert.equal(callsOfLog(logOf(tab, at, "/private/tmp/x"), before).length, 0);
});

test("the older logs are read once; a read that fails is tried again", async () => {
  const projects = root();
  mkdirSync(join(projects, "p"));
  writeFileSync(join(projects, "p", "a.jsonl"), logOf("Write the commit message for the change below.", "2026-12-01T10:00:00Z"));
  const s = new OwnSpend(root(), true);
  await assert.rejects(s.fillPast(() => Promise.reject(new Error("no"))));
  assert.equal(s.doc().filling, true);
  for (let i = 0; i < 2; i++) await s.fillPast((before) => readPastCalls(before, projects));
  assert.deepEqual(s.doc().rows.map((r) => [r.f, r.calls]), [["commit", 1]]);
  assert.equal(s.doc().filling, undefined);
});

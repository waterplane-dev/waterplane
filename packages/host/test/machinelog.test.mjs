// The desktop writes its own readings down (`machinelog.ts`): a line a minute, models as they come and go, answers in the minute they happened.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createMachineLog } from "../dist/machinelog.js";
import { parseNvidiaSmi } from "../dist/host.js";

const T = Date.parse("2026-12-29T23:59:00Z"), M = 60_000, T10 = { promptTok: 5, promptMs: 10.4, cachedTok: 0, genTok: 100, genMs: 1000 };

test("a day's lines land in that day's file, and a window over midnight reads both", async () => {
  const dir = mkdtempSync(join(tmpdir(), "machinelog-"));
  let now = T;
  const log = createMachineLog({ dir, clock: () => now, read: async () => ({ t: 64, c: 25, u: 30 }) });
  log.listener.loaded(T, [{ name: "qwen", size: 18, vram: 18 }]);
  log.listener.loaded(T + 1, [{ name: "qwen", size: 18, vram: 18 }]); // unchanged: no line of its own
  log.listener.answered(T + 5000, "qwen", T10);
  log.listener.answered(T + 9000, "qwen", T10);
  now = T + 2 * M;
  await log.flush();
  assert.deepEqual(readdirSync(dir).sort(), ["2026-12-29.jsonl", "2026-12-30.jsonl"]);
  const first = readFileSync(join(dir, "2026-12-29.jsonl"), "utf8").trim().split("\n").map((l) => JSON.parse(l));
  assert.deepEqual(first.map((l) => l.k), ["l", "a"]);
  assert.deepEqual([first[1].q, first[1].o, first[1].om, first[1].im], [2, 200, 2000, 20]);
  const h = await log.history(T, T + 2 * M);
  assert.equal(h.stepMs, M);
  assert.deepEqual(h.cpu, [null, 25]);
  assert.deepEqual(h.models.map((m) => [m.name, m.out]), [["qwen", [200, 0]]]);
  assert.equal(h.oldest, T);
});

test("days past the keep go, and a torn line costs only itself", async () => {
  const dir = mkdtempSync(join(tmpdir(), "machinelog-"));
  writeFileSync(join(dir, "2026-01-01.jsonl"), "{}\n");
  writeFileSync(join(dir, "2026-12-29.jsonl"), `{"k":"m","at":${T - 1000},"t":64,"c":9}\n{"k":"m","at`);
  const log = createMachineLog({ dir, clock: () => T, read: async () => ({ t: 64 }) });
  log.start(); log.stop();
  assert.deepEqual(readdirSync(dir), ["2026-12-29.jsonl"]);
  assert.deepEqual((await log.history(T - M, T)).cpu, [9]);
});

test("nvidia-smi: every card, also one with a comma in its name; one that cannot answer is left out", () => {
  const MIB = 1024 * 1024;
  assert.deepEqual(parseNvidiaSmi("NVIDIA GeForce RTX 4090, 87, 20480, 24564\nOdd, Card, 0, 10, 100\nTesla, [N/A], 1, 2\n"), [
    { n: "NVIDIA GeForce RTX 4090", p: 87, u: 20480 * MIB, t: 24564 * MIB }, { n: "Odd, Card", p: 0, u: 10 * MIB, t: 100 * MIB }]);
});

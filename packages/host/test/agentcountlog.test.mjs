// The desktop's record of how many agents ran at once (`agentcountlog.ts`): a reading on every change
// that moves the count, none for a change that does not, day files a window reads back, and old days pruned.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createAgentCountLog, dayKey } from "../dist/agentcountlog.js";

const MIN = 60_000;
const working = (id) => ({ id, running: true, idle: false });
const waitingOn = (id, n) => ({ id, running: true, idle: true, agents: Array.from({ length: n }, (_, i) => ({ what: `a${i}`, type: "general-purpose", startedAt: 0 })) });

function setup(t0) {
  const dir = join(mkdtempSync(join(tmpdir(), "agentcount-")), "agent-count");
  let now = t0;
  let list = [];
  const log = createAgentCountLog({ dir, list: () => list, turnless: (b) => b === "shell", clock: () => now });
  return { dir, log, set: (l) => { list = l; }, at: (t) => { now = t; } };
}
const lines = (dir) => readdirSync(dir).sort().flatMap((f) => readFileSync(join(dir, f), "utf8").trim().split("\n").map((l) => JSON.parse(l)));

test("a reading is written when the count moves, and not for a change that leaves it", () => {
  const t0 = Date.parse("2026-12-21T10:00:00Z");
  const { dir, log, set, at } = setup(t0);
  log.note();
  set([working("a")]); at(t0 + 1000); log.note();
  set([working("a"), { ...working("sh"), backend: "shell" }]); at(t0 + 2000); log.note(); // a shell never counts
  set([waitingOn("a", 3)]); at(t0 + 3000); log.note();
  assert.deepEqual(lines(dir).map(({ s, a, w }) => [s, a, w]), [[0, 0, 0], [1, 0, 0], [0, 3, 1]]);
  log.stop();
});

test("a window reads the count carried in from the day before, and steps it", async () => {
  const t0 = Date.parse("2026-12-20T23:58:00Z");
  const { log, set, at } = setup(t0);
  set([working("a"), waitingOn("b", 2)]); log.note(); // 3 agents from 23:58 the day before
  const from = Date.parse("2026-12-21T00:00:00Z");
  at(from + 3 * MIN); set([]); log.note();
  at(from + 10 * MIN);
  const h = await log.history(from, from + 10 * MIN, 10);
  assert.equal(h.ok, true);
  assert.deepEqual(h.total, [3, 3, 3, 0, 0, 0, 0, 0, 0, 0]);
  assert.equal(h.oldest, t0, "the first reading kept, not the start of its day");
  log.stop();
});

test("days past the keep are deleted at start; a bad line is skipped", async () => {
  const t0 = Date.parse("2026-12-21T12:00:00Z");
  const { dir, log } = setup(t0);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "2026-01-01.jsonl"), JSON.stringify({ at: Date.parse("2026-01-01T00:00:00Z"), s: 1, a: 0, w: 0 }) + "\n");
  writeFileSync(join(dir, `${dayKey(t0)}.jsonl`), "not json\n");
  log.start();
  log.stop();
  assert.equal(existsSync(join(dir, "2026-01-01.jsonl")), false);
  const h = await log.history(t0 - MIN, t0 + 1, 2);
  assert.equal(h.total[1], 0, "the boot reading, the bad line ignored");
});

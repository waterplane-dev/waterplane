// Part of the preload for the node --test suites (`lib-testtmp.mjs` imports it): a test file whose tests are over has
// to end.
//
// `--test-timeout` bounds each TEST. Nothing in node bounds the file's process: one server left open by a test (often one
// that ran out of time: node calls it failed and lets its body go on) keeps it alive, and the whole run waits for it
// without a word. 2026-12-26: a run stood still for ten hours that way.
//
// So: no test has run for two minutes and the process is still alive ⇒ it says what holds it open and ends with 1, which
// the runner reports as this file's failure. Not `--test-force-exit`, which ends a file at once and with 0, and so
// dropped tests in silence. Tests are counted as they start and end; node's own "all over" (a root `after`) comes too early in
// a file that awaits something between two of its tests.
import { basename } from "node:path";

const LIMIT_MS = Number(process.env.WP_TEST_HANG_MS) || 120_000;
// The real clock, kept from before any test: one that puts a fake in its place would find this timer in its own, and end by ticking it.
const { setTimeout: startTimer, clearTimeout: stopTimer } = globalThis;

// Only the process of a test file: the runner loads this too.
if (process.env.NODE_TEST_CONTEXT) {
  const { afterEach, beforeEach } = await import("node:test");
  let running = 0, timer = null;
  beforeEach(() => { running++; stopTimer(timer); });
  afterEach(() => {
    if (--running > 0) return;
    stopTimer(timer);
    // Holds nothing open itself.
    timer = startTimer(() => {
      const held = new Map();
      for (const r of process.getActiveResourcesInfo()) held.set(r, (held.get(r) ?? 0) + 1);
      console.error(`[testhang] ${basename(process.argv[1] ?? "a test file")}: no test has run for ${Math.round(LIMIT_MS / 1000)} s and the process does not end; still open: ${[...held].map(([r, n]) => `${n} ${r}`).join(", ") || "nothing node knows of"} (two PipeWrap are its own output, more are sockets on a path). Close what a test opens on every path, also when it fails or runs out of time.`);
      process.exit(1);
    }, LIMIT_MS).unref();
  });
}

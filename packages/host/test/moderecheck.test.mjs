/**
 * The footer's mode and ultracode reach the phone DURING a turn. Live 2026-12-22:
 * `/effort ultracode on` typed into a working session drew the label on the
 * composer, and the phone showed neither it nor the auto mode for 26 minutes,
 * because the footer was read only after four quiet seconds and a spinner never
 * gives four. The grids are the real captures of `fixtures/permmode/`.
 */
import { test, mock } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const boxread = await import("../dist/sessions/boxread.js");
const livemode = await import("../dist/sessions/livemode.js");
const { SCREEN_RECHECK_MS, MODE_SETTLE_MS } = await import("../dist/sessions/knobs.js");
const { resolveBackend } = await import("../dist/backends/index.js");

const fx = (n) => readFileSync(new URL(`./fixtures/permmode/${n}.txt`, import.meta.url), "utf8").replace(/\n$/, "");
const ON = fx("ultracode-on");
/** The same screen caught before the label landed on the composer's top rule. */
const TORN = ON.replace(" ultracode ─", "");

function harness(grid) {
  const emitted = [];
  const s = {
    info: { id: "w1", running: true }, backend: resolveBackend(),
    hooksActive: true, turnActive: true, copyMode: false, screenLog: { gridText: () => s.grid }, grid,
    promptTimer: null, promptDueAt: 0, lastPromptCheckAt: 0, idleTimer: null, recheckTimer: null, scrollback: "", promptGen: 0, seq: 0,
  };
  const base = { emit: (e, i) => emitted.push([e, i.ultracode]), recheckMode: (x) => livemode.recheckMode(core, x) };
  const core = new Proxy(base, { get: (t, k) => (k in t ? t[k] : () => undefined) });
  return { core, s, emitted };
}
/** Advance the clock, then let the promise behind the second read run. */
const tick = async (ms) => { mock.timers.tick(ms); await Promise.resolve(); await Promise.resolve(); };
const timed = (fn) => async () => {
  mock.timers.enable({ apis: ["setTimeout", "Date"] });
  try { await fn(); } finally { mock.timers.reset(); }
};

test("a spinner that never falls quiet still publishes ultracode and the mode, once", timed(async () => {
  const { core, s, emitted } = harness(ON);
  for (let i = 0; i < 60; i++) { boxread.scheduleChecks(core, s); await tick(250); }
  assert.equal(s.info.ultracode, true);
  assert.equal(s.info.liveMode, "default");
  assert.equal(emitted.length, 1, "announced on the change only");
}));

test("a half-painted frame between two reads changes nothing", timed(async () => {
  const { core, s, emitted } = harness(ON);
  s.info.ultracode = true; s.info.liveMode = "default"; s.ultracodeLabelSeen = true;
  livemode.recheckMode(core, s); await tick(MODE_SETTLE_MS);
  const settled = emitted.length;
  s.grid = TORN;
  livemode.recheckMode(core, s);
  s.grid = ON;
  await tick(MODE_SETTLE_MS);
  assert.equal(s.info.ultracode, true, "one read without the label is not `off`");
  assert.equal(emitted.length, settled);
}));

test("ultracode switched off mid-turn follows, and a panned pane is not read", timed(async () => {
  const { core, s } = harness(ON);
  livemode.recheckMode(core, s); await tick(MODE_SETTLE_MS);
  assert.equal(s.info.ultracode, true);
  s.grid = fx("ultracode-off");
  s.copyMode = true;
  livemode.recheckMode(core, s); await tick(SCREEN_RECHECK_MS);
  assert.equal(s.info.ultracode, true, "history is not the live composer");
  s.copyMode = false;
  livemode.recheckMode(core, s); await tick(MODE_SETTLE_MS);
  assert.equal(s.info.ultracode, false);
}));

test("words in the output going by are not the CLI's answer", timed(async () => {
  const { core, s, emitted } = harness(fx("auto").replace(/\n/, "\n  ⎿  Fast mode OFF\n  ⎿  Ultracode on (this session only): dynamic\n"));
  livemode.recheckMode(core, s); await tick(MODE_SETTLE_MS);
  assert.equal(s.info.liveMode, "auto");
  assert.equal(s.info.fastMode, undefined);
  assert.equal(s.info.ultracode, undefined);
  assert.equal(emitted.length, 1);
}));

test("a long agent list under the footer does not hide the mode", timed(async () => {
  // The list as drawn live on 2.1.355, a blank row under the mode row.
  const agents = Array.from({ length: 8 }, () => "  ◯ general-purpose  waiting on 1 shell · Fix web review lows");
  const { core, s } = harness([fx("auto"), "", "  ⏺ main", ...agents].join("\n"));
  livemode.recheckMode(core, s); await tick(MODE_SETTLE_MS);
  assert.equal(s.info.liveMode, "auto");
}));

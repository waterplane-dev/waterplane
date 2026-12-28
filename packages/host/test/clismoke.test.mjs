/**
 * The automatic real-CLI test (`server/clismoke.ts`): when it may spend, and what it says. The runner is
 * driven with a stand-in script, never the real `claude`.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { envName } from "@waterplane/shared";

// Before the import: `env.ts` reads the state dir's `.env` and the halt latch of whoever runs this.
process.env[envName("STATE_DIR")] = mkdtempSync(join(tmpdir(), "clismoke-state-"));
const { HOLD_MAX_MS, LOOK_AGAIN_MS, RUN_MAX_MS, createCliSmoke, smokeEnv, smokeSentence, smokeStep } = await import("../dist/server/clismoke.js");
after(() => rmSync(process.env[envName("STATE_DIR")], { recursive: true, force: true }));

const T = 1_800_000_000_000;
const ask = (o) => smokeStep({ state: null, version: "2.1.349", now: T, report: null, halted: false, blocked: false, ...o });
const ran = (runs, ago, o = {}) => ({ version: "2.1.349", runs, startedAt: T - ago, ...o });
const bad = { ok: false, steps: [{ name: "boot", ok: true }, { name: "first prompt taken", ok: false, detail: "the box holds text" }, { name: "turn ended", ok: false }] };

test("R-updates-019: one run per version, a second only after a failed or lost one, never a third", () => {
  assert.deepEqual(ask({}), { do: "run", state: { version: "2.1.349", runs: 1, startedAt: T } });
  assert.equal(ask({ state: ran(1, 60_000) }).do, "wait", "still running, or a run a host restart left behind");
  assert.equal(ask({ state: ran(1, 60_000), report: { ok: true, steps: [] } }).state.done, "pass");
  assert.equal(ask({ state: ran(1, 60_000), report: bad }).do, "wait", "a blip gets time to pass");
  assert.equal(ask({ state: ran(1, LOOK_AGAIN_MS), report: bad }).state.runs, 2);
  assert.equal(ask({ state: ran(1, RUN_MAX_MS) }).state.runs, 2);
  assert.equal(ask({ state: ran(2, 60_000), report: bad }).state.done, "fail");
  assert.equal(ask({ state: ran(2, RUN_MAX_MS) }).state.done, "norun");
  for (const done of ["pass", "fail", "norun"]) assert.equal(ask({ state: ran(2, 9e9, { done }) }).do, "nothing");
  assert.equal(ask({ state: { ...ran(2, 0), version: "2.1.348", done: "fail" } }).do, "run", "a new version is a new test");
});

test("a halt always holds it; a blocked session holds it for a day, not for ever", () => {
  assert.equal(ask({ halted: true }).do, "wait");
  const held = ask({ blocked: true });
  assert.deepEqual(held, { do: "wait", state: { version: "2.1.349", runs: 0, startedAt: T } });
  assert.equal(ask({ blocked: true, state: held.state, now: T + HOLD_MAX_MS - 1 }).do, "wait");
  assert.equal(ask({ blocked: true, state: held.state, now: T + HOLD_MAX_MS }).do, "run");
  assert.equal(ask({ halted: true, state: held.state, now: T + HOLD_MAX_MS }).do, "wait");
});

test("the alert names the version, the first failed step and its reason; a pass says nothing", () => {
  const s = smokeSentence(ran(2, 0, { done: "fail" }), bad);
  assert.equal(s.title, "claude 2.1.349 fails the test session");
  assert.match(s.body, /“first prompt taken”: the box holds text\. 1 more step failed after it\./);
  assert.match(smokeSentence(ran(2, 0, { done: "norun" }), null).title, /untested/);
  assert.equal(smokeSentence(ran(1, 0, { done: "pass" }), { ok: true, steps: [] }), null);
});

test("the child gets none of this host's knobs, and can never start a test of its own", () => {
  const env = smokeEnv({ PATH: "/bin", HOME: "/h", [envName("ROOT")]: "/live", [envName("CLI_SMOKE")]: "1" }, "/x/claude");
  assert.equal(env[envName("ROOT")], undefined);
  assert.equal(env[envName("CLI_SMOKE")], "0");
  assert.equal(env.SMOKE_CLAUDE_BIN, "/x/claude");
  assert.equal(env.HOME, "/h");
});

const rig = (t, script) => {
  const dir = mkdtempSync(join(tmpdir(), "clismoke-"));
  t.after(() => { rmSync(dir, { recursive: true, force: true }); delete process.env[envName("CLI_SMOKE")]; });
  mkdirSync(join(dir, "scripts"));
  writeFileSync(join(dir, "scripts", "smoke-real-cli.mjs"), script);
  const said = [];
  const consider = createCliSmoke({
    ROOT: dir, DOCTOR: false, cliHealthStore: { source: () => ({ repo: dir, stateDir: dir }) }, sessions: { list: () => [] },
    notify: (kind, p) => said.push({ kind, ...p }), resolveAttention: (key) => { said.push({ resolved: key }); return 0; },
  }, { settle: 1, look: 20 });
  const ran = () => { try { return readFileSync(join(dir, "ran"), "utf8"); } catch { return ""; } };
  return { dir, said, consider, ran };
};
const REPORT = (ok) => `import { appendFileSync, writeFileSync } from "node:fs";
appendFileSync("ran", "x");
writeFileSync(process.argv[3], JSON.stringify({ ok: ${ok}, steps: [] }));`;
const until = async (f) => { for (let i = 0; i < 400 && !f(); i++) await new Promise((r) => setTimeout(r, 25)); return f(); };

test("the runner: off without the knob; with it, one run whose pass resolves the alert and is never repeated", async (t) => {
  const r = rig(t, REPORT(true));
  delete process.env[envName("CLI_SMOKE")]; // a shell the live host started has it set
  r.consider("2.1.349");
  await new Promise((d) => setTimeout(d, 100));
  assert.equal(r.ran(), "", "opt-in: nothing is spent by default");
  process.env[envName("CLI_SMOKE")] = "1";
  r.consider(null);
  r.consider("2.1.349");
  assert.ok(await until(() => r.said.length), "settled");
  assert.deepEqual(r.said, [{ resolved: "cli:smoke" }]);
  r.consider("2.1.349");
  await new Promise((d) => setTimeout(d, 200));
  assert.equal(r.ran(), "x");
});

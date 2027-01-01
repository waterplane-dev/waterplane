/**
 * The reach guard's rules, tested in the GENERATED script (what launchd runs),
 * imported from a scratch file — plus its fixture mode run as a child, and the
 * host's half (the report, the data-free poke). Nothing here reproduces a cause:
 * every reading is a sample.
 *
 *     node --test packages/host/test/reachguard.test.mjs
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { REACH_GUARD_VERSION, defaultGuardConfig, guardPlist, guardScript, guardWrapper } from "../dist/reachguardscript.js";
import { memoryPushText, onGuardPoke, pokeStep, readOutageReport, tailscalePushText } from "../dist/reachguard.js";
import { installedGuardVersion } from "../dist/tailscaleguard.js";

const dir = mkdtempSync(join(tmpdir(), "reachguard-"));
after(() => rmSync(dir, { recursive: true, force: true }));
const cfg = defaultGuardConfig({ stateDir: join(dir, "state"), logFile: join(dir, "guard.log"), port: 1, tsClis: ["/nonexistent/tailscale"] });
const file = join(dir, "reach-guard.mjs");
writeFileSync(file, guardScript(cfg));
const g = await import(pathToFileURL(file).href);

const GB = 1024 ** 3;
const T0 = Date.parse("2026-12-13T11:00:00Z");
/** A calm machine; each test changes one thing. */
const calm = (over = {}) => ({
  pressure: 1, memFreePct: 60, swap: { total: 4 * GB, used: 1 * GB, free: 3 * GB }, diskFree: 100 * GB,
  ts: { backend: "Running", online: true, health: [] }, tsApp: true, net: { tcp: true, dns: true }, ...over,
});
/** Runs a sequence of readings 30 s apart through `decide`, threading state. */
function seq(readings, state = null, start = T0) {
  const out = [];
  readings.forEach((r, i) => { const d = g.decide(state, r, start + i * 30_000, cfg); state = d.state; out.push(d); });
  return out;
}
const kinds = (d) => d.actions.map((a) => a.kind);

// ── parsers ──────────────────────────────────────────────────────────────

test("swap and pressure parse off sysctl's own words", () => {
  assert.deepEqual(g.parseSwap("total = 31744.00M  used = 30289.00M  free = 1455.00M  (encrypted)"),
    { total: 31744 * 1024 ** 2, used: 30289 * 1024 ** 2, free: 1455 * 1024 ** 2 });
  assert.equal(g.parseSwap("garbage"), null);
  assert.equal(g.parsePressure("4\n"), 4);
  assert.equal(g.parsePressure("3"), null, "only 1, 2 and 4 mean something");
});

test("tailscale status --json: backend, online, health; a non-JSON answer is null", () => {
  const s = g.parseTsStatus(JSON.stringify({ BackendState: "Running", Self: { Online: false }, Health: ["not connected to home DERP region 7"] }));
  assert.deepEqual(s, { backend: "Running", online: false, health: ["not connected to home DERP region 7"] });
  assert.equal(g.parseTsStatus("Tailscale is stopped."), null);
});

test("ollama ps names and ps top-by-RSS", () => {
  assert.deepEqual(g.parseOllamaPs("NAME    ID    SIZE\nqwen3:32b  abc  21 GB\nllama3:70b  def  40 GB\n"), ["qwen3:32b", "llama3:70b"]);
  assert.deepEqual(g.parseOllamaPs("NAME    ID    SIZE    PROCESSOR    CONTEXT    RUNNER    UNTIL\n"), []);
  const top = g.parseTopRss("  1 1024 /sbin/launchd\n 99 20971520 /opt/homebrew/bin/ollama\n 50 4194304 /usr/bin/python3\n", 2);
  assert.deepEqual(top.map((t) => t.name), ["ollama", "python3"]);
  assert.equal(top[0].rssMb, 20480);
});

test("pmset's log: a sleep or a shutdown inside the window, else awake", () => {
  const log = [
    "2026-12-13 11:59:00 +0100 Assertions          \tPID 1 Created …",
    "2026-12-13 12:05:00 +0100 Sleep               \tEntering Sleep state due to 'Idle Sleep'",
    "2026-12-13 12:40:00 +0100 Wake                \tWake from Deep Idle",
  ].join("\n");
  const at = (hm) => Date.parse(`2026-12-13T${hm}:00+01:00`);
  assert.equal(g.sleptBetween(log, at("12:00"), at("12:45")), "sleep");
  assert.equal(g.sleptBetween(log, at("12:10"), at("12:45")), "awake", "a sleep before the window is not this gap's");
  assert.equal(g.sleptBetween("2026-12-13 12:06:00 +0100 Shutdown            \tShutdown", at("12:00"), at("12:45")), "shutdown");
});

// ── rule 1: memory ───────────────────────────────────────────────────────

test("R-connection-047 memory: critical pressure unloads, stops the named runners, logs the top 10 and pokes the host", () => {
  const [d] = seq([calm({ pressure: 4 })]);
  assert.deepEqual(kinds(d), ["unload", "runners", "top", "poke"]);
  assert.equal(d.state.open.cause, "memory", "memory opens its outage at once");
});

test("memory: warning pressure with swap under 4 GB free acts; warning with room does not", () => {
  assert.deepEqual(kinds(seq([calm({ pressure: 2, swap: { total: 33 * GB, used: 32 * GB, free: 1 * GB } })])[0]), ["unload", "runners", "top", "poke"]);
  assert.deepEqual(kinds(seq([calm({ pressure: 2, swap: { total: 12 * GB, used: 2 * GB, free: 10 * GB } })])[0]), []);
});

test("memory: low swap at NORMAL pressure is a reading, never an act (the 2026-12-13 afternoon: 30.3 of 31.7 GB used)", () => {
  const [d] = seq([calm({ pressure: 1, swap: { total: 31744 * 1024 ** 2, used: 30289 * 1024 ** 2, free: 1455 * 1024 ** 2 } })]);
  assert.deepEqual(kinds(d), []);
  assert.equal(d.state.open, null);
  assert.match(d.log.join("\n"), /left alone/);
  const next = g.decide(d.state, calm({ pressure: 1, swap: { total: 31744 * 1024 ** 2, used: 30289 * 1024 ** 2, free: 1455 * 1024 ** 2 } }), T0 + 30_000, cfg);
  assert.equal(next.log.length, 0, "said at most once an hour, not every 30 s");
});

test("R-connection-047 memory: at most once per 5 min, and every run in between is logged", () => {
  const runs = seq(Array.from({ length: 12 }, () => calm({ pressure: 4 }))); // 5.5 min
  const acted = runs.map((d, i) => kinds(d).includes("unload") ? i : -1).filter((i) => i >= 0);
  assert.deepEqual(acted, [0, 10], "again only after 10 runs × 30 s = 5 min");
  for (const d of runs) assert.ok(d.log.some((l) => /memory pressure critical/.test(l)), "logged every time");
});

test("R-connection-047 the script signals only the named runners, with SIGTERM, never SIGKILL", () => {
  const src = guardScript(cfg);
  assert.doesNotMatch(src, /pkill|killall|SIGKILL|\/bin\/kill/);
  assert.equal(src.match(/process\.kill\(/g).length, 1, "one signal site");
  assert.match(src, /for \(const p of pickRunners\([^)]*\)\) \{\n\s+let ok = true;\n\s+try \{ process\.kill\(p\.pid, "SIGTERM"\)/, "and it walks pickRunners' list only");
  assert.match(src, /\["stop", n\]/, "Ollama models are unloaded with `ollama stop <model>`");
});

test("R-connection-047 the named list: runner programs and listed words match; everything else, Ollama and the guard itself never do", () => {
  const ps = [
    "  101 9437184 /opt/homebrew/bin/llama-server -m /Volumes/External/models/q.gguf",
    "  102 2097152 /usr/bin/python3 -m mlx_lm.server --model x",
    "  103 1048576 /Users/a/.venv/bin/vllm serve qwen",
    "  104 22020096 /opt/homebrew/bin/ollama runner --model y",
    "  105 31457280 /Users/a/dev/ai-text-detector/.venv/bin/python binoculars_run.py",
    "  106 3145728 /usr/bin/python3 train.py",
    "  107 51200 /opt/homebrew/bin/node /Users/a/.config/waterplane/reach-guard.mjs llama-server",
    "  108 51200 /usr/bin/vim notes-llama-server.txt",
    "  109 3072 /bin/zsh -c cd /Users/a/dev/ai-text-detector && python binoculars_run.py",
    "  110 3072 -zsh llama-server",
    "  999 51200 /opt/homebrew/bin/llama-server",
  ].join("\n");
  const picked = g.pickRunners(ps, cfg.runners, g.parseExtraRunners(JSON.stringify({ commands: ["binoculars", "py", 7] })), 999);
  assert.deepEqual(picked.map((p) => [p.pid, p.name]), [[101, "llama.cpp"], [102, "MLX"], [103, "vLLM"], [105, "binoculars"]]);
  assert.equal(picked[0].rssMb, 9216);
  assert.deepEqual(g.parseExtraRunners("not json"), [], "an unreadable list adds nothing");
  assert.deepEqual(g.pickRunners(ps, cfg.runners, [], 999).map((p) => p.pid), [101, 102, 103], "no list, no python script");
});

// ── rule 2: Tailscale self-heal ──────────────────────────────────────────

const broken = (over = {}) => calm({ ts: { backend: "Running", online: false, health: ["unable to connect to the Tailscale coordination server"] }, ...over });

test("R-connection-045 tailscale: on but cut off from control while the internet answers, 3 checks in a row → down && up", () => {
  const runs = seq([broken(), broken(), broken()]);
  assert.deepEqual(runs.map(kinds), [[], [], ["cycle", "poke"]], "the restart pokes the host, which pushes it");
});

test("tailscale: a good check in between restarts the count", () => {
  const runs = seq([broken(), broken(), calm(), broken(), broken()]);
  assert.ok(runs.every((d) => !kinds(d).includes("cycle")));
});

test("R-connection-045 tailscale: at most once per 10 min", () => {
  const runs = seq(Array.from({ length: 26 }, () => broken())); // 12.5 min
  const cycled = runs.map((d, i) => kinds(d).includes("cycle") ? i : -1).filter((i) => i >= 0);
  assert.deepEqual(cycled, [2, 22], "the next cycle waits 20 runs = 10 min");
});

test("R-connection-045 tailscale: internet down ⇒ logged only, never cycled", () => {
  const runs = seq(Array.from({ length: 6 }, () => broken({ net: { tcp: false, dns: false } })));
  assert.ok(runs.every((d) => !kinds(d).includes("cycle")));
  assert.match(runs[0].log.join("\n"), /nothing touched/);
});

test("R-connection-045 tailscale: a person's own off is never undone", () => {
  const off = calm({ ts: { backend: "Stopped", online: null, health: [] }, tsApp: true });
  const runs = seq(Array.from({ length: 6 }, () => off));
  assert.ok(runs.every((d) => d.actions.length === 0));
  assert.ok(runs.every((d) => d.state.open === null), "an off the person chose is not an outage");
});

test("tailscale: only an `up` that failed right after the guard's OWN down is retried", () => {
  const off = calm({ ts: { backend: "Stopped", online: null, health: [] } });
  const runs = seq([broken(), broken(), broken()]);
  const st = { ...runs[2].state, upPending: true }; // the plumbing's verdict: up failed
  assert.deepEqual(kinds(g.decide(st, off, T0 + 90_000, cfg)), ["up"]);
  assert.ok(!kinds(g.decide({ ...st, upPending: false }, off, T0 + 90_000, cfg)).includes("up"), "no pending up ⇒ the off is the person's");
  assert.ok(!kinds(g.decide(st, off, T0 + 60_000 + cfg.cycleEveryMs + 1, cfg)).includes("up"), "past the window the off is left alone");
  assert.equal(g.decide(st, off, T0 + 90_000, cfg).state.open.cause, "tailscale", "the guard's own down is an outage until it is back up");
});

// ── rule 3: the outage log ───────────────────────────────────────────────

test("R-connection-046 cause classification from sample readings", () => {
  assert.equal(g.classify(calm(), cfg), null);
  assert.equal(g.classify(calm({ pressure: 4 }), cfg), "memory");
  assert.equal(g.classify(calm({ net: { tcp: false, dns: false } }), cfg), "internet");
  assert.equal(g.classify(broken(), cfg), "tailscale");
  assert.equal(g.classify(calm({ ts: null, tsApp: false, diskFree: 2 * GB }), cfg), "disk", "Tailscale gone with the disk nearly full: the 2026-10-21 case");
  assert.equal(g.classify(calm({ ts: { backend: "Stopped", online: null, health: [] }, tsApp: false }), cfg), "tailscale");
  assert.equal(g.classify(calm({ ts: { backend: "Stopped", online: null, health: [] }, tsApp: true }), cfg), null, "own off");
  assert.equal(g.classify(calm({ pressure: 4, net: { tcp: false } }), cfg), "memory", "memory wins: it is the one acted on");
});

test("R-connection-046 an outage is one line, written when it ends, with its readings and actions", () => {
  const down = calm({ net: { tcp: false, dns: false } });
  const runs = seq([down, down, down, calm()]);
  assert.equal(runs[0].state.open, null, "one bad run is not yet an outage");
  assert.equal(runs[1].state.open.start, T0, "…two are, from the first");
  assert.deepEqual(runs.slice(0, 3).map((d) => d.events.length), [0, 0, 0]);
  const [e] = runs[3].events;
  assert.equal(e.cause, "internet");
  assert.equal(e.start, T0);
  assert.equal(e.end, T0 + 90_000);
  assert.equal(e.readings.internet, "down");
  assert.equal(e.action, null);
});

test("R-connection-050 Tailscale as the daemon, without the app, is reachable; a guard before v3's false outage is withdrawn", () => {
  const stuck = { v: 1, lastBeat: T0 - 30_000, open: { id: "tailscale-1", cause: "tailscale", start: T0 - 4 * 86_400_000, lastBad: T0 - 30_000, readings: { tailscale: "app not running" }, actions: ["x"] } };
  const d = g.decide(stuck, calm(), T0, cfg);
  assert.equal(d.state.open, null);
  assert.deepEqual(d.events, [], "never written: it was no outage");
  assert.ok(kinds(d).includes("poke"));
  // the same shape opened by THIS guard is real, and is written when it ends
  const real = seq([calm({ ts: null, tsApp: false }), calm({ ts: null, tsApp: false }), calm()]);
  assert.equal(real[2].events[0].cause, "tailscale");
  assert.equal(real[2].events[0].readings.tailscale, "not running");
  // no Tailscale on this desktop at all: nothing to say
  assert.equal(g.classify(calm({ ts: null, tsApp: null }), cfg), null);
  // the CLI is looked up on each run, first that exists
  assert.equal(g.tsBin({ tsClis: ["/nonexistent/app", process.execPath] }), process.execPath);
  assert.equal(g.tsBin(cfg), null);
});

test("a repeated act is kept once on its outage", () => {
  const [d] = seq([calm({ pressure: 4 })]);
  for (let i = 0; i < 3; i++) g.noteAction(d.state, "LM Studio unload ok");
  assert.deepEqual(d.state.open.actions, ["LM Studio unload ok"]);
});

test("actions land on the open outage and are written with it", () => {
  const [d] = seq([calm({ pressure: 4 })]);
  g.noteAction(d.state, "unloaded qwen3:32b");
  const end = g.decide(d.state, calm(), T0 + 30_000, cfg);
  assert.equal(end.events[0].action, "unloaded qwen3:32b");
  assert.ok(kinds(end).includes("poke"), "the end pokes too, so the host can resolve its alert");
});

test("R-connection-046 a heartbeat gap: asleep ⇒ sleep, awake ⇒ unresponsive, unreadable ⇒ unknown", () => {
  const prev = seq([calm({ pressure: 2, swap: { total: 12 * GB, used: 2 * GB, free: 10 * GB } })])[0].state;
  const at = T0 + 10 * 60_000;
  assert.equal(g.decide(prev, calm({ slept: "sleep" }), at, cfg).events[0].cause, "sleep");
  const awake = g.decide(prev, calm({ slept: "awake" }), at, cfg).events[0];
  assert.equal(awake.cause, "unresponsive");
  assert.equal(awake.start, T0);
  assert.equal(awake.end, at);
  assert.match(awake.note, /warning just before/, "the reading before the gap is named");
  assert.equal(g.decide(prev, calm({ slept: null }), at, cfg).events[0].cause, "unknown");
  assert.equal(g.decide(prev, calm(), T0 + 2 * 60_000, cfg).events.length, 0, "under 3 min is no gap");
});

test("fixture mode runs the installed script, prints the decision and writes nothing", () => {
  const fx = join(dir, "fx.json");
  writeFileSync(fx, JSON.stringify({ now: T0, readings: calm({ pressure: 4 }) }));
  const out = JSON.parse(execFileSync(process.execPath, [file, "--fixture", fx], { encoding: "utf8" }));
  assert.equal(out.dryRun, true);
  assert.deepEqual(out.actions, ["unload", "runners", "top", "poke"]);
  assert.throws(() => readFileSync(join(cfg.stateDir, "reach-guard-state.json")), "no state written");
});

// ── generators ───────────────────────────────────────────────────────────

test("the script carries its version, which the row reads back", () => {
  assert.equal(installedGuardVersion(guardScript(cfg)), REACH_GUARD_VERSION);
  assert.equal(installedGuardVersion("#!/bin/sh\n# old watchdog"), null);
});

test("the wrapper runs the old rule first, then the guard through the first node found", () => {
  const w = guardWrapper("/c/dir", ["/opt/homebrew/bin/node", "/x/node"]);
  assert.ok(w.indexOf("tailscale-watchdog.sh") < w.indexOf("reach-guard.mjs"));
  assert.match(w, /for N in '\/opt\/homebrew\/bin\/node' '\/x\/node'; do/);
});

test("the plist runs every 30 s, at load, at interactive priority", () => {
  const p = guardPlist("a.b.tailscale-watchdog", "/c/w.sh", "/l/e.log");
  assert.match(p, /<key>StartInterval<\/key><integer>30<\/integer>/);
  assert.match(p, /<key>RunAtLoad<\/key><true\/>/);
  assert.match(p, /<string>Interactive<\/string>/);
});

// ── the host's half ──────────────────────────────────────────────────────

test("the report: off macOS unsupported; on macOS the log newest first and the outage still going", async () => {
  assert.equal((await readOutageReport("linux", dir)).supported, false);
  const sd = mkdtempSync(join(dir, "sd-"));
  writeFileSync(join(sd, "reach-guard.jsonl"), [
    JSON.stringify({ id: "a", start: 1000, end: 2000, cause: "internet", readings: {}, action: null }),
    "not json",
    JSON.stringify({ id: "b", start: 3000, end: 4000, cause: "memory", readings: { pressure: "critical" }, action: "unloaded x" }),
  ].join("\n") + "\n");
  writeFileSync(join(sd, "reach-guard-state.json"), JSON.stringify({ v: 1, lastBeat: 5000, open: { cause: "tailscale", start: 4500, actions: [] } }));
  const r = await readOutageReport("darwin", sd);
  assert.deepEqual(r.outages.map((o) => o.id), ["b", "a"]);
  assert.deepEqual(r.ongoing, { start: 4500, cause: "tailscale", action: null });
  assert.equal(r.beatAt, 5000);
});

test("the poke: pushes a fresh memory act once, resolves after the outage, ignores stale acts", () => {
  const act = { id: "memory-1", at: 1000, kind: "memory", why: "memory pressure critical", did: "unloaded qwen3:32b", top: [] };
  assert.equal(pokeStep({ lastAction: act, open: { cause: "memory" } }, {}, 2000).push.id, "memory-1");
  assert.equal(pokeStep({ lastAction: act, open: { cause: "memory" } }, { memory: "memory-1" }, 2000).push, null, "once");
  assert.deepEqual(pokeStep({ lastAction: act, open: { cause: "memory" } }, { memory: "memory-1" }, 2000).resolve, [], "still out of memory");
  assert.deepEqual(pokeStep({ lastAction: act, open: null }, { memory: "memory-1" }, 2000).resolve, ["memory"]);
  assert.equal(pokeStep({ lastAction: act }, {}, 1000 + 16 * 60_000).push, null, "an act from long ago is history");
});

test("R-connection-048 the poke pushes a Tailscale restart once, and resolves it once Tailscale is reachable", () => {
  const act = { id: "tailscale-5", at: 1000, kind: "tailscale", why: "Tailscale was on but could not reach its control plane while the internet answered", did: "tailscale down ok, up ok" };
  const step = pokeStep({ lastAction: act, open: { cause: "tailscale" } }, {}, 2000);
  assert.equal(step.push.kind, "tailscale");
  assert.equal(pokeStep({ lastAction: act, open: { cause: "tailscale" } }, { tailscale: "tailscale-5" }, 2000).push, null, "once");
  assert.deepEqual(pokeStep({ lastAction: act, open: null }, { tailscale: "tailscale-5" }, 2000).resolve, ["tailscale"]);
  const t = tailscalePushText(act);
  assert.equal(t.title, "Tailscale restarted on the desktop");
  assert.match(t.body, /down ok, up ok/);
});

test("the poke end to end: one notify, remembered on disk", async () => {
  const sd = mkdtempSync(join(dir, "poke-"));
  writeFileSync(join(sd, "reach-guard-state.json"), JSON.stringify({ lastAction: { id: "memory-9", at: 1000, kind: "memory", did: "unloaded a", top: [{ name: "java", rssMb: 9216 }] }, open: { cause: "memory" } }));
  const sent = [];
  const deps = { dir: sd, now: 2000, notify: (k, p) => sent.push([k, p]), resolveAttention: () => {} };
  await onGuardPoke(deps);
  await onGuardPoke(deps);
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], "memory");
  assert.match(sent[0][1].body, /java 9\.0 GB/);
  assert.match(sent[0][1].body, /Nothing outside its list of model runners was stopped/);
});

test("the poke end to end: a restart is pushed as tailscale, resolved once after", async () => {
  const sd = mkdtempSync(join(dir, "poke-ts-"));
  const st = (open) => writeFileSync(join(sd, "reach-guard-state.json"), JSON.stringify({ lastAction: { id: "tailscale-9", at: 1000, kind: "tailscale", did: "tailscale down ok, up ok" }, open }));
  const sent = [], resolved = [];
  const deps = { dir: sd, now: 2000, notify: (k, p) => sent.push([k, p]), resolveAttention: (k) => resolved.push(k) };
  st({ cause: "tailscale" });
  await onGuardPoke(deps);
  st(null);
  await onGuardPoke(deps);
  await onGuardPoke(deps);
  assert.deepEqual(sent.map((x) => [x[0], x[1].key]), [["tailscale", "tailscale"]]);
  assert.deepEqual(resolved, ["tailscale"], "resolved once, not on every poke after");
});

test("the push words name what was unloaded", () => {
  assert.match(memoryPushText({ did: "unloaded qwen3:32b", why: "memory pressure critical" }).title, /unloaded qwen3:32b/);
  assert.match(memoryPushText({ did: "no Ollama model was loaded" }).title, /nothing to unload/);
  const both = memoryPushText({ did: "no Ollama model was loaded", stopped: ["llama-server"] });
  assert.match(both.title, /stopped llama-server/);
  assert.match(both.body, /and stopped llama-server/);
});

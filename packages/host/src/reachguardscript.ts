/**
 * **The reach guard, as files** — pure generators for what the desktop
 * checklist's `tailscale-watchdog` fix installs (`tailscaleguard.ts`):
 *
 *  - `reach-guard.mjs` — a self-contained Node script run every 30 s by
 *    launchd, independent of the daemon (it must work when the host is stuck).
 *    It holds three rules, all in its exported pure core (`decide`), which the
 *    tests import from the GENERATED file, so what is tested is what runs:
 *      1. **Memory guard** — memory pressure critical, or pressure warning with
 *         swap under 4 GB free: unload every loaded Ollama model (and LM Studio's,
 *         through `lms unload --all`), SIGTERM the NAMED local model runners
 *         (`runners`: llama.cpp, MLX, vLLM, koboldcpp, LocalAI, plus command-line
 *         words the person lists in `reach-guard-runners.json`), log the top 10
 *         processes by memory, poke the host so it can push. At most once per
 *         5 min, logged every time. Never SIGKILL, and no process outside that
 *         list is ever signalled (owner, 2026-12-13: the thrash was a model pair
 *         run beside Ollama, which unloading Ollama alone would not have ended).
 *         Why not "swap free < 4 GB" alone: macOS grows swap on demand, so free
 *         swap sits near 1 GB at rest — on 2026-12-13, hours after the thrash,
 *         swap was 30.3 of 31.7 GB used at NORMAL pressure. That rule alone
 *         would unload models with nothing at risk.
 *      2. **Tailscale self-heal** — Tailscale's backend Running (the person wants
 *         it on) but the control plane or DERP unreachable while the internet
 *         answers, three checks in a row: `tailscale down && tailscale up`, at
 *         most once per 10 min. Internet down: logged, nothing touched. A person's
 *         own off (backend Stopped, app running) is never undone; only an `up`
 *         that failed right after the guard's OWN `down` is retried. A restart
 *         pokes the host, which pushes it (owner, 2026-12-13).
 *      3. **Outage log** — one JSON line per outage (start, end, cause, the
 *         readings that decided it, the action), and a heartbeat each run; a gap
 *         over 3 min is written afterwards as `sleep` (pmset's log shows a sleep
 *         or shutdown in it), `unresponsive` (awake) or `unknown` (unreadable).
 *  - `reach-guard.sh` — the launchd entry: the old "stopped AND app gone" rule
 *    first (`watchdogScript`, unchanged), then the Node script, through the first
 *    node that exists (a brew upgrade moves the Cellar path, never the link).
 *  - the plist — every 30 s, at load, interactive priority (a background agent
 *    is the first thing macOS starves under pressure).
 *
 * `--dry-run` reads the real machine and does nothing; `--fixture <file>` reads
 * readings from a file. Both print the decision as JSON and write nothing.
 * Nothing in this file reproduces a cause: no test fills memory, cuts the
 * network or runs `tailscale down`.
 */
import { BRAND } from "@waterplane/shared";

/** Bumped when the script's behaviour changes: the checklist row offers the fix again. */
export const REACH_GUARD_VERSION = 3;

export interface ReachGuardConfig {
  version: number;
  /** Where the JSONL log and the state file live: the daemon's state dir. */
  stateDir: string;
  /** Human-readable log, one line per notable run. */
  logFile: string;
  /** The daemon's loopback port, for the data-free poke. */
  port: number;
  /** Where the Tailscale CLI may be; looked up on EVERY run, because Tailscale can move from the app to the daemon after the install. */
  tsClis: string[];
  /** Where `ollama` may be, first that exists wins. */
  ollama: string[];
  /** Where LM Studio's `lms` may be (`~` is the home dir); first that exists is asked to unload. */
  lms: string[];
  /** The named local model runners a memory act stops (SIGTERM, never SIGKILL). */
  runners: RunnerRule[];
  /** The person's own extra list (`{"commands": ["…"]}`, words matched in a command line), or null. */
  runnersFile: string | null;
  swapFreeMinBytes: number;
  diskLowBytes: number;
  memoryDebounceMs: number;
  cycleEveryMs: number;
  cycleAfterChecks: number;
  gapMs: number;
  /** Most outage lines kept; the file is cut back to this when it grows past twice it. */
  keepLines: number;
}

/**
 * One named runner: a process matches when its program's file name is one of
 * `exe`, or its command line contains `arg`. Nothing else is ever matched.
 */
export interface RunnerRule {
  name: string;
  exe?: string[];
  arg?: string;
}

/** The runners a memory act stops by default: programs whose only job is holding a model. */
export const DEFAULT_RUNNERS: readonly RunnerRule[] = [
  { name: "llama.cpp", exe: ["llama-server", "llama-cli", "llama-run", "llama-mtmd-cli"] },
  { name: "MLX", arg: "mlx_lm." },
  { name: "vLLM", exe: ["vllm"], arg: "vllm.entrypoints" },
  { name: "koboldcpp", exe: ["koboldcpp"] },
  { name: "LocalAI", exe: ["local-ai"] },
];
/** The extra-list file's name, in the config dir beside the script. */
export const GUARD_RUNNERS_NAME = "reach-guard-runners.json";

export const OUTAGE_LOG_NAME = "reach-guard.jsonl";
export const GUARD_STATE_NAME = "reach-guard-state.json";
export const GUARD_SCRIPT_NAME = "reach-guard.mjs";
export const GUARD_WRAPPER_NAME = "reach-guard.sh";
export const GUARD_POKE_PATH = "/api/host/reach-guard/poke";

const GB = 1024 ** 3;

export function defaultGuardConfig(p: { stateDir: string; logFile: string; port: number; tsClis?: string[]; runnersFile?: string | null }): ReachGuardConfig {
  return {
    version: REACH_GUARD_VERSION,
    ...p,
    tsClis: p.tsClis ?? ["/Applications/Tailscale.app/Contents/MacOS/Tailscale", "/opt/homebrew/bin/tailscale", "/usr/local/bin/tailscale"],
    runnersFile: p.runnersFile ?? null,
    ollama: ["/opt/homebrew/bin/ollama", "/usr/local/bin/ollama", "/Applications/Ollama.app/Contents/Resources/ollama"],
    lms: ["~/.lmstudio/bin/lms", "/opt/homebrew/bin/lms", "/usr/local/bin/lms"],
    runners: DEFAULT_RUNNERS.map((r) => ({ ...r })),
    swapFreeMinBytes: 4 * GB,
    diskLowBytes: 5 * GB,
    memoryDebounceMs: 5 * 60_000,
    cycleEveryMs: 10 * 60_000,
    cycleAfterChecks: 3,
    gapMs: 3 * 60_000,
    keepLines: 1000,
  };
}

/** The Node script. Pure: everything machine-specific is in `cfg`. */
export function guardScript(cfg: ReachGuardConfig): string {
  return SCRIPT
    .replace("__HEADER__", `${BRAND.displayName} reach guard v${cfg.version}: generated by the desktop checklist's fix; overwritten on upgrade.`)
    .replace("__CFG__", JSON.stringify(cfg, null, 2));
}

/** The launchd entry: the old rule, then the guard through the first node found. */
export function guardWrapper(dir: string, nodeCandidates: readonly string[]): string {
  const q = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
  return `#!/bin/sh
# ${BRAND.displayName} reach guard: the old Tailscale rule, then the memory guard, self-heal and outage log.
DIR=${q(dir)}
[ -f "$DIR/tailscale-watchdog.sh" ] && /bin/sh "$DIR/tailscale-watchdog.sh"
for N in ${nodeCandidates.map(q).join(" ")}; do
  [ -x "$N" ] && exec "$N" "$DIR/${GUARD_SCRIPT_NAME}"
done
echo "$(date '+%F %T') no node found: the memory guard and outage log did not run" >> "$HOME/Library/Logs/${BRAND.name}-reach-guard.log"
exit 0
`;
}

export function guardPlist(label: string, wrapper: string, errLog: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>${label}</string>
  <key>ProgramArguments</key><array><string>/bin/sh</string><string>${wrapper}</string></array>
  <key>StartInterval</key><integer>30</integer>
  <key>RunAtLoad</key><true/>
  <key>ProcessType</key><string>Interactive</string>
  <key>StandardErrorPath</key><string>${errLog}</string>
</dict>
</plist>
`;
}

// The script body. Plain JS, no template literals inside (this is one), so a
// backslash here is a backslash there (String.raw).
const SCRIPT = String.raw`#!/usr/bin/env node
// __HEADER__
import { execFile } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, statfsSync, writeFileSync } from "node:fs";
import dns from "node:dns";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";

export const CFG = __CFG__;

// ── pure: readings off command output ─────────────────────────────────────

const MB = 1024 * 1024;
const GB = 1024 * MB;
const unit = { K: 1024, M: MB, G: GB };

/** "total = 31744.00M  used = 30289.00M  free = 1455.00M  (encrypted)" → bytes, or null. */
export function parseSwap(s) {
  const one = (k) => { const m = new RegExp(k + "\\s*=\\s*([\\d.]+)([KMG])").exec(s || ""); return m ? Number(m[1]) * unit[m[2]] : null; };
  const total = one("total"), used = one("used"), free = one("free");
  return total === null || used === null || free === null ? null : { total, used, free };
}

/** kern.memorystatus_vm_pressure_level: 1 normal, 2 warning, 4 critical; anything else null. */
export function parsePressure(s) {
  const n = Number(String(s || "").trim());
  return n === 1 || n === 2 || n === 4 ? n : null;
}

/** tailscale status --json → what the guard decides on, or null. */
export function parseTsStatus(text) {
  let d;
  try { d = JSON.parse(text); } catch { return null; }
  if (!d || typeof d.BackendState !== "string") return null;
  const self = d.Self && typeof d.Self === "object" ? d.Self : {};
  return {
    backend: d.BackendState,
    online: typeof self.Online === "boolean" ? self.Online : null,
    health: Array.isArray(d.Health) ? d.Health.filter((h) => typeof h === "string").slice(0, 5) : [],
  };
}

/** ollama ps → model names (first column, header skipped). */
export function parseOllamaPs(text) {
  return String(text || "").split("\n").slice(1).map((l) => l.trim().split(/\s+/)[0]).filter((n) => n && n !== "NAME");
}

/** ps -axo pid=,rss=,comm= → the top n by resident memory. */
export function parseTopRss(text, n) {
  const rows = [];
  for (const l of String(text || "").split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(l);
    if (m) rows.push({ pid: Number(m[1]), rssMb: Math.round(Number(m[2]) / 1024), name: path.basename(m[3].trim()) });
  }
  rows.sort((a, b) => b.rssMb - a.rssMb);
  return rows.slice(0, n);
}

/** The person's extra list → the words to match: strings of 4+ characters only (a short word matches too much). */
export function parseExtraRunners(text) {
  try {
    const j = JSON.parse(String(text || ""));
    return (Array.isArray(j && j.commands) ? j.commands : []).filter((c) => typeof c === "string" && c.trim().length >= 4).map((c) => c.trim());
  } catch { return []; }
}

/**
 * ps -axo pid=,rss=,command= → the processes on the named list, never this
 * guard itself. A match is the program's file name in a rule's exe, a rule's
 * arg in the command line, or one of the person's extra words in it. A shell,
 * an editor or a pager is never one, whatever its command line says (a shell
 * running "cd ai-text-detector && …" names the word too).
 */
const NEVER_RUNNER = new Set(["sh", "bash", "zsh", "fish", "dash", "tmux", "ssh", "sudo", "env", "grep", "rg", "less", "more", "tail", "cat", "vi", "vim", "nvim", "nano", "emacs", "code", "claude", "ps", "launchctl"]);

export function pickRunners(text, rules, extra, selfPid) {
  const out = [];
  for (const l of String(text || "").split("\n")) {
    const m = /^\s*(\d+)\s+(\d+)\s+(.+)$/.exec(l);
    if (!m) continue;
    const pid = Number(m[1]);
    const cmd = m[3].trim();
    if (pid === selfPid || cmd.includes("reach-guard")) continue;
    const exe = path.basename(cmd.split(/\s+/)[0]);
    if (NEVER_RUNNER.has(exe.replace(/^-/, ""))) continue; // a shell or an editor that merely names a runner
    const rule = rules.find((r) => (r.exe || []).includes(exe) || (r.arg && cmd.includes(r.arg)));
    const word = rule ? null : extra.find((w) => cmd.includes(w));
    if (rule || word) out.push({ pid, rssMb: Math.round(Number(m[2]) / 1024), name: rule ? rule.name : word, exe });
  }
  return out;
}

/**
 * pmset -g log → what the machine did between two times: "shutdown", "sleep" or
 * "awake". Lines look like "2026-12-07 10:00:00 +0100 Sleep  \tEntering Sleep…".
 */
export function sleptBetween(text, from, to) {
  let slept = false, down = false;
  const re = /^(\d{4}-\d\d-\d\d) (\d\d:\d\d:\d\d) ([+-]\d\d)(\d\d) (\S+)/;
  for (const l of String(text || "").split("\n")) {
    const m = re.exec(l);
    if (!m) continue;
    const t = Date.parse(m[1] + "T" + m[2] + m[3] + ":" + m[4]);
    if (!(t >= from && t <= to)) continue;
    const kind = m[5];
    if (kind === "Sleep") slept = true;
    else if (kind === "Shutdown" || kind === "ShutdownCause") down = true;
  }
  return down ? "shutdown" : slept ? "sleep" : "awake";
}

// ── pure: the rules ───────────────────────────────────────────────────────

const gb = (b) => (b / GB).toFixed(1);

/** Rule 1's test. Low swap at normal pressure is a reading, never an act. */
export function memoryVerdict(r, cfg) {
  const swapLow = !!r.swap && r.swap.free < cfg.swapFreeMinBytes;
  const swapWords = r.swap ? "swap " + gb(r.swap.used) + " of " + gb(r.swap.total) + " GB used, " + gb(r.swap.free) + " GB free" : "swap unread";
  if (r.pressure === 4) return { critical: true, why: "memory pressure critical (" + swapWords + ")" };
  if (r.pressure === 2 && swapLow) return { critical: true, why: "memory pressure warning with " + swapWords };
  return { critical: false, why: swapLow ? swapWords + ", but pressure " + (r.pressure === 2 ? "warning" : r.pressure === 1 ? "normal" : "unread") + ": left alone" : "" };
}

const CONTROL_TROUBLE = /coordination server|control server|control plane|DERP|home region|not connected|unable to connect/i;

/**
 * What Tailscale is doing: "ok"; "broken" (Running — wanted on — but the control
 * plane or DERP is out of reach); "off" (stopped with the app running: the
 * person's own off, or the guard's own down); "gone" (stopped with the app gone:
 * the old rule's case); "login" (needs a person); null (nothing to say).
 * 'tsApp' is "some Tailscale program runs", the app or the tailscaled daemon;
 * null when this desktop has no Tailscale at all.
 */
export function tsVerdict(r) {
  if (!r.ts) return r.tsApp === false ? "gone" : null;
  const b = r.ts.backend;
  if (b === "Running") return r.ts.online === false || r.ts.health.some((h) => CONTROL_TROUBLE.test(h)) ? "broken" : "ok";
  if (b === "Stopped" || b === "NoState") return r.tsApp === false ? "gone" : "off";
  if (b === "NeedsLogin" || b === "NeedsMachineAuth") return "login";
  return null;
}

const internetUp = (r) => !!r.net && r.net.tcp === true;
const internetDown = (r) => !!r.net && r.net.tcp === false;

/** The cause this run would put on an outage, or null when the desktop is reachable. */
export function classify(r, cfg) {
  if (memoryVerdict(r, cfg).critical) return "memory";
  if (internetDown(r)) return "internet";
  const ts = tsVerdict(r);
  if (ts === "broken" || ts === "gone" || ts === "login") return r.diskFree !== null && r.diskFree !== undefined && r.diskFree < cfg.diskLowBytes ? "disk" : "tailscale";
  return null;
}

/** The readings kept on an outage: small, rounded, the deciding ones. */
export function summary(r) {
  const o = {};
  if (r.pressure !== null && r.pressure !== undefined) o.pressure = r.pressure === 4 ? "critical" : r.pressure === 2 ? "warning" : "normal";
  if (typeof r.memFreePct === "number") o.memFreePct = r.memFreePct;
  if (r.swap) { o.swapUsedGb = Number(gb(r.swap.used)); o.swapFreeGb = Number(gb(r.swap.free)); }
  if (typeof r.diskFree === "number") o.diskFreeGb = Number(gb(r.diskFree));
  if (r.ts) { o.tailscale = r.ts.backend + (r.ts.online === false ? ", offline" : ""); if (r.ts.health.length) o.tailscaleHealth = r.ts.health[0]; }
  else if (r.tsApp === false) o.tailscale = "not running";
  if (r.net) { o.internet = r.net.tcp ? "up" : "down"; if (r.net.dns === false) o.dns = "failing"; }
  return o;
}

const emptyState = () => ({ v: 1, lastBeat: null, last: null, open: null, pending: null, tsBad: 0, lastCycle: null, upPending: false, lastMemoryAct: null, lastAction: null, lastCalmNote: null });

/**
 * One run, decided. Pure: state and readings in; the next state, the actions to
 * take, the outage lines to append and the log lines out. 'r.slept' is
 * "sleep" | "shutdown" | "awake" when a gap was checked, null when pmset could
 * not be read, absent when there was no gap.
 */
export function decide(prev, r, now, cfg) {
  const state = Object.assign(emptyState(), JSON.parse(JSON.stringify(prev || {})));
  const actions = [], events = [], log = [];
  const sum = summary(r);

  // Up to v2 the guard knew only the Tailscale app: on a desktop that moved to the tailscaled daemon it
  // opened an outage that never was. The first newer run withdraws it, unwritten.
  if ((state.guard || 0) < 3 && state.open && state.open.cause === "tailscale" && (state.open.readings || {}).tailscale === "app not running" && tsVerdict(r) === "ok") {
    log.push("outage withdrawn: an older guard looked for the Tailscale app while the tailscaled daemon was running");
    state.open = null;
    actions.push({ kind: "poke" });
  }
  state.guard = cfg.version;

  // 3 (first): a gap since the last heartbeat is an outage of its own.
  if (state.lastBeat && now - state.lastBeat > cfg.gapMs) {
    const s = r.slept;
    const cause = s === "sleep" || s === "shutdown" ? "sleep" : s === "awake" ? "unresponsive" : "unknown";
    const before = state.last || {};
    let note = s === "shutdown" ? "shut down" : s === null || s === undefined ? "pmset's log could not be read" : undefined;
    if (cause === "unresponsive" && (before.pressure === "critical" || before.pressure === "warning")) note = "memory pressure was " + before.pressure + " just before";
    events.push({ id: "gap-" + state.lastBeat, start: state.lastBeat, end: now, cause, readings: { before, after: sum }, action: null, ...(note ? { note } : {}) });
    log.push("no heartbeat for " + Math.round((now - state.lastBeat) / 1000) + " s: " + cause + (note ? " (" + note + ")" : ""));
  }

  // 1: memory.
  const mem = memoryVerdict(r, cfg);
  if (mem.critical) {
    if (!state.lastMemoryAct || now - state.lastMemoryAct >= cfg.memoryDebounceMs) {
      actions.push({ kind: "unload" }, { kind: "runners" }, { kind: "top" }, { kind: "poke" });
      state.lastMemoryAct = now;
      log.push(mem.why + ": unloading Ollama models and stopping the named model runners");
    } else {
      log.push(mem.why + ": acted " + Math.round((now - state.lastMemoryAct) / 1000) + " s ago, waiting (once per " + Math.round(cfg.memoryDebounceMs / 60000) + " min)");
    }
  } else if (mem.why && (!state.lastCalmNote || now - state.lastCalmNote >= 3600_000)) {
    log.push(mem.why + " (said at most once an hour)"); // swap stays full long after a thrash: a line every 30 s would bury the log
    state.lastCalmNote = now;
  }

  // 2: Tailscale.
  const ts = tsVerdict(r);
  if (ts === "ok") { state.upPending = false; state.tsBad = 0; }
  else if (ts === "broken") {
    if (!internetUp(r)) {
      state.tsBad = 0;
      log.push("Tailscale cannot reach its control plane, and neither can the internet: logged, nothing touched");
    } else {
      state.tsBad += 1;
      if (state.tsBad >= cfg.cycleAfterChecks) {
        if (!state.lastCycle || now - state.lastCycle >= cfg.cycleEveryMs) {
          actions.push({ kind: "cycle" }, { kind: "poke" }); // the host pushes the restart
          state.lastCycle = now;
          state.tsBad = 0;
          log.push("Tailscale is on but cannot reach its control plane while the internet answers, " + cfg.cycleAfterChecks + " checks in a row: tailscale down && tailscale up");
        } else log.push("Tailscale still cannot reach its control plane: cycled " + Math.round((now - state.lastCycle) / 60000) + " min ago, waiting (once per " + Math.round(cfg.cycleEveryMs / 60000) + " min)");
      } else log.push("Tailscale cannot reach its control plane (" + state.tsBad + " of " + cfg.cycleAfterChecks + ")");
    }
  } else {
    state.tsBad = 0;
    if (ts === "off" && state.upPending && state.lastCycle && now - state.lastCycle < cfg.cycleEveryMs) {
      actions.push({ kind: "up" });
      log.push("Tailscale is still down after the guard's own down: tailscale up again");
    } else if (ts === "off") state.upPending = false; // a person's own off: never undone
  }

  // 3: the outage episode. Memory opens at once (it is acted on); any other cause after two runs in a row.
  // The guard's own down with a failed up is still an outage (its doing), never a person's off.
  const cause = classify(r, cfg) || (ts === "off" && state.upPending ? "tailscale" : null);
  if (cause) {
    if (state.open) state.open.lastBad = now;
    else if (cause === "memory" || (state.pending && state.pending.cause === cause)) {
      const start = cause === "memory" || !state.pending ? now : state.pending.since;
      state.open = { id: cause + "-" + start, cause, start, lastBad: now, readings: sum, actions: [] };
      state.pending = null;
      log.push("outage: " + cause);
    } else state.pending = { cause, since: now };
  } else {
    state.pending = null;
    if (state.open) {
      const o = state.open;
      events.push({ id: o.id, start: o.start, end: now, cause: o.cause, readings: o.readings, action: o.actions.length ? o.actions.join("; ") : null });
      log.push("outage over: " + o.cause + " for " + Math.round((now - o.start) / 1000) + " s");
      state.open = null;
      actions.push({ kind: "poke" }); // the host resolves its memory alert, if any
    }
  }

  state.lastBeat = now;
  state.last = sum;
  return { state, actions, events, log };
}

/** What an action did, onto the open outage (or nowhere, when none is open). */
export function noteAction(state, text) {
  if (state.open && !state.open.actions.includes(text)) state.open.actions.push(text); // the log file has every repeat, with its time
}

// ── plumbing ──────────────────────────────────────────────────────────────

function run(cmd, args, timeout, maxBuffer = 4 * MB) {
  return new Promise((done) => {
    execFile(cmd, args, { timeout, maxBuffer }, (err, stdout) => done({ ok: !err, out: String(stdout || "") }));
  });
}

function tcpOk(host, port, ms) {
  return new Promise((done) => {
    const s = net.connect({ host, port });
    const end = (v) => { s.destroy(); done(v); };
    s.setTimeout(ms, () => end(false));
    s.once("connect", () => end(true));
    s.once("error", () => end(false));
  });
}

function dnsOk(name, ms) {
  return new Promise((done) => {
    const t = setTimeout(() => done(false), ms);
    dns.lookup(name, (err) => { clearTimeout(t); done(!err); });
  });
}

/** The Tailscale CLI on this desktop now, or null. */
export function tsBin(cfg) {
  return cfg.tsClis.find((p) => existsSync(p)) || null;
}

async function readMachine(cfg) {
  const cli = tsBin(cfg);
  const [sys, ts, app, tcpA, tcpB, dnsR] = await Promise.all([
    run("/usr/sbin/sysctl", ["-n", "kern.memorystatus_vm_pressure_level", "kern.memorystatus_level", "vm.swapusage"], 5000),
    cli ? run(cli, ["status", "--json"], 8000) : Promise.resolve(null),
    cli ? run("/usr/bin/pgrep", ["-xq", "Tailscale|tailscaled"], 3000) : Promise.resolve(null),
    tcpOk("1.1.1.1", 443, 3000),
    tcpOk("8.8.8.8", 443, 3000),
    dnsOk("controlplane.tailscale.com", 3000),
  ]);
  const lines = sys.ok ? sys.out.split("\n") : [];
  let diskFree = null;
  try { const f = statfsSync(os.homedir()); diskFree = f.bavail * f.bsize; } catch { /* absent */ }
  const memFree = Number((lines[1] || "").trim());
  return {
    pressure: parsePressure(lines[0]),
    memFreePct: Number.isFinite(memFree) && lines[1] && lines[1].trim() !== "" ? memFree : null,
    swap: parseSwap(lines[2]),
    diskFree,
    ts: ts && ts.out ? parseTsStatus(ts.out) : null,
    tsApp: app ? app.ok : null,
    net: { tcp: tcpA || tcpB, dns: dnsR },
  };
}

function ollamaBin(cfg) {
  return cfg.ollama.find((p) => existsSync(p)) || null;
}

async function unloadModels(cfg) {
  const bin = ollamaBin(cfg);
  if (!bin) return "no ollama found, nothing unloaded";
  const ps = await run(bin, ["ps"], 10000);
  if (!ps.ok) return "ollama did not answer, nothing unloaded";
  const names = parseOllamaPs(ps.out);
  if (!names.length) return "no Ollama model was loaded";
  const done = [];
  for (const n of names) { if ((await run(bin, ["stop", n], 20000)).ok) done.push(n); }
  const failed = names.filter((n) => !done.includes(n));
  return "unloaded " + (done.length ? done.join(", ") : "nothing") + (failed.length ? " (could not stop " + failed.join(", ") + ")" : "");
}

const home = (p) => p.startsWith("~/") ? path.join(os.homedir(), p.slice(2)) : p;

/** SIGTERM the named runners (a polite stop, never a forced one, never anything else), and ask LM Studio to unload. */
async function stopRunners(cfg) {
  const said = [];
  const names = [];
  const lms = cfg.lms.map(home).find((p) => existsSync(p));
  if (lms) {
    const u = await run(lms, ["unload", "--all"], 15000);
    said.push("LM Studio unload " + (u.ok ? "ok" : "did not answer"));
    if (u.ok) names.push("LM Studio models");
  }
  let extra = [];
  if (cfg.runnersFile) { try { extra = parseExtraRunners(readFileSync(cfg.runnersFile, "utf8")); } catch { /* no extra list */ } }
  const ps = await run("/bin/ps", ["-axo", "pid=,rss=,command="], 5000);
  for (const p of pickRunners(ps.out, cfg.runners, extra, process.pid)) {
    let ok = true;
    try { process.kill(p.pid, "SIGTERM"); } catch { ok = false; }
    said.push((ok ? "stopped " : "could not stop ") + p.exe + " (" + p.name + ", pid " + p.pid + ", " + (p.rssMb / 1024).toFixed(1) + " GB)");
    if (ok) names.push(p.exe);
  }
  return { text: said.length ? said.join("; ") : "no named model runner was running", names };
}

function poke(cfg) {
  return new Promise((done) => {
    const req = http.request({ host: "127.0.0.1", port: cfg.port, path: "${GUARD_POKE_PATH}", method: "POST", timeout: 3000 }, (res) => { res.resume(); done(res.statusCode); });
    req.on("timeout", () => { req.destroy(); done("no answer"); });
    req.on("error", () => done("no answer"));
    req.end();
  });
}

const stamp = (t) => { const d = new Date(t); const p = (n) => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + " " + p(d.getHours()) + ":" + p(d.getMinutes()) + ":" + p(d.getSeconds()); };

function writeLog(cfg, now, lines) {
  if (!lines.length) return;
  try {
    mkdirSync(path.dirname(cfg.logFile), { recursive: true });
    try { if (statSync(cfg.logFile).size > 2 * MB) renameSync(cfg.logFile, cfg.logFile + ".1"); } catch { /* none yet */ }
    appendFileSync(cfg.logFile, lines.map((l) => stamp(now) + " " + l).join("\n") + "\n");
  } catch { /* a log that cannot be written must not stop the guard */ }
}

function readState(file) {
  try { return JSON.parse(readFileSync(file, "utf8")); } catch { return null; }
}

function writeState(file, state) {
  const tmp = file + ".tmp";
  writeFileSync(tmp, JSON.stringify(state));
  renameSync(tmp, file);
}

function appendEvents(cfg, file, events) {
  if (!events.length) return;
  appendFileSync(file, events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  try {
    const lines = readFileSync(file, "utf8").split("\n").filter(Boolean);
    if (lines.length > cfg.keepLines * 2) { const tmp = file + ".tmp"; writeFileSync(tmp, lines.slice(-cfg.keepLines).join("\n") + "\n"); renameSync(tmp, file); }
  } catch { /* trimming is housekeeping */ }
}

async function act(cfg, d, now) {
  for (const a of d.actions) {
    if (a.kind === "unload") {
      const said = await unloadModels(cfg);
      d.log.push(said);
      noteAction(d.state, said);
      d.state.lastAction = { id: "memory-" + now, at: now, kind: "memory", why: memoryVerdict(d.reading, cfg).why, did: said, top: [] };
    } else if (a.kind === "runners") {
      const said = await stopRunners(cfg);
      d.log.push(said.text);
      if (said.names.length) noteAction(d.state, said.text);
      if (d.state.lastAction) d.state.lastAction.stopped = said.names;
    } else if (a.kind === "top") {
      const ps = await run("/bin/ps", ["-axo", "pid=,rss=,comm="], 5000);
      const top = parseTopRss(ps.out, 10);
      d.log.push("top by memory: " + top.map((t) => t.name + " " + (t.rssMb / 1024).toFixed(1) + " GB (pid " + t.pid + ")").join(", "));
      if (d.state.lastAction) d.state.lastAction.top = top;
    } else if (a.kind === "poke") {
      d.log.push("host poke: " + (await poke(cfg)));
    } else if (a.kind === "cycle") {
      const down = await run(tsBin(cfg), ["down"], 15000);
      const up = down.ok ? await run(tsBin(cfg), ["up"], 30000) : { ok: false };
      d.state.upPending = !up.ok;
      const said = "tailscale down " + (down.ok ? "ok" : "failed") + ", up " + (up.ok ? "ok" : down.ok ? "failed (retried next run)" : "not run");
      d.log.push(said);
      noteAction(d.state, "Tailscale restarted (" + said + ")");
      d.state.lastAction = { id: "tailscale-" + now, at: now, kind: "tailscale", why: "Tailscale was on but could not reach its control plane while the internet answered", did: said };
    } else if (a.kind === "up") {
      const up = await run(tsBin(cfg), ["up"], 30000);
      d.state.upPending = !up.ok;
      d.log.push("tailscale up " + (up.ok ? "ok" : "failed"));
      noteAction(d.state, "tailscale up retried (" + (up.ok ? "ok" : "failed") + ")");
    }
  }
}

export async function main(argv = process.argv.slice(2)) {
  const now = Date.now();
  const fixtureAt = argv.indexOf("--fixture");
  const dry = argv.includes("--dry-run") || fixtureAt >= 0;
  const stateFile = path.join(CFG.stateDir, "${GUARD_STATE_NAME}");
  const logJsonl = path.join(CFG.stateDir, "${OUTAGE_LOG_NAME}");
  let r, prev, at = now;
  if (fixtureAt >= 0) {
    const fx = JSON.parse(readFileSync(argv[fixtureAt + 1], "utf8"));
    r = fx.readings; prev = fx.state || null; at = fx.now || now;
  } else {
    prev = readState(stateFile);
    r = await readMachine(CFG);
    if (prev && prev.lastBeat && at - prev.lastBeat > CFG.gapMs) {
      const pm = await run("/usr/bin/pmset", ["-g", "log"], 20000, 128 * MB);
      r.slept = pm.ok ? sleptBetween(pm.out, prev.lastBeat, at) : null;
    }
  }
  const d = decide(prev, r, at, CFG);
  d.reading = r;
  if (dry) {
    process.stdout.write(JSON.stringify({ dryRun: true, readings: r, actions: d.actions.map((a) => a.kind), events: d.events, log: d.log, state: d.state }, null, 2) + "\n");
    return d;
  }
  mkdirSync(CFG.stateDir, { recursive: true });
  // The state first, before any slow action: a heartbeat that waits on 'ollama stop' is a gap.
  writeState(stateFile, d.state);
  await act(CFG, d, at);
  writeState(stateFile, d.state);
  appendEvents(CFG, logJsonl, d.events);
  writeLog(CFG, at, d.log);
  return d;
}

const isMain = () => { try { return !!process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href; } catch { return false; } };
if (isMain()) {
  main().catch((e) => { try { appendFileSync(CFG.logFile, stamp(Date.now()) + " guard failed: " + (e && e.message) + "\n"); } catch { /* nothing left to tell */ } });
}
`;

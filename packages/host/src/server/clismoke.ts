/**
 * The real-CLI test, run by itself ONCE per new `claude` version (`scripts/smoke-real-cli.mjs`).
 *
 * Every e2e drives a stub, so a CLI release that redraws something passes them all; the one test that
 * catches it had to be started by hand, and nobody did (2.1.348, 2026-12-16: every send into a new
 * session was refused for a day). It SPENDS (a few cents of Haiku a run), so:
 *
 * - opt-in: the `CLI_SMOKE` knob, off by default, and only on a host running from its own checkout;
 * - never while halted, and a halt kills it (`trackRun`, the whole process group);
 * - not while a session is blocked or signed out (that run would fail about the account, not the CLI),
 *   but for a day at most: one forgotten session must not keep the test from ever running;
 * - at most `MAX_RUNS` runs per version, counted on disk BEFORE the spawn, so no restart loop can spend
 *   more. The second run only follows a failed or lost one: a person is told after two, not after a blip.
 *
 * The verdict is the script's JSON report, read off disk, so a run that outlived a host restart still
 * counts. The script boots a host of its own: its env has every brand knob stripped and this one pinned
 * to 0, so a test can never start a test. It repairs nothing: it tells.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { delimiter, dirname, join } from "node:path";
import { BRAND, LEGACY, blockOf, envName, logTag } from "@waterplane/shared";
import { claudeBackend } from "../backends/claude.js";
import { hostStateDir } from "../branddirs.js";
import { envBool } from "../env.js";
import { isHalted, trackRun } from "../halt.js";
import { readJsonGuarded, writeJsonAtomic } from "../jsonstore.js";
import type { ServerCtx } from "./ctx.js";

export const MAX_RUNS = 2;
/** A run older than this with no report is lost; a live one is killed at it. */
export const RUN_MAX_MS = 15 * 60_000;
/** From seeing a version to the first run (the install may still be writing), and between looks. */
export const LOOK_AGAIN_MS = 10 * 60_000;
const SETTLE_MS = 60_000;
/** How long a blocked session may hold the first run back. */
export const HOLD_MAX_MS = 24 * 3600_000;
export const SMOKE_KEY = "cli:smoke";

/** `startedAt` is the last run's start; with `runs` 0, when this version was first held back. */
export interface SmokeState { version: string; runs: number; startedAt: number; done?: "pass" | "fail" | "norun" }
export interface SmokeReport { ok: boolean; steps: { name: string; ok: boolean; detail?: string }[] }

export type SmokeStep =
  | { do: "nothing" }
  | { do: "wait"; state?: SmokeState }
  | { do: "run"; state: SmokeState }
  | { do: "settle"; state: SmokeState };

/** What is owed for this version now. Pure: the file, the report and the clock come in. */
export function smokeStep(f: {
  state: SmokeState | null; version: string; now: number; report: SmokeReport | null; halted: boolean; blocked: boolean;
}): SmokeStep {
  const st = f.state?.version === f.version ? f.state : null;
  if (st?.done) return { do: "nothing" };
  if (st && st.runs > 0) {
    if (f.report?.ok) return { do: "settle", state: { ...st, done: "pass" } };
    if (!f.report && f.now - st.startedAt < RUN_MAX_MS) return { do: "wait" };
    if (st.runs >= MAX_RUNS) return { do: "settle", state: { ...st, done: f.report ? "fail" : "norun" } };
    if (f.now - st.startedAt < LOOK_AGAIN_MS) return { do: "wait" };
  }
  if (f.halted) return { do: "wait" };
  if (f.blocked && !st?.runs) {
    if (!st) return { do: "wait", state: { version: f.version, runs: 0, startedAt: f.now } };
    if (f.now - st.startedAt < HOLD_MAX_MS) return { do: "wait" };
  }
  return { do: "run", state: { version: f.version, runs: (st?.runs ?? 0) + 1, startedAt: f.now } };
}

/** The alert, or null when there is nothing to say. */
export function smokeSentence(st: SmokeState, report: SmokeReport | null): { title: string; body: string } | null {
  if (st.done === "norun") {
    return { title: `claude ${st.version} is untested`, body: `The automatic test with the real claude did not finish ${st.runs} times, so nobody knows yet whether this version works here. Run scripts/smoke-real-cli.mjs on the desktop to see why.` };
  }
  if (st.done !== "fail") return null;
  const bad = (report?.steps ?? []).filter((s) => !s.ok);
  const first = bad[0];
  const more = bad.length > 1 ? ` ${bad.length - 1} more ${bad.length === 2 ? "step" : "steps"} failed after it.` : "";
  return {
    title: `claude ${st.version} fails the test session`,
    body: `A real test session failed twice at “${first?.name ?? "an unnamed step"}”${first?.detail ? `: ${first.detail.slice(0, 220)}` : ""}.${more} Sending or reading may not work with this version.`,
  };
}

/** The child's env: none of this host's own knobs (root, port, state dir), and the test switched off. */
export function smokeEnv(env: NodeJS.ProcessEnv, claudeBin: string): NodeJS.ProcessEnv {
  const prefixes = [BRAND.envPrefix, ...LEGACY.map((l) => l.envPrefix)];
  const out = Object.fromEntries(Object.entries(env).filter(([k]) => !prefixes.some((p) => k.startsWith(p))));
  return {
    ...out,
    PATH: [dirname(process.execPath), env.PATH].filter(Boolean).join(delimiter),
    SMOKE_CLAUDE_BIN: claudeBin,
    [envName("CLI_SMOKE")]: "0",
  };
}

type SmokeCtx = Pick<ServerCtx, "ROOT" | "DOCTOR" | "cliHealthStore" | "sessions" | "notify" | "resolveAttention">;

/** Returns `consider(version)`, called on every reading of the installed version. */
export function createCliSmoke(ctx: SmokeCtx, ms = { settle: SETTLE_MS, look: LOOK_AGAIN_MS }): (version: string | null | undefined) => void {
  let timer: NodeJS.Timeout | null = null;
  let running = false;
  let version = "";
  const dir = hostStateDir(ctx.ROOT);
  const stateFile = join(dir, "clismoke.json");
  const reportFile = join(dir, "clismoke-report.json");

  function readReport(file: string, since: number): SmokeReport | null {
    try {
      if (statSync(file).mtimeMs < since) return null; // the run before this one's
      const r = readJsonGuarded<SmokeReport | null>(file, null);
      return r && typeof r.ok === "boolean" && Array.isArray(r.steps) ? r : null;
    } catch { return null; }
  }

  const later = (wait: number): void => {
    if (timer) return;
    timer = setTimeout(() => { timer = null; look(); }, wait);
    timer.unref?.();
  };

  function look(): void {
    const repo = ctx.cliHealthStore.source()?.repo;
    const script = repo ? join(repo, "scripts", "smoke-real-cli.mjs") : "";
    if (running || !repo || !existsSync(script)) return;
    const state = readJsonGuarded<SmokeState | null>(stateFile, null);
    const report = state ? readReport(reportFile, state.startedAt) : null;
    const blocked = ctx.sessions.list().some((s) => blockOf(s) !== null);
    const step = smokeStep({ state, version, now: Date.now(), report, halted: isHalted(), blocked });
    if (step.do === "nothing") return;
    try {
      mkdirSync(dir, { recursive: true });
      if (step.state) writeJsonAtomic(stateFile, step.state); // before the spend: a count that cannot be kept buys nothing
    } catch (e) { console.error(`${logTag} cli test: its state could not be saved, so it does not run`, e); return; }
    if (step.do === "wait") return later(ms.look);
    if (step.do === "settle") {
      console.log(`${logTag} cli test: claude ${version} ${step.state.done}`);
      const say = smokeSentence(step.state, report);
      if (say) ctx.notify("cli", { ...say, tag: "cli-smoke", key: SMOKE_KEY });
      else ctx.resolveAttention(SMOKE_KEY, `claude ${version} passed`);
      return;
    }
    run(repo, script);
  }

  function run(repo: string, script: string): void {
    running = true;
    console.log(`${logTag} cli test: one real session on claude ${version}`);
    const child = spawn(process.execPath, [script, "--json", reportFile], {
      cwd: repo, detached: true, stdio: "ignore", env: smokeEnv(process.env, claudeBackend.bin()),
    });
    const kill = (sig: NodeJS.Signals): void => {
      try { if (child.pid) process.kill(-child.pid, sig); } catch { /* already gone */ }
    };
    const untrack = trackRun(kill);
    const fuse = setTimeout(() => kill("SIGTERM"), RUN_MAX_MS);
    fuse.unref?.();
    let over = false;
    const end = (): void => {
      if (over) return;
      over = true; running = false;
      clearTimeout(fuse); untrack();
      look(); // a pass settles now; a failure waits for its second run
    };
    child.once("error", end);
    child.once("exit", end);
    child.unref();
  }

  return (v) => {
    if (!v || ctx.DOCTOR || !envBool("CLI_SMOKE", false)) return;
    version = v;
    if (!running) later(ms.settle);
  };
}

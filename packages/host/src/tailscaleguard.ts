/**
 * The desktop checklist's `tailscale-watchdog` row, and its fix: a LaunchAgent
 * that brings Tailscale back after macOS ended it.
 *
 * Why (2026-10-21): with the disk nearly full, macOS's `cache_delete` ends apps
 * to empty their caches (`OS_REASON_RUNNINGBOARD … CacheDeleteAppContainerCaches`).
 * It ended Tailscale's network extension six times in twenty minutes; on-demand
 * reconnected it within seconds each time, except once, when the app went too
 * and Tailscale stayed STOPPED — the phone lost the desktop. The OS has no
 * exemption for an app; the standalone `tailscaled` (a system daemon, no app
 * container) is the lasting answer, so a pass here still names it.
 *
 *  - **The watchdog acts on one state only**: Tailscale reports stopped AND the
 *    Tailscale app is not running. Turning Tailscale off from its menu leaves the
 *    app running, so a person's own "off" is never undone.
 *  - **The fix only adds**: scripts under the config dir and a LaunchAgent; it
 *    overwrites only its own files and never touches Tailscale's settings.
 *  - **Since 2026-12-13 the same fix installs the reach guard** (`reachguardscript.ts`):
 *    the old rule, then a memory guard, a Tailscale self-heal and an outage log,
 *    every 30 s, under the same label. Why: that morning a ~30 GB model pair beside
 *    Ollama filled swap and the Mac thrashed; Tailscale never stopped, so this
 *    watchdog never fired, and the phone lost the desktop with no word why. A
 *    guard older than `REACH_GUARD_VERSION` makes the row offer the fix again.
 *  - macOS only (the app, or the standalone daemon for the memory guard and the
 *    log); absent on Windows and Linux, where nothing guards the desktop's reach.
 */
import { execFile } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { readFile } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";
import { BRAND, type ComplianceCheck, type SetupFixOutcome } from "@waterplane/shared";
import { boundHostStateDir, configDir, resolveStateDir } from "./branddirs.js";
import { env } from "./env.js";
import { writeTextAtomic } from "./jsonstore.js";
import { GUARD_RUNNERS_NAME, GUARD_SCRIPT_NAME, GUARD_WRAPPER_NAME, REACH_GUARD_VERSION, defaultGuardConfig, guardPlist, guardScript, guardWrapper } from "./reachguardscript.js";

export const TAILSCALE_WATCHDOG_FIX = "tailscale-watchdog";
const ID = "tailscale-watchdog";
const LABEL_TEXT = "This desktop stays reachable: Tailscale, memory, outage log";
const APP = "/Applications/Tailscale.app";
const CLI = `${APP}/Contents/MacOS/Tailscale`;

/** The LaunchAgent's label: the host's own, with `.host` swapped for this job. */
export function watchdogLabel(hostLabel = BRAND.launchdLabel): string {
  return hostLabel.replace(/\.host$/, "") + ".tailscale-watchdog";
}

/** The script the agent runs every minute. Pure, so the one rule it holds is testable. */
export function watchdogScript(cli = CLI): string {
  return `#!/bin/sh
# ${BRAND.displayName}: bring Tailscale back after macOS ended it to free disk space.
# Acts only when Tailscale reports stopped AND the Tailscale app is not running:
# turning Tailscale off from its menu leaves the app running, and is left alone.
TS="${cli}"
LOG="$HOME/Library/Logs/${BRAND.name}-tailscale-watchdog.log"
[ -x "$TS" ] || exit 0
case "$("$TS" status 2>&1)" in *"Tailscale is stopped"*) ;; *) exit 0 ;; esac
pgrep -xq Tailscale && exit 0
echo "$(date '+%F %T') stopped with the app gone: reopening Tailscale" >> "$LOG"
open -g -a Tailscale
sleep 10
case "$("$TS" status 2>&1)" in
  *"Tailscale is stopped"*) echo "$(date '+%F %T') still stopped: tailscale up" >> "$LOG"; "$TS" up >> "$LOG" 2>&1 ;;
esac
exit 0
`;
}



const plistPath = (label: string) => join(os.homedir(), "Library", "LaunchAgents", `${label}.plist`);
const scriptPath = () => join(configDir(), "tailscale-watchdog.sh");
const guardPath = () => join(configDir(), GUARD_SCRIPT_NAME);
const wrapperPath = () => join(configDir(), GUARD_WRAPPER_NAME);
const domain = () => `gui/${os.userInfo().uid}`;
const GUARD_LOG = () => join(os.homedir(), "Library", "Logs", `${BRAND.name}-reach-guard.log`);

/** The daemon's state dir, where the guard writes its outage log and heartbeat (`reachguard.ts` reads them there). */
export function reachGuardDir(): string {
  return boundHostStateDir() ?? resolveStateDir().dir;
}

// Async: the row is read per checklist GET and per setup-check sweep, on the loop that pumps every
// PTY (`tools/hostsyncpins.test.mjs`). Same timeouts and the same false on any failure.
const ok = (cmd: string, args: string[], timeout: number): Promise<boolean> =>
  new Promise((done) => { execFile(cmd, args, { timeout }, (err) => done(!err)); });

function launchctl(args: string[]): Promise<boolean> {
  return ok("launchctl", args, 5000);
}

/** The standalone daemon (Homebrew's `tailscaled`) is running: no app container to purge. */
function standaloneDaemon(): Promise<boolean> {
  return ok("pgrep", ["-xq", "tailscaled"], 3000);
}

/** The installed guard's version off its header, or null (none, or the pre-guard watchdog alone). */
export function installedGuardVersion(text: string | null): number | null {
  const m = text ? /reach guard v(\d+)/.exec(text) : null;
  return m ? Number(m[1]) : null;
}

const LASTING = "The lasting fix for the disk case is the standalone `tailscaled` (Homebrew, a system daemon with no app for macOS to end) — " +
  "it joins the tailnet as a new device, so pairing and `tailscale serve` are set up again.";

const DOES = "Every 30 s it reopens Tailscale if macOS ended it (stopped with its app gone — your own off is left alone), " +
  "unloads the local Ollama and LM Studio models and stops the named model runners (llama.cpp, MLX, vLLM, koboldcpp, LocalAI, " +
  `and words you list in ~/.config/${BRAND.name}/${GUARD_RUNNERS_NAME}) when memory pressure turns critical (nothing else is ever stopped), ` +
  "restarts Tailscale when it is on but cannot reach its control plane while the internet works (and pushes that), and writes every outage with its cause to " +
  "a log the phone shows on This desktop.";

/** The row, or null where it is not a question (not macOS, no Tailscale at all). */
export async function tailscaleWatchdogRow(platform = process.platform): Promise<ComplianceCheck | null> {
  if (platform !== "darwin") return null;
  const daemon = await standaloneDaemon();
  if (!daemon && !existsSync(APP)) return null;
  const label = watchdogLabel();
  const loaded = existsSync(plistPath(label)) && await launchctl(["print", `${domain()}/${label}`]);
  const v = installedGuardVersion(await readFile(guardPath(), "utf8").catch(() => null));
  const why = daemon ? "Tailscale runs as the standalone `tailscaled` daemon, which macOS's disk cleanup does not end. " : "";
  if (loaded && v === REACH_GUARD_VERSION) {
    return { id: ID, label: LABEL_TEXT, status: "pass", scope: "host", fix: null,
      detail: `${why}A guard (${label}) runs here. ${DOES} Its log: ~/Library/Logs/${BRAND.name}-reach-guard.log.${daemon ? "" : ` ${LASTING}`}` };
  }
  const older = loaded && v === null ? "An older watchdog runs here: it only reopens Tailscale after macOS ended it. The fix upgrades it. "
    : loaded ? `An older guard (v${v}) runs here; the fix upgrades it. ` : "";
  return { id: ID, label: LABEL_TEXT, status: "warn", scope: "host", fix: TAILSCALE_WATCHDOG_FIX,
    detail: `${older}${why}The phone loses this desktop when macOS ends Tailscale to free disk space, when memory runs out and ` +
      `the Mac thrashes, or when Tailscale loses its control plane — and until now nothing said which. The fix installs a guard. ${DOES}` +
      (daemon ? "" : ` ${LASTING}`) };
}

/** The first node launchd can run: brew's stable links before this process's own (a Cellar path moves on upgrade). */
function nodeCandidates(): string[] {
  return [...new Set(["/opt/homebrew/bin/node", "/usr/local/bin/node", process.execPath])];
}

/** Install (or upgrade) the guard: its scripts, its LaunchAgent, loaded now. */
export async function installTailscaleWatchdog(): Promise<SetupFixOutcome> {
  const label = watchdogLabel();
  const plist = plistPath(label);
  const cfg = defaultGuardConfig({ stateDir: reachGuardDir(), logFile: GUARD_LOG(), port: Number(env("PORT") || 8770), runnersFile: join(configDir(), GUARD_RUNNERS_NAME) });
  try {
    mkdirSync(configDir(), { recursive: true });
    writeTextAtomic(scriptPath(), watchdogScript(), { mode: 0o755 });
    writeTextAtomic(guardPath(), guardScript(cfg), { mode: 0o755 });
    writeTextAtomic(wrapperPath(), guardWrapper(configDir(), nodeCandidates()), { mode: 0o755 });
    mkdirSync(join(os.homedir(), "Library", "LaunchAgents"), { recursive: true });
    const text = guardPlist(label, wrapperPath(), join(os.homedir(), "Library", "Logs", `${BRAND.name}-reach-guard.err.log`));
    // launchd starts the script afresh every 30 s: with an unchanged job the new files are enough, and the guard never pauses.
    if ((await readFile(plist, "utf8").catch(() => null)) === text && await launchctl(["print", `${domain()}/${label}`])) {
      return { applied: true, note: `Reach guard updated to v${REACH_GUARD_VERSION} (${label}); its next check, within 30 s, runs it.` };
    }
    writeTextAtomic(plist, text);
  } catch (e) {
    return { applied: false, note: `Could not write the guard: ${(e as Error).message}` };
  }
  await launchctl(["bootout", `${domain()}/${label}`]);
  if (!(await launchctl(["bootstrap", domain(), plist]))) {
    return { applied: false, note: `Wrote ${plist} but launchd did not load it; \`launchctl bootstrap ${domain()} ${plist}\` on the desktop retries.` };
  }
  return { applied: true, note: `Reach guard v${REACH_GUARD_VERSION} installed (${label}); it checks every 30 s and logs what it did to ~/Library/Logs/${BRAND.name}-reach-guard.log.` };
}

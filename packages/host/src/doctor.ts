/**
 * Preflight checks — the "why isn't this working" answer, in one place.
 *
 * Nearly every first-run failure here is silent: `claude` isn't logged in so
 * sessions spawn a PTY that immediately dies; there's no Tailscale IP so the
 * host binds loopback and the phone can never reach it; the page is served over
 * plain HTTP so Web Push and the clipboard quietly no-op. None of those surface
 * as an error — you just get an app that half works. So we check them up front
 * and say, in one line each, what is wrong and what to type to fix it.
 *
 * Runs on boot (warnings only, never fatal — a degraded host is still useful)
 * and standalone via `npm run doctor`.
 */
import { createServer } from "node:net";
import { accessSync, constants, existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { tailscaleBin, serveFrontDoors, lanIps, untrustedCgnatInterface, rawTcpForwardWarnings } from "./net.js";
import { dictateStatusLive } from "./dictate.js";
import { builtinDoctorChecks, externalDoctorChecks } from "./plugins/builtin.js";
import { hostSecretDir } from "./secrets.js";
import { ptyMax, ptyOpen } from "./ptycap.js";
import { lanIdentityPresent } from "./lanid.js";
import { lanBrowserDoctor, lanTlsDoctor } from "./lantls.js";
import { env } from "./env.js";
import { aliasesWithoutCertificate } from "./origin.js";
import { logTag, BRAND, envName, claudeConfigDirFromEnv, NODE_MIN, nodeMeetsMin } from "@waterplane/shared";
import { homedir, release } from "node:os";
import { findKeepTask, INTEROP_PROBE, interopFromProbe, isWsl, keepAliveCommand, nativeWindowsCheck, wslChecks } from "./doctorwsl.js";
export { nativeWindowsCheck } from "./doctorwsl.js";
import { tilde } from "./claudebin.js";
import { probeAndroidEnv, type AndroidEnvReport } from "./androidenv.js";
import { compareVersions, currentMode, currentSigPolicy, heldBack, latestRelease, releaseSource, SignatureRefused } from "./cli/selfupdate.js";
import { hostStateDir, resolveStateDir, stateDirReport, type RootPicked } from "./branddirs.js";
import { rootChoicePath } from "./rootchoice.js";
import { installedServiceEnv } from "./cli/service.js";
import { brewHere, installHas, onPath, tmuxChecks, tmuxInstallCommand } from "./tmuxreq.js";
import { overlaysCheck } from "./themeoverlay.js";
import { execFileP } from "./proc.js";
import { run, which } from "./doctorproc.js";
import { checkClaude } from "./doctorclaude.js";
import { macAdminCheck, macGitCheck, probeMac, type MacFacts } from "./doctormac.js";
export { CLAUDE_INSTALL_CMD, CLAUDE_SIGN_IN_FIX, NO_ACCOUNT_NOTE, classifyClaudeAuth, claudeSignInState, signedOutStatus } from "./doctorclaude.js";


export type CheckStatus = "ok" | "warn" | "fail";

export interface Check {
  /** Short stable name, e.g. `claude-login`. */
  id: string;
  status: CheckStatus;
  /** One line: what we found. */
  detail: string;
  /** One line: what to do about it. Omitted when `ok`. */
  fix?: string;
}

export interface DoctorInput {
  root: string;
  /** True when nobody named the root and it was derived (`env.ts`' `ROOT_DEFAULTED`). */
  rootDefaulted?: boolean;
  /** How the root came about (`env.ts`' `ROOT_PICKED`): `named` the knob, `chosen` on the phone, `found` an existing usual folder, `fallback` `~/dev`. */
  rootPicked?: RootPicked;
  port: number;
  claudeBin: string;
  /**
   * The backend ids this host's recent sessions ran on — handed to every in-repo
   * extension's `doctor()` (`plugins/builtin.ts`), which checks a second backend
   * only where it is wanted.
   *
   * Deliberately not "always check the second backend". Most people here drive
   * `claude` and nothing else, and a report that tells them a binary they have
   * never asked for is missing is a line that says "something is wrong" about
   * nothing — on the one report in this app whose value rests entirely on every
   * line of it being actionable.
   */
  usedBackends?: readonly string[];
  tailscaleIp: string | null;
  tailscaleDns: string | null;
  allowPublic: boolean;
}

/** `onlyInUse`: only EADDRINUSE counts as taken (an address this machine no longer has is not). */
function portFree(port: number, host = "127.0.0.1", onlyInUse = false): Promise<boolean> {
  return new Promise((resolve) => {
    const s = createServer();
    s.once("error", (e: NodeJS.ErrnoException) => resolve(onlyInUse && e.code !== "EADDRINUSE"));
    s.once("listening", () => s.close(() => resolve(true)));
    s.listen(port, host);
  });
}

async function checkNode(): Promise<Check> {
  if (nodeMeetsMin(process.versions.node)) return { id: "node", status: "ok", detail: `node ${process.versions.node}` };
  return {
    id: "node",
    status: "fail",
    detail: `node ${process.versions.node} is too old (needs ${NODE_MIN} or newer)`,
    fix: `Install Node ${NODE_MIN} or newer — the host reads \`import.meta.dirname\` and uses modern ESM.`,
  };
}

/**
 * The npm that `.npmrc`'s `min-release-age` needs (npm 11.10). An older npm prints
 * "Unknown project config" on every command and silently drops the week-long hold
 * on fresh releases for `npm install` (`npm ci` installs the lockfile and is
 * unaffected). Read from `npm_config_user_agent`, which npm sets for `npm run …`;
 * not run through npm (a release install, `node dist/main.js`) ⇒ no row.
 */
export const NPM_MIN = "11.10.0";
export function checkNpm(userAgent: string | undefined): Check | null {
  const m = /\bnpm\/(\d+\.\d+\.\d+)/.exec(userAgent ?? "");
  if (!m) return null;
  if (nodeMeetsMin(m[1] ?? "", NPM_MIN)) return { id: "npm", status: "ok", detail: `npm ${m[1]}` };
  return {
    id: "npm",
    status: "warn",
    detail: `npm ${m[1]} ignores .npmrc's min-release-age (needs ${NPM_MIN}) — \`npm install\` may pick a release published minutes ago`,
    fix: "npm install -g npm@latest",
  };
}

async function checkPty(): Promise<Check> {
  // node-pty is a native module: if its build or the exec-bit patch (build:shared)
  // failed, importing it throws and NOTHING that spawns a session can work.
  try {
    const pty = await import("node-pty");
    if (typeof pty.spawn !== "function") throw new Error("no spawn export");
    return { id: "node-pty", status: "ok", detail: "node-pty loaded" };
  } catch (err) {
    return {
      id: "node-pty",
      status: "fail",
      detail: `node-pty failed to load: ${String(err)}`,
      fix: ptyFix(currentMode().kind),
    };
  }
}

type ModeKind = ReturnType<typeof currentMode>["kind"];

/**
 * How to get node-pty back, for THIS kind of install: the checkout's npm
 * commands mean nothing to a release install (no `scripts/`, no workspace).
 * A release tarball ships node-pty's prebuilds, so it is re-run the installer.
 */
export function ptyFix(kind: ModeKind): string {
  if (kind === "tarball") {
    return `Reinstall the program: re-run the installer (it replaces the release, node-pty's prebuilt binaries included, and keeps your settings), then \`${BRAND.slug} doctor\`.`;
  }
  if (kind === "npm") {
    return `Reinstall it: \`npm install -g ${BRAND.slug}\` (rebuilds node-pty; needs Xcode CLT on macOS, build-essential + python3 on Linux).`;
  }
  return "Reinstall it: `npm rebuild --ignore-scripts=false node-pty && node scripts/fix-node-pty.mjs` (needs Xcode CLT on macOS, build-essential + python3 on Linux).";
}

/** The command that prints the full report, for THIS kind of install. */
export function doctorCommand(kind: ModeKind): string {
  return kind === "tarball" || kind === "npm" ? `${BRAND.slug} doctor` : "npm run doctor";
}

async function checkPtyCapacity(): Promise<Check> {
  // The kernel caps concurrent pseudo-terminals system-wide, and past the cap
  // EVERY session and EVERY build fails with node-pty's `posix_spawnp failed`
  // and nothing else. Measured here: the table sat at 511/511 with 287 of them
  // held by an orphaned scratch script, and six unrelated-looking symptoms on
  // the phone had that one cause. Preflight is where that gets seen early.
  const max = ptyMax();
  const open = ptyOpen();
  if (max === null || open === null) {
    return { id: "pty-capacity", status: "ok", detail: "pty capacity not readable on this platform" };
  }
  const free = max - open;
  const detail = `${open} of ${max} pseudo-terminals in use (${free} free)`;
  const fix = "Close sessions you are done with, or find the holder: "
    + "`lsof /dev/ptmx | awk 'NR>1{print $1, $2}' | sort | uniq -c | sort -rn`.";
  if (free <= 0) return { id: "pty-capacity", status: "fail", detail: `${detail} — no session or build can start`, fix };
  if (free < 32) return { id: "pty-capacity", status: "warn", detail, fix };
  return { id: "pty-capacity", status: "ok", detail };
}

/**
 * Whether dictation has an engine on this desktop — informational, never a
 * failure.
 *
 * Informational posture: a desktop with no whisper
 * model is not broken, it simply has no local transcriber, and the phone falls
 * back to the browser's own recogniser (or draws no microphone at all) with no
 * intervention. The line exists because the ABSENCE is invisible otherwise —
 * the button quietly stays on the worse engine and nothing anywhere says why.
 */
export async function checkDictate(): Promise<Check> {
  // The live status, as the phone's GET sees it: a running whisperd is a
  // transcriber even on a desktop with no whisper-cli model.
  const s = await dictateStatusLive();
  return s.available
    ? { id: "dictate", status: "ok", detail: `${s.engine} · ${s.model}` }
    : {
        id: "dictate",
        status: "ok",
        detail: `${s.reason} — the phone falls back to the browser's own recogniser.`,
        fix: `${process.platform === "darwin" ? "brew install whisper-cpp" : "install whisper.cpp (whisper-cli on PATH)"}, then put a model in ~/.local/share/${BRAND.configDirName}/models `
          + "(ggml-large-v3-turbo.bin is ~30x realtime on Apple silicon), or tap set up local dictation in the phone's Settings.",
      };
}

async function checkCurl(): Promise<Check> {
  // Turn boundaries come from claude hooks, which curl their payload back to us.
  // Without curl the host silently falls back to guessing from PTY silence.
  const c = await which("curl");
  return c
    ? { id: "curl", status: "ok", detail: "curl present (hook turn-boundaries exact)" }
    : {
        id: "curl",
        status: "warn",
        detail: "curl not found",
        fix: "Install curl for exact turn detection. Without it the host guesses turn ends from output silence, which can fire early.",
      };
}

/** tmux is required (`tmuxreq.ts`): present, recent enough, and a UTF-8 locale for its panes. */
async function checkTmux(): Promise<Check[]> {
  const path = onPath("tmux");
  const v = path ? await run(path, ["-V"], 4000) : null;
  return tmuxChecks({
    knob: env("TMUX"), platform: process.platform, path,
    versionOut: v?.ok ? v.out : null,
    installCmd: tmuxInstallCommand(process.platform, installHas),
    brewForeign: brewHere()?.writable === false,
    env: process.env,
  });
}

async function checkGit(mac: MacFacts | null): Promise<Check> {
  if (mac) return macGitCheck(mac);
  const g = await which("git");
  return g
    ? { id: "git", status: "ok", detail: "git present" }
    : { id: "git", status: "fail", detail: "git not found", fix: "Install git — repo discovery, worktrees and the diff view all shell out to it." };
}

/**
 * The code root. When nobody named it and the `~/dev` default is not there, the
 * phone would show an EMPTY repo list with no reason — so that case says it was
 * a guess, and how to name the real one.
 */
export function checkRoot(root: string, defaulted = false, picked?: RootPicked, choicePath: string = rootChoicePath()): Check {
  if (picked === "chosen") {
    return existsSync(root)
      ? {
        id: "root",
        status: "ok",
        detail: `code root ${tilde(root, homedir())} (chosen on the phone, kept in ${tilde(choicePath, homedir())}; ${envName("ROOT")} overrides it) — everything under here is reachable from the phone`,
      }
      : {
        id: "root",
        status: "fail",
        detail: `the code folder chosen on the phone, ${root}, does not exist`,
        fix: `Choose another in the phone's Settings → Code folder, or delete ${choicePath} to go back to the automatic pick.`,
      };
  }
  if (defaulted && picked === "found" && existsSync(root)) {
    const home = homedir();
    const shown = root.startsWith(home) ? `~${root.slice(home.length)}` : root;
    return {
      id: "root",
      status: "ok",
      detail: `code root ${shown} (${envName("ROOT")} unset — first usual code folder that exists) — everything under here is reachable from the phone`,
    };
  }
  if (!existsSync(root)) {
    return defaulted
      ? {
        id: "root",
        status: "fail",
        detail: `no code folder found — ${envName("ROOT")} is unset and none of the usual ones (~/dev, ~/code, ~/src, ~/projects, …) exists, so the phone would list no repos`,
        fix: `Create ${root} and clone your repos into it (\`mkdir ${root}\`), or name another folder: ` +
          `\`${BRAND.slug} service install --force --env ${envName("ROOT")}=/path/to/code\` ` +
          `(or export ${envName("ROOT")} in the shell that starts the host) — it is read from the environment, not from a .env file. ` +
          `Or choose it on the phone: Settings → Code folder.`,
      }
      : {
        id: "root",
        status: "fail",
        detail: `${envName("ROOT")} ${root} does not exist`,
        fix: `Create it, or point ${envName("ROOT")} at the directory holding the repos you want to drive.`,
      };
  }
  return {
    id: "root",
    status: "ok",
    detail: `scanning ${root} — everything under here is reachable from the phone`,
  };
}

/**
 * Where the daemon's own state lives (acks, sessions, settings, keys, ledgers),
 * which is no longer inside the code root. `ok` names the dir and why that one;
 * `warn` when an old `<root>/<state dir>` still holds state — either the move
 * has not run yet (this is `--doctor`, which only looks) or it was refused
 * because both held state.
 */
export function checkState(root: string): Check {
  const r = stateDirReport(root);
  const why = r.source === "env" ? `${envName("STATE_DIR")}` : r.source === "xdg" ? "$XDG_STATE_HOME" : "the default";
  if (r.old && r.live === r.old) {
    return {
      id: "state", status: "warn",
      detail: `state is still in ${r.old}, inside the code folder; it belongs in ${r.dir} (${why})`,
      fix: `Start the host — its next boot moves it there and leaves a symlink behind. If a running host already tried, its log says why it could not.`,
    };
  }
  if (r.old) {
    return {
      id: "state", status: "warn",
      detail: `state is in ${r.live} (${why}), but ${r.old} still holds entries that were ALSO in it — left there untouched and unused (the boot log named them)`,
      fix: `Compare each with its namesake in ${r.live}, keep the one you want there, then rename or delete ${r.old}.`,
    };
  }
  // Only LOOKS (an access check, never a write): a state dir the host cannot
  // write is one whose receipts and scheduled work never reach the disk — new
  // work is refused (`intents/disk.ts`) and a retry after a restart may run
  // twice (`acks.ts`). A dir that does not exist yet is the boot's to create.
  if (existsSync(r.live)) {
    try { accessSync(r.live, constants.W_OK); } catch (e) {
      return {
        id: "state", status: "fail",
        detail: `host state in ${r.live} (${why}) is not writable (${(e as NodeJS.ErrnoException).code ?? (e as Error).message}): new work would be refused, and receipts not reaching disk mean a retry after a restart may run twice`,
        fix: `Make ${r.live} writable by the user the host runs as (or point ${envName("STATE_DIR")} at a folder that is), then restart the host.`,
      };
    }
  }
  return { id: "state", status: "ok", detail: `host state in ${r.live} (${why})` };
}

/**
 * The installed service starts the host with ITS environment, not this
 * shell's. When that environment resolves the state dir somewhere else, the
 * service and a `doctor` (or `npm start`) from here are two hosts with two
 * memories — the ack ledger included. null when no service is installed or
 * both agree.
 */
export function checkServiceState(
  svc: { file: string; env: Record<string, string> } | null = installedServiceEnv(),
  e: NodeJS.ProcessEnv = process.env,
): Check | null {
  if (!svc) return null;
  const mine = resolveStateDir(e).dir;
  const theirs = resolveStateDir(svc.env, svc.env.HOME || homedir()).dir;
  if (mine === theirs) return null;
  return {
    id: "state-service", status: "warn",
    detail: `the installed service (${svc.file}) keeps host state in ${theirs}, but this shell resolves ${mine}`,
    fix: `Re-install the service from the shell whose settings you want (\`${BRAND.slug} service install --force\` bakes the state dir in), ` +
      `or set ${envName("STATE_DIR")}=${theirs} here.`,
  };
}

/**
 * The same question for the claude CLI's own config dir: a service whose
 * environment resolves `CLAUDE_CONFIG_DIR` differently from this shell reads
 * another sign-in than the `claude` you run here, and every session it opens
 * lands on the sign-in screen. null when no service is installed or both agree.
 */
export function checkServiceClaudeDir(
  svc: { file: string; env: Record<string, string> } | null = installedServiceEnv(),
  e: NodeJS.ProcessEnv = process.env,
): Check | null {
  if (!svc) return null;
  const mine = resolve(claudeConfigDirFromEnv(e, homedir()));
  const theirs = resolve(claudeConfigDirFromEnv(svc.env, svc.env.HOME || homedir()));
  if (mine === theirs) return null;
  return {
    id: "claude-service", status: "warn",
    detail: `the installed service (${svc.file}) runs claude with its config in ${theirs}, but this shell's claude uses ${mine}`,
    fix: `Re-install the service from the shell whose claude sign-in you want (\`${BRAND.slug} service install --force\` bakes CLAUDE_CONFIG_DIR in), ` +
      (svc.env.CLAUDE_CONFIG_DIR ? `or set CLAUDE_CONFIG_DIR=${theirs} here.` : `or unset CLAUDE_CONFIG_DIR here.`),
  };
}

/** Both service-vs-shell comparisons over ONE read of the installed service. */
function serviceChecks(): Check[] {
  const svc = installedServiceEnv();
  return [checkServiceState(svc), checkServiceClaudeDir(svc)].filter((c): c is Check => c !== null);
}

function checkReachability(i: DoctorInput): Check {
  if (i.tailscaleIp) {
    return { id: "reachable", status: "ok", detail: `phone reaches this at http://${i.tailscaleIp}:${i.port}` };
  }
  if (i.allowPublic) {
    return {
      id: "reachable",
      status: "warn",
      detail: `no Tailscale IP; bound to the LAN via ${envName("ALLOW_PUBLIC")}=1`,
      fix: "Set a LAN password in Settings › Connection › LAN password. Until you do, LAN devices are refused.",
    };
  }
  return {
    id: "reachable",
    status: "warn",
    detail: "no Tailscale IP — binding loopback only, so your phone cannot reach this host" +
      (untrustedCgnatInterface() ? `. ${untrustedCgnatInterface()} is in 100.64/10 but tailscaled does not answer for it (carrier-grade NAT and other VPNs use that range), so it is not trusted as a tailnet address` : ""),
    fix: "Install Tailscale and sign in on both this machine and the phone (same tailnet). Everything else works; only remote access is missing.",
  };
}

/**
 * `lan`: is the same-Wi-Fi route ready? Quiet (null) when no LAN interface is
 * bound — most hosts never opt in, and a line about a route nobody asked for is
 * noise. Bound without a password is a WARN: deny-until-set means every LAN
 * device is refused, which is safe but is not "LAN access". The identity file is
 * created the first time a trusted phone asks for it, so its absence is said,
 * not failed.
 */
export function checkLan(i: Pick<DoctorInput, "root" | "port" | "allowPublic">, ips: string[] = lanIps()): Check | null {
  if (!i.allowPublic || !ips.length) return null;
  const at = `http://${ips[0]}:${i.port}`;
  const password = existsSync(join(hostStateDir(i.root), "auth.json"));
  if (!password) {
    return {
      id: "lan",
      status: "warn",
      detail: `LAN bound at ${at} (${envName("ALLOW_PUBLIC")}=1) but no password is set — every LAN device is refused`,
      fix: "Set a LAN password in Settings › Connection › LAN password from this machine or over Tailscale.",
    };
  }
  const identity = lanIdentityPresent(i.root);
  return {
    id: "lan",
    status: "warn",
    detail: `LAN ready at ${at} (password set, ${identity ? "identity present" : "identity created on the first trusted phone's request"}), plain HTTP: not encrypted`,
    fix: "Anyone on this network can read the traffic and could take over this desktop. Prefer Tailscale; the phone refuses fingerprint approvals and app updates on this route.",
  };
}

/**
 * `host-names`: an `ALLOWED_HOSTS` name nobody vouches for (`origin.ts` `unverifiedName`) is asked for
 * the password even on this machine and over Tailscale. Quiet when there is none.
 */
export function checkHostNames(i: Pick<DoctorInput, "port">, names: string[] = aliasesWithoutCertificate()): Check | null {
  if (!names.length) return null;
  return {
    id: "host-names",
    status: "warn",
    detail: `${names.join(", ")} (${envName("ALLOWED_HOSTS")}) asks for the LAN password, on this machine and over Tailscale too: another device on the network could answer for such a name`,
    fix: `Behind a reverse proxy with a certificate, list its https origin in ${envName("ALLOWED_ORIGINS")}. Otherwise open the Tailscale address, or http://localhost:${i.port} here, where no password is asked.`,
  };
}

/** `lan-tls`: the encrypted LAN port, its number and short pin, or that it is off and why (`lantls.ts`). Always a row: "off" is the answer to the first thing a person checks. */
export function checkLanTls(i: Pick<DoctorInput, "root" | "port" | "allowPublic">, ips: string[] = lanIps()): Check {
  const hostEnv = env("HOST");
  return { id: "lan-tls", ...lanTlsDoctor({ root: i.root, allowPublic: i.allowPublic, plainPort: i.port, boundLan: ips, binds: hostEnv ? [hostEnv] : ips }) };
}

/** `lan-browser`: the certificate a laptop's browser trusts on the LAN (`lanca.ts`). No row when none was issued. */
export function checkLanBrowser(i: Pick<DoctorInput, "root" | "port" | "allowPublic">, ips: string[] = lanIps(), now?: Date): Check | null {
  const hostEnv = env("HOST");
  const row = lanBrowserDoctor({ root: i.root, allowPublic: i.allowPublic, plainPort: i.port, boundLan: ips, binds: hostEnv ? [hostEnv] : ips }, now);
  return row && { id: "lan-browser", ...row };
}

/** How close to expiry is worth a line. A node key is good for 180 days by
 *  default, so two weeks is plenty of notice and rare enough not to be noise. */
const KEY_WARN_DAYS = 14;

/**
 * The Tailscale node key expires — and when it does, nothing here says so.
 *
 * This is the quietest way to lose the whole app. Keys are good for 180 days by
 * default; when one lapses the machine simply drops off the tailnet, so from
 * the phone it is indistinguishable from the host being asleep, the daemon
 * being dead or the wifi being bad. Every other symptom this report covers
 * announces itself somewhere. This one announces itself six months after the
 * decision that caused it, on the day you are not at the desk.
 *
 * Deliberately `warn`, never `fail`: an expiring key breaks nothing today, and
 * the host is perfectly useful from the machine it runs on.
 *
 * `null` — the row is absent, not green — whenever the answer cannot be had:
 * no tailnet in play (`checkReachability` already says that, and saying it
 * twice makes one fact look like two), no CLI, an unparsable status. An absent
 * reading is never a verdict.
 *
 * It can only speak for THIS machine. The phone's key expires on its own clock
 * and is invisible from here, which is why the fix names both.
 */
async function checkTailscaleKey(i: DoctorInput): Promise<Check | null> {
  if (!i.tailscaleIp && !i.tailscaleDns) return null;
  const bin = await tailscaleBin();
  if (!bin) return null;
  const { out, ok } = await run(bin, ["status", "--json"]);
  if (!ok) return null;
  let self: any;
  try {
    self = JSON.parse(out)?.Self;
  } catch {
    return null;
  }
  if (!self) return null;

  const admin = "https://login.tailscale.com/admin/machines";
  const disable =
    `Turn expiry off for this machine AND the phone in the admin console (${admin} → ⋯ → Disable key expiry)` +
    ", or re-authenticate here with `tailscale up --force-reauth`.";

  if (self.Expired === true) {
    return {
      id: "tailscale-key",
      status: "warn",
      detail: "this machine's Tailscale node key has EXPIRED — it is off the tailnet until it is re-authenticated",
      fix: disable,
    };
  }

  const expiry = typeof self.KeyExpiry === "string" ? Date.parse(self.KeyExpiry) : NaN;
  // Expiry disabled shows up as an absent field or the zero time, depending on
  // the version. Both mean the same thing and neither is a date.
  if (!Number.isFinite(expiry) || expiry < Date.parse("2000-01-01T00:00:00Z")) {
    return { id: "tailscale-key", status: "ok", detail: "this machine's Tailscale node key does not expire" };
  }
  const days = Math.floor((expiry - Date.now()) / 86_400_000);
  const when = new Date(expiry).toISOString().slice(0, 10);
  if (days <= KEY_WARN_DAYS) {
    return {
      id: "tailscale-key",
      status: "warn",
      detail:
        days <= 0
          ? `this machine's Tailscale node key expires today (${when}) — after that the phone cannot reach this host at all`
          : `this machine's Tailscale node key expires in ${days} day${days === 1 ? "" : "s"} (${when}) — after that the phone cannot reach this host at all`,
      fix: disable,
    };
  }
  return {
    id: "tailscale-key",
    status: "ok",
    detail: `this machine's Tailscale node key is good until ${when} (${days} days)`,
  };
}

async function checkSecureContext(i: DoctorInput): Promise<Check> {
  // Web Push, service workers, install-to-homescreen and navigator.clipboard all
  // require https or localhost. Over plain http://100.x they no-op with no error.
  // Don't nag someone who already fronted us with TLS: ask tailscale whether it
  // is proxying to our port before claiming the phone is on plain HTTP.
  const bin = await tailscaleBin();
  if (bin) {
    const { usable: front, shadowed } = await serveFrontDoors(i.port);
    if (!front && shadowed) {
      return {
        id: "secure-context",
        status: "warn",
        detail: `tailscale serve fronts port ${i.port} at ${shadowed}, but that address reads as a plain dial of this port: a request through it is asked for a token and is not advertised`,
        fix: `Move it to another https port, e.g. \`tailscale serve --bg --https=8443 http://127.0.0.1:${i.port}\` (or --https=443 when the daemon is not on 80), then browse that name.`,
      };
    }
    if (front) {
      return {
        id: "secure-context",
        status: "ok",
        detail: `tailscale serve is fronting port ${i.port} with HTTPS — use ${front}`,
      };
    }
  }
  if (i.tailscaleDns) {
    return {
      id: "secure-context",
      status: "warn",
      detail: "not a secure context (plain HTTP over Tailscale) — Web Push, the install prompt and clipboard no-op on the phone, and the app is lost on any navigation while the tunnel is down",
      fix: `Run: \`tailscale serve --bg --https=443 http://127.0.0.1:${i.port}\` (pick another --https port if 443 already serves something else — check \`tailscale serve status\`), then browse that https name on the phone. Needs MagicDNS + HTTPS certificates enabled in the tailnet admin console.`,
    };
  }
  return {
    id: "secure-context",
    status: "warn",
    detail: "not a secure context (plain HTTP) — Web Push, the install prompt and clipboard no-op on the phone",
    fix: `Enable MagicDNS + HTTPS certificates in the tailnet admin console, then run: \`tailscale serve --bg --https=443 http://127.0.0.1:${i.port}\`.`,
  };
}

/** A raw TCP forward of the serve config to our port: the same sentence boot logs. No row when there is none (or the CLI cannot be read). */
export async function checkRawTcpForwards(i: Pick<DoctorInput, "port">): Promise<Check | null> {
  const [warning] = await rawTcpForwardWarnings(i.port);
  return warning ? { id: "serve-raw-tcp", status: "warn", detail: warning, fix: `Replace it: \`tailscale serve --bg --https=443 http://127.0.0.1:${i.port}\` (check \`tailscale serve status\` for the forward to remove).` } : null;
}

/** What answers `/api/health` on the port: a host (with the code root it reports, when it does), or null. */
async function hostOn(port: number): Promise<{ root: string | null } | null> {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(1500) });
    if (!r.ok) return null;
    const body: unknown = await r.json();
    if (!body || typeof body !== "object") return null;
    const root = (body as { root?: unknown }).root;
    return { root: typeof root === "string" && root ? root : null };
  } catch { return null; }
}

/**
 * The port row's words when a host answers. Another user's daemon on the same machine answers
 * the same way, so "is running" is only claimed when the host reports OUR code root; any other
 * answer (a different root, or none reported) says only that a host answers, never whose it is.
 */
export function portHostDetail(port: number, answer: { root: string | null }, ourRoot: string): string {
  if (answer.root && resolve(answer.root) === resolve(ourRoot)) return `the ${BRAND.displayName} host is running on port ${port}`;
  const where = answer.root ? ` (code root ${answer.root}, not ${ourRoot})` : "";
  return `a ${BRAND.displayName} host answers on port ${port}${where}`;
}

async function checkPort(port: number, tailscaleIp: string | null, root: string): Promise<Check> {
  // The host binds the Tailscale address too: another listener held only there (a second user's
  // host on the same machine) leaves loopback free and still stops this one from starting.
  const free = (await portFree(port)) && (!tailscaleIp || (await portFree(port, tailscaleIp, true)));
  if (free) return { id: "port", status: "ok", detail: `port ${port} is free` };
  // Not a conflict when it is this host: the installer runs doctor just after starting the service.
  const answer = await hostOn(port);
  if (answer) return { id: "port", status: "ok", detail: portHostDetail(port, answer, root) };
  return {
        id: "port",
        status: "warn",
        detail: `port ${port} is already in use`,
        fix: `Something else is listening there — stop it, or set ${envName("PORT")} to a free port.`,
      };
}

/** WSL facts off the real machine; `wslChecks` (doctorwsl.ts) is the pure half. */
async function checkWsl(i: DoctorInput): Promise<Check[]> {
  if (process.platform !== "linux") return [];
  const read = (p: string): string | null => { try { return readFileSync(p, "utf8"); } catch { return null; } };
  const procVersion = read("/proc/version");
  if (!isWsl(procVersion, release())) return [];
  const mode = currentMode();
  return wslChecks({
    procVersion,
    release: release(),
    pid1Comm: read("/proc/1/comm"),
    tailscaleIp: i.tailscaleIp,
    root: i.root,
    claudePath: await which(i.claudeBin),
    // `schtasks /query /tn` exits 0 for a task, 1 for none; anything else is "could not ask".
    keepTask: await findKeepTask(async (bin, name) => {
      try { await execFileP(bin, ["/query", "/tn", name], { timeout: 5000 }); return "yes"; } catch (err: any) { return err?.code === 1 ? "no" : "unknown"; }
    }),
    keepAliveCmd: keepAliveCommand(mode.kind, mode.root),
    // EXECUTE a Windows program: a binfmt entry's name or a PATH hit says nothing about whether one runs.
    interop: await execFileP(INTEROP_PROBE, ["/d", "/c", "exit 0"], { timeout: 5000 }).then(() => interopFromProbe({ ok: true }), interopFromProbe),
  });
}

/**
 * `self-update`: is a newer release published? Tarball installs only (the
 * others update through npm or git, and `update --check` says how). ONE
 * request with a short timeout; a network failure is an `ok` row saying it
 * could not check, never a warning. It only SAYS: nothing here downloads or
 * applies anything.
 */
async function checkSelfUpdate(): Promise<Check | null> {
  const mode = currentMode();
  if (mode.kind !== "tarball") return null;
  try {
    // release.json is believed only once its publisher signature checks out (`update` does the same).
    const policy = currentSigPolicy();
    const unchecked = policy.kind === "skip" ? ` (publisher signature NOT checked: ${envName("INSECURE_SKIP_SIG")}=1)` : "";
    const latest = await latestRelease(releaseSource(null), 4000, policy);
    const cmp = compareVersions(mode.version, latest.version);
    if (cmp === -1) {
      const held = await heldBack(mode, mode.version, latest.version);
      if (held && !held.want) return { id: "self-update", status: "ok", detail: `running ${mode.version}. ${held.why}${unchecked}` };
      return { id: "self-update", status: "warn", detail: `${held?.want?.version ?? latest.version} available (running ${mode.version})${unchecked}`, fix: `run \`${BRAND.slug} update\`` };
    }
    return { id: "self-update", status: "ok", detail: (cmp === null ? `running ${mode.version}; the latest release says ${latest.version}` : `${mode.version} is the latest release`) + unchecked };
  } catch (e) {
    const why = String((e as Error)?.message ?? e).slice(0, 160);
    if (e instanceof SignatureRefused) {
      return { id: "self-update", status: "warn", detail: `running ${mode.version}; the published release.json failed its signature check (${why})`, fix: `\`${BRAND.slug} update\` will refuse it too; nothing needs doing here unless you expected a release` };
    }
    return { id: "self-update", status: "ok", detail: `running ${mode.version}; could not check for a newer release (${why})` };
  }
}

/**
 * The Android toolchain, as three lines: `java`, `android-sdk`, `sdk-licences`. READ-ONLY (`androidenv.ts`).
 *
 * Most desktops here build no Android app, so an absent JDK or SDK is `ok` with a sentence saying
 * what it is for — a warn on every machine would be a line that says "something is wrong" about
 * nothing. The one real `warn`: an SDK that IS there with its licences unaccepted, which is exactly
 * the state in which a build fails at 3 a.m. with a message about a licence. Installing what is
 * missing is the first-app journey's toolchain step, never this report's.
 */
export function androidChecks(r: AndroidEnvReport = probeAndroidEnv()): Check[] {
  const only = "only needed to build Android apps";
  const java: Check = r.jdk
    ? { id: "java", status: "ok", detail: `JDK${r.jdk.major ? ` ${r.jdk.major}` : ""} at ${r.jdk.home} (${r.jdk.source})` }
    : { id: "java", status: "ok", detail: r.jdkTooOld
        ? `JDK ${r.jdkTooOld.major} at ${r.jdkTooOld.home} is too old for current Android builds (17+); ${only}`
        : `no JDK found; ${only}` };
  const sdk: Check = r.sdk
    ? { id: "android-sdk", status: "ok", detail: `${r.sdk.root} (${r.sdk.source}): ${r.sdk.platforms.length} platform${r.sdk.platforms.length === 1 ? "" : "s"}, ${r.sdk.buildTools.length} build-tools` }
    : { id: "android-sdk", status: "ok", detail: `no Android SDK found; ${only}` };
  const lic: Check = !r.sdk
    ? { id: "sdk-licences", status: "ok", detail: "no Android SDK, so nothing to accept" }
    : r.sdk.licensesAccepted
      ? { id: "sdk-licences", status: "ok", detail: "SDK licences accepted" }
      : { id: "sdk-licences", status: "warn", detail: `the SDK at ${r.sdk.root} has licences nobody accepted`,
          fix: "accept them yourself with `sdkmanager --licenses`, or in Android Studio's SDK Manager" };
  return [java, sdk, lic];
}

/**
 * Run every check. `skipPort` when called from a host that already bound it.
 *
 * `skipNetwork` is the boot path's too: the self-update row is a request to the
 * release host, and a restart is not a reason to phone home. Asked for by name
 * (`<slug> doctor`), it runs.
 */
export async function runChecks(i: DoctorInput, skipPort = false, skipNetwork = false): Promise<Check[]> {
  const native = nativeWindowsCheck(process.platform);
  if (native) return [native];
  const mac = process.platform === "darwin" ? await probeMac() : null;
  const [node, ptyc, ptycap, claude, builtins, curl, git, tmux, dictate, tskey, secure, rawTcp, port, wsl, selfUpdate] = await Promise.all([
    checkNode(),
    checkPty(),
    checkPtyCapacity(),
    checkClaude(i.claudeBin, i.usedBackends ?? []),
    Promise.all([builtinDoctorChecks(i.usedBackends ?? []), externalDoctorChecks(hostSecretDir(), i.usedBackends ?? [], hostStateDir(i.root))]).then(([a, b]) => [...a, ...b]),
    checkCurl(),
    checkGit(mac),
    checkTmux(),
    checkDictate(),
    checkTailscaleKey(i),
    checkSecureContext(i),
    checkRawTcpForwards(i),
    skipPort ? Promise.resolve(null) : checkPort(i.port, i.tailscaleIp, i.root),
    checkWsl(i),
    skipNetwork ? Promise.resolve(null) : checkSelfUpdate(),
  ]);
  return [
    node,
    ...[checkNpm(process.env.npm_config_user_agent)].filter((c): c is Check => c !== null),
    ptyc,
    ptycap,
    ...claude,
    ...builtins,
    git,
    ...tmux,
    ...[mac ? macAdminCheck(mac) : null].filter((c): c is Check => c !== null),
    curl,
    dictate,
    checkRoot(i.root, i.rootDefaulted, i.rootPicked),
    checkState(i.root),
    overlaysCheck(),
    ...serviceChecks(),
    checkReachability(i),
    ...[checkLan(i), checkHostNames(i)].filter((c): c is Check => c !== null),
    checkLanTls(i),
    ...[checkLanBrowser(i)].filter((c): c is Check => c !== null),
    ...(tskey ? [tskey] : []),
    secure,
    ...(rawTcp ? [rawTcp] : []),
    ...(port ? [port] : []),
    ...wsl,
    ...androidChecks(),
    ...(selfUpdate ? [selfUpdate] : []),
  ];
}

const MARK: Record<CheckStatus, string> = { ok: "ok  ", warn: "warn", fail: "FAIL" };

/** Print the full report (the `npm run doctor` view). */
export function printReport(checks: Check[]): void {
  console.log(`\n${BRAND.name} doctor\n`);
  for (const c of checks) {
    console.log(`  [${MARK[c.status]}] ${c.id.padEnd(15)} ${c.detail}`);
    if (c.fix) console.log(`         ${" ".repeat(15)} → ${c.fix}`);
  }
  const fails = checks.filter((c) => c.status === "fail").length;
  const warns = checks.filter((c) => c.status === "warn").length;
  console.log(
    `\n  ${checks.length - fails - warns} ok, ${warns} warning${warns === 1 ? "" : "s"}, ${fails} failure${fails === 1 ? "" : "s"}.` +
    (fails ? " Fix the failures above before expecting sessions to work.\n" : "\n"),
  );
}

/**
 * `doctor --json`: the same checks as one JSON document on stdout, for an agent
 * installing this on someone's behalf — it loops over `fail` rows and acts on
 * each `fix` instead of parsing the padded table. Nothing else may reach stdout
 * in that mode (`env.ts` sends console output to stderr), so `| jq` just works.
 */
export function reportJson(checks: Check[]): string {
  const count = (s: CheckStatus) => checks.filter((c) => c.status === s).length;
  return JSON.stringify({ ok: count("fail") === 0, fails: count("fail"), warns: count("warn"), checks });
}

/**
 * Boot-time version: quiet when healthy, one line per problem otherwise. The
 * host keeps running either way — a missing Tailscale IP or no push is a
 * degraded host, not a broken one.
 */
export function printBootSummary(checks: Check[], kind: ModeKind = currentMode().kind): void {
  const bad = checks.filter((c) => c.status !== "ok");
  if (!bad.length) {
    console.log(`${logTag} preflight: all checks passed.`);
    return;
  }
  for (const c of bad) {
    console.warn(`${logTag} ${c.status === "fail" ? "PROBLEM" : "note"}: ${c.detail}${c.fix ? ` → ${c.fix}` : ""}`);
  }
  console.warn(`${logTag} run \`${doctorCommand(kind)}\` for the full preflight report.`);
}

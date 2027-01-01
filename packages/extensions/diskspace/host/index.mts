/**
 * The disk-space extension's host half: the methods the phone's sheet calls (`shared/wire.mts`) over
 * the engine (`engine.mts`). Contributed through the same `HostPluginApi` an external plugin gets.
 *
 * Spends nothing: `du`, `find`, `git check-ignore`, `ollama list|rm` and `docker system df` / `docker image|builder prune`, `simctl list|erase`, each by `execFile`/`spawn`
 * with no shell and a time bound. Nothing runs until the phone asks — no poller.
 */
import { access, readFile, stat } from "node:fs/promises";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { handleAll, makeEnvReader, type HostPluginApi } from "@waterplane/shared";
import { LARGE_LIMIT_S, PUSH_CHANGED, type DiskMethods } from "../shared/wire.mjs";
import type { DiskProfile } from "../shared/wire.mjs";
import type { Roots } from "./candidates.mjs";
import { createEngine, type Engine } from "./engine.mjs";
import { run } from "./run.mjs";

export { createEngine } from "./engine.mjs";
export type { Roots } from "./candidates.mjs";

const { env } = makeEnvReader(process.env, (text) => console.warn(text));

/**
 * Where each system's own ollama lives. Never a mac path on linux: an OrbStack VM mounts the Mac's
 * /Applications, and the wp-peer VM ran the MAC's ollama through it — listing (and offering to
 * delete) the Mac's models from the VM's screen.
 */
export const OLLAMA_PLACES: Record<DiskProfile, readonly string[]> = {
  mac: ["/opt/homebrew/bin/ollama", "/usr/local/bin/ollama", "/Applications/Ollama.app/Contents/Resources/ollama"],
  linux: ["/usr/local/bin/ollama", "/usr/bin/ollama"],
  wsl: ["/usr/local/bin/ollama", "/usr/bin/ollama"],
};

async function findOllama(profile: DiskProfile): Promise<string | null> {
  return firstOf(OLLAMA_PLACES[profile]);
}

async function firstOf(places: readonly string[]): Promise<string | null> {
  for (const p of places) { try { await access(p); return p; } catch { /* next */ } }
  return null;
}

/** Where each system's docker CLI lives (OrbStack, Docker Desktop, Homebrew; the distro's package). */
export const dockerPlaces = (profile: DiskProfile, home: string): readonly string[] => profile === "mac"
  ? ["/usr/local/bin/docker", "/opt/homebrew/bin/docker", join(home, ".orbstack/bin/docker"), "/Applications/Docker.app/Contents/Resources/bin/docker"]
  : ["/usr/bin/docker", "/usr/local/bin/docker"];

/**
 * Which desktop this is, decided once: a Mac, plain Linux, or Linux inside Windows' WSL — the same
 * test the host's own WSL checks use (`WSL_DISTRO_NAME`/`WSL_INTEROP`, else "microsoft" in the
 * kernel release). Any other platform is read as plain Linux.
 */
export async function detectProfile(platform: NodeJS.Platform = process.platform, e: NodeJS.ProcessEnv = process.env): Promise<DiskProfile> {
  if (platform === "darwin") return "mac";
  if (e.WSL_DISTRO_NAME || e.WSL_INTEROP) return "wsl";
  try { if (/microsoft/i.test(await readFile("/proc/sys/kernel/osrelease", "utf8"))) return "wsl"; } catch { /* not WSL */ }
  return "linux";
}

/** `cmd.exe /c echo %USERPROFILE%`'s answer, if it is one (an unset variable echoes itself). */
export function parseUserProfile(out: string): string | null {
  const line = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).at(-1) ?? "";
  return /^[A-Za-z]:\\[^%\r\n]*$/.test(line) ? line : null;
}

type WinHome = { winHome: string | null; why?: string };
let winHomeCache: { p: Promise<WinHome>; at: number } | null = null;
/** A failed lookup (cmd.exe slow, interop briefly off) is asked again after this long; a success is kept for good. */
export const WIN_HOME_RETRY_MS = 5 * 60_000;
/** Test seam: forget the cached lookup. */
export function resetWinHomeCache(): void { winHomeCache = null; }

/** wsl: the Windows user folder as a /mnt path, asked of Windows (time-bounded); a success is cached, a failure for a few minutes. */
export async function resolveWinHome(lookup: () => Promise<WinHome> = lookupWinHome, now: () => number = Date.now): Promise<WinHome> {
  const c = winHomeCache;
  if (c) {
    const v = await c.p;
    if (v.winHome || now() - c.at < WIN_HOME_RETRY_MS) return v;
    if (winHomeCache === c) winHomeCache = null;
  }
  const mine = { p: lookup(), at: now() };
  winHomeCache ??= mine;
  return (winHomeCache).p;
}

async function lookupWinHome(): Promise<{ winHome: string | null; why?: string }> {
  return (async () => {
    // cwd on the Windows drive: cmd.exe started from a Linux folder prints a UNC warning first.
    let cwd: string | undefined = "/mnt/c";
    try { await access(cwd); } catch { cwd = undefined; }
    const echo = await run("cmd.exe", ["/c", "echo", "%USERPROFILE%"], { timeoutMs: 10_000, cwd });
    const win = echo.code === 0 ? parseUserProfile(echo.stdout) : null;
    if (!win) return { winHome: null, why: echo.timedOut ? "cmd.exe did not answer within 10 s" : echo.code !== 0 ? `cmd.exe could not run (${echo.error ?? `exit ${echo.code}`}) — is WSL interop switched off?` : "cmd.exe gave no %USERPROFILE%" };
    const u = await run("wslpath", ["-u", win], { timeoutMs: 5_000 });
    const path = u.code === 0 ? u.stdout.trim() : "";
    if (!path.startsWith("/")) return { winHome: null, why: `wslpath could not translate ${win}` };
    try { if (!(await stat(path)).isDirectory()) throw new Error("not a folder"); } catch { return { winHome: null, why: `${path} is not reachable from WSL` }; }
    return { winHome: path };
  })();
}

/** wsl: the roots fields that follow the Windows-home lookup (a failed lookup is asked again after `WIN_HOME_RETRY_MS`). */
export async function winRoots(): Promise<Pick<Roots, "winHome" | "profileNote">> {
  const wsl = await resolveWinHome();
  return {
    winHome: wsl.winHome ?? null,
    profileNote: !wsl.winHome ? `Only the Linux side of WSL is listed: the Windows home folder could not be found (${wsl.why}).` : null,
  };
}

/** This desktop's roots. `WATERPLANE_ROOT` as the daemon reads it, else ~/dev. */
export async function defaultRoots(): Promise<Roots> {
  const home = homedir();
  const profile = await detectProfile();
  const wsl = profile === "wsl" ? await winRoots() : null;
  return {
    profile,
    winHome: wsl?.winHome ?? null,
    wslDistro: profile === "wsl" ? (process.env.WSL_DISTRO_NAME || null) : null,
    profileNote: wsl?.profileNote ?? null,
    psBin: profile === "wsl" ? "powershell.exe" : null,
    // One call sizes every Windows-side folder of a scan phase; what it has not reached by then is "size unknown".
    psTimeoutMs: 180_000,
    home,
    root: (env("ROOT") || "").trim() || join(home, "dev"),
    // Claude Code keeps session scratch folders under /tmp/claude-<uid> (on a Mac /tmp is /private/tmp).
    tmpRoot: profile === "mac" ? `/private/tmp/claude-${userInfo().uid}` : `/tmp/claude-${userInfo().uid}`,
    androidSdk: (process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT || "").trim() || (profile === "mac" ? join(home, "Library", "Android", "sdk") : join(home, "Android", "Sdk")),
    avdHome: (process.env.ANDROID_AVD_HOME || "").trim() || join((process.env.ANDROID_USER_HOME || "").trim() || join(home, ".android"), "avd"),
    duBin: "/usr/bin/du",
    gitBin: "git",
    findBin: "/usr/bin/find",
    mdfindBin: profile === "mac" ? "/usr/bin/mdfind" : null,
    ollamaBin: await findOllama(profile),
    dockerBin: await firstOf(dockerPlaces(profile, home)),
    xcrunBin: profile === "mac" ? "/usr/bin/xcrun" : null,
    duTimeoutMs: 120_000,
    concurrency: 4,
    walkDepth: 8,
    walkBudget: 60_000,
    tmpMinAgeMs: 24 * 3600_000,
    winTempMinAgeMs: 7 * 24 * 3600_000,
    largeLimitMs: LARGE_LIMIT_S * 1000,
    largeMinSize: "+500M",
    now: () => Date.now(),
  };
}

/** Wire an engine to `api`'s methods and push. Exported so the tests drive the real handlers. */
export function serve(api: Pick<HostPluginApi, "handle" | "push">, engine: Engine): () => void {
  return handleAll<DiskMethods>(api, {
    state: () => engine.state(),
    scan: () => engine.scan(),
    scanLarge: () => engine.scanLarge(),
    scanCode: () => engine.scanCode(),
    remove: (a) => engine.remove((a as { id?: unknown } | null)?.id as string),
    cleanTemp: (a) => { const vol = (a as { vol?: unknown } | null)?.vol; return engine.cleanTemp(typeof vol === "string" ? vol : undefined); },
  });
}

let off: (() => void) | null = null;

export async function activate(api: HostPluginApi): Promise<void> {
  const roots = await defaultRoots();
  const engine = createEngine(roots, () => { api.push(PUSH_CHANGED, { at: Date.now() }); }, roots.profile === "wsl" ? winRoots : undefined);
  off = serve(api, engine);
}

export function deactivate(): void {
  off?.();
  off = null;
}

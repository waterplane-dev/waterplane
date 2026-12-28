/**
 * `<slug> update` — replace this install with a newer release, by explicit
 * command only. Nothing here runs on its own: no timer, no boot hook, no
 * "update on restart". The doctor row only SAYS a release is available.
 *
 * Only a tarball install updates itself, because only there do we own the
 * layout (docs/notes/distribution.md, "Self-update"):
 *
 *   <data>/versions/<v>/          one extracted release per version
 *   <data>/current -> versions/<v>
 *   <data>/runtime/node-v<n>-<os>-<arch>/, <data>/runtime/current -> that
 *
 * An npm global install is told the `npm i -g` line, a checkout `git pull` and
 * `npm run restart`; anything else is "don't know", never a guess.
 *
 * Trust: `release.json` and the tarball's `.sha256` are each checked against the
 * publisher's Ed25519 signature (`<file>.sig`, `releasesig.ts`) BEFORE their
 * content is read — release.json decides which version to fetch, the .sha256
 * which bytes to accept. A missing or wrong signature refuses the update and
 * installs nothing. `<PREFIX>INSECURE_SKIP_SIG=1` skips that, loudly — the same
 * escape hatch, with the same meaning, as the installer's.
 *
 * A desktop that waits before new versions (`updates/wait.ts`, the switch in the updates view) is held to
 * it here too: `update` takes the newest version that has waited, and `--now` the newest there is.
 *
 * Exit codes: 0 done / already current · 1 failed or refused · 2 usage ·
 * 3 this install does not update itself · 10 `--check` found a newer release.
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  closeSync, existsSync, fstatSync, ftruncateSync, linkSync, mkdirSync, openSync, readFileSync, readdirSync, readlinkSync, realpathSync,
  renameSync, rmSync, statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { BRAND, DEFAULT_HOST_PORT, envName, waitDays } from "@waterplane/shared";
import { env, STATE_DIR } from "../env.js";
import { identity } from "./index.js";
import { sigPolicy, sigRefusal, type SigPolicy } from "./releasesig.js";
import { plistEnv, unitEnv } from "./service.js";
import { readJsonGuarded, writeJsonAtomic } from "../jsonstore.js";
import { writeAll } from "../writeall.js";
import { newerSchemaNote, readSnapshot, restoreState, scrubSnapshot, snapshotState } from "./statesnap.js";
import { askGithubNow } from "../updates/github.js";
import { NO_DATE, readWait, versionSteps, waitCut, waitRefusal } from "../updates/wait.js";

// ── pure parts (pinned by packages/host/test/selfupdate.test.mjs) ──────────

export type InstallMode =
  | { kind: "tarball"; dataDir: string; version: string; root: string }
  | { kind: "npm"; root: string }
  | { kind: "checkout"; root: string }
  | { kind: "unknown"; root: string };

/**
 * What kind of install `file` (this module's REAL path, `…/packages/host/dist/cli/<f>.js`)
 * belongs to. `exists` is asked about marker files so the rule is testable without a disk:
 * a tarball root carries `release.json` and sits at `<data>/versions/<v>/`; an npm global
 * root is `…/node_modules/<slug>/`; a checkout root has `.git` (a dir, or a worktree's file).
 */
export function detectMode(file: string, exists: (p: string) => boolean, slug: string = BRAND.slug): InstallMode {
  const root = resolve(dirname(file), "../../../..");
  const parts = root.split(sep);
  const n = parts.length;
  if (n >= 3 && parts[n - 2] === "versions" && parts[n - 1] && !parts[n - 1]!.startsWith(".") && exists(join(root, "release.json"))) {
    return { kind: "tarball", dataDir: parts.slice(0, n - 2).join(sep) || sep, version: parts[n - 1]!, root };
  }
  if (n >= 2 && parts[n - 2] === "node_modules" && parts[n - 1] === slug) return { kind: "npm", root };
  if (exists(join(root, ".git"))) return { kind: "checkout", root };
  return { kind: "unknown", root };
}

interface Semver { core: [number, number, number]; pre: string[] }
function parseSemver(v: string): Semver | null {
  const m = /^v?(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+[0-9A-Za-z.-]+)?$/.exec(v.trim());
  if (!m) return null;
  return { core: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split(".") : [] };
}

/** Semver precedence: -1 / 0 / 1, or null when either side is not a version (never a guess). */
export function compareVersions(a: string, b: string): -1 | 0 | 1 | null {
  const x = parseSemver(a), y = parseSemver(b);
  if (!x || !y) return null;
  for (let i = 0; i < 3; i++) if (x.core[i] !== y.core[i]) return x.core[i]! < y.core[i]! ? -1 : 1;
  // A pre-release sorts BELOW its release; then identifier by identifier.
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : x.pre.length ? -1 : 1;
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined) return -1;
    if (q === undefined) return 1;
    if (p === q) continue;
    const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
    if (pn && qn) return Number(p) < Number(q) ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1;
    return p < q ? -1 : 1;
  }
  return 0;
}

/** `sha256sum` / SHASUMS256.txt text → file name → lowercase hex. `*name` (binary mode) accepted. */
export function parseShaLines(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const line of text.split(/\r?\n/)) {
    const m = /^([0-9a-fA-F]{64}) [ *](.+)$/.exec(line.trim());
    if (m) out.set(m[2]!.trim(), m[1]!.toLowerCase());
  }
  return out;
}

/** nodejs.org's name for a build: `node-v24.21.0-darwin-arm64`, or null where there is none for us. */
export function nodeDistName(version: string, platform: string, arch: string): string | null {
  const v = version.trim().replace(/^v/, "");
  if (!/^\d+\.\d+\.\d+$/.test(v)) return null;
  const os = platform === "darwin" || platform === "linux" ? platform : null;
  const a = arch === "x64" || arch === "arm64" ? arch : arch === "arm" && platform === "linux" ? "armv7l" : null;
  return os && a ? `node-v${v}-${os}-${a}` : null;
}

/** `node-v24.21.0-linux-x64` → `24.21.0`. */
export function nodeVersionOfDir(name: string): string | null {
  return /^node-v(\d+\.\d+\.\d+)-/.exec(name)?.[1] ?? null;
}

/**
 * Which installed versions to delete: keep `current` always, then the newest by
 * semver until `keep` are kept. Names that are not versions (temp dirs) are never
 * returned — they are not ours to judge here.
 */
export function selectPrune(installed: string[], current: string | null, keep = 2): string[] {
  const versions = installed.filter((v) => parseSemver(v));
  const sorted = [...versions].sort((a, b) => -(compareVersions(a, b) ?? 0));
  const kept = new Set<string>();
  if (current && versions.includes(current)) kept.add(current);
  for (const v of sorted) { if (kept.size >= keep) break; kept.add(v); }
  return sorted.filter((v) => !kept.has(v));
}

/** The version `--rollback` goes to: the newest installed one below `current`. */
export function rollbackTarget(installed: string[], current: string): string | null {
  const lower = installed.filter((v) => compareVersions(v, current) === -1).sort((a, b) => -(compareVersions(a, b) ?? 0));
  return lower[0] ?? null;
}

// ── sources ────────────────────────────────────────────────────────────────

export const DEFAULT_RELEASE_URL = `https://github.com/${BRAND.githubOrg}/${BRAND.slug}/releases/latest/download/`;

export interface ReleaseInfo { name: string; version: string; commit?: string; node?: string; protocolVersion?: number }

/** `--from` beats the env knob beats the GitHub default. A local dir or `file:` URL is read from disk. */
export function releaseSource(from: string | null): string {
  return from || env("RELEASE_URL") || DEFAULT_RELEASE_URL;
}

/** The source answered, and holds no such file: a release that was never there, or was taken back. */
class NotThere extends Error {}

async function fetchBytes(base: string, name: string, timeoutMs: number): Promise<Buffer> {
  if (/^https?:\/\//.test(base)) {
    const url = new URL(name, base.endsWith("/") ? base : `${base}/`);
    const res = await fetch(url, { signal: AbortSignal.timeout(timeoutMs), redirect: "follow" });
    if (!res.ok) throw new (res.status === 404 || res.status === 410 ? NotThere : Error)(`${url.href}: HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  }
  const dir = base.startsWith("file:") ? fileURLToPath(base) : base;
  try { return readFileSync(join(dir, name)); } catch (e) {
    throw (e as NodeJS.ErrnoException).code === "ENOENT" ? new NotThere((e as Error).message) : e;
  }
}

/** Where one named version is: its own release beside GitHub's `latest`, else (a mirror, a folder) the same place. */
export const versionSource = (source: string, version: string): string =>
  source.replace(/\/releases\/latest\/download\/?$/, `/releases/download/v${version}/`);

const archiveName = (version: string): string => `${BRAND.slug}-${version}.tar.gz`;

/** A download whose publisher signature is missing or wrong — a refusal, not a network hiccup. */
export class SignatureRefused extends Error {}

/** The signature policy this process runs under: `<PREFIX>INSECURE_SKIP_SIG=1` skips, else the embedded key. */
export const currentSigPolicy = (): SigPolicy => sigPolicy(env("INSECURE_SKIP_SIG"));

/** The loud line said once per run when the publisher check is off. Never silent. */
export const SKIP_SIG_WARNING =
  `WARNING: ${envName("INSECURE_SKIP_SIG")}=1 — NOT checking who published this release. Only do this for a release you built yourself.`;

/**
 * `name`'s bytes from `base`, returned only once `<name>.sig` verifies under
 * `policy` — so nothing reads a release file before its publisher is checked.
 * Throws SignatureRefused when the .sig is missing or wrong.
 */
export async function fetchSigned(base: string, name: string, timeoutMs: number, policy: SigPolicy): Promise<Buffer> {
  if (policy.kind === "skip") return fetchBytes(base, name, timeoutMs);
  const [bytes, sig] = await Promise.all([
    fetchBytes(base, name, timeoutMs),
    fetchBytes(base, `${name}.sig`, Math.min(timeoutMs, 30_000)).then((b) => b.toString("utf8"), () => null),
  ]);
  const why = sigRefusal(name, bytes, sig, policy.key);
  if (why) throw new SignatureRefused(why);
  return bytes;
}

/**
 * The newest release's `release.json`, its signature verified before it is
 * parsed. Throws on network/parse failure, SignatureRefused on a bad signature.
 */
export async function latestRelease(source: string, timeoutMs = 10_000, policy: SigPolicy = currentSigPolicy()): Promise<ReleaseInfo> {
  const raw = JSON.parse((await fetchSigned(source, "release.json", timeoutMs, policy)).toString("utf8")) as Record<string, unknown>;
  if (typeof raw.version !== "string" || !parseSemver(raw.version)) throw new Error("release.json carries no version");
  return {
    name: typeof raw.name === "string" ? raw.name : BRAND.slug,
    version: raw.version,
    commit: typeof raw.commit === "string" ? raw.commit : undefined,
    node: typeof raw.node === "string" ? raw.node.replace(/^v/, "") : undefined,
    protocolVersion: typeof raw.protocolVersion === "number" ? raw.protocolVersion : undefined,
  };
}

/** The archive checksum the publisher signed for `version`, or null when the source has no such release (any more). */
export async function releaseDigest(source: string, version: string, policy: SigPolicy = currentSigPolicy()): Promise<string | null> {
  const file = archiveName(version);
  let text: string;
  try { text = (await fetchSigned(versionSource(source, version), `${file}.sha256`, 30_000, policy)).toString("utf8"); } catch (e) {
    if (e instanceof NotThere) return null;
    throw e;
  }
  const sum = parseShaLines(text).get(file);
  if (!sum) throw new Error(`${file}.sha256 names no checksum for ${file}`);
  return sum;
}

const sha256 = (b: Buffer): string => createHash("sha256").update(b).digest("hex");

// ── the install on disk ────────────────────────────────────────────────────

/** This module's install mode, off its real path. */
export function currentMode(): InstallMode {
  let file = fileURLToPath(import.meta.url);
  try { file = realpathSync(file); } catch { /* keep as given */ }
  return detectMode(file, existsSync);
}

const linkTarget = (link: string): string | null => {
  try { const t = readlinkSync(link); return isAbsolute(t) ? t : resolve(dirname(link), t); } catch { return null; }
};

/** Replace (or create) `link` → `target` atomically: a temp symlink renamed over it. */
function swapLink(link: string, target: string): void {
  const tmp = `${link}.tmp-${process.pid}`;
  rmSync(tmp, { force: true });
  symlinkSync(target, tmp);
  renameSync(tmp, link);
}

export function installedVersions(dataDir: string): string[] {
  try {
    return readdirSync(join(dataDir, "versions"), { withFileTypes: true })
      .filter((d) => d.isDirectory() && !d.name.startsWith(".") && parseSemver(d.name))
      .map((d) => d.name);
  } catch { return []; }
}

/** Which version `<data>/current` points at (may differ from the running one mid-update). */
function currentVersion(dataDir: string): string | null {
  const t = linkTarget(join(dataDir, "current"));
  return t ? t.split(sep).pop() ?? null : null;
}

/** The version of the Node the wrapper runs (`runtime/current/bin/node`), or null. */
function runtimeVersion(dataDir: string): string | null {
  const bin = join(dataDir, "runtime", "current", "bin", "node");
  if (!existsSync(bin)) return null;
  try {
    return execFileSync(bin, ["--version"], { encoding: "utf8", timeout: 10_000, stdio: ["ignore", "pipe", "ignore"] }).trim().replace(/^v/, "") || null;
  } catch { return null; }
}

/** A lock whose pid is not readable yet is being written by another updater; older than this, its writer died. */
const LOCK_FRESH_MS = 60_000;

/** Why the lock at `path` is still somebody's, or null: its holder is gone. Throws ENOENT when there is none. */
function lockHeld(path: string): string | null {
  const text = readFileSync(path, "utf8").trim();
  const pid = /^[1-9]\d*$/.test(text) ? Number(text) : 0;
  if (!pid) return Date.now() - statSync(path).mtimeMs < LOCK_FRESH_MS ? "another update is starting (its lock names no process yet). Try again in a minute." : null;
  try { process.kill(pid, 0); return `another update is running (pid ${pid}).`; } catch { return null; }
}

/**
 * One update at a time per install: `versions/.update.lock` holding a pid, and never holding less. The pid is
 * written whole to a file of this process's own and LINKED into place, so nobody can read a lock before its
 * pid is in it: an empty one read as "pid 0, dead", was removed, and let a second update run. Where a filesystem
 * has no hard links the lock is written in place, and an unreadable one counts as held for a minute instead.
 *
 * The holder keeps the lock FILE open and empties it before it removes it, so a release counts wherever the file
 * is. An updater may have moved it aside at that moment (`takeOver`) and put it back afterwards: a lock that
 * still named this process then would refuse every update for as long as it lives, and the daemon lives long.
 */
export function takeLock(dataDir: string): (() => void) | string {
  const lock = join(dataDir, "versions", ".update.lock");
  const mine = `${lock}.${process.pid}`;
  const pid = String(process.pid);
  const place = (path: string, flags: string): number => {
    const fd = openSync(path, flags);
    try { writeAll(fd, pid); return fd; } catch (e) { closeSync(fd); rmSync(path, { force: true }); throw e; }
  };
  let open: number | null = null;
  const release = (fd: number) => (): void => {
    if (open === null) return;
    open = null;
    const own = fstatSync(fd);
    try { ftruncateSync(fd, 0); } catch { /* removed below */ }
    try { const at = statSync(lock); if (at.ino === own.ino && at.dev === own.dev) rmSync(lock, { force: true }); } catch { /* gone already */ }
    closeSync(fd);
  };
  let got = false;
  try {
    open = place(mine, "w");
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        try { linkSync(mine, lock); } catch (e) {
          if ((e as NodeJS.ErrnoException).code === "EEXIST") throw e;
          const fd = place(lock, "wx");
          closeSync(open);
          open = fd;
        }
        got = true;
        return release(open);
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      }
      const why = takeOver(lock, `${mine}.old`);
      if (why) return why;
    }
    return `could not take ${lock}.`;
  } catch (e) { return `could not take ${lock}: ${String(e)}`; }
  finally {
    if (!got && open !== null) closeSync(open);
    rmSync(mine, { force: true });
  }
}

/**
 * Remove a lock whose holder is gone; → why not. It is moved aside and read AGAIN before it is deleted: two
 * updaters can both find the same dead holder, and the second must not delete the lock the first took meanwhile.
 */
function takeOver(lock: string, aside: string): string | null {
  try {
    const held = lockHeld(lock);
    if (held) return held;
    renameSync(lock, aside);
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "ENOENT") return null; // released meanwhile: try for it again
    throw e;
  }
  const took = lockHeld(aside);
  // A living one after all: put back, never over a lock taken meanwhile. Released meanwhile, it is empty by now.
  if (took) try { linkSync(aside, lock); } catch (e) {
    if ((e as NodeJS.ErrnoException).code !== "EEXIST" && !existsSync(lock)) { renameSync(aside, lock); return took; }
  }
  rmSync(aside, { force: true });
  return took;
}

/** Extract a `.tar.gz` holding ONE top dir into `parent/<final>`, atomically. */
function extractInto(tarball: Buffer, parent: string, final: string, label: string): void {
  const tmp = join(parent, `.tmp-${label}-${process.pid}`);
  rmSync(tmp, { recursive: true, force: true });
  mkdirSync(tmp, { recursive: true });
  try {
    const file = join(tmp, "download.tar.gz");
    writeFileSync(file, tarball);
    execFileSync("tar", ["-xzf", file, "-C", tmp], { stdio: ["ignore", "ignore", "pipe"] });
    rmSync(file);
    const tops = readdirSync(tmp);
    if (tops.length !== 1) throw new Error(`expected one top directory in the ${label} archive, found ${tops.length}`);
    renameSync(join(tmp, tops[0]!), join(parent, final));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Download + verify + install this os/arch's Node `version` under `runtime/`. Returns its dir name. */
async function installNode(dataDir: string, version: string): Promise<string> {
  const name = nodeDistName(version, process.platform, process.arch);
  if (!name) throw new Error(`no Node ${version} build is published for ${process.platform}-${process.arch}`);
  const runtime = join(dataDir, "runtime");
  mkdirSync(runtime, { recursive: true });
  if (existsSync(join(runtime, name, "bin", "node"))) return name;
  const base = `https://nodejs.org/dist/v${version}/`;
  say.log(`  downloading Node ${version} (${name})…`);
  const sums = parseShaLines((await fetchBytes(base, "SHASUMS256.txt", 30_000)).toString("utf8"));
  const want = sums.get(`${name}.tar.gz`);
  if (!want) throw new Error(`SHASUMS256.txt lists no ${name}.tar.gz`);
  const tar = await fetchBytes(base, `${name}.tar.gz`, 10 * 60_000);
  const got = sha256(tar);
  if (got !== want) throw new Error(`Node archive checksum mismatch (expected ${want}, got ${got}) — refusing`);
  extractInto(tar, runtime, name, "node");
  return name;
}

/** Prune runtimes no kept version asks for, never the one `runtime/current` points at. */
function pruneRuntimes(dataDir: string): void {
  const runtime = join(dataDir, "runtime");
  const live = linkTarget(join(runtime, "current"))?.split(sep).pop();
  const wanted = new Set<string>();
  for (const v of installedVersions(dataDir)) {
    const n = readRelease(join(dataDir, "versions", v))?.node;
    if (n) wanted.add(n);
  }
  let names: string[] = [];
  try { names = readdirSync(runtime); } catch { return; }
  for (const d of names) {
    const nv = nodeVersionOfDir(d);
    if (!nv || d === live || wanted.has(nv)) continue;
    rmSync(join(runtime, d), { recursive: true, force: true });
    say.log(`  removed runtime ${d}`);
  }
}

function readRelease(root: string): ReleaseInfo | null {
  try {
    const r = JSON.parse(readFileSync(join(root, "release.json"), "utf8")) as Record<string, unknown>;
    return typeof r.version === "string"
      ? { name: String(r.name ?? ""), version: r.version, node: typeof r.node === "string" ? r.node.replace(/^v/, "") : undefined }
      : null;
  } catch { return null; }
}

// ── the service ────────────────────────────────────────────────────────────

/**
 * The service definition that runs THIS install, if one is registered. A
 * definition is ours only when its text names this data dir, or names a
 * wrapper that does — a launchd job left by a dev checkout under the same
 * label must never be restarted by a tarball update (and a test install in a
 * temp dir never touches the real one).
 */
interface Service { file: string; restart: [string, string[]]; stop: [string, string[]]; start: [string, string[]]; env: Record<string, string> }
function serviceFor(dataDir: string): Service | null {
  const home = homedir();
  const wrapper = join(home, ".local", "bin", BRAND.slug);
  const names = (text: string): boolean => {
    if (text.includes(dataDir)) return true;
    if (!text.includes(wrapper)) return false;
    try { return readFileSync(wrapper, "utf8").includes(dataDir); } catch { return false; }
  };
  let file: string, restart: [string, string[]], stop: [string, string[]], start: [string, string[]];
  if (process.platform === "darwin") {
    file = join(home, "Library", "LaunchAgents", `${BRAND.launchdLabel}.plist`);
    const uid = process.getuid?.() ?? 0;
    restart = ["launchctl", ["kickstart", "-k", `gui/${uid}/${BRAND.launchdLabel}`]];
    // `bootout` rather than a kill: KeepAlive would start a killed job again at once.
    stop = ["launchctl", ["bootout", `gui/${uid}/${BRAND.launchdLabel}`]];
    start = ["launchctl", ["bootstrap", `gui/${uid}`, file]];
  } else if (process.platform === "linux") {
    file = join(process.env.XDG_CONFIG_HOME || join(home, ".config"), "systemd", "user", `${BRAND.slug}.service`);
    restart = ["systemctl", ["--user", "restart", BRAND.slug]];
    stop = ["systemctl", ["--user", "stop", BRAND.slug]];
    start = ["systemctl", ["--user", "start", BRAND.slug]];
  } else return null;
  try {
    const text = readFileSync(file, "utf8");
    if (!names(text)) return null;
    return { file, restart, stop, start, env: process.platform === "darwin" ? plistEnv(text) : unitEnv(text) };
  } catch { return null; }
}

/** The state dir the host of this install runs with: the service's own
 *  `STATE_DIR` when a service runs it (the service env is what the daemon sees),
 *  else what this process resolves (`env.ts`). */
function stateDirFor(dataDir: string): string {
  return serviceFor(dataDir)?.env[envName("STATE_DIR")] || STATE_DIR;
}

/** Where the snapshot taken when LEAVING `version` lives. */
export const snapDirFor = (dataDir: string, version: string): string => join(dataDir, "state-snapshots", version);

const cmdline = (c: [string, string[]]): string => `${c[0]} ${c[1].join(" ")}`;

/**
 * Tell the running host why it is about to be restarted (`restartnote.ts`), so
 * the phone's "desktop restarting" line says it. Best effort, 2 s: no host, an
 * older host without the route, or a refusal all leave the restart unchanged.
 */
async function noteRestart(dataDir: string, reason: string): Promise<void> {
  const port = Number(serviceFor(dataDir)?.env[envName("PORT")] || env("PORT")) || DEFAULT_HOST_PORT;
  try {
    await fetch(`http://127.0.0.1:${port}/api/host/restart-note`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ reason }), signal: AbortSignal.timeout(2000),
    });
  } catch { /* the restart goes ahead either way */ }
}

function restartOrSay(dataDir: string, noRestart: boolean): number {
  const svc = serviceFor(dataDir);
  if (!svc) {
    say.log(`No service runs this install — restart the host yourself (\`${BRAND.slug} start\`, or \`${BRAND.slug} service install\`).`);
    return 0;
  }
  if (noRestart) {
    say.log(`Not restarting (--no-restart). Restart with: ${svc.restart[0]} ${svc.restart[1].join(" ")}`);
    return 0;
  }
  try {
    execFileSync(svc.restart[0], svc.restart[1], { stdio: "inherit", timeout: 60_000 });
    say.log(`Restarted the service (${svc.restart[0]} ${svc.restart[1].join(" ")}).`);
    return 0;
  } catch (e) {
    say.error(`The new version is in place, but the restart failed: ${String((e as Error).message ?? e)}\nRun: ${svc.restart[0]} ${svc.restart[1].join(" ")}`);
    return 1;
  }
}

/** Where the update's lines go: the console for the CLI, a collector when the daemon applies it. */
export interface Say { log: (m: string) => void; error: (m: string) => void }
let say: Say = console;

// ── commands ───────────────────────────────────────────────────────────────

/** The wait of the host this install runs (`updates/wait.ts`), read off its state dir; this process never writes it. */
const waitHere = (mode: InstallMode): ReturnType<typeof readWait> => readWait(mode.kind === "tarball" ? stateDirFor(mode.dataDir) : STATE_DIR);

function notSelfUpdating(mode: InstallMode): number {
  const { days } = waitHere(mode);
  if (days > 0 && mode.kind !== "unknown") say.log(`This desktop waits ${waitDays(days)} before a new version; the commands below do not. The updates view on the phone shows what has waited.`);
  switch (mode.kind) {
    case "npm":
      say.log(`This is an npm global install. Update it with:\n  npm i -g ${BRAND.slug}@latest\nthen restart the host.`);
      break;
    case "checkout":
      say.log(`This is a source checkout (${mode.root}). Update it with:\n  git pull\n  npm run restart`);
      break;
    default:
      say.log(`Cannot tell how this copy was installed (${mode.root}): not under <data>/versions/<v>/, not an npm global, not a git checkout. Not updating.`);
  }
  return 3;
}

/** Say why release.json could not be used: a refused signature is named as one, never as "could not read". */
function sayLatestFailed(source: string, e: unknown, current: string): void {
  const msg = String((e as Error)?.message ?? e);
  if (e instanceof SignatureRefused) say.error(`release.json from ${source}: ${msg}. Nothing was installed; ${current} is untouched.`);
  else say.error(`Could not read the latest release from ${source}: ${msg}`);
}

async function check(mode: InstallMode, source: string, policy: SigPolicy): Promise<number> {
  const current = mode.kind === "tarball" ? mode.version : identity().version;
  let latest: ReleaseInfo;
  try { latest = await latestRelease(source, 10_000, policy); } catch (e) {
    sayLatestFailed(source, e, current);
    return 1;
  }
  const cmp = compareVersions(current, latest.version);
  if (cmp === null) { say.log(`${current} → ${latest.version} (cannot compare these versions)`); return 1; }
  if (cmp >= 0) { say.log(`${current} is current (latest ${latest.version}).`); return 0; }
  if (mode.kind !== "tarball") {
    say.log(`${current} → ${latest.version} available.`);
    notSelfUpdating(mode);
    return 10;
  }
  const held = await heldBack(mode, current, latest.version);
  if (held) say.log(held.why);
  if (held && !held.want) return 0;
  say.log(`${current} → ${held?.want?.version ?? latest.version} available.`);
  say.log(`Run \`${BRAND.slug} update\` to install it.`);
  return 10;
}

/** One exact version to install. `digest` = the checksum signed for it when this desktop first saw it. */
export interface WantedVersion { version: string; digest?: string }

/** What a desktop that waits does about `latest`: why it does not take it, and what it takes instead (null = nothing yet). Null = `latest` may be taken. */
export async function heldBack(mode: InstallMode, current: string, latest: string, date = askGithubNow): Promise<{ why: string; want: WantedVersion | null } | null> {
  const { days, self } = waitHere(mode);
  if (days <= 0) return null;
  const now = await date();
  if (now === null) return { why: `This desktop waits ${waitDays(days)} before it takes a new version. ${NO_DATE}.`, want: null };
  const { offer } = waitCut(self, days, now, versionSteps(current, latest, compareVersions));
  const want = offer && { version: offer.id, ...(offer.digest ? { digest: offer.digest } : {}) };
  // Newest and waited: still by its checksum, so it is the one that waited.
  if (want?.version === latest) return { why: `${latest} has waited its ${waitDays(days)} here.`, want };
  return { why: waitRefusal(latest, days, self.find((s) => s.id === latest)?.at), want };
}

/** `want` = exactly that version, never what is newest when this runs. Exported for the tests, which are no tarball install themselves. */
export async function update(mode: Extract<InstallMode, { kind: "tarball" }>, from: string, noRestart: boolean, policy: SigPolicy, want?: WantedVersion): Promise<number> {
  const { dataDir } = mode;
  const versionsDir = join(dataDir, "versions");
  const current = currentVersion(dataDir) ?? mode.version;
  let latest: Pick<ReleaseInfo, "version" | "node">;
  try { latest = want ?? await latestRelease(from, 10_000, policy); } catch (e) {
    sayLatestFailed(from, e, current);
    return 1;
  }
  const source = want ? versionSource(from, want.version) : from;
  const cmp = compareVersions(current, latest.version);
  if (cmp === null) { say.error(`Cannot compare ${current} with ${latest.version}; not updating.`); return 1; }
  if (cmp >= 0) { say.log(`${current} is current (latest ${latest.version}). Nothing to do.`); return 0; }
  say.log(`Updating ${current} → ${latest.version}`);

  const release = takeLock(dataDir);
  if (typeof release === "string") { say.error(release); return 1; }
  try {
    const target = join(versionsDir, latest.version);
    // A desktop that waits takes the files that waited: what an earlier update unpacked under this number can be others.
    if (!want?.digest && existsSync(target) && readRelease(target)?.version === latest.version) {
      say.log(`  ${latest.version} is already unpacked (kept from an earlier update) — reusing it.`);
    } else {
      rmSync(target, { recursive: true, force: true });
      const file = archiveName(latest.version);
      say.log(`  downloading ${file}…`);
      let tar: Buffer, shaText: Buffer;
      try {
        [tar, shaText] = await Promise.all([
          fetchBytes(source, file, 10 * 60_000),
          fetchSigned(source, `${file}.sha256`, 30_000, policy),
        ]);
      } catch (e) {
        if (want && e instanceof NotThere) say.error(`${want.version} is not published any more, so it was not installed. ${current} is untouched.`);
        else if (e instanceof SignatureRefused) say.error(`${String(e.message)}. Nothing was installed; ${current} is untouched.`);
        else throw e;
        return 1;
      }
      if (policy.kind === "verify") say.log(`  verified the publisher's signature on ${file}.sha256`);
      const signed = parseShaLines(shaText.toString("utf8")).get(file);
      if (!signed) { say.error(`${file}.sha256 names no checksum for ${file} — refusing.`); return 1; }
      if (want?.digest && signed !== want.digest) {
        say.error(`The files of ${want.version} were replaced since this desktop first saw it, so it was not installed. ${current} is untouched. Check for updates: its days start again.`);
        return 1;
      }
      const got = sha256(tar);
      if (got !== signed) { say.error(`Checksum mismatch for ${file} (expected ${signed}, got ${got}) — refusing; nothing changed.`); return 1; }
      say.log("  checksum ok");
      extractInto(tar, versionsDir, latest.version, latest.version);
      const unpacked = readRelease(target);
      if (unpacked?.version !== latest.version || !existsSync(join(target, "bin", `${BRAND.slug}.mjs`))) {
        rmSync(target, { recursive: true, force: true });
        say.error(`The archive does not hold release ${latest.version} — refusing; nothing changed.`);
        return 1;
      }
    }

    // The runtime the wrapper uses must be the one this release was built for.
    const wantNode = readRelease(target)?.node ?? latest.node;
    const haveNode = runtimeVersion(dataDir);
    if (wantNode && wantNode !== haveNode) {
      try {
        const dir = await installNode(dataDir, wantNode);
        swapLink(join(dataDir, "runtime", "current"), dir);
        say.log(`  runtime → Node ${wantNode}${haveNode ? ` (was ${haveNode})` : ""}`);
      } catch (e) {
        say.error(`Could not install Node ${wantNode}: ${String((e as Error).message ?? e)} — not switching versions.`);
        return 1;
      }
    }

    // The state as `current` left it, BEFORE the swap — the newer host may
    // convert its stores on first boot, and a rollback puts these back
    // (`statesnap.ts`). No snapshot, no switch.
    const stateDir = stateDirFor(dataDir);
    try {
      const snap = snapshotState(stateDir, snapDirFor(dataDir, current), { from: current, to: latest.version });
      say.log(`  state snapshot: ${snap.files.length} store${snap.files.length === 1 ? "" : "s"} from ${stateDir} kept for a rollback`);
    } catch (e) {
      say.error(`Could not snapshot the host's state (${stateDir}): ${String((e as Error).message ?? e)} — not switching versions; ${current} is untouched.`);
      return 1;
    }

    swapLink(join(dataDir, "current"), join("versions", latest.version));
    say.log(`  current → ${latest.version} (previous ${current} kept; \`${BRAND.slug} update --rollback\` goes back, with its state)`);
    for (const v of selectPrune(installedVersions(dataDir), latest.version)) {
      rmSync(join(versionsDir, v), { recursive: true, force: true });
      rmSync(snapDirFor(dataDir, v), { recursive: true, force: true });
      say.log(`  removed ${v}`);
    }
    pruneRuntimes(dataDir);
  } finally {
    release();
  }
  if (!noRestart) await noteRestart(dataDir, `updating ${current} → ${latest.version}`);
  return restartOrSay(dataDir, noRestart);
}

/**
 * The state restore a daemon-side rollback owes: set by `rollback` when it swapped `current` while the
 * host (this process) is still running, run by `server/shutdown.ts` AFTER every store has flushed and
 * just before exit, so nothing rewrites the restored files. No detached child: launchd and systemd
 * kill a service's children with it.
 */
let pendingRestore: { stateDir: string; snapDir: string; version: string } | null = null;
export const hasPendingRestore = (): boolean => pendingRestore !== null;

/** Run the owed restore (shutdown path). Returns a sentence, or null when nothing was owed. Never throws. */
export function runPendingRestore(): string | null {
  const p = pendingRestore;
  if (!p) return null;
  pendingRestore = null;
  try {
    // The restore puts back the PRE-update `updates.json`, which would drop the rollback's own receipt
    // (lastResult / lastApply) and the phone would never see "Rolled back ...". Carry just those two over
    // into the restored file: minimal, and the restored catalogue cache stays the older one.
    const file = join(p.stateDir, "updates.json"); // = updates/checker.ts UPDATES_FILE (not imported: a runtime cycle)
    const ok = (v: unknown) => !!v && typeof v === "object";
    const receipt = readJsonGuarded<Record<string, unknown>>(file, {}, ok);
    const r = restoreState(p.stateDir, p.snapDir);
    if (receipt.lastResult || receipt.lastApply) {
      const back = readJsonGuarded<Record<string, unknown>>(file, {}, ok);
      writeJsonAtomic(file, { raw: [], ...back, ...(receipt.lastResult ? { lastResult: receipt.lastResult } : {}), ...(receipt.lastApply ? { lastApply: receipt.lastApply } : {}) });
    }
    return `restored ${r.restored.length} store(s) of ${p.version} from ${p.snapDir}, as they were on ${new Date(r.at).toISOString().slice(0, 10)} (sign-ins, paired phones, keys, acks, the halt and queued work were left as they are now)${r.keptIn ? `; the newer state is kept in ${r.keptIn}` : ""}${newerSchemaNote(r)}`;
  } catch (e) {
    return `could not restore ${p.version}'s state from ${p.snapDir}: ${String((e as Error).message ?? e)}`;
  }
}

/** `restore`: how a rollback with a snapshot gets its state back when no service can be stopped here. */
export type RestoreVia = "cli" | "defer" | "refuse";

export function rollback(mode: Extract<InstallMode, { kind: "tarball" }>, noRestart: boolean, via: RestoreVia = "cli"): number {
  const { dataDir } = mode;
  const current = currentVersion(dataDir) ?? mode.version;
  const to = rollbackTarget(installedVersions(dataDir), current);
  if (!to) { say.error(`No version older than ${current} is installed — nothing to roll back to.`); return 1; }
  const snapDir = snapDirFor(dataDir, to);
  const snap0 = readSnapshot(snapDir);
  if (snap0 && via === "refuse") {
    say.error(`This rollback also puts back the older state, which needs the desktop stopped, so it cannot run from here. Run \`${BRAND.slug} update --rollback\` on the desktop. Nothing was switched.`);
    return 1;
  }
  const release = takeLock(dataDir);
  if (typeof release === "string") { say.error(release); return 1; }
  try {
    // A snapshot taken before the never-restore list grew still carries sign-ins and keys, and the
    // CLI branches below hand it to `--restore-state` of the OLDER version, which has no list:
    // take them out of the snapshot itself before anything is switched.
    let snap = snap0;
    // The Node this process runs on, resolved BEFORE the runtime link below may move to the older one:
    // the hand-off command must run this version's code on the Node it was built for.
    const nodeNow = realNode();
    if (snap0) {
      try { snap = scrubSnapshot(snapDir) ?? snap0; } catch (e) {
        say.error(`Could not remove sign-ins and keys from the state snapshot (${snapDir}): ${String((e as Error).message ?? e)} — nothing was switched.`);
        return 1;
      }
    }
    const wantNode = readRelease(join(dataDir, "versions", to))?.node;
    const name = wantNode ? nodeDistName(wantNode, process.platform, process.arch) : null;
    if (wantNode && wantNode !== runtimeVersion(dataDir)) {
      if (name && existsSync(join(dataDir, "runtime", name, "bin", "node"))) {
        swapLink(join(dataDir, "runtime", "current"), name);
        say.log(`  runtime → Node ${wantNode}`);
      } else {
        say.log(`  ${to} was built for Node ${wantNode}, which is not installed here; keeping the current runtime.`);
      }
    }
    const svc = serviceFor(dataDir);
    if (!snap) {
      swapLink(join(dataDir, "current"), join("versions", to));
      say.log(`Rolled back ${current} → ${to}. No state snapshot was taken when ${to} was left; the state is used as it is.`);
    } else if (via === "defer") {
      swapLink(join(dataDir, "current"), join("versions", to));
      pendingRestore = { stateDir: stateDirFor(dataDir), snapDir, version: to };
      say.log(`Rolled back ${current} → ${to}. Its settings and caches from before the update (${new Date(snap.at).toISOString().slice(0, 10)}) are put back when the host restarts; sign-ins, paired phones, keys, the halt and queued work stay as they are now.`);
    } else if (!svc || noRestart) {
      // A running host flushes its stores on exit, over any restore made now —
      // so without a service to stop, the restore is the person's step.
      const cmd = restoreCommandFor(dataDir, current, nodeNow);
      if (!cmd) { say.error(noRestoreEntry(dataDir, current)); return 1; }
      swapLink(join(dataDir, "current"), join("versions", to));
      say.log(`Rolled back ${current} → ${to}. Its state from before the update is NOT restored yet: ` + handoffSentence(cmd));
    } else {
      try { execFileSync(svc.stop[0], svc.stop[1], { stdio: "inherit", timeout: 60_000 }); } catch (e) {
        const cmd = restoreCommandFor(dataDir, current, nodeNow);
        if (!cmd) { say.error(`Could not stop the service (${String((e as Error).message ?? e)}) — ${noRestoreEntry(dataDir, current)}`); return 1; }
        swapLink(join(dataDir, "current"), join("versions", to));
        say.error(`Rolled back ${current} → ${to}, but could not stop the service (${String((e as Error).message ?? e)}), so its state was NOT restored. ` +
          handoffSentence(cmd) + " Then start the service.");
        return restartOrSay(dataDir, noRestart);
      }
      swapLink(join(dataDir, "current"), join("versions", to));
      sayRestore(stateDirFor(dataDir), snapDir, to);
      try {
        execFileSync(svc.start[0], svc.start[1], { stdio: "inherit", timeout: 60_000 });
        say.log(`Rolled back ${current} → ${to} and started the service (${cmdline(svc.start)}).`);
        return 0;
      } catch (e) {
        say.error(`Rolled back ${current} → ${to}, but the service did not start: ${String((e as Error).message ?? e)}\nRun: ${cmdline(svc.start)}`);
        return 1;
      }
    }
  } finally {
    release();
  }
  return restartOrSay(dataDir, noRestart);
}

/** The Node binary this process runs on, symlinks resolved (`runtime/current` may be about to move). */
function realNode(): string {
  try { return realpathSync(process.execPath); } catch { return process.execPath; }
}

const shq = (p: string): string => `'${p.replace(/'/g, `'\\''`)}'`;

/**
 * The command that restores the snapshot with the code of the version just LEFT (`from`), which still
 * sits under `versions/` and has the never-restore list. The rolled-back version's own `--restore-state`
 * has none: it moves every store aside that the snapshot lacks, so it would lift the halt and sign every
 * revoked phone out of nothing. Null when that version's entry is not there.
 */
function restoreCommandFor(dataDir: string, from: string, node: string): string | null {
  const entry = join(dataDir, "versions", from, "bin", `${BRAND.slug}.mjs`);
  return existsSync(entry) ? `${shq(node)} ${shq(entry)} update --restore-state` : null;
}

const noRestoreEntry = (dataDir: string, from: string): string =>
  `${join(dataDir, "versions", from, "bin", `${BRAND.slug}.mjs`)} is missing, and without it the state cannot be put back safely — nothing was switched.`;

/** The step left to the person when the host cannot be stopped from here. */
const handoffSentence = (cmd: string): string =>
  `stop the host, then run exactly this, with the version you left (not plain \`${BRAND.slug} update --restore-state\`, which the older version runs ` +
  `and which moves sign-ins, paired phones, keys, acks, the halt and queued work aside): ${cmd}`;

/** Restore `snapDir` into `stateDir` and say what happened. Never throws. */
function sayRestore(stateDir: string, snapDir: string, version: string): boolean {
  try {
    const r = restoreState(stateDir, snapDir);
    say.log(`  restored ${r.restored.length} store${r.restored.length === 1 ? "" : "s"} as they were on ${new Date(r.at).toISOString().slice(0, 10)}, before the update, to ${stateDir}; ` +
      `sign-ins, paired phones, keys, acks, the halt and queued work were left as they are now` +
      (r.keptIn ? `; the newer state is kept in ${r.keptIn}` : "") + newerSchemaNote(r));
    return true;
  } catch (e) {
    say.error(`  could not restore ${version}'s state from ${snapDir}: ${String((e as Error).message ?? e)}. The state is used as it is.`);
    return false;
  }
}

/** `--restore-state`: put back the snapshot taken when the version `current` points at was left. The host must be stopped. */
function restoreCurrent(mode: Extract<InstallMode, { kind: "tarball" }>): number {
  const { dataDir } = mode;
  const version = currentVersion(dataDir) ?? mode.version;
  const snapDir = snapDirFor(dataDir, version);
  if (!readSnapshot(snapDir)) { say.error(`No state snapshot for ${version} (${snapDir}) — nothing to restore.`); return 1; }
  const release = takeLock(dataDir);
  if (typeof release === "string") { say.error(release); return 1; }
  try {
    try { scrubSnapshot(snapDir); } catch { /* restoreState skips never-restored names itself */ }
    return sayRestore(stateDirFor(dataDir), snapDir, version) ? 0 : 1;
  } finally {
    release();
  }
}

const USAGE = `usage: ${BRAND.slug} update [--check | --rollback | --restore-state] [--now] [--from <dir-or-url>] [--no-restart]

  (no flag)     download, verify (checksum + publisher signature) and switch to the latest release
  --now         on a desktop that waits before new versions: take the latest release today
  --check       print current → latest; exit 0 when current, 10 when an update is available
  --rollback    switch back to the previous installed version, and the state it had before the update
  --restore-state
                with the host stopped, put back the state snapshot of the version now current
  --from        read the release from this directory or URL (default ${envName("RELEASE_URL")}, else GitHub)
  --no-restart  switch versions but leave the running service alone
`;

export async function run(args: string[]): Promise<number> {
  let from: string | null = null, wantCheck = false, wantRollback = false, wantRestore = false, noRestart = false, now = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i]!;
    if (a === "--check") wantCheck = true;
    else if (a === "--rollback") wantRollback = true;
    else if (a === "--restore-state") wantRestore = true;
    else if (a === "--no-restart") noRestart = true;
    else if (a === "--now") now = true;
    else if (a === "--from" && args[i + 1]) from = args[++i]!;
    else if (a.startsWith("--from=")) from = a.slice("--from=".length);
    else if (a === "--help" || a === "-h") { say.log(USAGE); return 0; }
    else { say.error(`${BRAND.slug} update: unknown argument "${a}"\n\n${USAGE}`); return 2; }
  }
  if (Number(wantCheck) + Number(wantRollback) + Number(wantRestore) > 1) { say.error(USAGE); return 2; }
  if (from && !/^(https?|file):/.test(from)) from = resolve(from);
  const source = releaseSource(from);
  const mode = currentMode();
  const needsRelease = wantCheck || (mode.kind === "tarball" && !wantRollback && !wantRestore);
  let policy: SigPolicy;
  try { policy = currentSigPolicy(); } catch (e) {
    say.error(`The embedded release key is unreadable (${String((e as Error).message ?? e)}) — refusing; nothing changed.`);
    return 1;
  }
  if (needsRelease && policy.kind === "skip") say.error(SKIP_SIG_WARNING);
  if (wantCheck) return check(mode, source, policy);
  if (mode.kind !== "tarball") return notSelfUpdating(mode);
  if (wantRestore) return restoreCurrent(mode);
  return wantRollback ? rollback(mode, noRestart) : now ? update(mode, source, noRestart, policy) : updateWaited(mode, source, noRestart, policy);
}

/** `update` by hand on a desktop that may wait: the newest version that has, or why there is none and how to take it anyway. */
export async function updateWaited(mode: Extract<InstallMode, { kind: "tarball" }>, source: string, noRestart: boolean, policy: SigPolicy, date = askGithubNow): Promise<number> {
  if (waitHere(mode).days <= 0) return update(mode, source, noRestart, policy);
  const current = currentVersion(mode.dataDir) ?? mode.version;
  let latest: ReleaseInfo;
  try { latest = await latestRelease(source, 10_000, policy); } catch (e) { sayLatestFailed(source, e, current); return 1; }
  if (compareVersions(current, latest.version) !== -1) return update(mode, source, noRestart, policy, { version: latest.version });
  const held = (await heldBack(mode, current, latest.version, date))!;
  if (held.want) { say.log(held.why); return update(mode, source, noRestart, policy, held.want); }
  say.error(`${held.why} \`${BRAND.slug} update --now\` takes it today.`);
  return 1;
}

/**
 * `update` / `rollback` run INSIDE the daemon (the phone's updates view): the same code as the CLI,
 * its lines handed to `lines`, `noRestart` always on (the caller restarts under the supervisor
 * pattern). Only a tarball install; anything else is refused in words, nothing touched.
 */
export async function applyInProcess(
  what: "update" | "rollback", lines: Say, source = releaseSource(null),
  opts: { deferRestore?: boolean; want?: WantedVersion } = {},
): Promise<{ code: number; version: string | null; warning?: string }> {
  const mode = currentMode();
  if (mode.kind !== "tarball") { lines.error("This install cannot update itself: only the release tarball install can."); return { code: 1, version: null }; }
  let policy: SigPolicy;
  try { policy = currentSigPolicy(); } catch (e) {
    lines.error(`The embedded release key is unreadable (${String((e as Error).message ?? e)}) — refusing; nothing changed.`);
    return { code: 1, version: null };
  }
  const prev = say;
  say = lines;
  const warning = what === "update" && policy.kind === "skip" ? SKIP_SIG_WARNING : undefined;
  if (warning) lines.error(warning);
  try {
    // A rollback with a snapshot needs its state restored AFTER the host's last write: only the shutdown
    // path of a supervised restart can do that (`deferRestore`); otherwise it is refused in words.
    const code = what === "rollback" ? rollback(mode, true, opts.deferRestore ? "defer" : "refuse") : await update(mode, source, true, policy, opts.want);
    return { code, version: currentVersion(mode.dataDir), ...(warning ? { warning } : {}) };
  } finally { say = prev; }
}

/**
 * The update button for the two installs the signed updater (`cli/selfupdate.ts`) does not drive:
 * an npm global install and a git checkout. Run only from `apply.ts`, on a confirmed tap.
 *
 * - npm: `npm i -g --prefix <the prefix this install lives under> <slug>@<the version shown>`. The
 *   version is pinned to what the phone confirmed, never `@latest` at run time.
 * - checkout: refuse in words unless it is on a branch with an upstream, has no tracked changes and no
 *   commits of its own; then `git fetch`, `git merge --ff-only @{u}`, `npm ci`, `npm run build`. A
 *   failure after the merge leaves the old code running (nothing restarts) and says how to go back.
 *   With `to` (a desktop that waits, `wait.ts`) it goes to exactly that commit, or refuses: one that is
 *   not on the branch any more, or that a newer commit there reverts, is never taken.
 *   A checkout on the Windows drive run from WSL (`windowsBuilt`) installs and builds through
 *   `cmd.exe`: its node_modules are Windows', and an `npm ci` from in here swaps in Linux binaries
 *   that the next `npm run restart` (built on Windows) cannot use.
 *
 * Every command is `execFile` (no shell) with a timeout; the words returned are what the phone shows.
 * Restarting is the caller's (`apply.ts`, under the supervisor rule).
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { BRAND } from "@waterplane/shared";
import { RUNNING_IN_WSL } from "../branddirs.js";
import { onWindowsDrive } from "../doctorwsl.js";
import { realGit } from "./gitops.js";
import type { Git } from "./gitops.js";

/** `cmd args` in `cwd`; resolves stdout, rejects with the command's last words. Injected in tests. */
export type Run = (cmd: string, args: string[], cwd: string | undefined, timeoutMs: number) => Promise<string>;

export const realRun: Run = (cmd, args, cwd, timeoutMs) => new Promise((resolve, reject) => {
  execFile(cmd, args, { cwd, timeout: timeoutMs, maxBuffer: 16 << 20, env: { ...process.env, CI: "1", npm_config_yes: "true" } }, (err, stdout, stderr) => {
    if (!err) return resolve(stdout);
    const said = String(stderr || stdout || "").trim().split("\n").filter(Boolean).slice(-3).join(" ");
    reject(new Error((err as NodeJS.ErrnoException & { killed?: boolean }).killed ? `${basename(cmd)} took longer than ${Math.round(timeoutMs / 60_000)} min and was stopped` : said || err.message));
  });
});

/** The npm beside the node running this host (launchd's PATH may not have one), else `npm` on PATH. */
export function npmBin(): string {
  const beside = join(dirname(process.execPath), "npm");
  return existsSync(beside) ? beside : "npm";
}

/** The `--prefix` an npm global install at `root` (`…/node_modules/<slug>`) lives under. */
export function npmPrefix(root: string): string {
  const nm = dirname(root); // …/node_modules
  const up = dirname(nm);
  return basename(up) === "lib" ? dirname(up) : up; // unix `<prefix>/lib/node_modules`, windows `<prefix>/node_modules`
}

/**
 * WSL running a checkout on the Windows drive (`/mnt/<drive>/…`): that checkout is built on Windows
 * (`scripts/windows/host.mjs`, which `npm run restart` hands over to), so its packages are installed there.
 */
export const windowsBuilt = (root: string, inWsl: boolean = RUNNING_IN_WSL): boolean => inWsl && onWindowsDrive(root);

/** The line that updates a checkout by hand, from a shell where the host runs: to the branch's head, or to `to`. */
export function checkoutCommand(onWindows: boolean, to?: string): string {
  const move = to ? `git fetch && git merge --ff-only ${to}` : "git pull --ff-only";
  return onWindows ? `${move} && cmd.exe /d /c "npm ci && npm run restart"` : `${move} && npm ci && npm run restart`;
}

/** The same for an npm install. */
export const npmCommand = (version: string): string => `npm i -g ${BRAND.slug}@${version}`;

const INSTALL_MS = 10 * 60_000;
const BUILD_MS = 15 * 60_000;
export const VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const COMMIT = /^[0-9a-f]{40,64}$/;
const short = (commit: string): string => commit.slice(0, 9);
const msg = (e: unknown): string => {
  let t = e instanceof Error ? e.message : String(e);
  while (t.endsWith(".")) t = t.slice(0, -1);
  return t;
};

export interface OtherResult { ok: boolean; message: string; changed: boolean }

/** npm's integrity string for `version`, or null when npm has no such version. npm never takes one version twice. */
export async function npmDigest(version: string, run: Run = realRun): Promise<string | null> {
  try { return (await run(npmBin(), ["view", `${BRAND.slug}@${version}`, "dist.integrity"], undefined, 60_000)).trim() || null; } catch (e) {
    if (/\bE?404\b/.test(msg(e))) return null;
    throw new Error(`npm could not say anything about ${version}: ${msg(e)}`);
  }
}

/** `digest` = what npm held under that version when it was first seen here (`wait.ts`): anything else is refused. */
export async function npmUpdate(root: string, version: string, run: Run = realRun, digest?: string): Promise<OtherResult> {
  if (!VERSION.test(version)) return { ok: false, changed: false, message: `"${version}" is not a version npm can be asked for. Check for updates again.` };
  if (digest !== undefined) {
    let now: string | null;
    try { now = await npmDigest(version, run); } catch (e) { return { ok: false, changed: false, message: `${msg(e)}. Nothing was changed.` }; }
    if (now !== digest) return { ok: false, changed: false, message: `${now === null ? `npm does not have ${version} any more` : `npm has other files under ${version} than when this desktop first saw it`}, so it was not installed. Check for updates and look again.` };
  }
  try {
    await run(npmBin(), ["install", "--global", "--prefix", npmPrefix(root), `${BRAND.slug}@${version}`], undefined, INSTALL_MS);
  } catch (e) {
    return { ok: false, changed: false, message: `npm could not install ${BRAND.slug} ${version}: ${msg(e)}. The desktop keeps running the version it has.` };
  }
  return { ok: true, changed: true, message: `installed ${version} with npm` };
}

/** A checkout's commits behind its upstream and where that stands, after a fetch. Throws git's words (no upstream, offline). */
export async function checkoutBehind(root: string, git: Git = realGit): Promise<{ behind: number; upstream: string; commit: string }> {
  const upstream = (await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], root)).trim();
  await git(["fetch", "--quiet"], root);
  const behind = Number((await git(["rev-list", "--count", "HEAD..@{u}"], root)).trim());
  const commit = (await git(["rev-parse", "@{u}"], root)).trim();
  return { behind: Number.isFinite(behind) ? behind : 0, upstream, commit };
}

const upTo = async (git: Git, root: string, to: string): Promise<Set<string>> => new Set((await git(["rev-list", `HEAD..${to}`], root)).split("\n").filter(Boolean));

/** `git revert`'s own words, between HEAD and the upstream: [the commit taken back (it may be shortened), the one that says so]. */
async function reverts(git: Git, root: string): Promise<[string, string][]> {
  const log = await git(["log", "--format=%x01%H%n%B", "--grep=This reverts commit", "HEAD..@{u}"], root);
  return log.split("\u0001").flatMap((c) => [...c.matchAll(/This reverts commit ([0-9a-f]{7,64})/g)].map((m): [string, string] => [m[1]!, c.slice(0, c.indexOf("\n"))]));
}

/** Does this bring something that a NEWER commit takes back? That is what somebody pulled while it waited. */
const takenBack = (brings: ReadonlySet<string>, back: readonly [string, string][]): boolean =>
  back.some(([bad, by]) => !brings.has(by) && [...brings].some((c) => c.startsWith(bad)));

/**
 * How many commits each of `ids` is ahead of HEAD: only those a desktop that waits may still go to, so on
 * the branch, not here yet, and not taken back by a newer one. No network.
 */
export async function checkoutAhead(root: string, ids: readonly string[], git: Git = realGit): Promise<Map<string, number>> {
  const all = await upTo(git, root, "@{u}"), back = await reverts(git, root);
  const out = new Map<string, number>();
  for (const id of ids) {
    if (!all.has(id)) continue;
    const brings = await upTo(git, root, id);
    if (!takenBack(brings, back)) out.set(id, brings.size);
  }
  return out;
}

export async function checkoutUpdate(root: string, git: Git = realGit, run: Run = realRun, onWindows: boolean = windowsBuilt(root), to?: string): Promise<OtherResult> {
  // cmd.exe started from WSL takes the cwd across as its `C:\…` path, as scripts/restart.sh relies on.
  const npm = (args: string[], ms: number): Promise<string> => onWindows ? run("cmd.exe", ["/d", "/c", `npm ${args.join(" ")}`], root, ms) : run(npmBin(), args, root, ms);
  const no = (message: string): OtherResult => ({ ok: false, changed: false, message: `${message} Nothing was changed.` });
  if (to !== undefined && !COMMIT.test(to)) return no("That is not a commit this checkout can go to. Check for updates and look again.");
  let branch: string, upstream: string;
  try { branch = (await git(["symbolic-ref", "--short", "-q", "HEAD"], root)).trim(); } catch { branch = ""; }
  if (!branch) return no("The checkout is not on a branch (a detached HEAD), so there is nothing to bring up to date.");
  try { upstream = (await git(["rev-parse", "--abbrev-ref", "--symbolic-full-name", "@{u}"], root)).trim(); } catch {
    return no(`${branch} follows no remote branch, so there is nothing to pull from.`);
  }
  const dirty = (await git(["status", "--porcelain", "--untracked-files=no"], root)).split("\n").filter(Boolean).map((l) => l.slice(3));
  if (dirty.length) {
    return no(`The checkout has uncommitted changes (${dirty.slice(0, 3).join(", ")}${dirty.length > 3 ? `, and ${dirty.length - 3} more` : ""}). Commit them or put them aside on the desktop first.`);
  }
  try { await git(["fetch", "--quiet"], root); } catch (e) { return no(`git could not fetch ${upstream}: ${msg(e)}.`); }
  const [ahead, all] = (await git(["rev-list", "--left-right", "--count", `HEAD...@{u}`], root)).trim().split(/\s+/).map(Number);
  let behind = all;
  if (ahead !== undefined && ahead > 0) return no(`${branch} has ${ahead} commit${ahead === 1 ? "" : "s"} not on ${upstream}, so it cannot simply move forward. Push or merge them on the desktop first.`);
  if (!behind) return { ok: true, changed: false, message: `already at the newest commit on ${upstream}` };
  if (to !== undefined) {
    if (!(await upTo(git, root, "@{u}")).has(to)) {
      return git(["merge-base", "--is-ancestor", to, "HEAD"], root).then(
        () => ({ ok: true, changed: false, message: `already at ${short(to)} or past it` }),
        () => no(`${short(to)} is not on ${upstream} any more. Check for updates and look again.`));
    }
    const brings = await upTo(git, root, to);
    if (takenBack(brings, await reverts(git, root))) return no(`A newer commit on ${upstream} takes back something that ${short(to)} brings. Check for updates and look again.`);
    behind = brings.size;
  }
  const from = (await git(["rev-parse", "--short", "HEAD"], root)).trim();
  try { await git(["merge", "--ff-only", to ?? "@{u}"], root); } catch (e) { return no(`git could not move ${branch} forward: ${msg(e)}.`); }
  const at = (await git(["rev-parse", "--short", "HEAD"], root)).trim();
  const back = ` The desktop keeps running the old code and was not restarted; the checkout is now at ${at} (it was ${from}).`;
  try { await npm(["ci"], INSTALL_MS); } catch (e) { return { ok: false, changed: true, message: `Pulled ${behind} commit${behind === 1 ? "" : "s"}, but npm ci failed: ${msg(e)}.${back}` }; }
  try { await npm(["run", "build"], BUILD_MS); } catch (e) { return { ok: false, changed: true, message: `Pulled ${behind} commit${behind === 1 ? "" : "s"}, but the build failed: ${msg(e)}.${back}` }; }
  return { ok: true, changed: true, message: `pulled ${behind} commit${behind === 1 ? "" : "s"} from ${upstream} (${from} → ${at}) and rebuilt` };
}

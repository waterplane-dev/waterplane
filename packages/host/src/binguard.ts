/**
 * Is a backend's binary there to spawn — and if not, WHY, in a sentence.
 *
 * A package-manager upgrade (`npm i -g @anthropic-ai/claude-code`, `brew upgrade`) unlinks the
 * command for the minutes it takes to unpack the new one. A session started or reopened in that
 * window used to spawn nothing and show tmux's bare `[exited]`. This answers before the spawn:
 * "being updated, start it again when that finishes" when an install of it is running, "not on
 * this desktop" when nothing is.
 *
 * The parse is pure (`installerIn`); the `ps` read is synchronous because `prepare` is, and it
 * runs only on a miss — a binary that resolves costs one PATH scan and no child process.
 */
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { existsSync } from "node:fs";
import path from "node:path";
import { pathHas } from "./claudebin.js";
import { claudeBin } from "./backends/claude.js";
import type { BackendDescriptor } from "./backends/types.js";

export interface InstallerProc { pid: number; cmd: string }

/** Package-manager verbs that replace an installed command. */
const PM_RE = /(?:^|[\s/'"`;&|(])(?:npm|pnpm|yarn|bun|brew|volta)(?:\.\w+)?\s+(?:-g\s+)?(?:install|i|add|update|upgrade|up|reinstall|global\s+add)\b/g;

/**
 * Does an install command name `name` as a PACKAGE it installs — an argument after the verb, up to
 * the next shell separator, such as `@anthropic-ai/claude-code@latest`, `claude-code`, `opencode-ai`.
 * Never a bare substring of the line: every Claude Code Bash call runs as
 * `zsh -c source ~/.claude/shell-snapshots/… && eval '…'`, so `.claude` sits on the line of any
 * `npm i` an agent runs in any repo (2026-11-13: the update button refused on such a line).
 */
function namesPackage(low: string, name: string): boolean {
  const esc = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const pkg = new RegExp(`^(?:@[\\w.-]+/)?${esc}(?:-[\\w.-]+)?(?:@\\S*)?$`);
  for (const m of low.matchAll(PM_RE)) {
    const args = low.slice(m.index + m[0].length).split(/[;&|()\n'"`<>]|\\012/)[0] ?? "";
    if (args.split(/\s+/).some((t) => pkg.test(t))) return true;
  }
  return false;
}

/**
 * The first process in a `ps -axo pid=,command=` dump that is installing `bin`: a package manager
 * whose command line names the binary (`@anthropic-ai/claude-code` names `claude`,
 * `opencode-ai` names `opencode`), or the CLI's own `update`/`install`. Null when none is.
 */
export function installerIn(psText: string, bin: string, selfPid = -1): InstallerProc | null {
  const name = path.basename(bin).replace(/\.(exe|cmd)$/i, "").toLowerCase();
  if (!name) return null;
  for (const raw of psText.split("\n")) {
    const m = /^\s*(\d+)\s+(.+)$/.exec(raw);
    if (!m) continue;
    const pid = Number(m[1]); const cmd = (m[2] ?? "").trim();
    if (pid === selfPid) continue;
    const low = cmd.toLowerCase();
    const viaPm = namesPackage(low, name);
    const self = new RegExp(`(?:^|/)${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?:\\.exe)?\\s+(?:update|install)\\b`).test(low);
    if (viaPm || self) return { pid, cmd };
  }
  return null;
}

/** An install of `bin` running on this machine right now, or null (also when `ps` cannot be read). */
export async function installerRunning(bin: string): Promise<InstallerProc | null> {
  if (process.platform === "win32") return null;
  try {
    const { stdout } = await promisify(execFile)("ps", ["-axo", "pid=,command="], { encoding: "utf8", timeout: 3000, maxBuffer: 8 * 1024 * 1024 });
    return installerIn(stdout, bin, process.pid);
  } catch { return null; }
}

// The backend LIST (`backendInfos`, read per setup check and per broadcast) must not block the loop
// that pumps every PTY on `ps` (~50 ms) once per missing binary (`tools/hostsyncpins.test.mjs`).
// It answers from the last async reading instead: one no older than `PS_FRESH_MS`, else none — and
// none starts one, so the list after it can say "being installed".
const PS_FRESH_MS = 10_000;
let psSeen: { at: number; text: string | null } | null = null;
let psReading: Promise<void> | null = null;

function refreshPs(): void {
  if (psReading || process.platform === "win32") return;
  psReading = promisify(execFile)("ps", ["-axo", "pid=,command="], { encoding: "utf8", timeout: 3000, maxBuffer: 8 * 1024 * 1024 })
    .then(({ stdout }) => { psSeen = { at: Date.now(), text: stdout }; }, () => { psSeen = { at: Date.now(), text: null }; })
    .finally(() => { psReading = null; });
}

/** `installerRunning` without waiting: the last reading's answer, or null when there is no fresh one
 *  (also when `ps` could not be read) — never a blocking `ps`. */
export function installerSeen(bin: string): InstallerProc | null {
  if (process.platform === "win32") return null;
  const seen = psSeen && Date.now() - psSeen.at < PS_FRESH_MS ? psSeen : null;
  if (!seen) { refreshPs(); return null; }
  return seen.text === null ? null : installerIn(seen.text, bin, process.pid);
}

/** Does `bin` resolve: a path that exists, or a bare name on this process's PATH. */
export function binResolves(bin: string): boolean {
  if (!bin) return false;
  return bin.includes("/") || bin.includes("\\") ? existsSync(bin) : pathHas(bin, process.platform);
}

const short = (cmd: string): string => (cmd.length > 120 ? `${cmd.slice(0, 117)}…` : cmd);

/** The clause for an install in progress — shared by the session refusal and the update button. */
export function installingWords(label: string, p: InstallerProc): string {
  return `${label} is being installed or updated on this desktop right now (“${short(p.cmd)}”, pid ${p.pid}) — its command is missing until that finishes`;
}

/**
 * The refusal a session start gets when `label`'s binary is not there, or null when it is.
 * `ownWords`: the backend says its own "not installed" in `prepare` (claude's names the install
 * command and the places it looked), so only the installing case is said here.
 */
export function binMissingRefusal(
  label: string, bin: string,
  facts: { resolves: (b: string) => boolean; installer: (b: string) => InstallerProc | null } = { resolves: binResolves, installer: installerSeen },
  ownWords = false,
): string | null {
  if (facts.resolves(bin)) return null;
  const inst = facts.installer(bin);
  if (inst) return `${installingWords(label, inst)}. Start the session again once it is done.`;
  if (ownWords) return null;
  const cli = cliName(label);
  return `The ${cli} is not installed on this desktop — its \`${bin}\` command is not on the PATH the host runs with. Install the ${cli} (or fix that PATH), then start the session again.`;
}

/**
 * The program a backend runs, named as a CLI: "GitHub Copilot" alone reads as the editor
 * extension a person may well have, which is not what is missing. A label that already says
 * CLI ("Gemini CLI") is kept as it is.
 */
export function cliName(label: string): string {
  const l = label.trim();
  return /\bCLI$/i.test(l) ? l : `${l} CLI`;
}

/**
 * Why `backend` cannot start on this desktop because of its binary — the same sentence a
 * session start would be refused with — or null when it is there. For the backend list, so
 * the phone says it before a launch instead of after one. Never throws (a plugin's `bin()` may).
 */
export function backendBinUnavailable(backend: Pick<BackendDescriptor, "label" | "bin">, claudeMissing: () => string | null): string | null {
  try {
    const bin = backend.bin();
    if (bin === claudeBin()) return binMissingRefusal(backend.label, bin, undefined, true) ?? claudeMissing();
    return binMissingRefusal(backend.label, bin);
  } catch { return null; }
}

/**
 * `binMissingRefusal` for a backend about to be launched; claude speaks its own "not installed" in `prepare`.
 * A binary that resolves answers null SYNCHRONOUSLY (a core backend spawns before any await); only a miss
 * waits, for a fresh `ps`, so a start during an upgrade still says "being installed" the first time.
 */
export function backendBinRefusal(backend: Pick<BackendDescriptor, "label" | "bin">): string | null | Promise<string | null> {
  const bin = backend.bin();
  if (binResolves(bin)) return null;
  return installerRunning(bin).then((inst) =>
    binMissingRefusal(backend.label, bin, { resolves: () => false, installer: () => inst }, bin === claudeBin()));
}

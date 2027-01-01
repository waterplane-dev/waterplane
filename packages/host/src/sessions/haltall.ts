/**
 * The emergency halt's kill, a slice of `sessions/` (`halt.ts` holds the latch).
 * Its own file because it is a blocking teardown of MANY sessions, and
 * `drive.ts` is held to no new blocking spawn (`tools/hostshape.test.mjs`).
 * Reached from the facade only; `drive.kill` is handed in (a slice imports no slice).
 */
import { execFile, execFileSync } from "node:child_process";
import type { HaltPreview, HaltPreviewSession, SessionInfo } from "@waterplane/shared";
import { haltRefusal, killTrees, treeOf } from "../halt.js";
import { changedFilesWithin } from "../git.js";
import { readPsTableAsync, type PsRow } from "../shells.js";
import { shellOpenRefusal, type BackendDescriptor } from "../backends/index.js";
import type { SessionCore } from "./core.js";
import { TMUX_SERVER, tmuxName } from "./knobs.js";

/**
 * Every pane on OUR tmux server whose session name is ours, as session id →
 * the pane's pid (the binary tmux exec'd, so the agent itself). Empty when the
 * server is not running or tmux fails — the halt then has the map to go on.
 * `-u`: a client with no UTF-8 locale (the launchd service has none) prints the
 * `\t` below as `_`, every line then failed the split, and nothing was forced.
 */
export function ourPanePids(): Map<string, number> {
  const out = new Map<string, number>();
  let text = "";
  try {
    text = execFileSync("tmux", ["-u", "-L", TMUX_SERVER, "list-panes", "-a", "-F", "#{session_name}\t#{pane_pid}"],
      { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch { return out; }
  const prefix = tmuxName("");
  for (const line of text.split("\n")) {
    const [name, pid] = line.split("\t");
    if (!name?.startsWith(prefix) || !pid) continue;
    const n = Number(pid);
    if (Number.isInteger(n) && n > 1) out.set(name.slice(prefix.length), n);
  }
  return out;
}

/** One pane on OUR tmux server: its `%id`, the waterplane session id, the pane's pid. */
export interface OurPane { paneId: string; sessionId: string; panePid: number }

/** `#{pane_id}\t#{session_name}\t#{pane_pid}` lines → our panes; a line that is not ours or not whole is dropped. */
export function parseOurPanes(text: string, prefix = tmuxName("")): OurPane[] {
  const out: OurPane[] = [];
  for (const line of text.split("\n")) {
    const [paneId, name, pid] = line.split("\t");
    if (!paneId?.startsWith("%") || !name?.startsWith(prefix) || !pid) continue;
    const n = Number(pid);
    if (Number.isInteger(n) && n > 1) out.push({ paneId, sessionId: name.slice(prefix.length), panePid: n });
  }
  return out;
}

let panesMemo: { at: number; rows: OurPane[] | null } | null = null;
const PANES_MEMO_MS = 2000;

/**
 * Every pane on OUR tmux server (`ourPanePids` with the pane id), memoised 2 s and
 * never blocking — for `api.sessionOf`, asked once per plugin request. Null when tmux
 * fails or no server runs: a failed listing is never an empty one.
 */
export function ourPanes(): Promise<OurPane[] | null> {
  if (panesMemo && Date.now() - panesMemo.at < PANES_MEMO_MS) return Promise.resolve(panesMemo.rows);
  return new Promise((resolve) => {
    execFile("tmux", ["-u", "-L", TMUX_SERVER, "list-panes", "-a", "-F", "#{pane_id}\t#{session_name}\t#{pane_pid}"],
      { encoding: "utf8", timeout: 3000 }, (err, stdout) => {
        const rows = err ? null : parseOurPanes(String(stdout));
        panesMemo = { at: Date.now(), rows };
        resolve(rows);
      });
  });
}

/**
 * `create()`'s refusal, asked BEFORE the backend's `launchArgs` (opencode's
 * starts a server there): a job never opens a shell (`shellOpenRefusal`), and
 * while halted nothing but a shell opens at all. Null = go ahead.
 */
export function openRefusal(backend: BackendDescriptor, origin: Parameters<typeof shellOpenRefusal>[1]): string | null {
  return shellOpenRefusal(backend, origin) ?? (backend.id === "shell" ? null : haltRefusal());
}

/**
 * WHAT a halt ends, and what it leaves: every agent session in the map or on our
 * tmux server; shells are not AI. The one selection — `haltSessions` kills
 * `targets`, `previewHalt` lists them.
 */
export function haltSelection(core: SessionCore, paneIds: Iterable<string>): { targets: string[]; shells: string[] } {
  const targets: string[] = [], shells: string[] = [];
  for (const id of new Set([...core.sessions.keys(), ...paneIds])) {
    const s = core.sessions.get(id);
    const backend = s ? s.backend.id : (core.loadLive(id)?.launch?.backend ?? "claude");
    (backend === "shell" ? shells : targets).push(id);
  }
  return { targets, shells };
}

/** Per read, so the whole answer stays inside the phone's 2 s. */
export const PREVIEW_PANES_MS = 500, PREVIEW_READ_MS = 900;

export interface PreviewReads {
  panes(): Promise<OurPane[] | null>;
  procs(): Promise<PsRow[]>;
  changed(cwd: string, ms: number): Promise<number | undefined>;
}
const REAL_READS: PreviewReads = { panes: ourPanes, procs: () => readPsTableAsync(), changed: changedFilesWithin };

/** `p`'s value, or undefined after `ms` or on a failure: one slow read never holds the list. */
function within<T>(p: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout | undefined;
  return Promise.race([
    p.catch(() => undefined),
    new Promise<undefined>((r) => { timer = setTimeout(r, ms, undefined); }),
  ]).finally(() => clearTimeout(timer));
}

const PROGRAM_NAMES = 8, COMMANDS = 6, COMMAND_CHARS = 100;

/** `node ×3`, `zsh` — the executables in a tree, most frequent first. */
function programNames(rows: readonly PsRow[]): string[] {
  const n = new Map<string, number>();
  for (const r of rows) {
    const name = (r.command.split(" ")[0] ?? "").replace(/^-/, "").split("/").pop() || "?";
    n.set(name, (n.get(name) ?? 0) + 1);
  }
  const all = [...n].sort((a, b) => b[1] - a[1]).map(([name, k]) => (k > 1 ? `${name} ×${k}` : name));
  return all.length > PROGRAM_NAMES ? [...all.slice(0, PROGRAM_NAMES), `${all.length - PROGRAM_NAMES} more`] : all;
}

function previewState(info: SessionInfo | undefined): Pick<HaltPreviewSession, "state" | "since"> {
  if (!info) return { state: "detached" };
  if (!info.running) return { state: "ended" };
  if (info.turnActive) return { state: "working", since: info.turnStartedAt };
  if (info.agents?.length || info.shells) return { state: "waiting" };
  return { state: "idle", since: info.idleSince };
}

/** What `haltSessions` would end right now, read without changing anything. */
export async function previewHalt(core: SessionCore, reads: PreviewReads = REAL_READS): Promise<Pick<HaltPreview, "sessions" | "shells" | "unread">> {
  const panes = await within(reads.panes(), PREVIEW_PANES_MS);
  const pidOf = new Map((panes ?? []).map((p) => [p.sessionId, p.panePid]));
  const { targets, shells } = haltSelection(core, pidOf.keys());
  const metaOf = (id: string) => core.sessions.get(id)?.info ?? core.loadLive(id);
  const cwds = [...new Set(targets.flatMap((id) => metaOf(id)?.cwd ?? []))];
  const [procs, counts] = await Promise.all([
    within(reads.procs(), PREVIEW_READ_MS),
    Promise.all(cwds.map(async (cwd) => [cwd, await within(reads.changed(cwd, PREVIEW_READ_MS), PREVIEW_READ_MS)] as const)),
  ]);
  const changed = new Map(counts);
  const sessions = targets.map((id): HaltPreviewSession => {
    const info = core.sessions.get(id)?.info;
    const meta = metaOf(id);
    const root = pidOf.get(id);
    // An empty table is a failed read, and a pane it does not hold is one we cannot speak for.
    const tree = root !== undefined && procs?.length ? treeOf([root], procs) : [];
    const commands = info?.shellList?.slice(0, COMMANDS).map((c) => (c.command.split("\n")[0] ?? "").slice(0, COMMAND_CHARS));
    const uncommitted = meta ? changed.get(meta.cwd) : undefined;
    return {
      id, title: meta?.title ?? id, cwd: meta?.cwd ?? "", ...previewState(info),
      ...(info?.tabTitle ? { tabTitle: info.tabTitle } : {}),
      ...(info?.agents?.length ? { subagents: info.agents.length } : {}),
      ...(commands?.length ? { commands } : {}),
      ...(tree.length ? { processes: tree.length, programs: programNames(tree.filter((r) => r.pid !== root)) } : {}),
      ...(uncommitted !== undefined ? { uncommitted } : {}),
    };
  });
  return {
    sessions,
    shells: shells.map((id) => metaOf(id)?.title ?? id),
    ...(panes ? {} : { unread: true }),
  };
}

/**
 * The emergency halt's kill (`halt.ts`). Every AGENT session this host started
 * ends for good: the ones in the map — running, or exited and waiting to be
 * reopened by the resume queue — and the detached ones still running in tmux
 * with only a `live/` record. Shell sessions are not AI and are left alone.
 *
 * Order matters. Each session is marked `killed` FIRST, so a CLI that exits on
 * the SIGTERM is read by the exit path as a close, never as a limit exit to
 * resurrect. Then every pane's process tree gets SIGTERM, and SIGKILL after the
 * grace (the agent flushes its transcript in that second, so `--continue` still
 * works once the halt is lifted). Only then the ordinary teardown: `kill()` for
 * a mapped session, kill-session plus the live record for a detached one, so no
 * boot re-attaches it.
 */
/** `kill` is the facade's `drive.kill(core, id, undefined, "you")`, handed in. */
export async function haltSessions(core: SessionCore, kill: (id: string) => void): Promise<{ sessions: number; processes: number; forced: number }> {
  const panes = ourPanePids();
  const { targets } = haltSelection(core, panes.keys());
  for (const id of targets) {
    const s = core.sessions.get(id);
    if (s) { s.closeBy = "you"; s.killed = true; core.clearResurrectTimer(s); }
  }
  const tree = await killTrees(targets.flatMap((id) => panes.has(id) ? [panes.get(id)!] : []));
  for (const id of targets) {
    if (core.sessions.has(id)) { kill(id); continue; }
    try { execFileSync("tmux", ["-L", TMUX_SERVER, "kill-session", "-t", tmuxName(id)], { stdio: "ignore" }); } catch { /* already gone */ }
    core.deleteLive(id);
    const row = core.closedRow(id);
    if (row?.alive) { row.alive = false; core.publishClosed(); }
  }
  return { sessions: targets.length, ...tree };
}

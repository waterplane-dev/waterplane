/**
 * WHO used the local runner — `GET /api/localusage/callers`.
 *
 * The runner says what is loaded and never for whom. A session whose own model is local is known
 * from `SessionInfo.model`; the rest (a script a claude session runs, a server that belongs to no
 * session) is read off the runner's open connections: `lsof` names the process, the process names
 * its session, by the walk up its parents to one of our panes or by the `WATERPLANE_SESSION_ID` it
 * inherited, which a detached server still carries.
 *
 * **Connected is not "used".** A health poll and an idle keep-alive hold a connection too. So a
 * reading counts only when a request the runner LOGGED was certainly running while it was taken
 * (`settleReadings`), and only while there are no more callers than such requests: past that nobody
 * can say which of them asked, and the reading is dropped. Never a wrong session; a very short
 * request can be missed, and the phone says so.
 *
 * Cost: one `lsof` (~0.1 s) every `READ_MS` while a model is loaded; with none, one `stat` of the
 * runner's log, and an `lsof` only when it grew (a load writes there before the model answers).
 * Never in a request path. A process's environment and command line are read in memory for the one
 * id and the program's name; nothing else of them is kept, logged or sent.
 */
import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { stat } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { addLocalDays, envName, modelBaseName, type ClosedSession, type LocalCaller, type LocalCallersDoc, type SessionInfo } from "@waterplane/shared";
import { hostStateDir } from "./branddirs.js";
import { readJsonGuarded, writeJsonAtomic } from "./jsonstore.js";
import { installSpeedReader, ollamaUrl, ownRunnerCallOpen } from "./localrt.js";
import { createSpeedReader } from "./localspeed.js";
import { localUsageEnabled, localUsageOff, localUsageState, onRunnerRequests, startLocalUsage, type RunnerSpan, type RunnerState } from "./localusage.js";
import { liveSessionOfProbes, walkToPane, type SessionOfPane } from "./plugins/plugintoolkit/sessionof.js";
import { slot } from "./slot.js";

const READ_MS = 3_000;
/** How long a reading waits for the log line of the request it was taken in (written when that ends). */
const PENDING_MS = 15 * 60_000;
const PENDING_CAP = 1_000;
const KEEP_DAYS = 60;
const ROWS_CAP = 200;
const SAVE_MS = 30_000;
/** The key (and kind) of the host's own calls. */
export const OWN = "host";

// ── Pure ────────────────────────────────────────────────────────────────────

/** `lsof -Fpcn` → the pids holding a CLIENT connection to `port` (the runner's own side is not one). */
export function parseRunnerClients(text: string, port: string): number[] {
  const pids = new Set<number>();
  let pid = 0;
  for (const line of text.split("\n")) {
    if (line[0] === "p") pid = Number(line.slice(1));
    else if (line[0] === "n" && pid > 0 && line.includes("->") && line.endsWith(`:${port}`)) pids.add(pid);
  }
  return [...pids];
}

const INTERPRETERS = /^(?:python[\d.]*|node|bun|deno|ruby|perl|php|bash|zsh|sh|uv|tsx)$/i;

/** A command line as a person would name it: the program, plus the script or module an interpreter runs. No other argument, ever. */
export function programLabel(command: string): string {
  const [bin = "", ...args] = command.trim().split(/\s+/);
  const name = basename(bin);
  if (!INTERPRETERS.test(name)) return name;
  const shown = /^python/i.test(name) ? "python" : name;
  for (let i = 0; i < args.length; i++) {
    const a = args[i] ?? "";
    if (a === "-m" && /^[\w.]+$/.test(args[i + 1] ?? "")) return `${shown} -m ${args[i + 1]}`;
    // Inline code or an option that takes a value: what follows is not a script's name.
    if (a.startsWith("-")) return shown;
    const script = basename(a);
    return /^[\w.@+-]{1,60}$/.test(script) ? `${shown} ${script}` : shown;
  }
  return shown;
}

const SESSION_ID_IN_ENV = new RegExp(`(?:^|\\s)${envName("SESSION_ID")}=([\\w-]{4,64})(?=\\s|$)`);

/** The session id in a process's environment (`ps eww` text with the command cut off), or null. */
export function envSessionId(env: string): string | null {
  return SESSION_ID_IN_ENV.exec(env)?.[1] ?? null;
}

/** One look at the connections: it began and ended at, and who was connected. */
export interface Reading { from: number; to: number; keys: string[] }
export interface SettledUse { key: string; model: string | null; at: number }

/** The access log names the second a request ended in, so only this much of it is certain. */
const covers = (s: RunnerSpan, r: Reading): boolean => r.from >= s.at + 1000 - s.wallMs && r.to <= s.at;

/** Which readings the logged requests prove, and which still wait for one. */
export function settleReadings(readings: readonly Reading[], spans: readonly RunnerSpan[]): { uses: SettledUse[]; rest: Reading[] } {
  const uses: SettledUse[] = [];
  const rest: Reading[] = [];
  for (const r of readings) {
    const running = spans.filter((s) => covers(s, r));
    if (!running.length || r.keys.length > running.length) { rest.push(r); continue; }
    const models = new Set(running.map((s) => s.model));
    const model = models.size === 1 ? (running[0]?.model ?? null) : null;
    for (const key of r.keys) uses.push({ key, model, at: r.to });
  }
  return { uses, rest };
}

// ── The record ──────────────────────────────────────────────────────────────

interface Who { kind: LocalCaller["kind"]; sessionId?: string; conversationId?: string; title?: string; cwd?: string; program?: string }
interface Row extends Who { models: Record<string, number>; unknownAt?: number }
interface Persisted { v: 1; since: number; rows: Record<string, Row> }

const lastOf = (r: Row): number => Math.max(0, r.unknownAt ?? 0, ...Object.values(r.models));

/** The slice of the sessions facade this needs. */
export interface CallerSessions {
  list(): SessionInfo[];
  listClosed(): ClosedSession[];
  successorOf(id: string): string | null;
  ourPanes(): Promise<SessionOfPane[] | null>;
}

export interface ProcFacts { command: string; envSession: string | null; cwd?: string }
export interface CallerDeps {
  sessions: CallerSessions;
  runner(): RunnerState;
  /** Pids connected to the runner. Throws when they cannot be read. */
  clients(): Promise<number[]>;
  proc(pid: number): Promise<ProcFacts | null>;
  /** The session whose pane a process runs under. `own` = it IS the pane's process, the session's CLI. */
  paneOf(pid: number): Promise<{ sessionId: string; own: boolean } | null>;
  logSize(file: string): Promise<number>;
  ownCallOpen(): boolean;
}

export class LocalCallerLog {
  private readonly path: string;
  private since = Date.now();
  private rows = new Map<string, Row>();
  private pending: Reading[] = [];
  private spans: RunnerSpan[] = [];
  /** Whose a connected pid is; dropped once it is no longer connected, so a reused pid is asked afresh. */
  private pids = new Map<number, string>();
  /** Everyone a pid or a waiting reading names: their process may be gone when the log line comes. */
  private names = new Map<string, Who>([[OWN, { kind: OWN }]]);
  private latest: Reading | null = null;
  private logSize = -1;
  private why: string | undefined;
  private dirty = false;
  private savedAt = 0;
  private busy = false;
  private timer: NodeJS.Timeout | null = null;

  constructor(root: string, private readonly deps: CallerDeps) {
    this.path = join(hostStateDir(root), "localcallers.json");
    const p = readJsonGuarded<Persisted | null>(this.path, null, (v) => !!v && typeof v === "object" && (v as Persisted).v === 1);
    if (!p) return;
    if (Number.isFinite(p.since)) this.since = p.since;
    for (const [k, r] of Object.entries(p.rows ?? {})) if (r && typeof r === "object" && r.models && typeof r.models === "object") this.rows.set(k, r);
  }

  start(): void {
    if (this.timer) return;
    const next = () => { this.timer = setTimeout(() => void this.tick().finally(() => { if (this.timer) next(); }), READ_MS); this.timer.unref(); };
    next();
  }
  stop(): void { if (this.timer) clearTimeout(this.timer); this.timer = null; }

  async tick(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try { await this.read(); } catch { this.latest = null; } finally { this.busy = false; }
  }

  private async read(): Promise<void> {
    const run = this.deps.runner();
    this.why = run.log.readable ? undefined : `Who used a local model cannot be read here: ${run.log.reason}`;
    if (!run.log.readable || run.reachable === false) { this.latest = null; return; }
    const size = await this.deps.logSize(run.log.file).catch(() => this.logSize);
    const grew = size !== this.logSize;
    this.logSize = size;
    if (!run.loaded.length && !grew) { this.latest = null; return; }
    const from = Date.now();
    const ownBefore = this.deps.ownCallOpen();
    let pids: number[];
    try { pids = await this.deps.clients(); } catch (e) {
      this.latest = null;
      this.why = `Who used a local model cannot be read here: ${e instanceof Error ? e.message : String(e)}`;
      return;
    }
    const to = Date.now();
    const keys = new Set<string>();
    if (ownBefore || this.deps.ownCallOpen()) keys.add(OWN);
    for (const pid of this.pids.keys()) if (!pids.includes(pid)) this.pids.delete(pid);
    for (const pid of pids) {
      if (pid === process.pid) continue;
      let key = this.pids.get(pid);
      if (!key) { key = await this.identify(pid); this.pids.set(pid, key); }
      keys.add(key);
    }
    this.latest = { from, to, keys: [...keys] };
    if (keys.size) this.pending.push(this.latest);
    this.prune(to);
  }

  /** Readings no request ever proved, and names nobody holds any more. */
  private prune(now: number): void {
    this.pending = this.pending.filter((r) => now - r.to < PENDING_MS).slice(-PENDING_CAP);
    const held = new Set([OWN, ...this.pids.values(), ...this.pending.flatMap((r) => r.keys)]);
    for (const k of this.names.keys()) if (!held.has(k)) this.names.delete(k);
    if (this.dirty && now - this.savedAt >= SAVE_MS) this.save(now);
  }

  /** Requests the ledger has read off the log, with the model it tied each one to: what proves a reading. */
  requests(spans: readonly RunnerSpan[], now = Date.now()): void {
    this.spans = [...this.spans, ...spans].filter((s) => now - s.at < PENDING_MS).slice(-PENDING_CAP);
    const { uses, rest } = settleReadings(this.pending, this.spans);
    this.pending = rest;
    for (const u of uses) {
      const who = this.names.get(u.key) ?? this.rows.get(u.key);
      if (!who) continue; // a process that was gone before it could be named
      const row: Row = { ...who, models: this.rows.get(u.key)?.models ?? {}, ...(this.rows.get(u.key)?.unknownAt ? { unknownAt: this.rows.get(u.key)?.unknownAt } : {}) };
      if (u.model === null) row.unknownAt = Math.max(row.unknownAt ?? 0, u.at);
      else row.models[u.model] = Math.max(row.models[u.model] ?? 0, u.at);
      this.rows.set(u.key, row);
      this.dirty = true;
    }
    this.prune(now);
  }

  /** Who a pid is, as a key; the name goes into `names`. */
  private async identify(pid: number): Promise<string> {
    const [pane, proc] = await Promise.all([this.deps.paneOf(pid).catch(() => null), this.deps.proc(pid).catch(() => null)]);
    const program = proc && !pane?.own ? programLabel(proc.command) : undefined;
    const s = this.sessionOf(pane?.sessionId) ?? this.sessionOf(proc?.envSession);
    // Gone before it could be read: nobody we can name, and still one caller to count.
    if (!s && !program) return `?:${pid}`;
    const key = s ? `s:${s.id}` : `p:${program}|${proc?.cwd ?? ""}`;
    this.names.set(key, s ? { kind: "session", ...factsOf(s), ...(program ? { program } : {}) }
      : { kind: "program", ...(program ? { program } : {}), ...(proc?.cwd ? { cwd: proc.cwd } : {}) });
    return key;
  }

  /** One of OUR sessions, open or lately closed; an id we do not know (another host's) is nobody's. */
  private sessionOf(id: string | null | undefined): SessionInfo | ClosedSession | undefined {
    if (!id) return undefined;
    return this.deps.sessions.list().find((x) => x.id === id) ?? this.deps.sessions.listClosed().find((x) => x.id === id);
  }

  private save(now: number): void {
    const oldest = addLocalDays(now, -KEEP_DAYS);
    const rows = [...this.rows].filter(([, r]) => lastOf(r) > oldest).sort((a, b) => lastOf(b[1]) - lastOf(a[1])).slice(0, ROWS_CAP);
    this.rows = new Map(rows);
    mkdirSync(dirname(this.path), { recursive: true });
    try { writeJsonAtomic(this.path, { v: 1, since: this.since, rows: Object.fromEntries(rows) } satisfies Persisted); this.savedAt = now; this.dirty = false; }
    catch { /* the next use tries again */ }
  }

  /** `known`: every model this runner is known to have held, so a session's own model can be told local. */
  doc(known: ReadonlySet<string>, now = Date.now()): LocalCallersDoc {
    const { sessions } = this.deps;
    const out = new Map<string, LocalCaller>();
    const live = sessions.list().filter((s) => s.running);
    const closed = sessions.listClosed();
    /** A session as it goes on now: the open one that holds it, by its id, its successors or its conversation. */
    const openOf = (id: string, conv?: string): SessionInfo | undefined => {
      for (let at: string | null = id, hop = 0; at && hop < 8; at = sessions.successorOf(at), hop++) {
        const hit = live.find((s) => s.id === at);
        if (hit) return hit;
      }
      return conv ? live.find((s) => s.claudeSessionId === conv) : undefined;
    };
    const add = (id: string, was: Partial<Record<keyof Who, string | undefined>>, more: Pick<Row, "models" | "unknownAt"> & Pick<LocalCaller, "runsOn" | "now">): void => {
      const open = openOf(id, was.conversationId);
      const ended = open ? undefined : closed.find((c) => c.id === id);
      const facts = open ? factsOf(open) : ended ? { ...was, ...factsOf(ended) } : was;
      const key = open ? `s:${open.id}` : `s:${facts.conversationId ?? id}`;
      const prev = out.get(key);
      const models = { ...prev?.models };
      for (const [m, at] of Object.entries(more.models)) models[m] = Math.max(models[m] ?? 0, at);
      const unknownAt = Math.max(prev?.unknownAt ?? 0, more.unknownAt ?? 0);
      out.set(key, {
        ...prev, ...facts, kind: "session", key, models,
        ...(was.program ?? prev?.program ? { program: was.program ?? prev?.program } : {}),
        ...(unknownAt ? { unknownAt } : {}), ...(more.runsOn ? { runsOn: more.runsOn } : {}),
        ...(more.now ? { now: more.now } : {}), ...(open ? { live: true as const } : {}),
      });
    };
    const run = this.deps.runner();
    const nowModel = run.loaded.length === 1 ? (run.loaded[0] ?? null) : null;
    const connected = this.latest && now - this.latest.to < 4 * READ_MS ? new Set(this.latest.keys) : new Set<string>();
    for (const key of new Set([...this.rows.keys(), ...connected])) {
      const row = this.rows.get(key);
      const who = this.names.get(key) ?? row;
      if (!who) continue;
      const more = { models: row?.models ?? {}, ...(row?.unknownAt ? { unknownAt: row.unknownAt } : {}), ...(connected.has(key) ? { now: { model: nowModel } } : {}) };
      const { kind, sessionId, conversationId, title, cwd, program } = who;
      if (kind === "session" && sessionId) add(sessionId, { kind, sessionId, conversationId, title, cwd, program }, more);
      // Another host's polls and any idle client hold a connection: a program is listed for a proven use only.
      else if (row) out.set(key, { kind, key, ...(program ? { program } : {}), ...(cwd ? { cwd } : {}), ...more, models: { ...more.models } });
    }
    const local = (m: string | undefined): string | null => { const b = m ? modelBaseName(m) : ""; return known.has(b) ? b : null; };
    for (const s of live) { const m = local(s.model); if (m) add(s.id, factsOf(s), { models: {}, runsOn: m }); }
    for (const c of closed) {
      const m = local(c.model);
      // Only one that took a turn: a session closed untouched never asked the model anything.
      if (m && (c.turns ?? 0) > 0) add(c.id, factsOf(c), { models: { [m]: c.lastActiveAt ?? c.closedAt } });
    }
    return { available: true, since: this.since, ...(this.why ? { why: this.why } : {}), rows: [...out.values()] };
  }
}

function factsOf(s: SessionInfo | ClosedSession): Required<Pick<Who, "sessionId" | "title" | "cwd">> & Pick<Who, "conversationId"> {
  return { sessionId: s.id, title: s.tabTitle || s.title, cwd: s.cwd, ...(s.claudeSessionId ? { conversationId: s.claudeSessionId } : {}) };
}

// ── The real probes ─────────────────────────────────────────────────────────

/** stdout; "nothing matched" is an answer, which `lsof` and `ps` give with exit 1 and no output. */
function out(cmd: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { encoding: "utf8", timeout: 4000, maxBuffer: 4 * 1024 * 1024 }, (err, stdout) => {
      if (!err || ((err as { code?: unknown }).code === 1 && !stdout)) resolve(String(stdout));
      else if ((err as NodeJS.ErrnoException).code === "ENOENT") reject(new Error(`this desktop has no \`${cmd}\`.`));
      else reject(new Error(`\`${cmd}\` did not answer.`));
    });
  });
}

function runnerPort(): string {
  const u = new URL(ollamaUrl());
  return u.port || (u.protocol === "https:" ? "443" : "80");
}

async function procFacts(pid: number): Promise<ProcFacts | null> {
  const [plain, withEnv, dir] = await Promise.all([
    out("ps", ["-ww", "-o", "command=", "-p", String(pid)]),
    out("ps", ["eww", "-o", "command=", "-p", String(pid)]).catch(() => ""),
    out("lsof", ["-a", "-p", String(pid), "-d", "cwd", "-Fn"]).catch(() => ""),
  ]);
  const command = plain.trim();
  if (!command) return null;
  const cwd = dir.split("\n").find((l) => l.startsWith("n/"))?.slice(1);
  const all = withEnv.trim();
  return { command, envSession: all.startsWith(command) ? envSessionId(all.slice(command.length)) : null, ...(cwd ? { cwd } : {}) };
}

function realDeps(sessions: CallerSessions): CallerDeps {
  return {
    sessions,
    runner: localUsageState,
    clients: async () => {
      if (process.platform === "win32") throw new Error("there is no reader for Windows yet.");
      const port = runnerPort();
      return parseRunnerClients(await out("lsof", ["-nP", `-iTCP:${port}`, "-sTCP:ESTABLISHED", "-Fpcn"]), port);
    },
    proc: procFacts,
    paneOf: async (pid) => {
      const probes = await liveSessionOfProbes(pid, () => sessions.ourPanes());
      const panes = probes.panes ?? [];
      // The pane's own process counts here: a CLI that runs on a local model IS the pane's process.
      const own = panes.find((p) => p.panePid === pid);
      const pane = own ?? walkToPane(pid, panes, probes.ppid);
      return pane ? { sessionId: pane.sessionId, own: !!own } : null;
    },
    logSize: async (file) => (await stat(file)).size,
    ownCallOpen: ownRunnerCallOpen,
  };
}

// ── The one instance ────────────────────────────────────────────────────────

const logSlot = slot<LocalCallerLog>("localcallers");

/** Called once at boot (never under `--doctor`): the runner's ledger, and this record, which lives off the ledger's reading of the log. */
export function startLocalRecords(root: string, sessions: CallerSessions): void {
  installSpeedReader(createSpeedReader());
  startLocalUsage(root);
  if (logSlot.peek() || !localUsageEnabled()) return;
  const log = new LocalCallerLog(root, realDeps(sessions));
  logSlot.set(log);
  onRunnerRequests((spans) => log.requests(spans));
  log.start();
}

/** What `GET /api/localusage/callers` answers. */
export function localCallersDoc(): LocalCallersDoc {
  const off = localUsageOff();
  if (off) return { available: false, reason: off };
  const log = logSlot.peek();
  if (!log) return { available: false, reason: "Who used the local models is not being recorded on this desktop yet." };
  return log.doc(new Set(localUsageState().known));
}

/** For tests: install a log built elsewhere (or none). */
export function setLocalCallerLog(l: LocalCallerLog | null): void { logSlot.set(l); }

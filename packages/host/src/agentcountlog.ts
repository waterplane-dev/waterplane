/**
 * **The desktop's record of how many agents ran at once** — so *This desktop*'s
 * graph reaches back weeks and survives a reload, where the phone alone kept an
 * hour in memory (`GET /api/host/agentcount`; rule and steps `shared/agentcount.ts`).
 *
 * - **What**: the count by `agentRowOf`/`countAgents` over `sessions.list()`,
 *   the same rule the phone's strip counts by, so the live number and the
 *   recorded line cannot disagree.
 * - **When**: on every session change that moves the count, plus a heartbeat
 *   every `AGENT_HEARTBEAT_MS` while the host runs, so a quiet stretch reads as
 *   quiet and a stretch with the host down reads as a break, never bridged.
 * - **Where**: one JSON line per reading in `<state>/agent-count/<UTC day>.jsonl`;
 *   a window reads only its days. Days past `AGENT_KEEP_DAYS` are deleted at boot
 *   and once a day. Appends are a line each; a line it cannot read is skipped.
 *
 * It observes, it never steers. Writing never throws into the session path.
 */
import { appendFileSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  AGENT_GAP_MS, AGENT_HEARTBEAT_MS, AGENT_KEEP_DAYS, AGENT_MIN_STEP_MS, AGENT_STEPS, agentCountSteps, agentRowOf,
  cleanAgentReading, countAgents, type AgentCountHistory, type AgentCountReading, type SessionInfo,
} from "@waterplane/shared";
import { hostStateDir } from "./branddirs.js";
import { slot } from "./slot.js";

export const AGENT_COUNT_DIR = "agent-count";
const DAY_MS = 86_400_000;
const DAY_RE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** The UTC day a time falls in, as its file's name. */
export function dayKey(at: number): string {
  return new Date(at).toISOString().slice(0, 10);
}

export interface AgentCountLogDeps {
  /** `<state dir>`'s root; absent ⇒ nothing written (tests). */
  root?: string;
  /** Overrides the directory (tests). */
  dir?: string;
  list: () => readonly SessionInfo[];
  /** Does this backend run turns? A shell does not, and never counts as working. */
  turnless: (backend?: string) => boolean;
  clock?: () => number;
}

export type AgentCountLog = ReturnType<typeof createAgentCountLog>;

/** The running log, for the route (`routes/apihost.ts`). Installed by `main.ts`. */
export const agentCountSlot = slot<AgentCountLog>("agentCountLog");

export function createAgentCountLog(d: AgentCountLogDeps) {
  const clock = d.clock ?? Date.now;
  const dir = d.dir ?? (d.root ? join(hostStateDir(d.root), AGENT_COUNT_DIR) : null);
  let last: AgentCountReading | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let prunedDay = "";

  function write(r: AgentCountReading): void {
    last = r;
    if (!dir) return;
    try {
      mkdirSync(dir, { recursive: true });
      appendFileSync(join(dir, `${dayKey(r.at)}.jsonl`), JSON.stringify(r) + "\n", { mode: 0o600 });
    } catch (e) {
      console.warn(`[agentcount] could not record a reading: ${e instanceof Error ? e.message : String(e)}`);
    }
    if (dayKey(r.at) !== prunedDay) prune(r.at);
  }

  function prune(now: number): void {
    prunedDay = dayKey(now);
    if (!dir) return;
    const cut = dayKey(now - AGENT_KEEP_DAYS * DAY_MS);
    try {
      for (const f of readdirSync(dir)) {
        const m = DAY_RE.exec(f);
        if (m && m[1]! < cut) { try { unlinkSync(join(dir, f)); } catch { /* next prune */ } }
      }
    } catch { /* no directory yet */ }
  }

  function current(): AgentCountReading {
    const c = countAgents(d.list().map((s) => {
      const r = agentRowOf(s, d.turnless(s.backend));
      return { working: r.working, agents: r.agents.length };
    }));
    return { at: clock(), s: c.sessions, a: c.subagents, w: c.waiting };
  }

  /** A session changed: record the count when it moved. Never throws. */
  function note(): void {
    try {
      const r = current();
      if (last && last.s === r.s && last.a === r.a && last.w === r.w) return;
      write(r);
    } catch { /* never into the session path */ }
  }

  function beat(): void {
    try {
      const r = current();
      if (last && last.s === r.s && last.a === r.a && last.w === r.w && r.at - last.at < AGENT_HEARTBEAT_MS - 1000) return;
      write(r);
    } catch { /* keep beating */ }
  }

  /** The readings in `[from, to)`, plus the last one before `from` (the count carried in). Sorted. */
  async function readings(from: number, to: number): Promise<AgentCountReading[]> {
    if (!dir) return last ? [last] : [];
    const out: AgentCountReading[] = [];
    // The day before `from` too: a reading late on it may still be in force.
    for (let t = from - DAY_MS; t < to + DAY_MS; t += DAY_MS) {
      const day = dayKey(t);
      if (day > dayKey(to)) break;
      let text: string;
      try { text = await readFile(join(dir, `${day}.jsonl`), "utf8"); } catch { continue; }
      for (const line of text.split("\n")) {
        if (!line) continue;
        let v: unknown;
        try { v = JSON.parse(line); } catch { continue; }
        const r = cleanAgentReading(v);
        if (r && r.at < to) out.push(r);
      }
    }
    out.sort((x, y) => x.at - y.at);
    let firstIn = out.findIndex((r) => r.at >= from);
    if (firstIn < 0) firstIn = out.length;
    return out.slice(Math.max(0, firstIn - 1));
  }

  /** The first reading still kept: the first readable line of the oldest day file. */
  async function oldest(): Promise<number | null> {
    if (!dir) return last?.at ?? null;
    let days: string[];
    try { days = readdirSync(dir).map((f) => DAY_RE.exec(f)?.[1]).filter((x): x is string => !!x).sort(); } catch { return null; }
    for (const day of days) {
      let text: string;
      try { text = await readFile(join(dir, `${day}.jsonl`), "utf8"); } catch { continue; }
      for (const line of text.split("\n")) {
        if (!line) continue;
        try { const r = cleanAgentReading(JSON.parse(line)); if (r) return r.at; } catch { /* next line */ }
      }
    }
    return null;
  }

  return {
    note,
    /** Boot: prune, take the first reading and start the heartbeat. */
    start(): void {
      prune(clock());
      beat();
      if (!timer) { timer = setInterval(beat, AGENT_HEARTBEAT_MS); timer.unref?.(); }
    },
    stop(): void { if (timer) clearInterval(timer); timer = null; },
    /** The window `[from, to)` in `AGENT_STEPS` steps (`agentCountSteps`). */
    async history(from: number, to: number, steps = AGENT_STEPS): Promise<AgentCountHistory> {
      const now = clock();
      const n = Math.max(1, Math.min(steps, Math.floor((to - from) / AGENT_MIN_STEP_MS)));
      const [rs, first] = await Promise.all([readings(from, to), oldest()]);
      return { ok: true, from, to, ...agentCountSteps(rs, from, to, n, now, AGENT_GAP_MS), oldest: first };
    },
  };
}

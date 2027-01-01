/**
 * **The desktop's record of itself** (`GET /api/host/machine`; lines and steps `shared/machinelog.ts`): CPU, memory, swap,
 * disk and GPU once a minute whether or not a phone looks, which local models were loaded, and what each answered.
 *
 * - **CPU is the mean of the whole minute** (this module's own two readings of the kernel's counters), not the last 5 s;
 *   the GPU has no such counter and is read every `TICK_MS` and averaged.
 * - **Models and answers come from the runner's ledger** (`localusage.ts` `onRunner`), which already asks `/api/ps` and
 *   reads the runner's log: nothing here asks the runner again. An answer is filed under the minute it HAPPENED in, also
 *   when the ledger could name its model only later.
 * - **Where**: one JSON line each in `<state>/machine-log/<UTC day>.jsonl`, `MACHINE_KEEP_DAYS` kept.
 *
 * Off with `WATERPLANE_MACHINE_LOG=0`, and with `WATERPLANE_LOCAL_RUNTIME=0` ("poll nothing here"). It never throws.
 */
import { mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { appendFile, readFile } from "node:fs/promises";
import os from "node:os";
import { join } from "node:path";
import {
  cleanMachineLine, MACHINE_EVERY_MS, MACHINE_KEEP_DAYS, MACHINE_STEPS, machineSteps,
  type AnswerLine, type LoadedRow, type MachineHistory, type MachineLine, type MachineLogLine,
} from "@waterplane/shared";
import { dayKey } from "./agentcountlog.js";
import { hostStateDir } from "./branddirs.js";
import { env } from "./env.js";
import { readGpuCards, readGpuStat } from "./host.js";
import { localRuntimeEnabled } from "./localrt.js";
import { onRunner, type RunnerListener } from "./localusage.js";
import { slot } from "./slot.js";
import { sampleSysStat } from "./sysstat.js";

const TICK_MS = 15_000;
const DAY_MS = 86_400_000;
const DAY_RE = /^(\d{4}-\d{2}-\d{2})\.jsonl$/;

/** What one reading of the machine says; the tests hand in their own. */
export type ReadMachine = (cpuPct: number | null, gpu: { pct: number; mem: number } | null) => Promise<Omit<MachineLine, "k" | "at">>;

export const machineLogSlot = slot<MachineLog>("machineLog");
export const machineLogEnabled = (): boolean => env("MACHINE_LOG") !== "0" && localRuntimeEnabled();

const mean = (xs: number[]): number => xs.reduce((a, b) => a + b, 0) / xs.length;
const tenth = (x: number): number => Math.round(x * 10) / 10;

function cpuTicks(): { busy: number; all: number } {
  let busy = 0, all = 0;
  for (const c of os.cpus()) { const t = c.times, sum = t.user + t.nice + t.sys + t.idle + t.irq; all += sum; busy += sum - t.idle; }
  return { busy, all };
}

export const readMachine: ReadMachine = async (cpuPct, gpu) => {
  const [sys, cards] = await Promise.all([sampleSysStat(), readGpuCards()]);
  const t = os.totalmem(), disk = sys.disks?.volumes[0];
  // Under WSL the kernel's counters are the VM's own load: the Windows-wide figure is the machine's.
  const c = sys.cpu?.source === "windows" ? 100 - sys.cpu.idlePct : cpuPct;
  const g = gpu ?? (cards.length ? { pct: mean(cards.map((x) => x.p)), mem: cards.reduce((a, x) => a + x.u, 0) } : null);
  return {
    t, ...(c != null ? { c: tenth(c) } : {}), ...(g ? { g: tenth(g.pct), gm: g.mem } : {}), ...(cards.length ? { gs: cards } : {}),
    ...(sys.mem?.availableBytes != null ? { u: Math.max(0, t - sys.mem.availableBytes) } : {}), ...(sys.mem?.swapUsedBytes != null ? { s: sys.mem.swapUsedBytes } : {}),
    ...(disk ? { d: disk.availBytes, dt: disk.totalBytes } : {}),
  };
};

export type MachineLog = ReturnType<typeof createMachineLog>;

export function createMachineLog(d: { dir: string; read?: ReadMachine; clock?: () => number }) {
  const clock = d.clock ?? Date.now, read = d.read ?? readMachine;
  let timer: ReturnType<typeof setInterval> | null = null;
  let prunedDay = "", busy = false, warned = false;
  let ticks = cpuTicks(), writtenAt = clock();
  let gpus: { pct: number; mem: number }[] = [];
  let models: LoadedRow[] | null | undefined;
  const answers = new Map<string, AnswerLine>();
  let writing: Promise<void> = Promise.resolve();

  function write(lines: readonly MachineLogLine[]): Promise<void> {
    const byDay = new Map<string, string>();
    for (const l of lines) { const k = dayKey(l.at); byDay.set(k, `${byDay.get(k) ?? ""}${JSON.stringify(l)}\n`); }
    // One after the other: two appends at once could interleave their lines.
    return writing = writing.then(async () => {
      mkdirSync(d.dir, { recursive: true });
      for (const [day, text] of byDay) await appendFile(join(d.dir, `${day}.jsonl`), text, { mode: 0o600 });
    }).catch((e: unknown) => { if (!warned) { warned = true; console.warn(`[machinelog] could not record a reading: ${e instanceof Error ? e.message : String(e)}`); } });
  }

  function prune(now: number): void {
    prunedDay = dayKey(now);
    const cut = dayKey(now - MACHINE_KEEP_DAYS * DAY_MS);
    try {
      for (const f of readdirSync(d.dir)) { const m = DAY_RE.exec(f); if (m && m[1]! < cut) { try { unlinkSync(join(d.dir, f)); } catch { /* next prune */ } } }
    } catch { /* no directory yet */ }
  }

  /** The minute's line, with what is loaded and what was answered since the last one. */
  async function flush(): Promise<void> {
    const at = clock(), t = cpuTicks(), all = t.all - ticks.all;
    const cpu = all > 0 ? ((t.busy - ticks.busy) / all) * 100 : null;
    const gpu = gpus.length ? { pct: mean(gpus.map((g) => g.pct)), mem: Math.max(...gpus.map((g) => g.mem)) } : null;
    ticks = t; writtenAt = at; gpus = [];
    const m = await read(cpu, gpu);
    const out: MachineLogLine[] = [{ k: "m", at, ...m }];
    if (models !== undefined) out.push({ k: "l", at, ms: models });
    out.push(...answers.values());
    answers.clear();
    await write(out);
    if (dayKey(at) !== prunedDay) prune(at);
  }

  async function tick(): Promise<void> {
    if (busy) return;
    busy = true;
    try {
      const g = await readGpuStat();
      if (g) gpus.push({ pct: g.pct, mem: g.memInUse });
      if (clock() - writtenAt >= MACHINE_EVERY_MS - 1000) await flush();
    } catch { /* the next tick tries again */ } finally { busy = false; }
  }

  const listener: RunnerListener = {
    loaded(at, now) {
      const rows = now && now.map((m) => ({ n: m.name, b: m.size, v: m.vram })).sort((a, b) => a.n.localeCompare(b.n));
      const names = (r: LoadedRow[] | null | undefined) => (r ? r.map((x) => x.n).join("\n") : String(r));
      const changed = names(rows) !== names(models);
      models = rows;
      if (changed) void write([{ k: "l", at, ms: rows }]);
    },
    answered(at, m, t) {
      const minute = Math.floor(at / MACHINE_EVERY_MS) * MACHINE_EVERY_MS, key = `${minute} ${m}`;
      const a = answers.get(key) ?? { k: "a" as const, at: minute, m, q: 0, o: 0, om: 0, i: 0, im: 0 };
      a.q++; a.o += t.genTok; a.om += Math.round(t.genMs); a.i += t.promptTok; a.im += Math.round(t.promptMs);
      answers.set(key, a);
    },
  };

  async function read1(day: string): Promise<MachineLogLine[]> {
    let text: string;
    try { text = await readFile(join(d.dir, `${day}.jsonl`), "utf8"); } catch { return []; }
    const out: MachineLogLine[] = [];
    for (const line of text.split("\n")) {
      if (!line) continue;
      try { const l = cleanMachineLine(JSON.parse(line)); if (l) out.push(l); } catch { /* a torn line */ }
    }
    return out;
  }

  return {
    listener, flush,
    start(): void {
      prune(clock());
      if (!timer) { timer = setInterval(() => void tick(), TICK_MS); timer.unref?.(); }
    },
    stop(): void { if (timer) clearInterval(timer); timer = null; },
    async history(from: number, to: number, steps = MACHINE_STEPS): Promise<MachineHistory> {
      const now = clock(), lines: MachineLogLine[] = [];
      for (let t = from - MACHINE_EVERY_MS * 5; ; t += DAY_MS) {
        const day = dayKey(Math.min(t, to));
        lines.push(...await read1(day));
        if (day >= dayKey(to)) break;
      }
      lines.push(...answers.values());
      lines.sort((a, b) => a.at - b.at);
      const cut = lines.filter((l) => l.at >= from - MACHINE_EVERY_MS * 5 && l.at < to + MACHINE_EVERY_MS);
      // A step finer than the readings would be mostly holes.
      const n = Math.max(1, Math.min(steps, Math.floor((to - from) / MACHINE_EVERY_MS)));
      return { ok: true, ...machineSteps(cut, from, to, n, now), oldest: await oldest() };
    },
  };

  async function oldest(): Promise<number | null> {
    let days: string[];
    try { days = readdirSync(d.dir).filter((f) => DAY_RE.test(f)).map((f) => f.slice(0, 10)).sort(); } catch { return null; }
    for (const day of days) { const ls = await read1(day); if (ls.length) return Math.min(...ls.map((l) => l.at)); }
    return null;
  }
}

/** Once at boot, never under `--doctor`. */
export function startMachineLog(root: string): void {
  if (machineLogSlot.peek() || !machineLogEnabled()) return;
  const log = createMachineLog({ dir: join(hostStateDir(root), "machine-log") });
  machineLogSlot.set(log);
  onRunner(log.listener);
  log.start();
}

/**
 * The demo desktop's machine readings — what the strip under the status bar draws (CPU and its
 * line, GPU, memory available), as `localrt.sample` frames: a local runner that is up and holds nothing right now. What it held
 * before is in the record (`demoMachine`).
 *
 * The owner's phone shows that strip on every screen; demo films without it were not the app.
 * Samples sit on a fixed 5 s grid (the real host's poll) and every value is a pure function of
 * the grid slot — no randomness, so a repaint or a second watch never moves a reading. The first watch on a desk back-fills
 * the last two minutes so the line has a shape at once; a renewal sends only the slots since.
 */
import {
  AGENT_STEPS, DICTATE_MODELS, MACHINE_EVERY_MS, MACHINE_GAP_MS, MACHINE_STEPS, agentCountSteps, machineSteps,
  type AgentCountHistory, type AgentCountReading, type DictateModels, type LoadedRow, type LocalRuntimeSample, type MachineHistory, type MachineLogLine, type ReachOutageReport,
} from "@waterplane/shared";
import type { Desk } from "./model.ts";

const STEP_MS = 5_000;
const BACKFILL = 24;
const GB = 1024 ** 3;
const MEM_TOTAL = 64 * GB;
const CORES = 12;
/** The demo Mac's one disk: 148 GB free, well over the strip's default limit, so the reading appears only once a visitor raises it. */
const DISK = { name: "home", path: "/Users/demo", holds: ["home (~)", "repos (~/dev)"], totalBytes: 494 * GB, availBytes: 148 * GB };

const sentUpTo = new WeakMap<Desk, number>();

/** One reading at grid slot `k`: a CPU that breathes between ~12% and ~38%, memory near 18 GB free. */
export function machineSample(k: number): LocalRuntimeSample {
  const cpu = 25 + 9 * Math.sin(k / 3) + 4 * Math.sin(k / 1.7);
  const avail = 18.2 * GB + 0.6 * GB * Math.sin(k / 5);
  return {
    at: k * STEP_MS,
    models: [],
    reachable: true,
    cpuPct: Math.round(cpu),
    memTotal: MEM_TOTAL,
    memFree: Math.round(avail),
    gpuPct: k % 7 === 0 ? 3 : 0,
    sys: {
      at: k * STEP_MS, uptimeSec: 6 * 86_400, cores: CORES,
      loadavg: [cpu * CORES / 100, 0.24 * CORES, 0.22 * CORES],
      disks: { at: k * STEP_MS, volumes: [DISK] },
    },
  };
}

/** The samples this desk has not sent yet, oldest first: a back-fill on the first watch. */
export function machineSamples(desk: Desk, now: number): LocalRuntimeSample[] {
  const last = Math.floor(now / STEP_MS);
  const from = Math.max(sentUpTo.get(desk) ?? -Infinity, last - BACKFILL + 1);
  sentUpTo.set(desk, last + 1);
  const out: LocalRuntimeSample[] = [];
  for (let k = from; k <= last; k++) out.push(machineSample(k));
  return out;
}

/** The dictation models of the demo's desktop, as whisper-cli lists them: two on the desktop and the
 *  largest one not there yet. `chosen` is what the visitor tapped in this run. */
export function demoDictateModels(chosen: string | null): DictateModels {
  const there = ["turbo-q8", "small"];
  const options = DICTATE_MODELS.map((x) => ({
    id: x.id, label: x.id, bytes: x.bytes, installed: there.includes(x.id),
    autoPick: x.id === "turbo-q8", note: x.note,
  })).sort((a, b) => Number(b.installed) - Number(a.installed));
  return { engine: "whisper-cli", chosen, automatic: chosen === null, pinned: null, options };
}

/** The reach guard's log on the demo's Mac: a memory outage last night and a short internet drop this morning. */
export function demoOutages(now: number): ReachOutageReport {
  const h = 3_600_000;
  return {
    ok: true, supported: true, beatAt: now - 20_000, version: 1, ongoing: null,
    outages: [
      { id: "internet-demo", start: now - 3 * h, end: now - 3 * h + 12 * 60_000, cause: "internet",
        readings: { internet: "down", dns: "failing", tailscale: "Running" }, action: null },
      { id: "memory-demo", start: now - 20 * h, end: now - 20 * h + 41 * 60_000, cause: "memory",
        readings: { pressure: "critical", swapUsedGb: 31.4, swapFreeGb: 0.6 }, action: "unloaded qwen3:32b" },
    ],
  };
}

const DAY_MS = 86_400_000, HOUR_MS = 3_600_000;
/** How far back the demo's records reach. */
const KEPT_DAYS = 21;
/** Busy afternoons, a slower evening, quiet nights and a slow weekend. */
function busyAt(at: number): number {
  const d = new Date(at), h = d.getHours(), day = d.getDay();
  return day === 0 || day === 6 ? 0.3 : h >= 9 && h < 19 ? 1 : h >= 19 && h < 23 ? 0.5 : 0;
}
/** One night, nine days ago, the desktop was switched off: 23:00 to 07:30. */
function wasOff(at: number, now: number): boolean {
  const n = new Date(now), eve = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 9, 23).getTime();
  return at >= eve && at < eve + 8.5 * HOUR_MS;
}

/** The demo's local models: what each takes in memory and how fast it writes and reads, in tokens a second. */
const LOCAL = {
  coder: { n: "qwen3-coder:30b", b: 18.6 * GB, out: 46, in: 620 },
  big: { n: "qwen3:32b", b: 21.4 * GB, out: 24, in: 310 },
  small: { n: "gemma3:4b", b: 4.9 * GB, out: 88, in: 1_400 },
} as const;
type Local = (typeof LOCAL)[keyof typeof LOCAL];
/** What was loaded at `at`: the coder on weekday mornings and afternoons, the small one in the evening, the big one on every
 *  third afternoon beside it, and until the memory outage of `demoOutages`. Never in the last half hour: the live reading holds none. */
function loadedAt(at: number, now: number): Local[] {
  if (at > now - 30 * 60_000) return [];
  const d = new Date(at), h = d.getHours() + d.getMinutes() / 60, weekday = d.getDay() % 6 !== 0, odd = d.getDate() % 3 === 0;
  const out: Local[] = [];
  if (weekday && ((h >= 9.4 && h < 11.8) || (h >= 14.1 && h < 17.2))) out.push(LOCAL.coder);
  if ((odd && h >= 15.5 && h < 16.4) || (at >= now - 22 * HOUR_MS && at < now - 20 * HOUR_MS)) out.push(LOCAL.big);
  if ((h >= 16 && h < 16.8) || (h >= 19.2 && h < 21.5)) out.push(LOCAL.small);
  return out;
}

/**
 * The demo desktop's record of itself: the lines a real desktop writes once a minute, each a pure function of its minute,
 * cut into steps by the same `machineSteps`. It ends on what the live reading says: 25% CPU, 18 GB available, 148 GB free.
 */
export function demoMachine(from: number, to: number, now: number): MachineHistory {
  const MIN = MACHINE_EVERY_MS, oldest = Math.floor((now - KEPT_DAYS * DAY_MS) / MIN) * MIN;
  const lines: MachineLogLine[] = [];
  for (let at = Math.max(Math.floor((from - MACHINE_GAP_MS) / MIN) * MIN, oldest); at <= Math.min(to + MIN, now); at += MIN) {
    if (wasOff(at, now)) continue;
    const k = at / MIN, busy = busyAt(at), live = at > now - 30 * MIN;
    const wave = (Math.sin(k * 0.021) + Math.sin(k * 0.0067) + 2) / 4, fast = (Math.sin(k * 0.9) + Math.sin(k * 0.37) + 2) / 4;
    const models = loadedAt(at, now);
    let share = 0;
    models.forEach((m, i) => {
      // Asked in bursts; the minutes between them it only sits in memory.
      if ((Math.sin(k * 0.13 + i * 2) + Math.sin(k * 0.047 + i)) / 2 < 0.05) return;
      const writeMs = Math.round(8_000 + 26_000 * fast), readMs = Math.round(2_000 + 7_000 * wave), slow = models.length > 1 ? 0.7 : 1;
      share += (writeMs + readMs) / MIN;
      lines.push({ k: "a", at, m: m.n, q: 1 + Math.round(3 * fast), o: Math.round((writeMs / 1000) * m.out * slow * (0.92 + 0.16 * wave)), om: writeMs, i: Math.round((readMs / 1000) * m.in * slow), im: readMs });
    });
    const held = models.reduce((n, m) => n + m.b, 0), age = (now - at) / DAY_MS, now5 = machineSample(Math.floor(at / STEP_MS));
    // It filled up until the build folders were cleared six days ago, and has been filling since.
    const free = (age <= 6 ? 148 + 4 * age : 104 + 4.4 * (age - 6)) + 0.4 * fast;
    lines.push({
      k: "m", at, t: MEM_TOTAL,
      c: live ? now5.cpuPct : Math.min(100, Math.round(6 + 3 * wave + busy * (12 + 38 * wave + 14 * fast + (Math.sin(k * 0.0131) + Math.sin(k * 0.0047) > 1.6 ? 42 : 0)))),
      g: Math.min(98, Math.round(share * 95 + (k % 7 === 0 ? 3 : 0))), gm: Math.round(1.1 * GB + held),
      u: live ? MEM_TOTAL - now5.memFree : Math.min(62 * GB, Math.round((26 + 13 * busy * (0.6 + 0.4 * wave)) * GB + held)),
      s: Math.round((0.6 + (held > 20 * GB ? 3.2 : 0.8 * busy)) * GB), d: Math.round(free * GB), dt: DISK.totalBytes,
    });
    lines.push({ k: "l", at, ms: models.map((m): LoadedRow => ({ n: m.n, b: m.b, v: m.b })) });
  }
  return { ok: true, ...machineSteps(lines, from, to, Math.min(MACHINE_STEPS, Math.max(1, Math.floor((to - from) / MIN))), now), oldest };
}

/**
 * The demo desktop's agent-count record: a reading every 7 minutes on a fixed grid, the count a
 * pure function of the slot (busy afternoons, quiet nights, a weekend), and nothing before 21 days
 * ago — so stepping back reaches an honest "nothing older".
 */
export function demoAgentCount(from: number, to: number, now: number): AgentCountHistory {
  const STEP = 7 * 60_000;
  const oldest = Math.floor((now - KEPT_DAYS * DAY_MS) / STEP) * STEP;
  const readings: AgentCountReading[] = [];
  for (let k = Math.max(Math.floor(from / STEP) - 1, oldest / STEP); k * STEP < Math.min(to, now); k++) {
    const at = k * STEP;
    if (wasOff(at, now)) continue;
    const busy = busyAt(at);
    const wave = (Math.sin(k * 0.37) + Math.sin(k * 0.11) + 2) / 4;
    const s = Math.round(busy * (1 + 2 * wave));
    const a = Math.round(busy * 9 * wave * wave);
    readings.push({ at, s, a, w: a > 0 && s === 0 ? 1 : Math.round(a / 4) });
  }
  return { ok: true, from, to, ...agentCountSteps(readings, from, to, Math.min(AGENT_STEPS, Math.floor((to - from) / 10_000)), now, STEP + 60_000), oldest };
}

/**
 * The demo desktop's machine readings — what the strip under the status bar draws (CPU and its
 * line, GPU, memory available), as `localrt.sample` frames with no runner and no model.
 *
 * The owner's phone shows that strip on every screen; demo films without it were not the app.
 * Samples sit on a fixed 5 s grid (the real host's poll) and every value is a pure function of
 * the grid slot — no randomness, so a repaint or a second watch never moves a reading. The first watch on a desk back-fills
 * the last two minutes so the line has a shape at once; a renewal sends only the slots since.
 */
import { AGENT_STEPS, DICTATE_MODELS, agentCountSteps, type AgentCountHistory, type AgentCountReading, type DictateModels, type LocalRuntimeSample, type ReachOutageReport } from "@waterplane/shared";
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
    reachable: false,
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

/**
 * The demo desktop's agent-count record: a reading every 7 minutes on a fixed grid, the count a
 * pure function of the slot (busy afternoons, quiet nights, a weekend), and nothing before 21 days
 * ago — so stepping back reaches an honest "nothing older".
 */
export function demoAgentCount(from: number, to: number, now: number): AgentCountHistory {
  const STEP = 7 * 60_000;
  const oldest = Math.floor((now - 21 * 86_400_000) / STEP) * STEP;
  const readings: AgentCountReading[] = [];
  for (let k = Math.max(Math.floor(from / STEP) - 1, oldest / STEP); k * STEP < Math.min(to, now); k++) {
    const at = k * STEP;
    const h = new Date(at).getHours();
    const day = new Date(at).getDay();
    const busy = day === 0 || day === 6 ? 0.3 : h >= 9 && h < 19 ? 1 : h >= 19 && h < 23 ? 0.5 : 0;
    const wave = (Math.sin(k * 0.37) + Math.sin(k * 0.11) + 2) / 4;
    const s = Math.round(busy * (1 + 2 * wave));
    const a = Math.round(busy * 9 * wave * wave);
    readings.push({ at, s, a, w: a > 0 && s === 0 ? 1 : Math.round(a / 4) });
  }
  return { ok: true, from, to, ...agentCountSteps(readings, from, to, Math.min(AGENT_STEPS, Math.floor((to - from) / 10_000)), now, STEP + 60_000), oldest };
}

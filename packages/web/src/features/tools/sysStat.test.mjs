/**
 * The desktop's numbers as a person reads them (`sysStat.ts`).
 *
 * `node --test` runs this straight over the TypeScript, `backlogFilter.ts`'s
 * arrangement. What is pinned here is the set of ways this section can be
 * confidently wrong:
 *
 *  • a bar drawn past the end of the machine it describes;
 *  • a slice nobody measured drawn as a 0-byte segment, which reads as a
 *    measurement of zero rather than as an absent reader;
 *  • the caption leading with "free", which is the figure that said 1.1 GB
 *    about a desktop with 33 GB going spare and started this whole change;
 *  • a pid printed beside a fold of twenty-three processes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";

import {
  absentWords, cpuSplitText, diskRowText, loadText, memNote, memSlices, procFoldText, programRows, rssSumText, slowAgeSec, swapText, tempText,
  uptimeText,
} from "./sysStat.ts";

const GB = 2 ** 30;
const TOTAL = 64 * GB;

const MAC = {
  appBytes: 28 * GB, wiredBytes: 4 * GB, compressedBytes: 0.7 * GB, cachedBytes: 14 * GB,
  usedBytes: 32.7 * GB, availableBytes: 31.3 * GB,
  swapUsedBytes: 8.8 * GB, swapTotalBytes: 10 * GB, source: "vm_stat",
};

test("the bar adds up to the whole machine, and ends in what is available", () => {
  const s = memSlices(MAC, TOTAL);
  assert.deepEqual(s.map((x) => x.key), ["app", "wired", "compressed", "cached", "available"]);
  const sum = s.reduce((n, x) => n + x.bytes, 0);
  assert.equal(sum, TOTAL);
  assert.ok(Math.abs(s.reduce((n, x) => n + x.pct, 0) - 100) < 0.5);
  assert.equal(s.at(-1).key, "available");
});

test("a slice nobody measured is not drawn at all", () => {
  const s = memSlices({ appBytes: 8 * GB, source: "vm_stat" }, TOTAL);
  // No wired, no compressed, no cached — absent readers, not zero-width
  // segments that read as measurements of nothing.
  assert.deepEqual(s.map((x) => x.key), ["app", "available"]);
  assert.equal(memSlices(undefined, TOTAL).length, 0);
  assert.equal(memSlices(MAC, 0).length, 0);
});

test("parts that overshoot the total are clamped, never drawn past the end", () => {
  const s = memSlices({ appBytes: 60 * GB, wiredBytes: 30 * GB, cachedBytes: 30 * GB, source: "vm_stat" }, TOTAL);
  assert.equal(s.reduce((n, x) => n + x.bytes, 0), TOTAL);
  assert.ok(s.every((x) => x.pct <= 100));
  assert.equal(s.find((x) => x.key === "available"), undefined); // nothing left over is nothing drawn
});

test("Linux gets one 'in use' slice, never macOS's vocabulary invented for it", () => {
  const s = memSlices({ usedBytes: 12 * GB, cachedBytes: 17 * GB, availableBytes: 19 * GB, source: "meminfo" }, 32 * GB);
  assert.deepEqual(s.map((x) => x.key), ["used", "cached", "available"]);
  assert.equal(s[0].bytes, 12 * GB);
});

test("the caption leads with AVAILABLE and says what free actually counts", () => {
  const note = memNote(MAC, 1.1 * GB);
  assert.match(note, /available/);
  assert.match(note, /1\.1 GB/); // the number that provoked the question is named, not hidden
  assert.match(note, /nothing has touched/);
  assert.match(memNote({ ...MAC, source: "meminfo" }, 1 * GB), /MemAvailable/);
  assert.equal(memNote(undefined, 0), null);
});

test("swap is said only where there is a swap file, with its share", () => {
  assert.match(swapText(MAC), /8\.8 GB of 10\.0 GB swap in use \(88%\)/);
  assert.equal(swapText({ source: "vm_stat" }), null);
  assert.equal(swapText({ swapTotalBytes: 0, swapUsedBytes: 0, source: "vm_stat" }), null);
});

test("the CPU sentence names its interval — 37% over 4s and over 4m are different claims", () => {
  const t = cpuSplitText({ userPct: 9.1, sysPct: 5.6, idlePct: 85.3, cores: [], spanMs: 5000 });
  assert.match(t, /over the last 5s/);
  assert.doesNotMatch(t, /busy/, "the busy total stands beside it");
  assert.match(t, /9% running programs/);
  assert.match(t, /6% in the kernel/);
  assert.equal(cpuSplitText(undefined), null);
});

test("the load average is described against the cores, never as a percentage", () => {
  const t = loadText({ at: 0, uptimeSec: 60, loadavg: [9.8, 5.9, 5.5], cores: 16 });
  assert.match(t, /^over 1 minute; 5\.90 over 5 and 5\.50 over 15/);
  assert.match(t, /against 16 cores/);
});

test("a fold says how many processes; only a single process says a pid", () => {
  assert.equal(procFoldText({ name: "claude", rssBytes: 1, cpuPct: 1, procs: 23 }), "23 processes");
  assert.equal(procFoldText({ name: "logd", rssBytes: 1, cpuPct: 1, procs: 1, pid: 529 }), "pid 529");
});

test("the process column is explained as overlapping, not as a budget", () => {
  const t = rssSumText(88 * GB, TOTAL);
  assert.match(t, /88\.0 GB of a 64\.0 GB machine/);
  assert.match(t, /must not be added up/);
});

test("a slow reading's age is said only once it is worth saying", () => {
  assert.equal(slowAgeSec(1000, 3000), null); // 2s: noise
  assert.equal(slowAgeSec(1000, 15000), 14);
});

test("an absent temperature stays absent — no dash, no 0°C", () => {
  assert.equal(tempText(undefined), null);
  assert.equal(tempText(Number.NaN), null);
  assert.equal(tempText(61.4), "61°C");
});

test("uptime picks the biggest unit that still says something", () => {
  assert.equal(uptimeText(301639), "3d 11h");
  assert.equal(uptimeText(7300), "2h 1m");
  assert.equal(uptimeText(90), "1m");
  assert.equal(uptimeText(5), "1m");
});

// ── Disks ────────────────────────────────────────────────────────────────────
import { diskLow, diskSize, diskText, diskUsedPct } from "./sysStat.ts";

test("disk sizes switch to TB at 1000 GB and free leads the sentence", () => {
  assert.equal(diskSize(30.9 * GB), "30.9 GB");
  assert.equal(diskSize(2048 * GB), "2.00 TB");
  assert.equal(diskText({ name: "home", path: "/", holds: [], totalBytes: 460 * GB, availBytes: 29 * GB }),
    "29.0 GB free of 460.0 GB");
});

test("a disk bar never draws past the volume", () => {
  assert.equal(diskUsedPct({ name: "x", path: "/", holds: [], totalBytes: 10, availBytes: 12 }), 0);
  assert.equal(diskUsedPct({ name: "x", path: "/", holds: [], totalBytes: 10, availBytes: -5 }), 100);
  assert.equal(diskUsedPct({ name: "x", path: "/", holds: [], totalBytes: 0, availBytes: 0 }), 0);
});

test("nearly full by either measure: 10 GB on any disk, 5% on a big one", () => {
  const v = (t, a) => ({ name: "x", path: "/", holds: [], totalBytes: t * GB, availBytes: a * GB });
  assert.equal(diskLow(v(460, 30)), false);
  assert.equal(diskLow(v(460, 9)), true);
  assert.equal(diskLow(v(4000, 150)), true);   // 3.75%
  assert.equal(diskLow(v(4000, 300)), false);  // 7.5%
});

test("cpuSplitText: Windows' one figure is not split, and the WSL VM's figure says whose it is", () => {
  const base = { userPct: 40, sysPct: 0, idlePct: 60, cores: [], spanMs: 2000 };
  const win = cpuSplitText({ ...base, source: "windows", splitKnown: false });
  assert.match(win, /^Over the last 2s, as Windows counts it/);
  assert.doesNotMatch(win, /kernel,|0% in the kernel/);
  assert.match(cpuSplitText({ ...base, sysPct: 5, source: "wsl-vm" }), /Inside the WSL VM only/);
  assert.doesNotMatch(cpuSplitText({ ...base, sysPct: 5 }), /WSL/);
});

test("the programs using the CPU are rows, busiest first, folded by name, at any load", async () => {
  const { holdTop } = await import("./sysStat.ts");
  const byCpu = [
    { name: "node", cpuPct: 975.4, rssBytes: GB, procs: 12 },
    { name: "kernel_task", cpuPct: 310, rssBytes: GB, procs: 1, pid: 0 },
    { name: "claude", cpuPct: 90, rssBytes: GB, procs: 23 },
    { name: "Chrome", cpuPct: 40, rssBytes: GB, procs: 30 },
  ];
  const held = holdTop([], byCpu, (p) => p.name, 0);
  assert.deepEqual(programRows(byCpu, held, 0).map((r) => [r.name, r.cpu, r.detail]), [
    ["node", "975%", "12 processes · 1.0 GB"], ["kernel_task", "310%", "pid 0 · 1.0 GB"], ["claude", "90%", "23 processes · 1.0 GB"], ["Chrome", "40%", "30 processes · 1.0 GB"],
  ]);
  assert.deepEqual(programRows([], [], 0), []);
});

test("a program that leaves the top stays 30 s, after the leaders, saying when it left", async () => {
  const { holdTop, TOP_HOLD_MS } = await import("./sysStat.ts");
  const row = (name, cpuPct) => ({ name, cpuPct, rssBytes: GB, procs: 1 });
  const key = (p) => p.name;
  let h = holdTop([], [row("a", 90), row("b", 80), row("c", 70), row("d", 10)], key, 0);
  // d overtakes c: c is held, with its current figure (still in the table).
  h = holdTop(h, [row("a", 90), row("b", 80), row("d", 75), row("c", 20)], key, 8000);
  assert.deepEqual(h.map((x) => [x.key, x.inTop, x.current]), [["a", true, true], ["b", true, true], ["d", true, true], ["c", false, true]]);
  assert.deepEqual(programRows([row("a", 90), row("c", 20)], h, 8000).map((r) => [r.name, r.cpu, r.detail]), [["a", "90%", "pid ? · 1.0 GB"], ["c", "20%", "pid ? · 1.0 GB"]], "a row still read needs no word about leaving");
  // Same reading again: idempotent.
  assert.deepEqual(holdTop(h, [row("a", 90), row("b", 80), row("d", 75), row("c", 20)], key, 8000), h);
  // c gone from the table entirely: last figure, said as such.
  h = holdTop(h, [row("a", 90), row("b", 80), row("d", 75)], key, 20000);
  const gone = programRows([row("a", 90), row("b", 80), row("d", 75)], h, 20000);
  assert.deepEqual([gone.length, gone[3].name, gone[3].cpu], [4, "c", "was 20%"]);
  assert.match(gone[3].detail, / · left the top 3 20s ago$/);
  // Past the hold it is dropped.
  h = holdTop(h, [row("a", 90), row("b", 80), row("d", 75)], key, TOP_HOLD_MS);
  assert.deepEqual(h.map((x) => x.key), ["a", "b", "d"]);
  // Back in the top: listed as a leader again, the hold forgotten.
  h = holdTop(h, [row("c", 99), row("a", 90), row("b", 80)], key, TOP_HOLD_MS + 1000);
  assert.deepEqual(h.map((x) => [x.key, x.inTop]), [["c", true], ["a", true], ["b", true], ["d", false]]);
});

test("sessions are named by tab label, busiest first, at any load; a closed one stays, named as such; a held one under 1% says so", async () => {
  const { holdTop, topSessions } = await import("./sysStat.ts");
  const bySession = [
    { sessionId: "a", cpuPct: 492, rssBytes: GB, procs: 4, top: "node" },
    { sessionId: "b", cpuPct: 60, rssBytes: GB, procs: 1, top: "claude" },
  ];
  const labels = { a: "app · tests" };
  const key = (r) => r.sessionId;
  let h = holdTop([], bySession, key, 0);
  assert.deepEqual(topSessions(h, 0, (id) => labels[id]), [
    { id: "a", label: "app · tests", detail: "492% · mostly node · 4 processes", held: false },
    { id: "b", label: "a session no longer open", detail: "60% · mostly claude", held: false },
  ]);
  h = holdTop(h, [bySession[1]], key, 5000);
  assert.deepEqual(topSessions(h, 5000, (id) => labels[id])[1], { id: "a", label: "app · tests", detail: "under 1% · left the top 3 5s ago", held: true });
});

test("a missing reading is said as missing; only a desktop without any such readings is an older version", () => {
  assert.equal(absentWords(null, "its disks"), "No reading of its disks yet.");
  assert.equal(absentWords({ sys: { at: 0, uptimeSec: 1, loadavg: [0, 0, 0], cores: 8 } }, "its disks"), "This desktop sent no reading of its disks.");
  assert.match(absentWords({}, "its disks"), /^This desktop sends no reading of its disks: its .+ is an older version\.$/);
});

test("a disk's row says what stands beside its free figure, and what it holds", () => {
  const v = { name: "home", path: "/", holds: ["repos", "downloads"], totalBytes: 460 * GB, availBytes: 46 * GB };
  assert.equal(diskRowText(v), "of 460.0 GB · 90% used · holds repos, downloads");
  assert.equal(diskRowText({ ...v, holds: [] }), "of 460.0 GB · 90% used");
});

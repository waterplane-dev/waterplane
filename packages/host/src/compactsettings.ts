/**
 * The auto-compact settings sheet's desktop half: read both scopes, PROVE the window with the CLI's
 * own `/context`, read this repo's logs for compactions that contradict the settings, and write a
 * change. The rules and every sentence are `@waterplane/shared`'s `compactsettings.ts`.
 *
 * **The probe** is `claude -p "/context"`: a local command, no request, `total_cost_usd: 0`, ~1.5 s
 * (measured 2026-12-21 on 2.1.353). It drops `runSummaryTask`'s `--setting-sources user` on purpose:
 * the repo's own settings files are what it is asked about. `--no-session-persistence` keeps it out
 * of the conversation list. Should a CLI release ever make it cost money, the reply's own
 * `total_cost_usd` stops it for that version and the sheet says so; it never runs while halted.
 * It runs when a person opens the sheet or writes, never on a timer, and is cached per (cwd, model,
 * CLI binary, the three settings files' mtimes, env), so reopening costs a stat.
 *
 * **Writes** go to the file that decides at that scope: the repo's `.claude/settings.local.json` when
 * it already holds the key (a write to `settings.json` would lose to it), else `.claude/settings.json`;
 * the user's `settings.json` in the CLI's config dir. Containment as `compliance.ts`' `writeAutoCompact`:
 * a fixed relative path on the trusted worktree, realpath-checked, never written through a link.
 */
import { execFile } from "node:child_process";
import { mkdirSync, readFileSync, statSync } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import {
  AUTO_COMPACT_ENV, COMPACT_WINDOW_PROOF, IDLE_COMPACTION_PROOF, compactAlarms, compactCause, compactValuesOf,
  parseContextProbe, resolveIdleCompaction, withCompactEdit,
  type CompactEdit, type CompactEvent, type CompactSettingsDoc, type CompactSettingsReply, type CompactSettingsWrite, type ContextProbe,
} from "@waterplane/shared";
import { claudeBin } from "./backends/claude.js";
import { claudeConfigDir, claudeProjectDir } from "./claudeconfig.js";
import { lastWorkAt } from "./convlog.js";
import { isHalted } from "./halt.js";
import { writeTextAtomicKeepMode } from "./jsonstore.js";
import { contained, inRoot } from "./paths.js";
import { ptyEnv } from "./ptyenv.js";
import { trustRefusal, workspaceTrust } from "./sidecar.js";
import { autoCompactFor, PROJECT_SETTINGS_REL } from "./setupcheck/readers.js";
import { slot } from "./slot.js";

const LOCAL_REL = ".claude/settings.local.json";
const PROBE_TIMEOUT_MS = 20_000;
/** Newest logs read for the detectors, and the largest one read whole. */
const SCAN_FILES = 30;
const SCAN_MAX_BYTES = 40 * 1024 * 1024;

type ProbeResult = { probe: ContextProbe; version: string | null } | { error: string; version: string | null };
interface Caches { probes: Map<string, ProbeResult>; scans: Map<string, { key: string; events: CompactEvent[] }>; paidOn: Set<string> }
const caches = slot<Caches>("compactsettings.caches", { initial: () => ({ probes: new Map(), scans: new Map(), paidOn: new Set() }) });

const readOrNull = (p: string): string | null => { try { return readFileSync(p, "utf8"); } catch { return null; } };
const mtimeOf = (p: string): number | null => { try { return statSync(p).mtimeMs; } catch { return null; } };
const MODEL_RX = /^[A-Za-z0-9.\-_[\]]{1,80}$/;
export const cleanModel = (m: unknown): string | null => (typeof m === "string" && MODEL_RX.test(m) ? m : null);

function run(bin: string, args: string[], cwd: string): Promise<{ out: string; err: string | null }> {
  return new Promise((resolve) => {
    execFile(bin, args, { cwd, env: ptyEnv(), timeout: PROBE_TIMEOUT_MS, maxBuffer: 4 * 1024 * 1024 }, (e, stdout) => {
      resolve({ out: String(stdout ?? ""), err: e ? (e.killed ? "timed out" : e.message.split("\n")[0] ?? "failed") : null });
    });
  });
}

async function cliVersion(bin: string, cwd: string): Promise<string | null> {
  const r = await run(bin, ["--version"], cwd);
  return /^\s*(\d{1,4}\.\d{1,4}\.\d{1,6})/.exec(r.out)?.[1] ?? null;
}

/** Ask the CLI which window it would use here. Cached; never while halted; stops if it ever costs. */
async function probe(cwd: string, model: string | null, files: string[], force: boolean): Promise<ProbeResult> {
  const bin = claudeBin();
  // A headless run loads the folder's own settings (hooks, apiKeyHelper, env) with no trust box. Before
  // the cache, and never cached: answering the box must take effect at once.
  const untrusted = trustRefusal(cwd, await workspaceTrust(cwd));
  if (untrusted) return { error: untrusted, version: await cliVersion(bin, homedir()) };
  const key = [cwd, model ?? "", bin, mtimeOf(bin.includes("/") ? bin : "") ?? "", ...files.map((f) => mtimeOf(f) ?? "-"), process.env[AUTO_COMPACT_ENV] ?? ""].join("|");
  const c = caches.get();
  const hit = c.probes.get(key);
  if (hit && !force) return hit;
  const version = await cliVersion(bin, cwd);
  if (isHalted()) return { error: "everything is halted on this desktop", version };
  if (version && c.paidOn.has(version)) return { error: `on ${version} /context was billed, so it is no longer run`, version };
  const args = ["-p", "/context", "--no-session-persistence", "--output-format", "json", "--tools", "", ...(model ? ["--model", model] : [])];
  const r = await run(bin, args, cwd);
  let res: ProbeResult;
  try {
    const j = JSON.parse(r.out) as { result?: unknown; total_cost_usd?: unknown; is_error?: unknown };
    if (typeof j.total_cost_usd === "number" && j.total_cost_usd > 0 && version) c.paidOn.add(version);
    res = typeof j.result === "string" && j.is_error !== true ? { probe: parseContextProbe(j.result), version } : { error: "the CLI answered with an error", version };
  } catch {
    res = { error: r.err ?? "no answer the host could read", version };
  }
  c.probes.set(key, res);
  if (c.probes.size > 200) c.probes.delete(c.probes.keys().next().value!);
  return res;
}

/** Every compaction in this repo's newest top-level logs, with its cause, size, model and the log's start.
 *  Async: the logs run to gigabytes and every socket shares this loop. A log last written before
 *  `since` holds no conversation begun after it, so it is not read. */
async function scanEvents(cwd: string, since: number, windowFor: (model: string | null) => number | null): Promise<CompactEvent[]> {
  const dir = claudeProjectDir(cwd);
  let names: { p: string; m: number; s: number }[] = [];
  try {
    const all = (await readdir(dir)).filter((n) => n.endsWith(".jsonl"));
    // In batches: thousands of stats at once would queue ahead of everyone else's file reads.
    for (let i = 0; i < all.length; i += 64) {
      await Promise.all(all.slice(i, i + 64).map(async (n) => {
        try { const st = await stat(join(dir, n)); if (st.mtimeMs >= since) names.push({ p: join(dir, n), m: st.mtimeMs, s: st.size }); } catch { /* gone meanwhile */ }
      }));
    }
  } catch { return []; }
  names = names.sort((a, b) => b.m - a.m).slice(0, SCAN_FILES);
  const c = caches.get();
  const out: CompactEvent[] = [];
  for (const f of names) {
    if (f.s > SCAN_MAX_BYTES) continue;
    const key = `${f.m}:${f.s}`;
    const hit = c.scans.get(f.p);
    if (hit && hit.key === key) { out.push(...hit.events); continue; }
    const text = await readFile(f.p, "utf8").catch(() => null);
    if (text == null) continue;
    const lines = text.split("\n");
    const events: CompactEvent[] = [];
    let startAt: number | null = null;
    let model: string | null = null;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      if (startAt === null && line.includes('"timestamp"')) {
        const t = /"timestamp":"([^"]+)"/.exec(line)?.[1];
        const ms = t ? Date.parse(t) : NaN;
        if (Number.isFinite(ms)) startAt = ms;
      }
      if (line.includes('"type":"assistant"')) {
        const m = /"model":"([^"]+)"/.exec(line)?.[1];
        if (m && m !== "<synthetic>") model = m;
      }
      if (!line.includes('"compact_boundary"')) continue;
      let row: { timestamp?: unknown; compactMetadata?: { trigger?: unknown; preTokens?: unknown } };
      try { row = JSON.parse(line); } catch { continue; }
      const at = typeof row.timestamp === "string" ? Date.parse(row.timestamp) : NaN;
      if (!Number.isFinite(at)) continue;
      const before = lastWorkAt(lines, i);
      const pre = row.compactMetadata?.preTokens;
      events.push({
        at, cause: compactCause(row.compactMetadata?.trigger, before === null ? null : at - before),
        preTokens: typeof pre === "number" && Number.isFinite(pre) ? pre : null, startAt, expectedTok: windowFor(model),
      });
    }
    c.scans.set(f.p, { key, events });
    out.push(...events);
  }
  return out;
}

/** The repo file a write at repo scope goes to: local when it already holds a key being written. */
function repoFileFor(wt: string, edit: CompactEdit): string {
  const local = compactValuesOf(readOrNull(join(wt, LOCAL_REL)));
  const holds = (edit.window !== undefined && (local.window !== null || local.perModel.length > 0)) || (edit.idle !== undefined && local.idle !== null);
  return holds ? LOCAL_REL : PROJECT_SETTINGS_REL;
}

export async function readCompactSettings(cwd: string, model: string | null, o: { force?: boolean } = {}): Promise<CompactSettingsDoc> {
  const userFile = join(claudeConfigDir(), "settings.json");
  const localPath = join(cwd, LOCAL_REL);
  const projectPath = join(cwd, PROJECT_SETTINGS_REL);
  const layer = (path: string) => ({ path, text: readOrNull(path) });
  const window = autoCompactFor(cwd, { model });
  const idle = resolveIdleCompaction({ local: layer(localPath), project: layer(projectPath), user: layer(userFile) });
  const env = process.env[AUTO_COMPACT_ENV]?.trim() || null;
  // The repo scope as one: the local file's key beats the committed one's, key by key.
  const loc = compactValuesOf(readOrNull(localPath));
  const proj = compactValuesOf(readOrNull(projectPath));
  const repo = {
    file: loc.window !== null || loc.perModel.length || loc.idle !== null ? LOCAL_REL : PROJECT_SETTINGS_REL,
    window: loc.window ?? proj.window, perModel: loc.perModel.length ? loc.perModel : proj.perModel,
    idle: loc.idle ?? proj.idle, unreadable: loc.unreadable || proj.unreadable,
  };
  const p = await probe(cwd, model, [localPath, projectPath, userFile], o.force === true);
  const expectedTok = window.value.kind === "size" ? window.value.tokens : null;
  const sinceOf = (where: string | undefined) => (where && where !== AUTO_COMPACT_ENV ? mtimeOf(where) : null);
  const windowSince = window.source === "env" ? null : sinceOf(window.where);
  const idleSince = idle.on === false ? sinceOf(idle.where) : null;
  const windowFor = (m: string | null) => {
    const r = autoCompactFor(cwd, { model: m });
    return r.source === "env" ? null : r.value.kind === "size" ? r.value.tokens : null;
  };
  // The older of the two edges: each alarm filters on its own one.
  const edges = [windowSince, idleSince].filter((x): x is number => x != null);
  const events = edges.length ? await scanEvents(cwd, Math.min(...edges), windowFor) : [];
  const since = Math.max(windowSince ?? 0, idleSince ?? 0);
  const recent = events.filter((e) => e.startAt != null && e.startAt >= since);
  return {
    cwd, model, cliVersion: p.version,
    repo,
    user: { file: userFile, ...compactValuesOf(readOrNull(userFile)) },
    window, idle, env,
    probe: "probe" in p ? { ...p.probe, at: Date.now() } : { error: p.error, at: Date.now() },
    alarms: compactAlarms({
      expectedTok, probe: "probe" in p ? p.probe : null, probeError: "error" in p ? p.error : null, env,
      windowSince, idleOff: idle.on === false, idleSince, events, ...(window.ignored ? { ignored: window.ignored } : {}),
    }),
    ...(since > 0 ? { seen: { since, full: recent.filter((e) => e.cause === "full").length, idle: recent.filter((e) => e.cause === "idle").length } } : {}),
    knobs: { window: COMPACT_WINDOW_PROOF, idle: IDLE_COMPACTION_PROOF },
  };
}

/** Write one scope, then read everything back with a fresh probe: the reply's alarms ARE the check. */
export async function writeCompactSettings(w: CompactSettingsWrite): Promise<CompactSettingsReply> {
  const edit: CompactEdit = {};
  if (w.window !== undefined) edit.window = w.window;
  if (w.idle !== undefined) {
    if (!IDLE_COMPACTION_PROOF) return { ok: false, error: "idle compaction is not proven to switch on this CLI, so it is not offered" };
    edit.idle = w.idle;
  }
  if (edit.window === undefined && edit.idle === undefined) return { ok: false, error: "nothing to change" };
  let path: string;
  let within: string | undefined;
  if (w.scope === "repo") {
    const rel = repoFileFor(w.cwd, edit);
    const lexical = contained(w.cwd, rel);
    const p = lexical && inRoot(w.cwd, lexical) ? lexical : null;
    if (!p) return { ok: false, error: `${rel} resolves outside this repo — left as it is` };
    path = p; within = w.cwd;
  } else {
    path = join(claudeConfigDir(), "settings.json");
  }
  const r = withCompactEdit(readOrNull(path), edit);
  if (!r.ok) return { ok: false, error: `${path}: ${r.error}` };
  if (r.changed) {
    try {
      mkdirSync(dirname(path), { recursive: true });
      writeTextAtomicKeepMode(path, r.text, within);
    } catch (e) { return { ok: false, error: String((e as Error).message || e) }; }
  }
  const doc = await readCompactSettings(w.cwd, cleanModel(w.model), { force: true });
  const what = [
    edit.window !== undefined ? (edit.window === null ? "window: inherit" : `window ${edit.window}`) : null,
    edit.idle !== undefined ? (edit.idle === null ? "idle compaction: inherit" : `idle compaction ${edit.idle ? "on" : "off"}`) : null,
  ].filter(Boolean).join(", ");
  const shown = doc.probe && "windowTok" in doc.probe && doc.probe.windowTok != null && doc.alarms.every((a) => a.kind !== "probe-mismatch" && a.kind !== "probe-failed");
  const note = `${r.changed ? "Wrote" : "Already set:"} ${what} in ${path}.${edit.window !== undefined && shown ? " The CLI reports the new window." : ""}`;
  return { ok: true, doc, note };
}

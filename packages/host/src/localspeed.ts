/**
 * **How fast the local model is going**, off the runner's own log.
 *
 * `/api/ps` publishes no throughput, but ollama's `server.log` does, at the default level: about
 * every three seconds while a request runs (`tg_3s = 44.23 t/s`, and the prompt's own progress
 * before that), and once more when it ends (`eval time = … / 474 tokens`). So every figure here is
 * the RUNNER's measurement, never bytes over wall clock.
 *
 * **Whose speed it is.** The speed lines name no model. They are tied to one only while exactly one
 * is resident AND the newest server start in what was read loaded that model's own file (the blob in
 * its `--model` argument against `/api/show`'s `FROM`). Anything else is ABSENT.
 *
 * Cost: one `stat` and the log's new bytes per watched sample; nothing while nobody watches.
 */
import { open, stat } from "node:fs/promises";
import type { LoadedModel, RunnerSpeed } from "@waterplane/shared";
import { ollamaUrl } from "./localrt.js";
import { ollamaLogPath } from "./localusage.js";

/** Read back this far on the first look, and never more than this in one sample. */
const TAIL = 512 * 1024;
/** How far back the newest server start is looked for, once, when the tail does not hold it. */
const START_BACK = 32 * 1024 * 1024;
/** An answer shorter than this says nothing about speed. */
const MIN_GEN_TOK = 10;

const START_RE = /msg="starting llama-server".*?--model \S*?sha256-([0-9a-f]{16,})/;
const TASK_RE = /\| task (\d+) \|/;
const WRITING_RE = /n_gen =\s*\d+, tg =\s*[\d.]+ t\/s, tg_3s =\s*([\d.]+) t\/s/;
const READING_RE = /prompt processing, n_tokens =\s*\d+, progress = ([\d.]+), t =\s*[\d.]+ s \/ ([\d.]+) tokens per second/;
const EVAL_RE = /\|\s+eval time =\s*([\d.]+) ms \/\s*(\d+) tokens/;
const CANCEL_RE = /\bcancel task, id_task = (\d+)/;
const GIN_RE = /^\[GIN\] (\d{4})\/(\d\d)\/(\d\d) - (\d\d):(\d\d):(\d\d) \|.*\bPOST\b/;

/** The log's lines, folded into "what is it doing now, and how fast was the last answer". Pure. */
export class SpeedLog {
  /** The model file the newest server start loaded; null = no start was read. */
  blob: string | null = null;
  private now: { task: string; speed: RunnerSpeed } | null = null;
  private last: RunnerSpeed | null = null;

  line(l: string): void {
    const start = START_RE.exec(l);
    if (start) { this.clear(); this.blob = start[1] ?? null; return; }
    const gone = CANCEL_RE.exec(l)?.[1];
    if (gone !== undefined) { if (this.now?.task === gone) this.now = null; return; }
    if (l.startsWith("[GIN]")) {
      // The speed lines carry no clock; the access line that closes the request does.
      const g = this.last && this.last.at === undefined ? GIN_RE.exec(l) : null;
      if (g && this.last) this.last = { ...this.last, at: new Date(+g[1]!, +g[2]! - 1, +g[3]!, +g[4]!, +g[5]!, +g[6]!).getTime() };
      return;
    }
    const task = TASK_RE.exec(l)?.[1];
    if (task === undefined) return;
    let m: RegExpExecArray | null;
    if ((m = WRITING_RE.exec(l))) this.set(task, { phase: "writing", tokPerSec: Number(m[1]) });
    else if ((m = READING_RE.exec(l))) this.set(task, { phase: "reading", tokPerSec: Number(m[2]), pct: Math.round(Number(m[1]) * 100) });
    else if ((m = EVAL_RE.exec(l))) {
      const ms = Number(m[1]), tok = Number(m[2]);
      if (ms > 0 && tok >= MIN_GEN_TOK) this.last = { phase: "done", tokPerSec: tok / (ms / 1000) };
      if (this.now?.task === task) this.now = null;
    } else if (l.includes("stop processing") && this.now?.task === task) this.now = null;
  }

  private set(task: string, speed: RunnerSpeed): void {
    if (Number.isFinite(speed.tokPerSec) && speed.tokPerSec > 0) this.now = { task, speed };
  }

  clear(): void { this.now = null; this.last = null; }
  reading(): RunnerSpeed | null { return this.now?.speed ?? this.last; }
}

/** `/api/show`'s answer → the model file's hash, or null. */
export function blobOf(doc: unknown): string | null {
  const mf = (doc as { modelfile?: unknown } | null)?.modelfile;
  return typeof mf === "string" ? (/^FROM\s+\S*sha256-([0-9a-f]{16,})\s*$/m.exec(mf)?.[1] ?? null) : null;
}

/** The newest server start before `end`, read backwards a megabyte at a time (an overlap keeps a cut line whole). */
async function startBefore(file: string, end: number): Promise<string | null> {
  const STEP = 1024 * 1024, OVERLAP = 4096;
  const fh = await open(file, "r");
  try {
    for (let to = end; to > 0 && end - to < START_BACK; to -= STEP) {
      const from = Math.max(0, to - STEP);
      const b = Buffer.alloc(Math.min(end, to + OVERLAP) - from);
      const { bytesRead } = await fh.read(b, 0, b.length, from);
      const i = b.subarray(0, bytesRead).lastIndexOf('msg="starting llama-server"');
      const sha = i < 0 ? undefined : START_RE.exec(b.toString("utf8", i, Math.min(bytesRead, i + OVERLAP)))?.[1];
      if (sha) return sha;
    }
    return null;
  } finally { await fh.close(); }
}

async function fetchBlob(name: string): Promise<string | null> {
  const res = await fetch(`${ollamaUrl()}/api/show`, {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ model: name }), signal: AbortSignal.timeout(1500),
  });
  return res.ok ? blobOf(await res.json()) : null;
}

/** One reader per host: it keeps its place in the log between samples. */
export function createSpeedReader(deps: { file?: () => string | null; blob?: (name: string) => Promise<string | null> } = {}) {
  const fileOf = deps.file ?? (() => { const w = ollamaLogPath(); return "file" in w ? w.file : null; });
  const askBlob = deps.blob ?? fetchBlob;
  const blobs = new Map<string, string>();
  let log = new SpeedLog();
  let at: { ino: number; offset: number } | null = null;

  async function catchUp(file: string): Promise<void> {
    const st = await stat(file);
    if (at && (at.ino !== st.ino || st.size < at.offset)) { at = null; log = new SpeedLog(); }
    let from = at?.offset ?? Math.max(0, st.size - TAIL);
    if (st.size - from > TAIL) { from = st.size - TAIL; log = new SpeedLog(); } // too far behind to follow
    if (from > 0 && log.blob === null) log.blob = await startBefore(file, from);
    if (st.size > from) {
      const fh = await open(file, "r");
      try {
        const b = Buffer.alloc(st.size - from);
        const { bytesRead } = await fh.read(b, 0, b.length, from);
        const end = b.subarray(0, bytesRead).lastIndexOf(10) + 1; // a partial last line waits
        for (const l of b.toString("utf8", 0, end).split("\n")) log.line(l);
        from += end;
      } finally { await fh.close(); }
    }
    at = { ino: st.ino, offset: from };
  }

  let busy: Promise<unknown> = Promise.resolve();
  const read = async (models: LoadedModel[]): Promise<LoadedModel[]> => {
    try {
      const file = fileOf();
      if (!file || models.length === 0) return models;
      await catchUp(file);
      const only = models.length === 1 ? models[0] : undefined;
      // Two at once: their lines cannot be told apart, now or after one of them has gone.
      if (!only) { log.clear(); return models; }
      const speed = log.reading();
      if (!speed || log.blob === null) return models;
      const known = blobs.get(only.name) ?? await askBlob(only.name);
      if (!known) return models;
      blobs.set(only.name, known);
      if (known !== log.blob) return models;
      return [{ ...only, speed }];
    } catch { return models; }
  };
  // Two watchers' samples may overlap; the place in the log is one.
  return (models: LoadedModel[]): Promise<LoadedModel[]> => {
    const next = busy.then(() => read(models));
    busy = next;
    return next;
  };
}

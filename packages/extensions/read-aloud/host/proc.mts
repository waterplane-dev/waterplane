/**
 * The one way read aloud starts a program: no shell, a bounded reply, a time limit, and a list of what is
 * running so that switching the extension off (or the daemon exiting) can end all of it at once.
 *
 * The environment is always the caller's own short one, never the daemon's, which holds keys and tokens.
 * What a program wrote to stderr is handed back to the caller only; it may quote the text it was given, so no
 * caller puts it in a sentence or a log.
 */
import { spawn, type ChildProcess } from "node:child_process";

export interface ProgramRun {
  /** The exit code; null when it was killed or never started. */
  readonly code: number | null;
  readonly signal: NodeJS.Signals | null;
  readonly stdout: Buffer;
  /** The first 8 KB of stderr, for recognising a known failure. May quote the text: never shown, never logged. */
  readonly stderr: string;
  /** Why it was ended from here, if it was. */
  readonly ended: "time" | "size" | "stopped" | null;
  /** The errno of a program that could not be started (`ENOENT`, `EACCES`). */
  readonly spawnError: string | null;
}

export interface ProgramOpts {
  readonly env: NodeJS.ProcessEnv;
  readonly cwd: string;
  readonly timeoutMs: number;
  /** Bytes of stdout after which the program is ended. */
  readonly maxBytes?: number;
  readonly input?: string;
  readonly signal?: AbortSignal;
}

const STDERR_KEEP = 8 * 1024;

export class Programs {
  private readonly running = new Set<ChildProcess>();

  /** Run `bin args`. Resolves when the program is gone, never rejects. */
  run(bin: string, args: readonly string[], o: ProgramOpts): Promise<ProgramRun> {
    return new Promise((resolve) => {
      const out: Buffer[] = [];
      let size = 0, stderr = "", ended: ProgramRun["ended"] = null, spawnError: string | null = null;
      const done = (code: number | null, signal: NodeJS.Signals | null) =>
        resolve({ code, signal, stdout: Buffer.concat(out), stderr, ended, spawnError });
      if (o.signal?.aborted) { ended = "stopped"; done(null, null); return; }
      const child = spawn(bin, [...args], { env: o.env, cwd: o.cwd, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
      this.running.add(child);
      const end = (why: NonNullable<ProgramRun["ended"]>) => { ended ??= why; child.kill("SIGKILL"); };
      const timer = setTimeout(() => end("time"), o.timeoutMs);
      const onStop = () => end("stopped");
      o.signal?.addEventListener("abort", onStop, { once: true });
      // Out of file descriptors, node hands back a child with no pipes at all; its "error" follows.
      child.stdout?.on("data", (d: Buffer) => {
        size += d.length;
        if (size > (o.maxBytes ?? 1 << 20)) end("size"); else out.push(d);
      });
      child.stderr?.on("data", (d: Buffer) => { if (stderr.length < STDERR_KEEP) stderr += d.toString("utf8").slice(0, STDERR_KEEP - stderr.length); });
      child.on("error", (e: NodeJS.ErrnoException) => { spawnError ??= e.code ?? "unknown"; if (child.pid === undefined) finish(null, null); });
      // A program that exits without reading its input closes the pipe under the write.
      child.stdin?.on("error", () => undefined);
      child.stdin?.end(o.input ?? "");
      let over = false;
      const finish = (code: number | null, signal: NodeJS.Signals | null) => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        o.signal?.removeEventListener("abort", onStop);
        this.running.delete(child);
        done(code, signal);
      };
      child.on("close", finish);
    });
  }

  /** End everything that runs, at once and without waiting: the daemon is exiting or the extension went off. */
  killAll(): void {
    for (const child of this.running) child.kill("SIGKILL");
  }
}

/**
 * Lines of an append-only log from a point in TIME on, without ever holding the file: a Claude Code session log
 * reaches 150 MB and this runs in the daemon that pumps every PTY. The start is found by galloping back from the
 * end (1, 2, 4 … MB) and reading one record's time there; the rest is streamed in `CHUNK` reads, giving the event
 * loop back at least every `SLICE_MS`.
 */
import type { FileHandle } from "node:fs/promises";

/** One read. Also the longest stretch of bytes turned into text at once. */
const CHUNK = 1024 * 1024;
/** Work done between two turns of the event loop. */
const SLICE_MS = 20;
/** How far from the end a log is read at all, however old the asked-for start is. */
export const LOG_REACH = 256 * 1024 * 1024;
/** A line longer than this is not a prompt or an answer (a picture in a tool result): dropped unread. */
const LINE_MAX = 8 * 1024 * 1024;

export const yieldLoop = (): Promise<void> => new Promise((r) => { setImmediate(r); });

/** Hands the loop back when this stretch of work has run for `SLICE_MS`. */
export class Breather {
  private since = performance.now();
  /** Await only when it is time: an `await` per line would cost more than the lines. */
  due(): boolean { return performance.now() - this.since >= SLICE_MS; }
  async rest(): Promise<void> { await yieldLoop(); this.since = performance.now(); }
}

/** The time of the first whole record at or after `pos`, or null when none is found within a few chunks. */
async function timeAt(fh: FileHandle, pos: number, size: number): Promise<number | null> {
  const buf = Buffer.alloc(256 * 1024);
  let text = "";
  for (let at = pos, i = 0; at < size && i < 8; i++) {
    const { bytesRead } = await fh.read(buf, 0, buf.length, at);
    if (!bytesRead) break;
    at += bytesRead;
    text += buf.toString("latin1", 0, bytesRead); // only a timestamp is read here, and that is ASCII
    const lines = text.split("\n");
    // The first piece is the tail of a line that began before `pos`; the last may not be whole yet.
    for (const ln of lines.slice(pos === 0 ? 0 : 1, -1)) {
      try {
        const t = Date.parse(String((JSON.parse(ln) as { timestamp?: unknown }).timestamp ?? ""));
        if (Number.isFinite(t)) return t;
      } catch { /* not a record */ }
    }
  }
  return null;
}

/** An offset whose records are older than `from`, as near the end as a few reads can tell. 0 = the whole file. */
export async function startBefore(fh: FileHandle, size: number, from: number, back = CHUNK): Promise<number> {
  const floor = Math.max(0, size - LOG_REACH);
  for (let d = back; size - d > floor; d *= 2) {
    const t = await timeAt(fh, size - d, size);
    if (t !== null && t < from) return size - d;
  }
  return floor;
}

/** Every whole line from `start` to `size`, handed to `onLine`; a line cut by `start` is dropped. `false` stops the read. */
export async function eachLine(fh: FileHandle, start: number, size: number, onLine: (line: string) => boolean | void): Promise<void> {
  const buf = Buffer.alloc(CHUNK), breather = new Breather();
  let held: Buffer[] = [], heldBytes = 0, skipping = start > 0;
  for (let at = start; at < size;) {
    const { bytesRead } = await fh.read(buf, 0, Math.min(buf.length, size - at), at);
    if (!bytesRead) break;
    at += bytesRead;
    let from = 0;
    for (let nl = buf.indexOf(10, 0); nl !== -1 && nl < bytesRead; nl = buf.indexOf(10, from)) {
      if (!skipping) {
        const line = held.length ? Buffer.concat([...held, buf.subarray(from, nl)]).toString("utf8") : buf.toString("utf8", from, nl);
        if (onLine(line) === false) return;
        if (breather.due()) await breather.rest();
      }
      held = []; heldBytes = 0; skipping = false;
      from = nl + 1;
    }
    if (from < bytesRead && !skipping) {
      heldBytes += bytesRead - from;
      if (heldBytes > LINE_MAX) { held = []; heldBytes = 0; skipping = true; }
      else held.push(Buffer.from(buf.subarray(from, bytesRead)));
    }
    await yieldLoop();
  }
  // The last record of a log that does not end in a newline yet is half a write: left for the next read.
}

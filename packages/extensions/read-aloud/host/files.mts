/**
 * What read aloud keeps on this desktop's disk, all of it under `api.dataDir`: the program, the model, the
 * voices, and a `tmp` folder every half-made file lives in.
 *
 * An installed file carries the first eight characters of its pinned sha256 in its name, so a release that pins
 * a new model of the same size is never mistaken for the old one. A download becomes an installed file only by a
 * rename after its size and sha256 matched, so "it is there" can be read off the disk without hashing 219 MB on
 * every look. `tmp` is emptied at start: whatever is in it was left by a run that is gone.
 */
import { createHash, randomBytes } from "node:crypto";
import { chmod, lstat, mkdir, open, readdir, rename, rm, stat, statfs } from "node:fs/promises";
import { dirname, join } from "node:path";
import { existsSync } from "node:fs";
import type { PinnedFile } from "../shared/voices.mjs";
import type { Programs } from "./proc.mjs";
import { Refusal } from "./refusal.mjs";

/** Disk kept free whatever is downloaded: a full disk on this desktop ends the phone's connection to it. */
export const KEEP_FREE_BYTES = 2 * 1024 * 1024 * 1024;
const IDLE_MS = 60_000;
const DEADLINE_MS = 60 * 60_000;
const UNPACK_MS = 60_000;

export interface Layout {
  readonly root: string;
  readonly program: string;
  readonly model: string;
  readonly voices: string;
  readonly tmp: string;
  readonly config: string;
}
export const layoutOf = (dataDir: string): Layout => ({
  root: dataDir,
  program: join(dataDir, "program"),
  model: join(dataDir, "model"),
  voices: join(dataDir, "voices"),
  tmp: join(dataDir, "tmp"),
  config: join(dataDir, "config.json"),
});
/** The folders `remove` deletes and `diskBytes` counts. The choice in `config.json` stays. */
export const ownFolders = (l: Layout): readonly string[] => [l.program, l.model, l.voices, l.tmp];

const short = (f: PinnedFile): string => f.sha256.slice(0, 8);
/** `alba.safetensors` -> `alba.4206b719.safetensors`. */
export function pinnedName(f: PinnedFile): string {
  const dot = f.file.lastIndexOf(".");
  return `${f.file.slice(0, dot)}.${short(f)}${f.file.slice(dot)}`;
}
/** The folder inside the archive, which is the archive's name without its ending. */
export const programStem = (f: PinnedFile): string => f.file.replace(/\.tar\.gz$/, "");
export const programDir = (l: Layout, f: PinnedFile): string => join(l.program, `${programStem(f)}.${short(f)}`);
export const programPath = (l: Layout, f: PinnedFile): string => join(programDir(l, f), "pocket-tts");
export const modelPath = (l: Layout, f: PinnedFile): string => join(l.model, pinnedName(f));
export const voicePath = (l: Layout, f: PinnedFile): string => join(l.voices, pinnedName(f));

/** Bytes in words: `233 MB`, `2.1 GB`. */
export const sizeWords = (n: number): string => n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`;
const span = (ms: number): string => ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} seconds` : `${Math.round(ms / 60_000)} minutes`;

/** A folder only this user can read, made if it is not there. */
export async function privateDir(path: string): Promise<void> {
  await mkdir(path, { recursive: true, mode: 0o700 });
  await chmod(path, 0o700);
}

/** Is a whole file of exactly this size there? (Never a link: nothing here makes one.) */
export async function hasFile(path: string, bytes?: number): Promise<boolean> {
  try { const s = await lstat(path); return s.isFile() && (bytes === undefined ? s.size > 0 : s.size === bytes); } catch { return false; }
}

/** Bytes under `path`, 0 when it is not there. */
export async function folderBytes(path: string): Promise<number> {
  let sum = 0;
  let entries;
  try { entries = await readdir(path, { withFileTypes: true }); } catch { return 0; }
  for (const e of entries) {
    const p = join(path, e.name);
    if (e.isDirectory()) sum += await folderBytes(p);
    else { try { sum += (await lstat(p)).size; } catch { /* gone since the listing */ } }
  }
  return sum;
}

/** Empty `tmp`: at start, when nothing of this process is in it yet. */
export async function sweepTmp(l: Layout): Promise<void> {
  let names: string[];
  try { names = await readdir(l.tmp); } catch { return; }
  for (const n of names) await rm(join(l.tmp, n), { recursive: true, force: true }).catch(() => undefined);
}

/** Delete what an older release pinned and this one does not know: it can never be used again. */
export async function sweepUnpinned(l: Layout, keep: ReadonlySet<string>): Promise<void> {
  for (const dir of [l.program, l.model, l.voices]) {
    let names: string[];
    try { names = await readdir(dir); } catch { continue; }
    for (const n of names) if (!keep.has(join(dir, n))) await rm(join(dir, n), { recursive: true, force: true }).catch(() => undefined);
  }
}

/** Free bytes on the volume that holds `path` (its nearest folder that exists). */
export async function freeBytes(path: string): Promise<number> {
  let p = path;
  while (!existsSync(p) && dirname(p) !== p) p = dirname(p);
  const s = await statfs(p);
  return Number(s.bavail) * Number(s.bsize);
}

/** The refusal when a download would eat into what is kept free, with the numbers; null when there is room. */
export function diskRefusal(free: number, need: number, keep = KEEP_FREE_BYTES): string | null {
  if (free >= need + keep) return null;
  return `Not enough free disk space: this needs ${sizeWords(need)} plus ${sizeWords(keep)} kept free, but only ${sizeWords(free)} is free. Free some space and try again.`;
}

export interface DownloadOpts {
  readonly file: PinnedFile;
  readonly dest: string;
  readonly tmp: string;
  readonly signal?: AbortSignal;
  readonly onProgress?: (done: number) => void;
  /** No bytes for this long ends it (default 60 s). */
  readonly idleMs?: number;
  /** Overall limit (default 60 minutes). */
  readonly deadlineMs?: number;
}

/**
 * Stream one pinned file into `tmp`, hashing as it goes, and rename it onto `dest` only when its size and sha256
 * both match. Any failure ends the request, removes the temp file and throws a sentence.
 */
export async function downloadVerified(o: DownloadOpts): Promise<void> {
  const { url, bytes, sha256 } = o.file;
  await privateDir(o.tmp);
  await privateDir(dirname(o.dest));
  const part = join(o.tmp, `${randomBytes(8).toString("hex")}.part`);
  const ac = new AbortController();
  let why: string | null = null;
  const stop = (m: string) => { why ??= m; ac.abort(); };
  const idleMs = o.idleMs ?? IDLE_MS, deadlineMs = o.deadlineMs ?? DEADLINE_MS;
  const idle = setTimeout(() => stop(`The download stalled: nothing arrived for ${span(idleMs)}. Try again.`), idleMs);
  const deadline = setTimeout(() => stop(`The download took longer than ${span(deadlineMs)}. Try again.`), deadlineMs);
  const onStop = () => stop("The download was stopped.");
  o.signal?.addEventListener("abort", onStop, { once: true });
  if (o.signal?.aborted) onStop();
  let out: Awaited<ReturnType<typeof open>> | null = null;
  try {
    let res: Response;
    try { res = await fetch(url, { redirect: "follow", signal: ac.signal }); }
    catch { throw new Refusal(`The download could not start: this desktop could not reach ${new URL(url).host}. Check its internet connection and try again.`); }
    if (!res.ok || !res.body) { void res.body?.cancel().catch(() => undefined); throw new Refusal(`${new URL(url).host} answered ${res.status} instead of the file. Try again later.`); }
    out = await open(part, "wx", 0o600);
    const hash = createHash("sha256");
    const reader = res.body.getReader();
    let done = 0;
    for (;;) {
      let chunk: Awaited<ReturnType<typeof reader.read>>;
      try { chunk = await reader.read(); } catch { throw new Refusal("The download was cut off. Try again."); }
      if (chunk.done) break;
      idle.refresh();
      done += chunk.value.length;
      if (done > bytes) throw new Refusal("The downloaded file is larger than it should be, so it was thrown away. Try again.");
      hash.update(chunk.value);
      try { await out.appendFile(chunk.value); }
      catch (e) { throw new Refusal((e as NodeJS.ErrnoException).code === "ENOSPC" ? "The disk of this desktop ran full during the download. Free some space and try again." : "The download could not be written to this desktop's disk. Try again."); }
      o.onProgress?.(done);
    }
    if (why) throw new Refusal(why);
    if (done !== bytes) throw new Refusal(`The downloaded file is ${done} bytes and should be ${bytes}, so it was thrown away. Try again.`);
    if (hash.digest("hex") !== sha256) throw new Refusal("The downloaded file did not match its published checksum, so it was thrown away. Try again.");
    await out.sync();
    await out.close();
    out = null;
    await rename(part, o.dest);
  } catch (e) {
    ac.abort();
    await out?.close().catch(() => undefined);
    await rm(part, { force: true });
    throw why ? new Refusal(why) : e;
  } finally {
    clearTimeout(idle);
    clearTimeout(deadline);
    o.signal?.removeEventListener("abort", onStop);
  }
}

/**
 * Take the one program out of its verified archive and put it in place. The system's `tar` is asked for exactly
 * `<stem>/pocket-tts`, into a fresh folder; what came out must be that one ordinary file and nothing else, no link
 * among its names, and only then does its folder move to where it is run from.
 */
export async function unpackProgram(programs: Programs, archive: string, file: PinnedFile, l: Layout, signal?: AbortSignal): Promise<void> {
  const stem = programStem(file);
  const fresh = join(l.tmp, `${randomBytes(8).toString("hex")}.unpack`);
  await privateDir(l.tmp);
  await privateDir(fresh);
  try {
    const r = await programs.run("tar", ["-xzf", archive, "-C", fresh, "--no-same-owner", "--no-same-permissions", `${stem}/pocket-tts`], {
      // tar finds gzip on this PATH; the person's own comes last for systems that keep neither in /usr/bin.
      env: { PATH: `/usr/bin:/bin:${process.env.PATH ?? ""}`, LC_ALL: "C" }, cwd: fresh, timeoutMs: UNPACK_MS, ...(signal ? { signal } : {}),
    });
    if (r.ended === "stopped") throw new Refusal("The set-up was stopped.");
    if (r.spawnError) throw new Refusal("The downloaded program could not be unpacked: this desktop has no tar.");
    const bad = new Refusal("The downloaded program's archive does not hold what it should, so it was not installed.");
    const dir = join(fresh, stem), bin = join(dir, "pocket-tts");
    if (r.code !== 0) throw bad;
    const top = await readdir(fresh), inner = await lstat(dir).then((s) => s.isDirectory() ? readdir(dir) : [], () => []);
    if (top.join() !== stem || inner.join() !== "pocket-tts") throw bad;
    const s = await lstat(bin);
    if (!s.isFile() || s.nlink !== 1 || s.size === 0) throw bad;
    await chmod(bin, 0o755);
    await chmod(dir, 0o700);
    await privateDir(l.program);
    await rm(programDir(l, file), { recursive: true, force: true });
    await rename(dir, programDir(l, file));
  } finally {
    await rm(fresh, { recursive: true, force: true });
  }
}

/** Is this an executable file? (Looks, never runs it.) */
export async function isExecutable(path: string): Promise<boolean> {
  try { const s = await stat(path); return s.isFile() && (s.mode & 0o111) !== 0; } catch { return false; }
}

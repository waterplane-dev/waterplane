/**
 * One sound, small enough for the phone: AAC in an m4a where this desktop has an encoder (`afconvert` comes with
 * macOS, `ffmpeg` when it is on the PATH), else 8-bit mu-law made here, which the phone wraps into a WAV itself.
 *
 * A clip answers one `plugin.call`, whose reply may be 512 KB. AAC at 48 kbit/s is about 8 KB of base64 a second,
 * so a minute fits. Mu-law at 24 kHz is 32 KB a second, 16 s, and `SAY_MAX_CHARS` read slowly takes over 20: a
 * sound that would not fit is sent at half its rate (12 kHz, speech as a good phone call has it), which holds 32 s.
 * What still does not fit is refused in words, never cut.
 *
 * The encoder gets samples only, never the text. Its temp files are gone when a clip returns, whatever happened; `file`
 * writes where it is told, and its caller removes what it does not keep.
 */
import { randomBytes } from "node:crypto";
import { open, readFile, rm, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import type { Clip } from "../shared/wire.mjs";
import { isExecutable, privateDir } from "./files.mjs";
import type { Programs } from "./proc.mjs";
import { Refusal } from "./refusal.mjs";
import { soundMs, writeWav, type Sound } from "./wav.mjs";

/** The host refuses a reply over 512 KB of JSON; this leaves room for the fields around the sound. */
export const CLIP_B64_MAX = 510 * 1024;
export const AAC_BITS = 48_000;
const ENCODE_MS = 15_000;
/** A whole file can be an hour of sound. */
const FILE_MS = 10 * 60_000;
const LOWEST_RATE = 8000;
/** `afconvert` refuses 8000 and 11025 Hz at `AAC_BITS`; such a clip goes as mu-law, which is small at that rate. */
const AAC_LOWEST_RATE = 16_000;
/** Could not be started for want of something that comes back. */
const PASSING = new Set(["EMFILE", "ENFILE", "ENOMEM", "EAGAIN"]);
/** After this many failures of the encoder itself in a row the encoder is left alone until the next start. */
const GIVE_UP = 3;

const b64Length = (bytes: number): number => Math.ceil(bytes / 3) * 4;

export interface EncoderProgram { readonly bin: string; readonly args: (from: string, to: string) => string[] }
const afconvert = (bin: string): EncoderProgram => ({ bin, args: (from, to) => ["-f", "m4af", "-d", "aac", "-b", String(AAC_BITS), "-s", "0", from, to] });
const ffmpeg = (bin: string): EncoderProgram => ({ bin, args: (from, to) => ["-nostdin", "-hide_banner", "-loglevel", "error", "-y", "-i", from, "-vn", "-c:a", "aac", "-b:a", String(AAC_BITS), "-movflags", "+faststart", to] });

/** The encoder this desktop has, by looking at files only: macOS's own first, then `ffmpeg` on `path`. */
export async function findEncoder(platform: NodeJS.Platform = process.platform, path = process.env.PATH ?? ""): Promise<EncoderProgram | null> {
  if (platform === "darwin" && await isExecutable("/usr/bin/afconvert")) return afconvert("/usr/bin/afconvert");
  for (const dir of path.split(delimiter)) {
    if (dir.startsWith("/") && await isExecutable(join(dir, "ffmpeg"))) return ffmpeg(join(dir, "ffmpeg"));
  }
  return null;
}

/** One 16-bit sample as G.711 mu-law. */
export function ulawByte(v: number): number {
  const sign = v < 0 ? 0x80 : 0;
  const m = Math.min(Math.abs(v), 32635) + 0x84;
  const exp = 31 - Math.clz32(m) - 7;
  return ~(sign | (exp << 4) | ((m >> (exp + 3)) & 0x0f)) & 0xff;
}

/** A 63-tap low-pass at a quarter of the rate: what must be gone before every second sample is dropped. */
const HALF_BAND = (() => {
  const n = 63, mid = (n - 1) / 2, cut = 0.23;
  const taps = Array.from({ length: n }, (_, i) => {
    const x = i - mid;
    const sinc = x === 0 ? 2 * cut : Math.sin(2 * Math.PI * cut * x) / (Math.PI * x);
    return sinc * (0.54 - 0.46 * Math.cos((2 * Math.PI * i) / (n - 1)));
  });
  const sum = taps.reduce((a, b) => a + b, 0);
  return taps.map((t) => t / sum);
})();

export function halfRate(s: Sound): Sound {
  const mid = (HALF_BAND.length - 1) / 2, src = s.samples;
  const out = new Int16Array(Math.ceil(src.length / 2));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let k = 0; k < HALF_BAND.length; k++) sum += HALF_BAND[k]! * (src[i * 2 + k - mid] ?? 0);
    out[i] = Math.max(-32768, Math.min(32767, Math.round(sum)));
  }
  return { samples: out, rate: s.rate / 2 };
}

/** The sound as mu-law, at half its rate as often as it takes to fit in `maxB64`. */
export function toUlaw(s: Sound, maxB64 = CLIP_B64_MAX): { rate: number; bytes: Buffer } {
  let x = s;
  while (b64Length(x.samples.length) > maxB64 && x.rate % 2 === 0 && x.rate / 2 >= LOWEST_RATE) x = halfRate(x);
  return { rate: x.rate, bytes: Buffer.from(Uint8Array.from(x.samples, ulawByte)) };
}

export interface Encoder {
  encode(s: Sound, signal?: AbortSignal): Promise<Clip>;
  /** AAC into the file `to` (its name ends in .m4a). False when this desktop cannot: nothing usable is at `to`. */
  file(s: Sound, to: string, signal?: AbortSignal): Promise<boolean>;
}

export function createEncoder(o: { programs: Programs; tmp: string; find?: () => Promise<EncoderProgram | null>; log(m: string): void }): Encoder {
  let found: Promise<EncoderProgram | null> | null = null;
  let failures = 0;

  /** AAC of `s` into `to`; else "encoder" when the encoder is at fault, and "disk" when our own files were. */
  const aac = async (p: EncoderProgram, s: Sound, to: string, timeoutMs: number, signal?: AbortSignal): Promise<"ok" | "encoder" | "disk"> => {
    const from = join(o.tmp, `${randomBytes(8).toString("hex")}.wav`);
    try {
      await privateDir(o.tmp);
      await writeFile(from, writeWav(s), { mode: 0o600, flag: "wx" });
      const r = await o.programs.run(p.bin, p.args(from, to), { env: { PATH: "/usr/bin:/bin", HOME: o.tmp, TMPDIR: o.tmp }, cwd: o.tmp, timeoutMs, ...(signal ? { signal } : {}) });
      if (r.code !== 0) return PASSING.has(r.spawnError ?? "") ? "disk" : "encoder";
      // It said it went well: no file is its own doing, any other trouble reading it is the disk's.
      const head = Buffer.alloc(8);
      const file = await open(to, "r").catch((e: NodeJS.ErrnoException) => { if (e.code === "ENOENT") return null; throw e; });
      try { await file?.read(head, 0, 8, 0); } finally { await file?.close(); }
      return head.toString("latin1", 4, 8) === "ftyp" ? "ok" : "encoder";
    } catch { return "disk"; }
    finally { await rm(from, { force: true }).catch(() => undefined); }
  };

  const usable = async (s: Sound): Promise<EncoderProgram | null> => {
    const program = await (found ??= (o.find ?? findEncoder)());
    return program && failures < GIVE_UP && s.rate >= AAC_LOWEST_RATE ? program : null;
  };
  /** Counts the encoder's own failures, and says in the log what became of the sound. */
  const failed = (who: "encoder" | "disk", ms: number, instead: string) => {
    if (who === "encoder") failures++;
    o.log(`the sound ${who === "encoder" ? "encoder" : "encoder's file"} failed on a clip of ${ms} ms; ${instead} instead`);
  };

  return {
    async encode(s, signal) {
      const ms = soundMs(s);
      const program = await usable(s);
      if (program) {
        const to = join(o.tmp, `${randomBytes(8).toString("hex")}.m4a`);
        try {
          const got = await aac(program, s, to, ENCODE_MS, signal);
          const m4a = got === "ok" ? await readFile(to).catch(() => null) : null;
          if (signal?.aborted) throw new Refusal("The clip was stopped.");
          if (!m4a) failed(got === "ok" ? "disk" : got, ms, "it was sent as mu-law");
          else {
            failures = 0;
            if (b64Length(m4a.length) <= CLIP_B64_MAX) return { codec: "m4a", rate: s.rate, ms, b64: m4a.toString("base64") };
          }
        } finally { await rm(to, { force: true }).catch(() => undefined); }
      }
      const u = toUlaw(s);
      if (b64Length(u.bytes.length) > CLIP_B64_MAX) throw new Refusal(`This part came out as ${Math.round(ms / 1000)} seconds of sound, too long to send to the phone in one piece.`);
      return { codec: "ulaw", rate: u.rate, ms, b64: u.bytes.toString("base64") };
    },
    async file(s, to, signal) {
      const program = await usable(s);
      if (!program) return false;
      const got = await aac(program, s, to, FILE_MS, signal);
      if (signal?.aborted) return false;
      if (got === "ok") { failures = 0; return true; }
      failed(got, soundMs(s), "it was written as WAV");
      return false;
    },
  };
}

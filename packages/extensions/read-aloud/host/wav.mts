/**
 * Reading the WAV a voice made, as it is and not as its header claims.
 *
 * A program that streams a WAV writes the header before it knows the length, so the size there may be 0,
 * 0xFFFFFFFF or simply too big: the sound is then what follows, up to the end. Other chunks may stand before
 * `data`. 16-bit, 24-bit and 32-bit float samples in any number of channels become 16-bit mono; the rate is kept.
 */
import { Refusal } from "./refusal.mjs";

export interface Sound { readonly samples: Int16Array; readonly rate: number }

/** Below this a sample is silence: about -50 dB, over a voice's noise floor and under its quietest consonant. */
const QUIET = 100;
/** The step the edges are looked at in, and what is left of a silence there. */
const STEP_MS = 10;
export const EDGE_MS = 60;

export const soundMs = (s: Sound): number => Math.round((s.samples.length / s.rate) * 1000);

const PCM = 1, FLOAT = 3, EXTENSIBLE = 0xfffe;

/** Thrown for bytes that are no WAV this can read. Every caller says it in its own sentence, or lets this one stand. */
export class NotSound extends Refusal {
  constructor(message = "What came back is not a WAV sound.") { super(message); }
}

export function readWav(b: Buffer): Sound {
  if (b.length < 12 || b.toString("latin1", 0, 4) !== "RIFF" || b.toString("latin1", 8, 12) !== "WAVE") throw new NotSound();
  /** Does the header know its own length? Then a `data` of 0 bytes really is empty. */
  const honest = b.readUInt32LE(4) === b.length - 8;
  let fmt: { kind: number; channels: number; rate: number; bits: number } | null = null;
  for (let at = 12; at + 8 <= b.length;) {
    const id = b.toString("latin1", at, at + 4), size = b.readUInt32LE(at + 4), body = at + 8;
    if (id === "fmt ") {
      if (size < 16 || body + size > b.length) throw new NotSound();
      let kind = b.readUInt16LE(body);
      if (kind === EXTENSIBLE && size >= 26) kind = b.readUInt16LE(body + 24);
      fmt = { kind, channels: b.readUInt16LE(body + 2), rate: b.readUInt32LE(body + 4), bits: b.readUInt16LE(body + 14) };
    } else if (id === "data") {
      if (!fmt) throw new NotSound();
      const end = (size === 0 && !honest) || body + size > b.length ? b.length : body + size;
      return { samples: toMono(b.subarray(body, end), fmt), rate: fmt.rate };
    }
    at = body + size + (size & 1);
  }
  throw new NotSound();
}

function toMono(b: Buffer, f: { kind: number; channels: number; rate: number; bits: number }): Int16Array {
  const read = f.kind === PCM && f.bits === 16 ? (at: number) => b.readInt16LE(at)
    : f.kind === PCM && f.bits === 24 ? (at: number) => b.readIntLE(at, 3) / 256
    : f.kind === FLOAT && f.bits === 32 ? (at: number) => { const v = b.readFloatLE(at); return Number.isFinite(v) ? v * 32767 : 0; }
    : null;
  if (!read || f.channels < 1 || f.channels > 8 || f.rate < 8000 || f.rate > 96_000) {
    throw new NotSound("The sound that came back is in a format read aloud cannot use (it takes 16-bit, 24-bit and float WAV).");
  }
  const width = f.bits / 8, frame = width * f.channels;
  const out = new Int16Array(Math.floor(b.length / frame));
  for (let i = 0; i < out.length; i++) {
    let sum = 0;
    for (let c = 0; c < f.channels; c++) sum += read(i * frame + c * width);
    out[i] = Math.max(-32768, Math.min(32767, Math.round(sum / f.channels)));
  }
  return out;
}

/** Is there anything to hear in it? */
export const isSilent = (s: Sound): boolean => s.samples.every((v) => Math.abs(v) < QUIET);

/** Cut a long silence at either end down to `EDGE_MS`. Nothing between is touched, and a sound that is all silence stays. */
export function trimEdges(s: Sound): Sound {
  const { samples, rate } = s;
  const step = Math.round((rate * STEP_MS) / 1000), keep = Math.round((rate * EDGE_MS) / 1000);
  const loud = (from: number) => { for (let i = from; i < Math.min(from + step, samples.length); i++) if (Math.abs(samples[i]!) >= QUIET) return true; return false; };
  let a = 0;
  while (a < samples.length && !loud(a)) a += step;
  if (a >= samples.length) return s;
  let z = Math.floor((samples.length - 1) / step) * step;
  while (z > a && !loud(z)) z -= step;
  const from = Math.max(0, a - keep), to = Math.min(samples.length, z + step + keep);
  return from === 0 && to === samples.length ? s : { samples: samples.slice(from, to), rate };
}

/** A plain 16-bit mono WAV of it, for the encoder. */
export function writeWav(s: Sound): Buffer {
  const data = Buffer.from(s.samples.buffer, s.samples.byteOffset, s.samples.byteLength);
  const h = Buffer.alloc(44);
  h.write("RIFF", 0, "latin1"); h.writeUInt32LE(36 + data.length, 4); h.write("WAVEfmt ", 8, "latin1");
  h.writeUInt32LE(16, 16); h.writeUInt16LE(PCM, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(s.rate, 24); h.writeUInt32LE(s.rate * 2, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34);
  h.write("data", 36, "latin1"); h.writeUInt32LE(data.length, 40);
  return Buffer.concat([h, data]);
}

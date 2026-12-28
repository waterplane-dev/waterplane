/**
 * The sound itself: one `<audio>` element for everything read aloud makes, and a clip as something it can play.
 *
 * One element, because a browser lets a page make sound by itself only through an element that a tap once started
 * (`unlock`): the voice answers seconds after the tap, and the next sentence starts with nobody tapping at all.
 * Who it plays for is one of two: a reading (`player.ts`), or one clip on the voice screen (`playOnce`), which
 * pauses the reading first.
 */
import type { Clip } from "../shared/wire.mts";

/** G.711 mu-law → 16-bit samples: each byte holds a sign, a 3-bit exponent and a 4-bit mantissa, all inverted. */
export function ulawSamples(bytes: Uint8Array): Int16Array {
  const out = new Int16Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) {
    const u = ~(bytes[i] ?? 0) & 0xff;
    const size = ((((u & 0x0f) << 3) + 0x84) << ((u & 0x70) >> 4)) - 0x84;
    out[i] = u & 0x80 ? -size : size;
  }
  return out;
}

/** 16-bit mono samples → a whole WAV file. */
export function wavBytes(samples: Int16Array, rate: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(44 + samples.length * 2), v = new DataView(out.buffer);
  const word = (at: number, s: string) => { for (let i = 0; i < s.length; i++) out[at + i] = s.charCodeAt(i); };
  word(0, "RIFF"); v.setUint32(4, 36 + samples.length * 2, true); word(8, "WAVE");
  word(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  word(36, "data"); v.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => v.setInt16(44 + i * 2, s, true));
  return out;
}

/** A clip as a file the element plays: AAC as it is, mu-law put into a WAV. Throws on bytes that are no base64. */
export function clipBlob(clip: Clip): Blob {
  const bytes = Uint8Array.from(atob(clip.b64), (c) => c.charCodeAt(0));
  return clip.codec === "m4a" ? new Blob([bytes], { type: "audio/mp4" }) : new Blob([wavBytes(ulawSamples(bytes), clip.rate)], { type: "audio/wav" });
}

/** Why a sound did not start or broke off. `blocked`: the browser wants a tap first. */
export type SoundTrouble = "blocked" | "broken";
export interface SoundEnds {
  ended(): void;
  failed(why: SoundTrouble): void;
  /** Paused by somebody else: a phone call, another app's sound, headphones pulled out. */
  paused(): void;
  /** Started again by somebody else: the play key of a headset or of the media notification. It is quiet again when
   *  this is told: whether it sounds is the player's to say, not the element's. */
  resumed(): void;
}

export interface SoundOut {
  /** Call it INSIDE the tap, before anything is awaited: it starts the element on a moment of silence, which is what
   *  lets this page start it again later. Something already sounding is left alone: that element is unlocked. */
  unlock(): void;
  /** Play this address from its beginning, in place of whatever was on. The number names this sound in the calls below. */
  start(url: string, rate: number, on: SoundEnds): number;
  pause(mine: number): void;
  /** Go on where `pause` stopped. False when something else had the element meanwhile: start it again then. */
  resume(mine: number, failed: SoundEnds["failed"]): boolean;
  /** A change of speed while it plays. */
  setRate(mine: number, rate: number): void;
  /** How far into its sound it is, in ms of the sound itself (at double speed they pass twice as fast); 0 when it is not on. */
  atMs(mine: number): number;
  /** `playOnce`, at the end of this file. */
  once(clip: Clip): Promise<SoundTrouble | null>;
  /** End such a clip early (a microphone opened, the voice screen was left). A reading is not touched. */
  stopOnce(): void;
  /** What pauses the reading before `once` plays. Set once, by `player.ts`. */
  onTakeover(pause: () => void): void;
}

export function createSoundOut(newAudio: () => HTMLAudioElement = () => new Audio()): SoundOut {
  let element: HTMLAudioElement | null = null;
  let silence: string | null = null;
  let pauseReading: (() => void) | null = null;
  /** Counts what the element was given to play: an answer about an earlier sound is about nothing that is on. */
  let now = 0;
  /** Whoever waits for the end of the clip that is on (`once`). */
  let waiting: (() => void) | null = null;
  /** The element is meant to be still: we paused it, somebody else did and that was told, or its sound ran out. So a
   *  `pause` that follows is no news, and a `play` is somebody else's. */
  let still = false;

  const audio = (): HTMLAudioElement => (element ??= newAudio());

  /** The element is somebody else's from here: whoever waited for its last clip is let go. */
  const take = (): number => {
    const done = waiting;
    waiting = null;
    done?.();
    return ++now;
  };

  /** Speed without a change of pitch. The default counts too: a new source starts at it. */
  const speed = (a: HTMLAudioElement, rate: number): void => {
    a.preservesPitch = true;
    a.defaultPlaybackRate = rate;
    a.playbackRate = rate;
  };

  const play = (a: HTMLAudioElement, mine: number, failed: SoundEnds["failed"]): void => {
    still = false;
    a.play().catch((e: unknown) => {
      const name = e instanceof Error ? e.name : "";
      // AbortError is our own: paused, or given another source, before it had started.
      if (mine === now && name !== "AbortError") failed(name === "NotAllowedError" ? "blocked" : "broken");
    });
  };

  const out: SoundOut = {
    unlock() {
      const a = audio();
      if (!a.paused) return;
      const mine = take();
      a.onended = a.onerror = a.onpause = a.onplay = null;
      silence ??= URL.createObjectURL(new Blob([wavBytes(new Int16Array(400), 8000)], { type: "audio/wav" }));
      speed(a, 1);
      a.src = silence;
      play(a, mine, () => {});
    },
    start(url, rate, on) {
      const a = audio(), mine = take();
      a.onended = () => { if (mine === now) { still = true; on.ended(); } };
      a.onerror = () => { if (mine === now) on.failed("broken"); };
      // The element also says `pause` just before `ended`, and late, when it plays again already: neither is one.
      a.onpause = () => { if (mine === now && !still && a.paused && !a.ended && !a.error) { still = true; on.paused(); } };
      // A browser answers a media key with `play()` on the element, also on one that is paused or at its end.
      a.onplay = () => { if (mine === now && still && !a.paused) { a.pause(); on.resumed(); } };
      a.src = url;
      speed(a, rate);
      play(a, mine, on.failed);
      return mine;
    },
    pause(mine) {
      if (mine !== now) return;
      still = true;
      element?.pause();
    },
    resume(mine, failed) {
      if (mine !== now || !element) return false;
      play(element, mine, failed);
      return true;
    },
    setRate(mine, rate) { if (mine === now && element) speed(element, rate); },
    atMs: (mine) => (mine === now && element ? element.currentTime * 1000 : 0),
    async once(clip) {
      pauseReading?.();
      const url = URL.createObjectURL(clipBlob(clip));
      try {
        return await new Promise<SoundTrouble | null>((done) => {
          const over = () => done(null);
          // A sample that is over is heard again by its row's key only.
          out.start(url, 1, { ended: over, failed: done, paused: over, resumed: () => {} });
          waiting = over;
        });
      } finally { URL.revokeObjectURL(url); }
    },
    stopOnce() {
      if (!waiting || !element) return;
      const a = element;
      a.pause();
      take();
      // The element still holds the sample: a headset's play key starts it, and nobody asked to hear it again.
      a.onplay = () => a.pause();
    },
    onTakeover(pause) { pauseReading = pause; },
  };
  return out;
}

export const sound = createSoundOut();

/**
 * Play one clip. Null at its end, also when something else takes the element meanwhile; else why it was not heard. A
 * reading is paused first and stays paused. Call `sound.unlock()` in the tap when the clip still has to be fetched.
 */
export const playOnce = (clip: Clip): Promise<SoundTrouble | null> => sound.once(clip);

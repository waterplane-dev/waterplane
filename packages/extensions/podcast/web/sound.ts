/**
 * The sound itself: one `<audio>` element for every chapter.
 *
 * One element, because a browser lets a page make sound by itself only through an element that a tap once started (`unlock`):
 * a chapter comes a moment after the tap, and the next one starts with nobody tapping at all.
 */
/** 16-bit mono samples as a whole WAV file. */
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

export interface SoundEnds {
  started(): void;
  tick(ms: number): void;
  ended(): void;
  /** `blocked`: the browser wants a tap first. */
  failed(why: "blocked" | "broken"): void;
  /** Paused by somebody else: a phone call, another app's sound, headphones pulled out. */
  paused(): void;
  /** Started by somebody else (a headset's play key). It is quiet again when this is told: the player decides. */
  resumed(): void;
}
export interface SoundOut {
  /** Call it INSIDE the tap, before anything is awaited. */
  unlock(): void;
  start(url: string, ms: number, rate: number, on: SoundEnds): void;
  pause(): void;
  /** Go on where `pause` stopped. */
  resume(): void;
  seek(ms: number): void;
  setRate(rate: number): void;
  /** Quiet, and nothing that was started tells anything any more. */
  stop(): void;
  readonly element: HTMLAudioElement | null;
}

export function createSoundOut(newAudio: () => HTMLAudioElement = () => new Audio()): SoundOut {
  let element: HTMLAudioElement | null = null, silence: string | null = null, on: SoundEnds | null = null;
  /** Counts what the element was given: an answer about an earlier sound is about nothing that is on. */
  let now = 0;
  /** Meant to be still, so a `pause` is no news and a `play` is somebody else's. */
  let still = true;
  const audio = (): HTMLAudioElement => (element ??= newAudio());
  const speed = (a: HTMLAudioElement, rate: number): void => { a.preservesPitch = true; a.defaultPlaybackRate = rate; a.playbackRate = rate; };
  const play = (a: HTMLAudioElement): void => {
    const mine = now;
    still = false;
    a.play().then(() => { if (mine === now) on?.started(); }, (e: unknown) => {
      const name = e instanceof Error ? e.name : "";
      // AbortError is our own: paused, or given another source, before it had started.
      if (mine === now && name !== "AbortError") { still = true; on?.failed(name === "NotAllowedError" ? "blocked" : "broken"); }
    });
  };
  const quiet = (a: HTMLAudioElement): void => { a.onended = a.onerror = a.onpause = a.onplay = a.ontimeupdate = a.onloadedmetadata = null; };
  return {
    get element() { return element; },
    unlock() {
      const a = audio();
      if (!a.paused) return;
      now++; on = null;
      quiet(a);
      silence ??= URL.createObjectURL(new Blob([wavBytes(new Int16Array(400), 8000)], { type: "audio/wav" }));
      speed(a, 1);
      a.src = silence;
      play(a);
    },
    start(url, ms, rate, ends) {
      const a = audio();
      now++; on = ends;
      quiet(a);
      a.ontimeupdate = () => { if (!still) on?.tick(a.currentTime * 1000); };
      a.onended = () => { still = true; on?.ended(); };
      a.onerror = () => { still = true; on?.failed("broken"); };
      // The element also says `pause` just before `ended`, and late, when it plays again already: neither is one.
      a.onpause = () => { if (!still && a.paused && !a.ended && !a.error) { still = true; on?.paused(); } };
      a.onplay = () => { if (still && !a.paused) { a.pause(); on?.resumed(); } };
      a.src = url;
      // Before there is metadata a place is only a wish; some browsers drop it.
      if (ms > 0) a.onloadedmetadata = () => { a.currentTime = ms / 1000; };
      speed(a, rate);
      play(a);
    },
    pause() { still = true; element?.pause(); },
    resume() { if (element) play(element); },
    seek(ms) { if (element) element.currentTime = ms / 1000; },
    setRate(rate) { if (element) speed(element, rate); },
    stop() { now++; on = null; still = true; element?.pause(); if (element) quiet(element); },
  };
}

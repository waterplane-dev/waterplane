import { useEffect, useRef, useState } from "react";
import { DICTATE_MAX_SECONDS, DICTATE_MIN_SECONDS, DICTATE_RATE, appendDictation, applyDictateTerms, floatToPcm16, pcm16ToWav, type DictateStatus } from "@waterplane/shared";
import { api } from "./api";
import { dictateLang, dictateTerms, speechLang } from "./dictateLang";
import { adoptDictations, armDictations, armedDictationIds, claimDictation, dictationState, disarmDictations, heldDictationIds, holdDictation, subscribeDictations, wasFiledArmed } from "./dictateQueue";
import { linkSnapshot, subscribeLink } from "./link";
import { showToast } from "./toast";
import { randId } from "./randId";
import { mergeSpeechResults } from "./speechMerge";
import { askOnLinkBack, dictateFallbackWhy, MIC_REFUSED_BY_FRAME, frameAllowsMic } from "./dictateFallback";
import { CAP_WARN_SECONDS, captureStall, clock, stallToast } from "./dictateWatch";
import { appendedSince, type ArmedSend } from "./dictateHold";
import { shellInterface } from "./shellBridge";
import { claimMic } from "./core/mic";

/**
 * Push-to-talk dictation, with two engines and one button.
 *
 * ── Why there is a second engine ────────────────────────────────────────────
 *
 * The first one is the Web Speech API, which on Android Chrome is Google's
 * cloud recogniser — the same family as the Gboard microphone, and reported as
 * the reason dictation here was not worth using: it commits words as you say
 * them, punctuates badly, and mangles English identifiers inside German prose
 * because it never sees the end of the sentence before deciding the start.
 *
 * The desktop already has a better one. Measured on the machine that runs this
 * host (whisper.cpp `large-v3-turbo`, Metal): 28.6 s of German transcribed in
 * 0.95 s, punctuation and mixed-language technical words intact. So the phone
 * records, the desktop transcribes, and the words come back about a second
 * after you stop talking — over a tunnel that is already carrying the terminal.
 *
 * ── Which engine, decided once and never dimmed ─────────────────────────────
 *
 * `host` when the desktop says it can (`GET /api/host/dictate`) AND this
 * document may open a microphone at all; `browser` when only the Web Speech
 * API is there; and with neither, `supported` is false and the CALLER draws no
 * button (`Unavailable.tsx`'s rule — a greyed control explains nothing on a
 * phone, where a `title` never appears).
 *
 * **`getUserMedia` needs a secure context**, which a plain `http://100.x`
 * tunnel is not. So on the bare Tailscale IP this falls back to the browser
 * engine by construction, and the fix is the one the insecure-origin banner
 * already offers: `tailscale serve` in front of the daemon.
 *
 * ── A recording is not lost to the link ─────────────────────────────────────
 *
 * This module used to POST the WAV itself and show a toast if that failed,
 * which meant a minute of speech was destroyed by a tunnel that was merely
 * slow — the reported complaint, and the one thing a typed prompt on this app
 * has never done. It no longer transcribes anything: it RECORDS, hands the
 * bytes to `dictateQueue.ts`, and claims the words. The queue parks the audio
 * before the first attempt, retries for as long as it takes, and survives the
 * app being killed. What is left here is the microphone and the button's three
 * states — with `held` as the fourth thing a caller can say.
 *
 * ── Two behaviours that are not this module's to change ─────────────────────
 *
 *  - **Dictation APPENDS, onto what the box holds WHEN THE WORDS ARRIVE.** The
 *    box is read through `VoiceBox.read` at landing time, never snapshotted
 *    when the mic opened: with a held recording those two moments can be
 *    minutes and a paragraph apart, and `base + text` would delete every word
 *    typed in between (`shared/dictate.ts`'s `appendDictation`).
 *  - **The language is the dictation's, never the device's.** It is picked on
 *    the microphone and read at the STOP (`dictateLang.ts`), because whisper
 *    told a language translates every other one into it — the failure that
 *    made English spoken into a German phone arrive as German.
 *  - **A failure is a SENTENCE.** Every way this can fail — no model on the
 *    desktop, a refused microphone, silence — comes back as words in a toast,
 *    and nothing is appended. The one thing it must never do is put a guess in
 *    the box. A dead LINK is no longer one of those failures; it is a wait.
 */

// ── The browser engine ──────────────────────────────────────────────────────

/** Minimal typing for the vendor-prefixed Web Speech API. */
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onresult: ((e: any) => void) | null;
  onerror: ((e: any) => void) | null;
  onend: (() => void) | null;
}

/** The fallback sentence has been toasted on this page already. */
let fallbackSaid = false;

function getCtor(): (new () => SpeechRecognitionLike) | null {
  const w = window as any;
  return w.SpeechRecognition || w.webkitSpeechRecognition || null;
}

// ── What the desktop said, asked once per page ──────────────────────────────

/**
 * One in-flight read for every hook that mounts.
 *
 * Two components call `useVoice` (the compose bar and the action bar), and on
 * some screens both are mounted at once. A status read per hook per mount is
 * two requests for one unchanging fact, so the promise is the memo — the answer
 * itself is deliberately not re-read after that: installing whisper is not a
 * thing that happens while a phone screen is open, and a stale "yes" fails as
 * a sentence on the next recording rather than as a wrong button.
 */
let statusPromise: Promise<DictateStatus> | null = null;
function hostStatus(): Promise<DictateStatus> {
  if (!statusPromise) {
    const p = api.dictateStatus();
    statusPromise = p;
    // A "no" is not memoised: the likeliest one is an unreachable host at page
    // load, and holding it would leave every later mount on the phone's
    // recogniser — and saying so — until a reload.
    void p.then((s) => { if (!s.available && statusPromise === p) statusPromise = null; });
  }
  return statusPromise;
}

const statusWatchers = new Set<() => void>();
/** The desktop's dictation changed (local whisper was just set up): forget the memo and let every open
 *  microphone ask again, so the engine switches without a reload. */
export function dictateStatusChanged(): void {
  statusPromise = null;
  for (const fn of statusWatchers) fn();
}

/** Whether this document may open a microphone at all. False on an insecure
 *  origin, which is what a bare `http://100.x` tunnel is. */
function canRecord(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof AudioContext !== "undefined";
}

/** What one open microphone owns, so stopping it cannot leave a track live —
 *  a phone with a hot microphone icon after a failed send is its own bug. */
interface Capture {
  ctx: AudioContext;
  stream: MediaStream;
  node: ScriptProcessorNode;
  chunks: Float32Array[];
  frames: number;
  /** When the microphone opened, and when audio last arrived — the watchdog's
   *  two clocks (`dictateWatch.ts`). */
  openedAt: number;
  lastFrameAt: number;
  /** Gives back this capture's claim on "a microphone is open" (`core/mic.ts`). */
  freeMic: () => void;
}

/**
 * The microphone, from the ask to the capture graph. The claim (`core/mic.ts`) is taken before the phone is asked, so a
 * voice reading aloud is quiet by the time it opens, and given back by `closeCapture` or, when nothing came of it, here.
 */
async function openCapture(): Promise<Capture> {
  const freeMic = claimMic();
  let stream: MediaStream | null = null;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
    return await captureFrom(stream, freeMic);
  } catch (e) {
    // A graph that could not be built would leave the microphone open with nobody to stop it.
    if (stream) stopTracks(stream);
    freeMic();
    throw e;
  }
}

function stopTracks(stream: MediaStream) {
  for (const t of stream.getTracks()) { try { t.stop(); } catch { /* already stopped */ } }
}

/**
 * The capture graph.
 *
 * `AudioContext({ sampleRate })` asks the browser to resample for us, which is
 * the whole reason the desktop needs no transcoder: whisper.cpp reads 16 kHz
 * mono PCM and nothing else, and the alternative — `MediaRecorder`'s webm/opus
 * — would need ffmpeg on the host, a binary this daemon otherwise does not
 * depend on and which was broken on the machine this was written on while
 * everything else worked.
 *
 * `ScriptProcessorNode` is deprecated and used anyway: an `AudioWorklet` needs
 * a separate module URL, which inside the Capacitor WebView means a blob URL
 * and a second thing that can be blocked. This runs at 16 kHz mono, where the
 * main-thread cost of a 4096-frame callback is nothing.
 */
async function captureFrom(stream: MediaStream, freeMic: () => void): Promise<Capture> {
  const ctx = new AudioContext({ sampleRate: DICTATE_RATE });
  if (ctx.state === "suspended") await ctx.resume();
  const source = ctx.createMediaStreamSource(stream);
  const node = ctx.createScriptProcessor(4096, 1, 1);
  const cap: Capture = { ctx, stream, node, chunks: [], frames: 0, openedAt: Date.now(), lastFrameAt: Date.now(), freeMic };
  node.onaudioprocess = (e) => {
    // `getChannelData` hands back a view onto a buffer the graph reuses, so a
    // copy is not an optimisation to skip — without it every chunk ends up
    // holding whatever the last callback wrote.
    cap.chunks.push(new Float32Array(e.inputBuffer.getChannelData(0)));
    cap.frames += e.inputBuffer.length;
    cap.lastFrameAt = Date.now();
  };
  source.connect(node);
  // A ScriptProcessor only fires while it is connected to a destination. The
  // gain is zeroed so the phone does not play its own microphone back.
  const mute = ctx.createGain();
  mute.gain.value = 0;
  node.connect(mute);
  mute.connect(ctx.destination);
  return cap;
}

function closeCapture(cap: Capture) {
  try { cap.node.onaudioprocess = null; cap.node.disconnect(); } catch { /* already torn down */ }
  stopTracks(cap.stream);
  cap.freeMic();
  void cap.ctx.close().catch(() => {});
}

/**
 * AUDIO FOCUS. Other apps' audio paused while the microphone is open. A podcast or music app playing under a
 * dictation only DUCKED (got quieter): nothing here asked Android for audio focus, and the
 * WebView's own capture does not. The Android shell takes the push instead —
 * `ShellAndroidInterface.setAudioFocus` — holding `AUDIOFOCUS_GAIN_TRANSIENT_EXCLUSIVE`, the focus
 * Android names for speech recognition: a well-behaved player PAUSES and resumes when it is given
 * back. An older APK has no such method; the call is then a no-op and says so (`false`).
 */
function pushFocus(on: boolean): boolean {
  const iface = shellInterface<{ setAudioFocus?: (on: boolean) => void }>();
  if (!iface?.setAudioFocus) return false;
  try { iface.setAudioFocus(on); } catch { return false; }
  return true;
}

/** Several mics can be mounted at once (the compose bar, a sheet, a file remark), and a release
 *  by one that never recorded must not take the focus from the one that is. So it is counted per
 *  holder: the shell is told on the first hold and after the last release. */
const focusHolders = new Set<object>();

function holdAudioFocus(holder: object): boolean {
  if (focusHolders.has(holder)) return false;
  focusHolders.add(holder);
  return focusHolders.size === 1 ? pushFocus(true) : false;
}

function releaseAudioFocus(holder: object): boolean {
  if (!focusHolders.delete(holder)) return false;
  return focusHolders.size === 0 ? pushFocus(false) : false;
}

function wavFrom(cap: Capture): Blob {
  const all = new Float32Array(cap.frames);
  let at = 0;
  for (const c of cap.chunks) { all.set(c, at); at += c.length; }
  // `.buffer` rather than the view: `Uint8Array<ArrayBufferLike>` is not a
  // `BlobPart` under this TS lib, and the header writer already owns a fresh
  // buffer of exactly the right length.
  return new Blob([pcm16ToWav(floatToPcm16(all), cap.ctx.sampleRate).buffer as ArrayBuffer], { type: "audio/wav" });
}

/** A short double pulse: a stopped microphone is felt, not only read — the
 *  phone is usually in a hand, screen unwatched, while somebody talks. */
function buzz() {
  try { navigator.vibrate?.([120, 80, 120]); } catch { /* no vibrator */ }
}

// ── The hook ────────────────────────────────────────────────────────────────

/**
 * The box being dictated into, as three functions rather than a value.
 *
 * `read` is called TWICE — when the microphone opens (the browser engine
 * rewrites its whole transcript on every interim result, so it needs a base)
 * and again when transcribed words arrive. The second call is the one that
 * matters: a held recording lands minutes later, and appending to what the box
 * held back then would delete whatever has been typed since.
 *
 * `key` is WHICH box this is — the session the compose bar is showing, the turn
 * of a prompt chain the caret was in. Read at the same two moments, and if it
 * has changed the words are NOT written here: they go to the pad with a
 * sentence saying so. Writing them anyway would put a sentence about one
 * session into a different session's draft.
 */
export interface VoiceBox {
  read: () => string;
  write: (next: string) => void;
  key?: () => string;
  /** This box is the same box after a remount or a reload (one per screen,
   *  e.g. `"podcast-note"`). Its recordings carry it, and words whose own mic has
   *  gone land here instead of being rescued (`adoptDictations`). Leave it off
   *  wherever which box is meant can change — a session, a chain turn. */
  home?: string;
}

export interface Voice {
  /** Whether to draw a microphone at all. False ⇒ no button, no explanation
   *  needed: this phone has no way to dictate. */
  supported: boolean;
  /** The microphone is open. */
  listening: boolean;
  /** While listening: how long it has HEARD, as `m:ss`. On the host engine this
   *  is the capture's own frame count, so it freezes when the microphone does —
   *  the clock on the button is the indication that it is still listening. */
  heard: string | null;
  /** A recording is on the wire to the desktop right now. Held apart from
   *  `listening` because they are two different waits and one of them has an
   *  end nobody controls. */
  transcribing: boolean;
  /** Recordings parked and not yet read — a link that was down when somebody
   *  stopped talking. Nothing is lost; the words arrive when it is back. */
  held: number;
  /** Which engine a tap would use, for a caller that words its own title. */
  engine: "host" | "browser" | null;
  /** Why a tap goes to the PHONE's recogniser instead of the desktop's
   *  whisper, as a sentence (`dictateFallback.ts`); null when whisper is the
   *  engine or the desktop has not answered yet. */
  fallback: string | null;
  /** THIS box's words are not all in it yet: the microphone is open, a stop
   *  is still parking its audio, or a recording made here has not been read.
   *  What Send asks about (`dictationSendAsk`). */
  pending: boolean;
  /** Stop the microphone if it is open, and resolve once every recording made
   *  for this box has come back: true when all of them landed IN it, false when
   *  one went to the pad (the box changed) or was dropped, `filed` when one was
   *  armed and went to the desktop as the person's send (`arm`). Words already in
   *  the box are never taken back — false only says the transcript is not whole. */
  finish(): Promise<boolean | "filed">;
  /**
   * *Send unread*, made durable: every recording this box is still waiting for
   * (and any parked after this, the microphone being open) carries the send
   * WITH it, persisted, so it outlives this page (`ArmedSend`). Host engine only
   * — the phone's recogniser has no recording to carry it (`cut` is its answer).
   */
  arm(send: Omit<ArmedSend, "token">): string;
  /** The phone's recogniser, ended where it is: no later result rewrites the
   *  box, because what it holds was just sent from it (`useUnreadSend`'s flush). */
  cut(): void;
  /** Called off, or sent from the box: the recordings are plain ones again. */
  disarm(token: string): void;
  /** Start or stop. */
  toggle(): void;
}

export function useVoice(box: VoiceBox): Voice {
  const [listening, setListening] = useState(false);
  const [engine, setEngine] = useState<"host" | "browser" | null>(getCtor() ? "browser" : null);
  const [hold, setHold] = useState(dictationState);
  const [fallback, setFallback] = useState<string | null>(() =>
    dictateFallbackWhy({ secure: typeof window !== "undefined" && window.isSecureContext, canRecord: canRecord() }));
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  /** The browser recogniser's claim on "a microphone is open" (`core/mic.ts`); the host engine's is on its capture. */
  const recMicRef = useRef<() => void>(() => {});
  const capRef = useRef<Capture | null>(null);
  /** The phone is being asked for the microphone: a second tap before it answers would open a second one, and only the
   *  last is ever stopped. */
  const askingRef = useRef(0);
  /** The component went away, so a microphone that opens now has nobody to stop it. */
  const goneRef = useRef(false);
  /** The watchdog's interval: the clock, the stall check and the cap. */
  const stopAtRef = useRef<number | null>(null);
  const startedRef = useRef(0);
  const [heard, setHeard] = useState(0);
  /** The screen kept on while recording — a screen timing out is the usual way
   *  a long dictation stopped hearing anything, silently. */
  const wakeRef = useRef<{ release(): Promise<void> } | null>(null);
  /** This mic's claim on the phone's audio focus (`holdAudioFocus` below), one per mounted mic. */
  const focusHolder = useRef({}).current;
  /** The browser recogniser was stopped by a tap (or a box change), so its
   *  `onend` is expected rather than a microphone that stopped by itself. */
  const meantStopRef = useRef(false);
  const baseRef = useRef("");
  /** The box, by ref: a claim outlives the render that made it. */
  const boxRef = useRef(box);
  boxRef.current = box;
  /** Claims on recordings this hook made, released together on unmount so the
   *  words go to the pad rather than into a component that has gone. */
  const claims = useRef<(() => void)[]>([]);
  /** Recordings made here and not yet read, by the box key they were made in. */
  const mine = useRef(new Map<string, string>());
  /** Clips whose landing this box refused (another session on screen): settled
   *  whether the queue then filed them, parked them, or kept them on the ladder. */
  const refused = useRef(new Set<string>());
  /** A host stop between the tap and its clip being parked and claimed. */
  const stopping = useRef(0);
  const listeningRef = useRef(false);
  listeningRef.current = listening;
  /** `finish()` callers, each for the box key it was asked in. `ok` turns false
   *  when a recording for that key comes back anywhere but this box. */
  const waiters = useRef<{ key: string; ok: boolean; filed?: boolean; done: (ok: boolean | "filed") => void }[]>([]);
  /** Armed sends by box key, for clips parked after the arm (`arm`). */
  const armedFor = useRef(new Map<string, ArmedSend>());
  const pendingFor = (key: string) =>
    listeningRef.current || stopping.current > 0 || [...mine.current.values()].includes(key);
  function settle() {
    // Dropped without landing — `nothing was said`, a permanent refusal, a clip
    // gone from the device: the hold no longer has it and no lander ran.
    const held = heldDictationIds(), armed = armedDictationIds();
    for (const [id, key] of mine.current) {
      // Refused but armed: still the person's send — the queue files it (or rescues it) and drops it.
      if (held.has(id) && (!refused.current.has(id) || armed.has(id))) continue;
      mine.current.delete(id);
      refused.current.delete(id);
      const filed = wasFiledArmed(id);
      for (const w of waiters.current) if (w.key === key) { w.ok = false; if (filed) w.filed = true; }
    }
    const still: typeof waiters.current = [];
    for (const w of waiters.current) (pendingFor(w.key) ? still.push(w) : w.done(w.filed ? "filed" : w.ok));
    waiters.current = still;
  }
  useEffect(() => { settle(); });
  // A home box takes words whose own mic has gone (a remount, a reload).
  const home = box.home;
  useEffect(() => (home ? adoptDictations(home, (text) => {
    const b = boxRef.current;
    b.write(appendDictation(b.read(), text));
    return true;
  }) : undefined), [home]);
  /** For the mount effect's subscription, which outlives this render. */
  const settleRef = useRef(settle);
  settleRef.current = settle;

  useEffect(() => {
    goneRef.current = false;
    let live = true;
    let isHost = false;
    const ask = () => {
      if (!canRecord() || isHost) return;
      void hostStatus().then((s) => {
        if (!live) return;
        if (s.available) { isHost = true; setEngine("host"); }
        setFallback(dictateFallbackWhy({ secure: window.isSecureContext, canRecord: true, status: s }));
      });
    };
    ask();
    statusWatchers.add(ask);
    // A "no" asked while the desktop was down (a reboot, a host restart) is
    // asked again when the link comes back — otherwise the phone's recogniser
    // stays the engine until a reload, which is how it was found.
    const offLink = subscribeLink(askOnLinkBack(linkSnapshot().status === "open", ask));
    const off = subscribeDictations(() => { setHold(dictationState()); settleRef.current(); });
    return () => {
      live = false;
      goneRef.current = true;
      offLink();
      statusWatchers.delete(ask);
      off();
      meantStopRef.current = true;
      recRef.current?.stop();
      recMicRef.current();
      if (capRef.current) { closeCapture(capRef.current); capRef.current = null; }
      if (stopAtRef.current) window.clearInterval(stopAtRef.current);
      releaseWake();
      for (const release of claims.current) release();
      claims.current = [];
      // Gone with the component: its words go to the pad, so nobody waiting
      // on them may send.
      for (const w of waiters.current) w.done(false);
      waiters.current = [];
    };
  }, []);

  async function startHost() {
    if (askingRef.current) {
      // A double tap says nothing. Firefox keeps a question that was clicked away open, so this can also last.
      if (Date.now() - askingRef.current > 1500) showToast("the browser is still asking whether this app may use the microphone");
      return;
    }
    askingRef.current = Date.now();
    let cap: Capture;
    try {
      cap = await openCapture();
    } catch (e: any) {
      // A refused permission and an absent microphone are the same sentence to
      // the person holding the phone: nothing was recorded, and why.
      showToast(e?.name === "NotAllowedError"
        ? "this app has no permission to use the microphone"
        : "no microphone this app can open");
      // A roll-over that could not reopen the microphone leaves no open one
      // behind a button still saying listening.
      setListening(false);
      releaseWake();
      return;
    } finally { askingRef.current = 0; }
    if (goneRef.current) { closeCapture(cap); return; }
    capRef.current = cap;
    startedRef.current = Date.now();
    setHeard(0);
    setListening(true);
    void holdWake();
    let warned = false;
    stopAtRef.current = window.setInterval(() => {
      if (capRef.current !== cap) return;
      const seconds = cap.frames / cap.ctx.sampleRate;
      setHeard(seconds);
      // The microphone stopped hearing while the button still said listening:
      // the reported defect. Stop, hand over what WAS heard, and say when.
      const why = captureStall({
        now: Date.now(), startedAt: cap.openedAt, heardSeconds: seconds, lastFrameAt: cap.lastFrameAt,
        track: cap.stream.getAudioTracks()[0]?.readyState ?? "ended", ctx: cap.ctx.state,
        visible: document.visibilityState === "visible",
      });
      if (why) {
        buzz();
        showToast(stallToast(seconds, why));
        void stopHost();
        return;
      }
      // The cap is the host's too, but a clip cut HERE is the one that was made
      // rather than a 413 — and the next one starts at once, so a long
      // dictation is several clips landing in order, never a microphone that
      // quietly closed at five minutes.
      if (!warned && seconds >= DICTATE_MAX_SECONDS - CAP_WARN_SECONDS) {
        warned = true;
        showToast(`at ${clock(DICTATE_MAX_SECONDS)} this part goes to the desktop and a new one starts — keep talking`);
      }
      if (seconds >= DICTATE_MAX_SECONDS) {
        buzz();
        // One dictation to the person, so no "microphone closed" between its two clips.
        const between = claimMic();
        void stopHost({ rollOver: true }).then(() => startHost()).finally(between);
      }
    }, 500);
  }

  /**
   * Stop recording and hand the audio over. Nothing is transcribed here and
   * nothing is awaited: the queue owns the attempt, the retries and the words,
   * so a tunnel that dies between this line and the desktop costs a wait rather
   * than a minute of speech.
   */
  async function stopHost(opts: { rollOver?: boolean } = {}) {
    stopping.current++;
    try { await parkHost(opts); } finally { stopping.current--; settle(); }
  }
  async function parkHost(opts: { rollOver?: boolean }) {
    const cap = capRef.current;
    capRef.current = null;
    if (stopAtRef.current) { window.clearInterval(stopAtRef.current); stopAtRef.current = null; }
    if (!cap) return;
    if (!opts.rollOver) { setListening(false); releaseWake(); }
    const seconds = cap.frames / cap.ctx.sampleRate;
    const wav = wavFrom(cap);
    closeCapture(cap);
    // A mis-tap is answered HERE rather than parked. The host refuses it in the
    // same words (`dictateRefusal`), but only after a round trip — and with the
    // tunnel down that round trip does not happen, so half a second of silence
    // would sit in the hold looking like words somebody is waiting for.
    if (seconds < DICTATE_MIN_SECONDS) { showToast("nothing was said"); return; }
    // The language is the DICTATION's, not the phone's. It used to be
    // `navigator.language` — the system language, which is not the language
    // being spoken into the phone — and whisper, told a language, translates
    // every other one into it rather than transcribing them: English said into
    // a German phone came back as German prose. Read HERE, at the stop, so the
    // tag travels with the clip and a held recording keeps the language it was
    // made in (`dictateLang.ts`, `DictateLangPill.tsx`).
    // WHICH box these words belong to, decided now and checked again when they
    // arrive. A different session, or a different turn of a chain, is not this
    // box — the pad takes them instead (`dictateQueue.ts`).
    const madeIn = boxRef.current.key?.() ?? "";
    const armed = armedFor.current.get(madeIn);
    const held = await holdDictation(wav, { seconds, lang: dictateLang(), armed, home: boxRef.current.home });
    if ("error" in held) { showToast(held.error); return; }
    // Send unread answered while this clip was being stored: arm it now.
    const armedNow = armedFor.current.get(madeIn);
    if (armedNow && armedNow.token !== armed?.token) armDictations([held.id], armedNow);
    if ((armedNow ?? armed)?.base) armedFor.current.set(madeIn, { ...(armedNow ?? armed)!, base: "" });
    mine.current.set(held.id, madeIn);
    claims.current.push(claimDictation(held.id, (text) => {
      const b = boxRef.current;
      // Refused: left in `mine` for `settle`, which reads whether the queue
      // then sent them as the person's own send (`wasFiledArmed`) or parked them.
      if (b.key?.() !== madeIn) {
        refused.current.add(held.id);
        for (const w of waiters.current) if (w.key === madeIn) w.ok = false;
        return false;
      }
      mine.current.delete(held.id);
      b.write(appendDictation(b.read(), text));
      return true;
    }));
  }

  function startBrowser() {
    const Ctor = getCtor();
    if (!Ctor) return;
    const rec = new Ctor();
    const freeMic = claimMic();
    recMicRef.current = freeMic;
    // Web Speech has no auto-detect, so `auto` here can only be the device's
    // own language — `speechLang` is that one question, answered in one place.
    rec.lang = speechLang();
    rec.continuous = true;
    rec.interimResults = true;
    // The browser engine rewrites its WHOLE transcript on every result, so this
    // one is base-plus-everything by construction — there is no landing moment
    // to re-read the box at, and the words are already in it as they are said.
    // No prompt to bias this engine with, so the person's vocabulary is only
    // the corrections half (`shared/dictateterms.ts`), read once per recording.
    const terms = dictateTerms();
    // WHICH box this recording writes into, fixed at the start. Every result
    // REPLACES the box with base + transcript, so a session switched mid-
    // sentence would get this box's base and words over its own draft — the
    // host engine checks its key twice; this one stops at the first mismatch.
    const keyAtStart = boxRef.current.key?.();
    let moved = false;
    /** Its own last writes, and what was put after them since (`appendedSince`). */
    let writes = [boxRef.current.read()];
    let tail = "";
    rec.onresult = (e: any) => {
      if (boxRef.current.key?.() !== keyAtStart) {
        if (!moved) {
          moved = true;
          meantStopRef.current = true;
          rec.stop();
          showToast("dictation stopped — you left the box it was writing into; what was recognised is still there");
        }
        return;
      }
      const parts: string[] = [];
      for (let i = 0; i < e.results.length; i++) parts.push(e.results[i][0].transcript);
      tail += appendedSince(boxRef.current.read(), writes);
      const next = baseRef.current + applyDictateTerms(mergeSpeechResults(parts), terms) + tail;
      writes = [...writes.slice(-7), next];
      boxRef.current.write(next);
    };
    // The browser engine has no audio to hold — the words are recognised in
    // Google's cloud as they are said and there is no recording on this device
    // to retry. So a failure here is at least SAID, rather than the microphone
    // quietly going back to idle mid-sentence. `no-speech` and an abort are
    // ordinary endings and are not worth a sentence.
    rec.onerror = (e: any) => {
      freeMic();
      setListening(false);
      const why = e?.error;
      if (why && why !== "no-speech" && why !== "aborted") {
        meantStopRef.current = true; // said here; `onend` must not say it twice
        buzz();
        showToast("dictation stopped — this browser's recogniser could not finish. What was already recognised is in the box.");
      }
    };
    rec.onend = () => {
      freeMic();
      setListening(false);
      if (stopAtRef.current) { window.clearInterval(stopAtRef.current); stopAtRef.current = null; }
      releaseWake();
      if (recRef.current === rec) recRef.current = null;
      // Android's recogniser ends a "continuous" session by itself — after a
      // pause, or a minute — and the button went back to idle mid-sentence
      // with nothing else said. An end nobody asked for is SAID, and felt.
      if (!meantStopRef.current && !moved) {
        buzz();
        showToast(`the phone's recogniser stopped listening at ${clock((Date.now() - startedRef.current) / 1000)} — what it heard is in the box; tap the mic to go on`);
      }
    };
    recRef.current = rec;
    meantStopRef.current = false;
    // Said once per page, at the first recording that uses it: the pill beside
    // the mic carries it afterwards, and a toast on every tap is noise.
    if (fallback && !fallbackSaid) { fallbackSaid = true; showToast(fallback); }
    try { rec.start(); } catch (e) { freeMic(); throw e; }
    startedRef.current = Date.now();
    setHeard(0);
    setListening(true);
    void holdWake();
    // Wall clock: this engine hands back no audio to count.
    stopAtRef.current = window.setInterval(() => setHeard((Date.now() - startedRef.current) / 1000), 500);
  }

  async function holdWake() {
    // Holding the mic also holds the phone's audio focus, so a podcast pauses rather than ducks.
    holdAudioFocus(focusHolder);
    try { wakeRef.current = await (navigator as any).wakeLock?.request("screen") ?? null; } catch { wakeRef.current = null; }
  }
  function releaseWake() {
    releaseAudioFocus(focusHolder);
    void wakeRef.current?.release().catch(() => {});
    wakeRef.current = null;
  }

  function toggle() {
    if (listening) {
      if (capRef.current) void stopHost();
      else { meantStopRef.current = true; recRef.current?.stop(); }
      return;
    }
    if (!frameAllowsMic(typeof document === "undefined" ? undefined : document)) { showToast(MIC_REFUSED_BY_FRAME); return; }
    // Recording is never blocked by work already waiting: a link that is down
    // is exactly when somebody goes on talking, and the hold is what that is
    // for. The queue refuses in words at its own cap (`holdRefusal`).
    const now = boxRef.current.read();
    baseRef.current = now ? now.trimEnd() + " " : "";
    if (engine === "host") void startHost();
    else startBrowser();
  }

  function arm(send: Omit<ArmedSend, "token">): string {
    const key = boxRef.current.key?.() ?? "";
    const token = `a_${Date.now().toString(36)}_${randId(6)}`;
    const armed = { ...send, token };
    const ids = [...mine.current].filter(([, k]) => k === key).map(([id]) => id);
    armDictations(ids, armed);
    // Clips parked from here on never carry the typed part if one already does.
    armedFor.current.set(key, ids.length ? { ...armed, base: "" } : armed);
    return token;
  }
  function disarm(token: string) {
    for (const [k, a] of armedFor.current) if (a.token === token) armedFor.current.delete(k);
    disarmDictations(token);
  }

  function cut() {
    const rec = recRef.current;
    if (!rec) return;
    meantStopRef.current = true;
    recRef.current = null;
    rec.onresult = null;
    rec.onend = null;
    try { rec.abort(); } catch { /* already ended */ }
    recMicRef.current();
    // `onend` is not relied on: some WebViews fire no `end` after an abort.
    setListening(false);
    if (stopAtRef.current) { window.clearInterval(stopAtRef.current); stopAtRef.current = null; }
    releaseWake();
  }

  function finish(): Promise<boolean | "filed"> {
    if (listeningRef.current) toggle();
    const key = boxRef.current.key?.() ?? "";
    return new Promise((done) => {
      waiters.current.push({ key, ok: true, done });
      settle();
    });
  }

  return {
    supported: engine !== null,
    listening,
    heard: listening ? clock(heard) : null,
    transcribing: hold.sending,
    held: hold.held,
    engine,
    fallback: engine === "browser" ? fallback : null,
    pending: pendingFor(box.key?.() ?? ""),
    finish,
    arm,
    cut,
    disarm,
    toggle,
  };
}

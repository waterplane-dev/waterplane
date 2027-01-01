/**
 * The hands of the player: it does what `playerLogic.ts` says about the reading, and tells it what happened.
 *
 * Everything it touches comes in through `Deps`, so the promises with an order in them can be tested without a phone:
 * a summary is bought once, a sound that is no longer wanted never starts, and a dropped link is waited out.
 * `player.ts` plugs in the real ones.
 */
import type { PluginCallResult, ReaderMark } from "@waterplane/sdk";
import { closingQuestion, looksEnglish } from "../shared/answer.mts";
import { REWORD_MAX_CHARS, type Clip, type ReadAloudMethods, type ReadMode, type VoiceStatus } from "../shared/wire.mts";
import { toldKey, type Writer, type WriterInfo } from "../shared/writerName.mts";
import { clipsToAsk, isGoing, rewordedSteps, startMode, step, wordsOf, type Ask, type Offer, type PlayerEvent, type Reading, type Step } from "./playerLogic.ts";
import type { SoundOut } from "./sound.ts";
import { WHO_NOW, nobodyWords, tellShort } from "./tellWords.ts";

type Answer = PluginCallResult<ReadAloudMethods["reword"]["result"]>;

/** What was found to read; `note` is said when it starts. Or why there is nothing, as a sentence. */
export type Found = { readonly ask: Ask; readonly note?: string } | { readonly why: string };

export interface Deps {
  readonly store: { get(): Reading | null; set(r: Reading | null): void };
  readonly sound: Pick<SoundOut, "unlock" | "start" | "pause" | "resume" | "setRate" | "atMs">;
  say(text: string, reading: string): Promise<PluginCallResult<Clip>>;
  reword(args: ReadAloudMethods["reword"]["args"]): Promise<Answer>;
  /** Whom the person was told about (`toldKey`), and one more. */
  told(): readonly string[];
  agree(key: string): void;
  /** The player's screen, which says who writes; and the setting that chooses. */
  showPlayer(): void;
  openWriter(): void;
  /** A clip as an address the sound element plays, and giving that address back. */
  url(clip: Clip): string;
  free(url: string): void;
  /** What the desktop last said about its voice, a fresh look at it, and the screen that sets one up. */
  voice(): VoiceStatus | null;
  refreshVoice(): Promise<VoiceStatus | null>;
  openVoice(): void;
  /** What was asked for and has no voice yet, for that screen to offer; null once something is read. */
  hold(ask: Ask | null): void;
  mic(): boolean;
  link(): boolean;
  speed(): number;
  mark(mark: ReaderMark | null): void;
  /** A sentence that belongs to no reading. */
  toast(text: string): void;
  /** Keep the screen on. */
  awake(on: boolean): void;
  /** Run it later; returns the cancel. */
  later(fn: () => void, ms: number): () => void;
  mintId(): string;
}

export interface Player {
  /** Read this. Call it in the tap itself: the first thing it does is what lets the browser play sound later. */
  listen(ask: Ask): void;
  /**
   * Read what `find` brings. In the tap itself too: the strip stands from there on and says what it waits for. What
   * comes after a stop, or after something newer was tapped, is dropped without a word.
   */
  listenOnce(sessionId: string, find: () => Promise<Found>): void;
  /** One of the things a problem offers. */
  take(offer: Offer): void;
  /** The same words another way, from their beginning. */
  pick(mode: ReadMode): void;
  toggle(): void;
  back(): void;
  tell(e: Extract<PlayerEvent, { t: "play" | "pause" | "next" | "jump" | "mic" | "link" | "voice" | "close" }>): void;
  speedChanged(): void;
  /** Another writer was chosen, here or on another phone. */
  writerChanged(): void;
}

export const NOT_ENGLISH = "These words do not look like English, and the voice can only read English.";
const TOO_LONG = "This is too long for a summary or a rewording.";
const NO_CLIP = "This phone could not play what the desktop sent. Press play to try again.";
/** A call that got no answer, in core's words (`core/pluginCall.ts`): those name the plugin, not what is missing. */
const unanswered = (error: string): boolean => /^(no connection\b|the link dropped\b|could not reach the desktop\b)| did not answer within /.test(error);
const NO_ANSWER = {
  gist: "The desktop did not answer, so there is no summary yet.",
  reworded: "The desktop did not answer, so there is no rewording yet.",
  clip: "The desktop did not answer, so this sentence has no sound yet. Press play to try again.",
} as const;
/** How long until a clip the desktop never got to is asked for again. */
const AGAIN_MS = 1000;

/** What the sound element is doing for the reading: which take, under which number, and is it held. */
interface On { readonly take: number; sound: number | null; quiet: boolean; waits: (() => void) | null }

/** What belongs to the reading on now and is no part of its state. */
interface Things {
  readonly id: string;
  readonly ask: Ask;
  readonly markdown: string;
  readonly anyway: boolean;
  /** Each model text of these words, bought once: also while it is still on its way. */
  readonly bought: Partial<Record<ReadMode, Promise<Answer>>>;
  readonly urls: Map<number, string>;
  readonly asking: Set<number>;
  on: On | null;
}

export function createPlayer(d: Deps): Player {
  let now: Things | null = null;
  let looks = 0;

  const send = (e: PlayerEvent): void => {
    const before = d.store.get(), after = step(before, e);
    if (after === before) return;
    d.store.set(after);
    act();
  };

  /** Bring the sound, the asks, the mark and the screen to what the reading says. Harmless to repeat. */
  function act(): void {
    const r = d.store.get(), n = now;
    if (n && r?.id === n.id) {
      for (const [i, url] of n.urls) if (!r.held.includes(i)) { n.urls.delete(i); d.free(url); }
      if (r.status === "playing") soundOn(r, n); else soundOff(n);
      askClips(r, n);
    }
    const at = r && r.mode === "written" && r.status !== "ended" && r.status !== "problem" ? r.segments[r.index] : undefined;
    const turnId = at?.turnId ?? r?.turnId;
    d.mark(r && at?.at && turnId ? { sessionId: r.sessionId, turnId, ...at.at } : null);
    d.awake(!!r && isGoing(r) && (r.status === "playing" || r.link));
  }

  function soundOff(n: Things): void {
    const on = n.on;
    if (!on || on.quiet) return;
    on.quiet = true;
    on.waits?.();
    on.waits = null;
    if (on.sound !== null) d.sound.pause(on.sound);
  }

  function soundOn(r: Reading, n: Things): void {
    const failed = (why: "blocked" | "broken") => send({ t: "soundFailed", id: r.id, take: r.take, why });
    const begin = (on: On) => {
      const url = n.urls.get(r.index);
      on.waits = null;
      if (url === undefined) return;
      on.sound = d.sound.start(url, d.speed(), {
        ended: () => send({ t: "ended", id: r.id, take: r.take }), failed,
        // A key outside the app is a tap on play or pause: the reading follows it, so an open microphone still wins.
        paused: () => send({ t: "pause" }), resumed: () => send({ t: "play" }),
      });
    };
    if (n.on?.take === r.take) {
      const on = n.on;
      if (!on.quiet) return;
      on.quiet = false;
      // Paused in the pause before a sentence, or something else used the element meanwhile: from the beginning.
      if (on.sound === null || !d.sound.resume(on.sound, failed)) begin(on);
      return;
    }
    soundOff(n);
    const on: On = { take: r.take, sound: null, quiet: false, waits: null };
    n.on = on;
    if (r.gapMs) on.waits = d.later(() => begin(on), r.gapMs / d.speed());
    else begin(on);
  }

  function askClips(r: Reading, n: Things): void {
    for (const i of clipsToAsk(r, [...n.asking])) {
      n.asking.add(i);
      void d.say(r.segments[i]?.say ?? "", r.id).then((got) => {
        n.asking.delete(i);
        if (now !== n) return;
        if (got.ok) {
          let url: string | null = null;
          try { url = d.url(got.result); } catch { /* said below */ }
          if (url === null) send({ t: "clipRefused", id: n.id, index: i, why: NO_CLIP });
          else { n.urls.set(i, url); send({ t: "clip", id: n.id, index: i, ms: got.result.ms }); }
        } else if (unasked(got.error)) { d.later(() => { if (now === n) act(); }, AGAIN_MS); return; }
        else send({ t: "clipRefused", id: n.id, index: i, why: unanswered(got.error) ? NO_ANSWER.clip : got.error });
        act();
      });
    }
  }

  /** The desktop did not refuse this clip, it never got to it: another ask of this phone came first, or the link was down. */
  const unasked = (error: string): boolean => error === "superseded" || !d.link() || error.startsWith("no connection");

  function letGo(): void {
    if (!now) return;
    const n = now;
    now = null;
    soundOff(n);
    for (const url of n.urls.values()) d.free(url);
  }

  async function begin(ask: Ask, anyway: boolean): Promise<void> {
    d.sound.unlock();
    const known = d.voice();
    const noVoice = () => { d.hold(ask); d.openVoice(); };
    if (known && !known.ready) {
      if (!now) close(); // The strip of a reading that was only being fetched.
      noVoice();
      return;
    }
    d.hold(null);
    const { segments, markdown } = wordsOf(ask), mode = startMode(ask, segments), id = d.mintId();
    const bought = now?.markdown === markdown ? now.bought : {};
    letGo();
    now = { id, ask, markdown, anyway, bought, urls: new Map(), asking: new Set(), on: null };
    send({ t: "start", id, sessionId: ask.sessionId, turnId: ask.turn.id, mode, mic: d.mic(), link: d.link() });
    if (!known) {
      const s = await d.refreshVoice();
      if (now?.id !== id) return;
      if (s && !s.ready) { close(); noVoice(); return; }
    }
    const problem = (why: string, offers: readonly Offer[]) => send({ t: "problem", id, why, offers });
    const words = (w: { segments: readonly Step[]; question: number | null; by?: Reading["by"] }) => send({ t: "words", id, ...w });
    const english = looksEnglish(markdown);
    // A summary comes out in English whatever it is of, so somebody who chose one is not asked again.
    if (!english && !anyway && (mode === "written" || !ask.mode)) { problem(NOT_ENGLISH, ["anyway"]); return; }
    if (mode === "written") { words({ segments, question: null }); return; }
    if (markdown.length > REWORD_MAX_CHARS) { problem(TOO_LONG, ["written"]); return; }
    // Word for word only where the voice can say the words; else the summary itself ends with what is asked.
    const question = english ? closingQuestion(markdown) : null;
    const got = await (bought[mode] ??= d.reword({ sessionId: ask.sessionId, mode, text: markdown, question, told: d.told(), places: true }));
    if (got.ok && !("tell" in got.result)) {
      const { text, by, calls } = got.result;
      // A desktop of an older version does not say who wrote it.
      words({ ...rewordedSteps(text, mode, question), ...(by ? { by: { who: by, calls } } : {}) });
      return;
    }
    delete bought[mode];
    if (got.ok) {
      const who = (got.result as { tell: WriterInfo }).tell;
      if (who.by === "none") { problem(nobodyWords(who.why), ["writer", "written"]); return; }
      send({ t: "problem", id, why: tellShort(who), offers: ["agree", "written", "writer"], tell: who });
      // It is to be read before anything is sent, and the strip has no room for it.
      if (d.store.get()?.id === id) d.showPlayer();
      return;
    }
    if (unanswered(got.error)) problem(NO_ANSWER[mode], ["again", "written"]);
    else problem(got.error, ["written", "again"]);
  }

  async function fetchFirst(sessionId: string, find: () => Promise<Found>): Promise<void> {
    d.sound.unlock();
    d.hold(null);
    letGo();
    const id = d.mintId();
    send({ t: "start", id, sessionId, turnId: null, mode: "written", mic: d.mic(), link: d.link() });
    const got = await find(), r = d.store.get();
    if (r?.id !== id) return;
    if ("why" in got) { close(); d.toast(got.why); return; }
    void begin(got.ask, false);
    if (r.status === "paused") send({ t: "pause" }); // Held while it was fetched, so it waits for a tap.
    if (got.note && d.store.get()) d.toast(got.note);
  }

  /** Who would write is on screen, and it may be somebody else now: asked again with nobody told, so that no summary is
   *  written before a tap on what the person then reads. Until the answer is here nothing can be agreed to. */
  async function tellAgain(): Promise<void> {
    const n = now, r = d.store.get();
    if (!n || !r || r.status !== "problem" || !r.offers.includes("writer") || r.mode === "written") return;
    const nth = ++looks, problem = (why: string, offers: readonly Offer[], tell?: Writer) => send({ t: "problem", id: n.id, why, offers, ...(tell ? { tell } : {}) });
    problem(WHO_NOW, ["written", "writer"]);
    const got = await d.reword({ sessionId: n.ask.sessionId, mode: r.mode, text: n.markdown, question: null, told: [], places: true });
    if (now !== n || nth !== looks || d.store.get()?.status !== "problem") return;
    if (!got.ok) { problem(unanswered(got.error) ? NO_ANSWER[r.mode] : got.error, ["again", "written", "writer"]); return; }
    if (!("tell" in got.result)) { problem(NO_ANSWER[r.mode], ["again", "written"]); return; } // It never answers this with a summary.
    const who = got.result.tell;
    if (who.by === "none") problem(nobodyWords(who.why), ["writer", "written"]);
    else problem(tellShort(who), ["agree", "written", "writer"], who);
  }

  function close(): void { letGo(); send({ t: "close" }); }

  const player: Player = {
    listen: (ask) => { void begin(ask, false); },
    listenOnce: (sessionId, find) => { void fetchFirst(sessionId, find); },
    pick(mode) {
      const r = d.store.get();
      if (now && r && (r.mode !== mode || r.status === "problem")) void begin({ ...now.ask, mode }, now.anyway);
    },
    take(offer) {
      const r = d.store.get();
      if (!now || !r) return;
      if (offer === "writer") { d.openWriter(); return; }
      if (offer === "agree" && r.tell) d.agree(toldKey(r.tell));
      if (offer === "written") void begin({ ...now.ask, mode: "written" }, now.anyway);
      else void begin({ ...now.ask, mode: r.mode }, now.anyway || offer === "anyway");
    },
    toggle() {
      const r = d.store.get();
      if (r) send({ t: isGoing(r) ? "pause" : "play" });
    },
    back() { send({ t: "back", atMs: now?.on && now.on.sound !== null && now.on.take === d.store.get()?.take ? d.sound.atMs(now.on.sound) : 0 }); },
    tell(e) { if (e.t === "close") close(); else { send(e); if (e.t === "link") act(); } },
    writerChanged() { void tellAgain(); },
    speedChanged() { if (now?.on && now.on.sound !== null) d.sound.setRate(now.on.sound, d.speed()); },
  };
  return player;
}

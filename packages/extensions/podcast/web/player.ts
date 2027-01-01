/** The player as the app has it: `engine.ts` with the real sound, desktop and storage, and what a tap on the screen calls. */
import { core, createStore, extDeviceStorage, extStorage, isDemo, micOpen, pluginFileBytes, showNowPlaying, watchExtensionEnabled, watchMic } from "@waterplane/sdk";
import { PODCAST_ID, QUESTION_MAX } from "../shared/wire.mts";
import { demoBytes } from "./demofixture.ts";
import { createEngine } from "./engine.ts";
import { watchSounds, type OneVoice } from "./oneVoice.ts";
import { keepPlace, readPlaces } from "./place.ts";
import { hasNext, isGoing, linesOf, partOf, partsOf, placeIn, placeOf, soundMs, soundOf, type Event, type Playing } from "./playerLogic.ts";
import { createShelf } from "./shelf.ts";
import { createSoundOut } from "./sound.ts";
import { ask, askWhy, desk, loadEpisode, questions, readings, refresh, rowWhy, setQuestion, status } from "./state.ts";
import { speedOf } from "./words.ts";

/** The speed is this phone's; where an episode was left belongs to the desktop that has it. */
const phone = extDeviceStorage(PODCAST_ID), here = extStorage(PODCAST_ID);

/** What is on; null when nothing is. Written by the player alone. */
export const playing = createStore<Playing | null>(null);
export const speed = createStore<number>(speedOf(phone.read<unknown>("speed", 1)));
export const places = createStore(readPlaces(here.read<unknown>("places", {})));

const sound = createSoundOut();
const shelf = createShelf({ url: (b) => URL.createObjectURL(b), free: (u) => URL.revokeObjectURL(u) });
/** Not for the screen: the watch over other sounds, and when the place was last written down. */
const latch: { others: OneVoice | null; keptAt: number } = { others: null, keptAt: 0 };

/** While it plays, the place is written down this often: a phone may end the app without a word. */
const KEEP_EVERY_MS = 5000;
function keep(p: Playing, lasting: boolean): void {
  const now = Date.now();
  if (!lasting && now - latch.keptAt < KEEP_EVERY_MS) return;
  latch.keptAt = now;
  places.set(keepPlace(places.get(), p.id, placeOf(p, now)));
  here.write("places", places.get());
}

/** The phone's own controls (lock screen, headset, car): they name the chapter and work the keys. */
function phoneKeys(p: Playing | null): void {
  // An answer has one name for all its lines, and keeps it while the next one is waited for.
  const part = soundOf(p), a = p?.aside;
  if (!p || p.status === "ended" || !(a || part)) { showNowPlaying(PODCAST_ID, null); return; }
  showNowPlaying(PODCAST_ID, {
    title: a ? a.question : part!.title, artist: a ? "Your question" : part!.project, album: p.title, playing: isGoing(p),
    ...(a || !part ? {} : { ms: soundMs(p), durationMs: part.ms }), rate: speed.get(),
    keys: { play: () => { if (!micOpen()) tell({ t: "play" }); }, pause: () => tell({ t: "pause" }), previous: () => tell({ t: "step", by: -1 }), back: () => tell({ t: "back" }), ...(hasNext(p) ? { next: () => tell({ t: "step", by: 1 }) } : {}) },
  });
}

const engine = createEngine({
  store: { get: () => playing.get(), set: (p) => { playing.set(p); phoneKeys(p); } },
  sound,
  bytes: (id, part) => shelf.get(`${id} ${part.key}`, async () => {
    const r = await (part.clip ? desk.read("clip", { talk: part.talk!, line: part.index }) : desk.read("sound", { id, chapter: part.index, key: part.key }));
    if (!r.ok) return { error: r.error };
    return isDemo() ? demoBytes(r.result.path) : pluginFileBytes(r.result.path);
  }),
  rate: () => speed.get(),
  keep,
  missed: () => askWhy.set({ on: null, why: "The rest of the answer could not be fetched. The whole of it is under its chapter once it is written." }),
  hush: () => latch.others?.hush(),
});
const tell = (e: Event): void => engine.tell(e);

/** An open microphone would record the voices, so nothing starts while one is. */
function quietNow(): boolean {
  if (!micOpen()) return false;
  core().say.toast("The microphone is on. Finish speaking first, then tap play.");
  return true;
}
/** Every key of the player: call it in the tap itself. */
export const press = (e: Event): void => { if (e.t === "pause" || e.t === "close" || !quietNow()) engine.tap(e); };

/** Play an episode that is read already: from a chapter, else from where it was left, else from its beginning. */
export function playFrom(id: string, from?: { index: number; ms: number }): void {
  const episode = readings.get().get(id)?.episode;
  if (!episode) return;
  if (playing.get()?.id === id && from) { press({ t: "go", ...from }); return; }
  if (playing.get()?.id === id) { press({ t: "toggle" }); return; }
  press({ t: "open", episode, from: from ?? placeIn(partsOf(episode.list), places.get()[id]) });
}
/** The same for one whose words are not here yet: they are read first. The element is started in the tap for that, but not while it holds
 *  another episode, which would lose its place in it; a tap has started it before then. */
export async function playEpisode(id: string): Promise<void> {
  rowWhy.set(null);
  if (!readings.get().get(id)?.episode) {
    if (!playing.get() && !micOpen()) sound.unlock();
    if (!await loadEpisode(id)) { rowWhy.set({ id, why: readings.get().get(id)?.why ?? "The desktop did not send this episode." }); return; }
  }
  playFrom(id);
}

/** In a tap, for an episode that is still to be made. Not while the element holds one, which would lose its place in it. */
export function readySound(): void { if (!playing.get() && !micOpen()) sound.unlock(); }
/** Begin an episode nobody tapped on just now: only when nothing else sounds and no microphone is open. False = it did not. */
export function playWhenQuiet(id: string): boolean {
  const p = playing.get();
  if (micOpen() || latch.others?.busy() || (p && !["paused", "ended", "problem"].includes(p.status))) return false;
  void playEpisode(id);
  return true;
}

export function setSpeed(next: number): void {
  speed.set(speedOf(next));
  phone.write("speed", speed.get());
  sound.setRate(speed.get());
  phoneKeys(playing.get());
}

// ── a question while listening ──

/** `mic`: the microphone that opens next is a question's own. `waiting`: the question the desktop has and has not answered to the end. */
const asked: { mic: boolean; waiting: { readonly talk: string; readonly failed: (why: string) => void } | null } = { mic: false, waiting: null };
/** While an answer is waited for, the desktop is asked how it goes this often: a push can be lost on the way. */
const LOOK_EVERY_MS = 4000;
const LOST = "The desktop no longer works on this question: another one came in, or it was started again. If it was answered, the answer is under its chapter.";

/** Somebody begins to ask: the episode is still meanwhile, and the desktop collects what the answer needs. */
export function beginAsk(id: string, mic: boolean): void {
  asked.mic = mic;
  tell({ t: "hold" });
  void desk.read("ready", { id });
}
/** Nothing was asked after all: what was still only for that goes on. */
export function leaveAsk(): void { asked.mic = false; tell({ t: "unhold" }); }
/** Is a microphone open or being asked for? Nothing may sound then. */
export const micBusy = (): boolean => micOpen();

export interface About { readonly id: string; readonly index: number; readonly key: string }
/** The chapter that is on. */
const hereNow = (): About | null => { const p = playing.get(), c = partOf(p); return p && c ? { id: p.id, index: c.index, key: c.key } : null; };

/** Ask the voices, now: the typed or spoken words of the box `on`, about a chapter, else about what is on. The words leave the box when the
 *  desktop has them, and come back when it could not answer. Call it in the tap where there is one. */
export async function askNow(on: string, about: About | null): Promise<void> {
  const typed = questions.get()[on] ?? "", question = typed.trim(), of = about ?? hereNow();
  if (!question || question.length > QUESTION_MAX || !of) return;
  const p = playing.get(), episode = readings.get().get(of.id)?.episode, mine = p?.id === of.id;
  const talk = `q${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  askWhy.set(null);
  asked.mic = false; asked.waiting = null;
  // An episode without any sound has no player: its answer comes as a chapter to read.
  engine.tap({ t: "ask", talk, question, open: !mine && episode ? { episode, from: placeIn(partsOf(episode.list), places.get()[of.id]) } : null });
  const failed = (why: string): void => {
    tell({ t: "talk", talk, parts: null, whole: true });
    // The words go back where they came from, unless the next question is being written there.
    const free = ["", question].includes((questions.get()[on] ?? "").trim());
    if (free) setQuestion(on, question);
    askWhy.set({ on, why: free ? why : `Not answered: “${question}” ${why}` });
  };
  const why = await ask("ask", { id: of.id, chapter: of.index, key: of.key, ms: mine && partOf(p)?.key === of.key ? p.ms : null, question, talk });
  // An answer that got lost on the way is no refusal: the desktop may be at it, and asking again would cost again.
  if (why) { await refresh(); if (status.get()?.talk?.id !== talk) { failed(why); return; } }
  if (questions.get()[on] === typed) setQuestion(on, "");
  const me = { talk, failed };
  asked.waiting = me;
  follow();
  const look = (): void => { if (asked.waiting === me) { void refresh(); setTimeout(look, LOOK_EVERY_MS); } };
  setTimeout(look, LOOK_EVERY_MS);
}

/** What the desktop says of the answer, given to the player. */
function follow(): void {
  const on = asked.waiting, s = status.get();
  if (!on || !s) return;
  const t = s.talk;
  if (t?.id !== on.talk) { asked.waiting = null; on.failed(LOST); return; }
  if (t.state === "failed") { asked.waiting = null; on.failed(t.why ?? LOST); return; }
  const parts = linesOf(t), whole = t.state === "done";
  tell({ t: "talk", talk: t.id, parts, whole });
  if (!whole) return;
  asked.waiting = null;
  if (t.why) askWhy.set({ on: null, why: `${t.why} The answer is under its chapter, to read.` });
}

/** What the player has to hear about for as long as the app runs. */
export function watchWorld(): () => void {
  const leave = (): void => { const p = playing.get(); if (p) keep(p, true); };
  addEventListener("pagehide", leave);
  const offs = [
    // The episode that plays was read again (a chapter came to it), or removed, here or on another phone.
    readings.subscribe(() => { const p = playing.get(), episode = p && readings.get().get(p.id)?.episode; if (episode) tell({ t: "episode", episode }); }),
    status.subscribe(follow),
    status.subscribe(() => { const p = playing.get(), s = status.get(); if (p && s && !s.episodes.some((e) => e.id === p.id)) tell({ t: "close" }); }),
    watchMic((open) => { if (open) tell({ t: asked.mic ? "hold" : "pause" }); }),
    watchExtensionEnabled(PODCAST_ID, (on) => {
      if (on) latch.others ??= watchSounds(HTMLMediaElement.prototype, () => sound.element, () => tell({ t: "pause" }));
      else { tell({ t: "close" }); latch.others?.off(); latch.others = null; }
    }),
    () => removeEventListener("pagehide", leave),
  ];
  return () => { for (const off of offs) off(); };
}

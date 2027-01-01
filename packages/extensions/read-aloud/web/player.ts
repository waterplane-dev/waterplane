/**
 * The player as the app has it: `engine.ts` with the real sound, desktop, reader and screen plugged in, and what a
 * tap somewhere else in the app calls (`listen`, `listenToLast`).
 */
import {
  core, createStore, extDeviceStorage, extStorage, micOpen, readTurns, setReaderMark, showNowPlaying, watchConnStatus, watchExtensionEnabled, watchMic,
} from "@waterplane/sdk";
import { ago } from "@waterplane/kit";
import type { SessionInfo } from "@waterplane/shared";
import { READ_ALOUD_ID } from "../shared/wire.mts";
import { createPlayer } from "./engine.ts";
import { isGoing, lastAnswer, type Ask, type Reading } from "./playerLogic.ts";
import { clipBlob, sound } from "./sound.ts";
import { closeVoice, heldAsk, openVoice, openWriter, readAloud, refreshVoice, voiceStatus } from "./voice/state.ts";
import { openPlayer } from "./state.ts";
import { MODE_WORDS, moves, savedWords, speedOf } from "./words.ts";

const kept = extDeviceStorage(READ_ALOUD_ID);
/** Per desktop: "this desktop's Claude login" and an address on it are another account and another machine on the next. */
const agreed = extStorage(READ_ALOUD_ID);

/** What is being read, null when nothing is. Written by the player alone. */
export const reading = createStore<Reading | null>(null);
export const speed = createStore<number>(speedOf(kept.read<unknown>("speed", 1)));
/** Whom the person was told about as the writer of a summary, on this desktop (a switch to another reloads the app): read from what was stored, junk left out. */
const told = createStore<readonly string[]>(((v) => (Array.isArray(v) ? v.filter((k): k is string => typeof k === "string") : []))(agreed.read<unknown>("told", [])));
/** Is the player screen up? The strip then steps aside: that screen has the same keys. */
export const onPlayerScreen = createStore(false);

/** Holds the screen on while asked to. A lock ends when the page is hidden, so it is taken again when it is back. */
function screenKeeper(): (on: boolean) => void {
  let wanted = false, asking = false, watching = false;
  let lock: WakeLockSentinel | null = null;
  const take = async () => {
    if (!wanted || lock || asking || document.visibilityState !== "visible" || !("wakeLock" in navigator)) return;
    asking = true;
    try {
      const got = await navigator.wakeLock.request("screen");
      got.addEventListener("release", () => { if (lock === got) lock = null; });
      lock = got;
      if (!wanted) void got.release();
    } catch { /* refused (a low battery): the screen goes dark in its own time, as without this */ } finally { asking = false; }
  };
  return (on) => {
    wanted = on;
    if (!on) { void lock?.release(); return; }
    if (!watching) { watching = true; document.addEventListener("visibilitychange", () => void take()); }
    void take();
  };
}

export const player = createPlayer({
  store: reading,
  sound,
  say: (text, id) => readAloud.read("say", { text, reading: id }),
  reword: (args) => readAloud.call("reword", args),
  told: () => told.get(),
  agree: (key) => { if (!told.get().includes(key)) { told.set([...told.get(), key]); agreed.write("told", told.get()); } },
  showPlayer: () => { if (!onPlayerScreen.get()) openPlayer(); },
  url: (clip) => URL.createObjectURL(clipBlob(clip)),
  free: (url) => URL.revokeObjectURL(url),
  voice: () => voiceStatus.get(),
  refreshVoice,
  openVoice,
  openWriter,
  hold: (ask) => heldAsk.set(ask),
  mic: micOpen,
  link: () => core().conn.status === "open",
  speed: () => speed.get(),
  mark: setReaderMark,
  toast: (text) => core().say.toast(text),
  awake: screenKeeper(),
  later: (fn, ms) => { const t = setTimeout(fn, ms); return () => clearTimeout(t); },
  mintId: () => `r${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
});
sound.onTakeover(() => player.tell({ t: "pause" }));
/** Tells the player when another writer is chosen, in the settings here or on another phone. */
function watchWriter(): void {
  let was: string | null = null;
  voiceStatus.subscribe(() => {
    const s = voiceStatus.get();
    if (!s) return;
    const by = JSON.stringify([s.writer, s.local, s.desktopWriter]), other = was !== null && by !== was;
    was = by;
    if (other) player.writerChanged();
  });
}
watchWriter();

/** Read this aloud. Call it in the tap itself: a browser plays sound later only for an element that a tap started. */
export const listen = (ask: Ask): void => player.listen(ask);

/** The voice screen's way back to what was asked for before there was a voice. */
export function listenToHeld(): void {
  const ask = heldAsk.get();
  if (!ask) return;
  listen(ask);
  closeVoice();
}

export function setSpeed(next: number): void {
  speed.set(speedOf(next));
  kept.write("speed", speed.get());
  player.speedChanged();
}

/** The newest finished answer of a session, without its reader open. */
export const listenToLast = (session: SessionInfo): void => player.listenOnce(session.id, async () => {
  const got = await readTurns(session.id);
  if ("why" in got) return got;
  const turn = lastAnswer(got.turns, session.running && !session.idle);
  if (!turn) return { why: "There is no finished answer in this session yet." };
  return { ask: { sessionId: session.id, turn }, ...(got.savedAt === null ? {} : { note: savedWords(ago(got.savedAt)) }) };
});

/** The phone's own controls (lock screen, headset, car): they name the session and work the strip's keys. */
function phoneKeys(r: Reading | null): void {
  if (!r || r.status === "ended") { showNowPlaying(READ_ALOUD_ID, null); return; }
  const { back, next } = moves(r), { sessions, sessionRowTitle } = core().world, session = sessions.find((s) => s.id === r.sessionId);
  showNowPlaying(READ_ALOUD_ID, {
    title: (session && sessionRowTitle(session)) || "Read aloud", artist: MODE_WORDS[r.mode], playing: isGoing(r), rate: speed.get(),
    // No length is known, so no position is shown: the words are spoken one sentence at a time.
    keys: { play: () => player.tell({ t: "play" }), pause: () => player.tell({ t: "pause" }), ...(back ? { previous: () => player.back() } : {}), ...(next ? { next: () => player.tell({ t: "next" }) } : {}) },
  });
}

/** Which voice speaks, whatever else the status says. */
const voiceNow = (): string => { const s = voiceStatus.get(); return s ? JSON.stringify([s.engine, s.engine === "pocket" ? s.voice : s.server]) : ""; };

/** What the player has to hear about for as long as the app runs. */
export function watchWorld(): () => void {
  let voice = voiceNow();
  const offs = [
    reading.subscribe(() => phoneKeys(reading.get())),
    watchMic((open) => {
      if (open) sound.stopOnce(); // A voice's sample would be recorded just as a reading would.
      player.tell({ t: "mic", open });
    }),
    voiceStatus.subscribe(() => {
      const next = voiceNow(), other = voice !== "" && next !== voice;
      voice = next;
      if (other) player.tell({ t: "voice" });
    }),
    watchConnStatus((status) => player.tell({ t: "link", up: status === "open" })),
    watchExtensionEnabled(READ_ALOUD_ID, (on) => { if (!on) player.tell({ t: "close" }); }),
  ];
  return () => { for (const off of offs) off(); };
}

/**
 * What sounds, told to the phone: the lock screen names it, and the keys of a headset or a car work it.
 *
 * In the app on Android the shell holds it (`ShellMediaPlugin.java`), which also keeps the sound going in the background: a
 * WebView tells Android nothing of its own. Everywhere else, the iPhone app included, it is the browser's `navigator.mediaSession`.
 * The keys only ask: what then sounds is the player's to say, by calling this again.
 */
import { defineShellGlobal, nativePlugin } from "../shellBridge.ts";

export type PlayKey = "play" | "pause" | "previous" | "next" | "back";
export interface NowPlaying {
  readonly title: string;
  readonly artist?: string;
  readonly album?: string;
  /** Also true while the next piece is fetched: it goes on by itself. */
  readonly playing: boolean;
  /** Where it is and how long it is, in ms of the sound itself; left out where the length is not known. */
  readonly ms?: number;
  readonly durationMs?: number;
  readonly rate?: number;
  /** A key that is left out is not offered. */
  readonly keys: { readonly [K in PlayKey]?: () => void };
}

interface MediaPlugin { show(o: Record<string, unknown>): Promise<void>; clear(): Promise<void> }

/** Who has the keys, what was shown last and where its clock stood then. */
const on: { owner: string | null; now: NowPlaying | null; shown: string; ms: number; at: number } = { owner: null, now: null, shown: "", ms: 0, at: 0 };
/** The phone counts the position on by itself; it is told again only when it is off by more than this. */
const DRIFT_MS = 2000;

const KEYS: readonly [PlayKey, MediaSessionAction][] = [["play", "play"], ["pause", "pause"], ["previous", "previoustrack"], ["next", "nexttrack"], ["back", "seekbackward"]];
const press = (key: PlayKey): void => on.now?.keys[key]?.();

/**
 * `owner` plays this, holds it paused, or (null) has nothing on. The keys belong to whoever played last: one that is paused does
 * not take them from another. Cheap to call at every tick.
 */
export function showNowPlaying(owner: string, now: NowPlaying | null): void {
  if (owner !== on.owner && (!now || (on.now && !now.playing))) return;
  on.owner = now ? owner : null;
  on.now = now;
  const media = nativePlugin<MediaPlugin>("Media");
  if (!now) {
    if (!on.shown) return;
    on.shown = "";
    if (media) void media.clear().catch(() => {});
    else inBrowser(null);
    return;
  }
  const { title, artist = "", album = "", playing, ms = 0, durationMs = 0, rate = 1, keys } = now;
  const facts = { title, artist, album, playing, durationMs, rate, previous: !!keys.previous, next: !!keys.next, back: !!keys.back };
  const shown = JSON.stringify([owner, facts]), at = Date.now();
  if (shown === on.shown && Math.abs(on.ms + (playing ? (at - on.at) * rate : 0) - ms) < DRIFT_MS) return;
  on.shown = shown; on.ms = ms; on.at = at;
  if (media) void media.show({ ...facts, ms }).catch(() => {});
  else inBrowser(now);
}

function inBrowser(now: NowPlaying | null): void {
  const media = globalThis.navigator?.mediaSession as MediaSession | undefined;
  if (!media) return;
  media.metadata = now && typeof MediaMetadata === "function" ? new MediaMetadata({ title: now.title, artist: now.artist ?? "", album: now.album ?? "" }) : null;
  media.playbackState = now ? (now.playing ? "playing" : "paused") : "none";
  for (const [key, action] of KEYS) try { media.setActionHandler(action, now?.keys[key] ? () => press(key) : null); } catch { /* this browser has no such key */ }
  try {
    if (now?.durationMs) media.setPositionState({ duration: now.durationMs / 1000, position: Math.min(now.ms ?? 0, now.durationMs) / 1000, playbackRate: now.rate ?? 1 });
    else media.setPositionState();
  } catch { /* it draws no position */ }
}

/** Once, at boot: the shell's keys come in here. */
export function installMediaKeys(): void {
  defineShellGlobal("MediaKey", (key: string) => { if (KEYS.some(([k]) => k === key)) press(key as PlayKey); });
}

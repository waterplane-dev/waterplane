/**
 * The voice screen's rules and words, pure: which part of the screen a status asks for, what a voice's row
 * offers, and what becomes of a tap that has to wait for a download. `state.ts` acts, `VoiceSheet.tsx` draws.
 */
import { POCKET_VOICES, pocketVoice, type PocketVoice } from "../../shared/voices.mts";
import type { ServerVoice, SetupState, VoiceStatus } from "../../shared/wire.mts";
import { writerLine } from "./writerLogic.ts";

/** What "hear it" says. */
export const SAMPLE = "This is how your answers will sound when I read them to you.";
export const WHAT_IT_IS = "An English voice on your desktop reads answers out loud, and nothing is sent to a speech service.";
/** Why a sample that the desktop did make was not heard. */
export const NOT_HEARD = {
  blocked: 'The browser wants a tap before it plays sound. Tap "hear it" again.',
  broken: "This phone could not play what the desktop sent.",
} as const;
const READY = "The voice is ready.";
/** `held`: an answer waits for it, and its button stands under this line. */
export const readyLine = (held: boolean): string => (held ? READY : `${READY} Tap the headphones on an answer to listen to it.`);
/** From an ask to the first sound, on an Apple silicon Mac, 2026-12-24 (docs/decisions, read-aloud-voice-is-pocket-tts). */
export const ENGINE_SPEED = "Measured on one Mac: Pocket's first words come in a quarter of a second, Kokoro's in about 4 seconds.";
/** Stands in for a voice's id where the speech server is the one that is heard. */
export const SERVER = "server";

const count = (bytes: number): number => Math.round(bytes / 1e6);
/** Megabytes as a person reads them. Something is never "0 MB". */
export const mb = (bytes: number): string => `${Math.max(1, count(bytes))} MB`;

export type VoiceView = "refused" | "setup" | "voices" | "server";
/** Which part stands at the top of the screen. */
export function viewOf(s: VoiceStatus): VoiceView {
  if (s.engine === "server") return "server";
  if (s.pocketRefusal) return "refused";
  return s.ready ? "voices" : "setup";
}

/**
 * The ONE primary button on the screen. `listen`: a tap on listen led here and there is a voice now. `hear`: the chosen
 * voice was set up just now. `server`: the speech server's form, when its fields are open.
 */
export type Lead = "setup" | "listen" | "hear" | "server";
export function leadOf(s: VoiceStatus, justSetUp: boolean, held: boolean): Lead {
  if (held && s.ready) return "listen";
  const view = viewOf(s);
  return view === "setup" ? "setup" : view === "voices" && justSetUp ? "hear" : "server";
}

export interface Progress { readonly label: string; /** "12 of 233 MB"; null when nothing is left to fetch. */ readonly amount: string | null; readonly done: number; readonly total: number }
export function progressOf(setup: SetupState): Progress | null {
  if (setup.state !== "running") return null;
  const { label, doneBytes: done, totalBytes: total } = setup;
  // Below the total until it is all there: "8 of 8 MB" is never still loading.
  const amount = done < total ? `${Math.max(0, Math.min(Math.floor(done / 1e6), count(total) - 1))} of ${mb(total)}` : null;
  return { label: label.charAt(0).toUpperCase() + label.slice(1), amount, done: Math.min(done, total), total };
}
export const progressLine = (p: Progress): string => (p.amount ? `${p.label} · ${p.amount}` : p.label);

/** The sentence over the set-up button: the last try's failure, what is still missing, or what this is. */
export function setupLine(s: VoiceStatus): { text: string; warn: boolean } {
  if (s.setup.state === "failed") return { text: s.setup.why, warn: true };
  return { text: (s.pocketInstalled && s.why) || WHAT_IT_IS, warn: false };
}
/** Nothing to download, and yet not ready: it only has to say its first sentence. */
export const setupButton = (s: VoiceStatus): string => (s.needBytes > 0 ? `set up the voice · ${mb(s.needBytes)}` : "try the voice");

/** Did this status end a set-up that was running? Then the screen says so, once. */
export const becameReady = (prev: VoiceStatus | null, next: VoiceStatus): boolean =>
  prev !== null && !prev.ready && prev.setup.state === "running" && next.engine === "pocket" && next.ready;

// ── a tap on a voice ──

/** `ask`: the desktop has not answered yet. `fetch`: its download runs. `make`: the sample is being made. */
export type AskAt = "ask" | "fetch" | "make" | "speak" | "failed";
/**
 * What the person asked of ONE voice, held while it takes. There is one at a time: a tap on another row takes its
 * place, so a voice fetched for a tap the person has left behind neither speaks nor becomes the chosen one.
 */
export interface VoiceAsk {
  /** When it was tapped, which names it: an answer that comes for an earlier one is dropped. */
  readonly n: number;
  /** A voice's id, or `SERVER`. */
  readonly who: string;
  readonly choose: boolean;
  readonly hear: boolean;
  readonly at: AskAt;
  /** Why it failed, as a sentence. */
  readonly why: string | null;
}

/** Waiting for a download, so a further wish for the same voice can join it. */
export const isWaiting = (a: VoiceAsk | null): boolean => a?.at === "ask" || a?.at === "fetch";

/** A tap on a voice that is not on the desktop yet: a new request, or a second wish for the one that already waits. */
export function askFor(prev: VoiceAsk | null, n: number, who: string, wish: "choose" | "hear"): VoiceAsk {
  const joined = prev && prev.who === who && isWaiting(prev) ? prev : null;
  return {
    n: joined?.n ?? n, who, at: joined?.at ?? "ask", why: null,
    choose: wish === "choose" || !!joined?.choose, hear: wish === "hear" || !!joined?.hear,
  };
}

/** What a new status means for the request: `go` its voice is here, `over` the download ended without it. */
export function afterStatus(a: VoiceAsk | null, s: VoiceStatus): "none" | "wait" | "go" | "over" {
  if (a?.at !== "fetch") return "none";
  if (s.voicesInstalled.includes(a.who)) return "go";
  return s.setup.state === "running" ? "wait" : "over";
}
export const overWhy = (s: VoiceStatus): string => (s.setup.state === "failed" ? s.setup.why : "The download ended before this voice was on the desktop. Tap it again.");

/** Another screen covers this one and Back returns to it: a sample that is being made or spoken is dropped, the rest waits. */
export const onCover = (a: VoiceAsk | null): VoiceAsk | null => (a?.at === "make" || a?.at === "speak" ? null : a);

/** The screen was left: nothing speaks to somebody who is elsewhere, but a voice they chose still becomes the chosen one. */
export const onLeave = (a: VoiceAsk | null): VoiceAsk | null => (a && isWaiting(a) && a.choose ? { ...a, hear: false } : null);

/** `wait` runs already, so a tap adds nothing. */
export interface HearButton { readonly kind: "hear" | "wait" | "stop"; readonly text: string }
export function hearButton(who: string, s: VoiceStatus, a: VoiceAsk | null): HearButton {
  if (a?.who === who) {
    if (a.at === "speak") return { kind: "stop", text: "stop" };
    if (a.at === "make") return { kind: "wait", text: "making it…" };
    if (isWaiting(a)) return { kind: "wait", text: (a.at === "fetch" && progressOf(s.setup)?.amount) || "asking…" };
  }
  const v = who === SERVER || s.voicesInstalled.includes(who) ? undefined : pocketVoice(who);
  return { kind: "hear", text: v ? `hear it · ${mb(v.bytes)}` : "hear it" };
}

/** Drawn before "show N more", so that the engine and the foot are not under nineteen rows. */
export const FIRST_VOICES = 5;
/** In the table's order, always, so no row moves when another one is chosen. What is on the desktop is never hidden. */
export function shownVoices(s: VoiceStatus, a: VoiceAsk | null, all: boolean, voices: readonly PocketVoice[] = POCKET_VOICES): readonly PocketVoice[] {
  return all ? voices : voices.filter((v, i) => i < FIRST_VOICES || v.id === s.voice || v.id === a?.who || s.voicesInstalled.includes(v.id));
}

// ── the speech server ──

export interface ServerForm {
  /** The person picked the server and has not saved it yet. */
  readonly open: boolean;
  /** Typed and not saved. A status that arrives meanwhile never replaces it. */
  readonly draft: ServerVoice | null;
  /** The desktop's refusal of the last save. */
  readonly why: string | null;
}
export const NO_FORM: ServerForm = { open: false, draft: null, why: null };

/** Is there something to save: an engine only picked so far, or a field that differs from what is saved. */
export function serverUnsaved(s: VoiceStatus, f: ServerForm): boolean {
  const d = f.draft;
  return s.engine !== "server" || (d !== null && (d.url !== s.server.url || d.model !== s.server.model || d.voice !== s.server.voice));
}

/** The server is only picked: who reads until it is taken into use. Null when it is, or was not picked. */
export function stillLine(s: VoiceStatus, f: ServerForm): string | null {
  if (s.engine === "server" || !f.open) return null;
  return s.ready ? `Still reading with ${pocketVoice(s.voice)?.name ?? s.voice} until you tap "use this server".` : 'This server does not read yet: tap "use this server".';
}

// ── the foot, and the row in Settings ──

export function creditLine(voice: string): string {
  const v = pocketVoice(voice);
  return `Pocket TTS by Kyutai, CC BY 4.0.${v ? ` ${v.name}: ${v.from}, ${v.licence}.` : ""}`;
}

/** The state in a few words: whose voice reads, and who writes. `problem`: why the last look at the desktop failed. */
export function rowLine(s: VoiceStatus | null, online: boolean, problem: string | null): string {
  if (!s) return !online ? "No connection to the desktop." : problem ? `The desktop did not answer: ${problem}` : "Asking the desktop…";
  if (s.engine === "server") return `${s.server.voice}, from the speech server on this desktop. ${writerLine(s)}`.trimEnd();
  if (s.pocketRefusal) return s.pocketRefusal;
  if (s.ready) return `${pocketVoice(s.voice)?.name ?? s.voice}, from Pocket. ${writerLine(s)}`.trimEnd();
  const p = progressOf(s.setup);
  if (p) return `Being set up${p.amount ? ` · ${p.amount}` : ""}`;
  return s.setup.state === "failed" ? "The set-up did not finish." : "Not set up yet.";
}

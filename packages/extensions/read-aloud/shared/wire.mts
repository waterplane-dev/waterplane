/**
 * Read aloud: what the phone asks the desktop for, and what a reading is made of.
 *
 * The desktop is a pure function of its arguments here: `say` turns ONE piece of text into ONE clip and
 * remembers nothing about it, so a dropped link is a repeated question, never a lost place. The phone holds
 * the reading: the segments, where it is, what comes next. Nothing is spoken, summarised or downloaded
 * without a tap.
 *
 * Why it is built this way, with the measurements: ../README.md.
 */

import type { Placed, WriterInfo } from "./writerName.mjs";

export const READ_ALOUD_ID = "read-aloud";

/** What is read. `gist` and `reworded` are one model call on the desktop each; `written` is rules only. */
export const READ_MODES = ["gist", "written", "reworded"] as const;
export type ReadMode = typeof READ_MODES[number];

/** Where a segment's words stand in the reader: a turn's block and its SOURCE lines (1-based, inclusive). */
export interface SourceAt { readonly block: number; readonly l0: number; readonly l1: number }

/** One piece of a reading: one clip, one highlight, one step of "next". */
export interface Segment {
  /** What the voice gets: numbers spelled out, symbols worded (`speakable`). Never longer than `SAY_MAX_CHARS`. */
  readonly say: string;
  /** What the player shows: the same words as a person would write them. */
  readonly show: string;
  /** Present only for words that stand in the reader as they are (`written`). */
  readonly at?: SourceAt;
  /** A pause to leave after this segment, in ms (the end of a paragraph, a heading). Absent = none. */
  readonly gapMs?: number;
}

/** The longest text one clip is made of: about 20 s of speech, so its reply fits `plugin.call`'s 512 KB. */
export const SAY_MAX_CHARS = 280;
/** The longest answer a rewording is asked for (`api.askModel` takes 64,000; the call's args 64 KB). */
export const REWORD_MAX_CHARS = 40_000;
/** An answer of at most this many spoken words is read as it is: a summary of it would save nothing. */
export const GIST_MIN_WORDS = 90;

/** `pocket`: Kyutai's Pocket TTS, set up by a tap. `server`: a speech server already running on this desktop
 *  that speaks OpenAI's `/v1/audio/speech` (Kokoro and others). */
export const ENGINES = ["pocket", "server"] as const;
export type EngineId = typeof ENGINES[number];

export interface ServerVoice {
  /** The whole address of the speech route. Loopback only: words never leave this desktop. */
  readonly url: string;
  readonly model: string;
  readonly voice: string;
}
export const DEFAULT_SERVER: ServerVoice = { url: "http://127.0.0.1:8101/v1/audio/speech", model: "kokoro", voice: "af_heart" };

/** Who writes a summary or a rewording. `session`: the assistant the session runs on, by its own login or server, so
 *  the words go nowhere new. `desktop`: always the model this desktop uses for its own short texts, which is Claude's
 *  unless the desktop's settings name another. `local`: always one model on a model server of this desktop. */
export const WRITERS = ["session", "desktop", "local"] as const;
export type WriterId = typeof WRITERS[number];

export interface LocalWriter {
  /** The address as OpenAI's clients take it, without a route. Loopback only: the words stay on this desktop. */
  readonly url: string;
  readonly model: string;
}
/** Where Ollama listens. */
export const DEFAULT_LOCAL_URL = "http://127.0.0.1:11434/v1";
/** A model such a server has. `bytes`: its size on the disk where the server says so, else null. `runsAt`: another
 *  machine that runs it, where the server says so. */
export interface LocalModel extends Placed { readonly id: string; readonly bytes: number | null }

/** A running or failed download. `label` is what is being fetched, in words. */
export type SetupState =
  | { readonly state: "idle" }
  | { readonly state: "running"; readonly label: string; readonly doneBytes: number; readonly totalBytes: number }
  | { readonly state: "failed"; readonly why: string };

/** Everything the voice screen draws, and what the listen button checks before it starts. */
export interface VoiceStatus {
  readonly engine: EngineId;
  /** The chosen Pocket voice (`POCKET_VOICES` id). */
  readonly voice: string;
  readonly server: ServerVoice;
  /** Can the chosen engine speak right now? */
  readonly ready: boolean;
  /** Why not, as a sentence. Null when ready. */
  readonly why: string | null;
  /** Can Pocket run on this desktop at all; null = yes, else the sentence. */
  readonly pocketRefusal: string | null;
  /** Is Pocket's program and model on the disk, and which voices are. */
  readonly pocketInstalled: boolean;
  readonly voicesInstalled: readonly string[];
  /** Bytes the set-up tap still has to download for the chosen voice (0 when installed). */
  readonly needBytes: number;
  /** Bytes read aloud keeps on this desktop's disk. */
  readonly diskBytes: number;
  readonly setup: SetupState;
  /** Who writes summaries and rewordings, and the local model last chosen (kept while `desktop` writes). `local`
   *  with no model is a choice that cannot be used: a rewording is refused, never sent to Claude instead. */
  readonly writer: WriterId;
  readonly local: (LocalWriter & Placed) | null;
  /** Who `desktop` is right now, and who writes for a Claude session, so that a person can be told where their words go. */
  readonly desktopWriter: WriterInfo;
}

/** `m4a`: AAC in MP4, plays as it is. `ulaw`: headerless 8-bit G.711 mu-law, mono, which the phone turns
 *  into a WAV itself: what a desktop without an encoder can still send at half the size. */
export type ClipCodec = "m4a" | "ulaw";
export interface Clip {
  readonly codec: ClipCodec;
  /** Samples a second (24000 from Pocket). */
  readonly rate: number;
  /** How long it plays, from the samples the voice made. */
  readonly ms: number;
  readonly b64: string;
}

/** `calls`: how many model calls it took, one or two. */
export interface Reworded { readonly text: string; readonly ms: number; readonly by: WriterInfo; readonly calls: number }

/** The host half's methods. A refusal is THROWN with a sentence for the person (`{ ok:false, error }` on the phone). */
export interface ReadAloudMethods {
  /** Read-only. */
  status: { args: Record<string, never>; result: VoiceStatus };
  /** A tap: download what the chosen (or named) voice still needs. Answers at once; progress is the `status` push. */
  setup: { args: { voice?: string }; result: VoiceStatus };
  /** A tap: choose the engine, the voice, the server, or who writes. Unknown or unusable values are refused, never adjusted. */
  configure: { args: { engine?: EngineId; voice?: string; server?: ServerVoice; writer?: WriterId; local?: LocalWriter }; result: VoiceStatus };
  /** Read-only: the models a server on this desktop has. No `url` = the chosen server, else Ollama's address. */
  models: { args: { url?: string }; result: { url: string; models: readonly LocalModel[] } };
  /** A tap, confirmed: delete Pocket's program, model and voices from this desktop. */
  remove: { args: Record<string, never>; result: VoiceStatus };
  /** One model call. `text` is the answer's markdown; the answer is plain sentences. `question` is what the
   *  phone will read word for word after a gist, so the gist leaves it out; null when the answer asks nothing.
   *  `told`: whom the person was told about (`toldKey`). Anybody else is not asked: the reply is who it would be.
   *  `places`: this app reads `runsAt`; one that does not would name the wrong place. */
  reword: { args: { sessionId: string; mode: "gist" | "reworded"; text: string; question: string | null; told: readonly string[]; places: true }; result: Reworded | { readonly tell: WriterInfo } };
  /** One clip. Idempotent: the phone asks it with `read()`, so a dropped link asks again. `reading` is the
   *  phone's id for the reading on now: asks still waiting for an older one from that phone are dropped.
   *  `voice` overrides the chosen Pocket voice (the voice screen's "hear it"). */
  say: { args: { text: string; reading: string; voice?: string }; result: Clip };
}

/** One line of `render`. `voice`: a Pocket voice id, else the chosen one; the server engine ignores it. `gapMs`: the
 *  pause after this line (250 when absent, at most 10,000), beside the pauses its own paragraphs ask for. */
export interface RenderLine { readonly text: string; readonly voice?: string; readonly gapMs?: number }
export const RENDER_MAX_LINES = 400;
export const RENDER_MAX_CHARS = 60_000;

/** A turn as `prepare` takes it: its text, and `other` wherever something else (a tool call) stood between. */
export interface PreparedTurn { readonly id: string; readonly blocks: readonly ({ readonly type: "text"; readonly text: string } | { readonly type: "other" })[] }

/**
 * For another extension on this desktop, never for a phone: a caller with a device or a route is refused.
 * A refusal is thrown as a sentence.
 */
export interface ReadAloudInProcess {
  /** Say every line and write ONE sound file. `out` is in the host's plugins folder, outside read aloud's own;
   *  its folder must exist. `mime` says what was written, whatever `out` is called. `starts[i]`: ms where line i begins.
   *  `signal` aborted: the voice stops, no file is written and the call is refused. */
  render: { args: { lines: readonly RenderLine[]; out: string; signal?: AbortSignal }; result: { mime: "audio/mp4" | "audio/wav"; bytes: number; ms: number; starts: readonly number[] } };
  /** What to say of one turn, as lines for `render`. `short` summarises a long answer (one model call, after `told`
   *  as for `reword`); `full` never calls a model. `by` null: `lines` are the answer as written, its closing
   *  question in them. `by` set: they are the summary, and `question` is NOT in them. */
  prepare: {
    args: { turn: PreparedTurn; mode: "short" | "full"; sessionId: string; told: readonly string[] };
    result: { lines: readonly string[]; question: string | null; by: WriterInfo | null } | { readonly tell: WriterInfo };
  };
}

/** `plugin.push` event: a new `VoiceStatus` (a download moved, the choice changed on another phone). */
export const STATUS_PUSH = "status";

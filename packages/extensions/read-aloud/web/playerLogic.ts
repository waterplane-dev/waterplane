/**
 * What is being read, as one value, and every change to it. Pure: no sound, no link, no clock. `player.ts` does what
 * this says (asks for clips, plays, pauses) and reports back what happened.
 *
 * Anything that comes back late names what it is about: a clip its reading and its sentence, a sound its `take`. So an
 * answer for a reading that is gone, or a sentence that was skipped, can fill a place in the row but never play.
 */
import type { ReaderPick } from "@waterplane/sdk";
import type { TranscriptTurn } from "@waterplane/shared";
import { answerOf, answerText } from "../shared/answer.mts";
import { plainSegments, spokenWords, toSegments } from "../shared/segments.mts";
import type { Writer, WriterInfo } from "../shared/writerName.mts";
import { GIST_MIN_WORDS, SAY_MAX_CHARS, type ReadMode, type Segment } from "../shared/wire.mts";

// ── which words ──

/** What a tap asks to hear: a turn's answer, or `picks`: just those blocks, or with `from` the first of them and on. */
export interface Ask {
  readonly sessionId: string;
  readonly turn: TranscriptTurn;
  readonly mode?: ReadMode;
  readonly picks?: readonly ReaderPick[];
  readonly from?: boolean;
}

/** A sentence of the reading. `turnId`: whose block `at` names, because picked blocks may be of several turns. */
export interface Step extends Segment { readonly turnId?: string }

interface Piece { turnId: string; block: number; text: string; from?: { l0: number }; only?: { l0: number; l1: number }[] }

function piecesOf({ turn, picks, from }: Ask): Piece[] {
  const first = picks?.[0];
  if (!picks || !first) return answerOf(turn).map((p) => ({ turnId: turn.id, ...p }));
  if (!from) {
    const out: Piece[] = [];
    for (const { turn: t, block, l0, l1 } of picks) {
      const b = t.blocks[block], last = out[out.length - 1];
      if (last?.turnId === t.id && last.block === block) last.only?.push({ l0, l1 });
      else if (b?.kind === "text") out.push({ turnId: t.id, block, text: b.text, only: [{ l0, l1 }] });
    }
    return out;
  }
  const t = first.turn, answer = answerOf(t);
  // From inside the answer: the rest of the answer. From something said on the way to it: everything said since.
  const all = answer.some((p) => p.block === first.block) ? answer
    : t.blocks.flatMap((b, block) => (b.kind === "text" && b.text.trim() ? [{ block, text: b.text }] : []));
  return all.filter((p) => p.block >= first.block)
    .map((p) => ({ turnId: t.id, ...p, ...(p.block === first.block ? { from: { l0: first.l0 } } : {}) }));
}

/** The piece's own lines, for a model: nested list items are picked with their parent, so a line counts once. */
function markdownOf({ text, from, only }: Piece): string {
  return text.split("\n").filter((_, i) => (!from || i + 1 >= from.l0) && (!only || only.some((r) => i + 1 >= r.l0 && i + 1 <= r.l1))).join("\n");
}

/** The words asked for: as sentences to read as they stand, and as markdown for a summary or a rewording. */
export function wordsOf(ask: Ask): { segments: Step[]; markdown: string } {
  const pieces = piecesOf(ask);
  return {
    segments: pieces.flatMap((p) => toSegments(p.text, { block: p.block, ...(p.from ? { from: p.from } : {}), ...(p.only ? { only: p.only } : {}) })
      .map((s) => ({ ...s, turnId: p.turnId }))),
    markdown: answerText(pieces.map((p) => ({ text: markdownOf(p) }))),
  };
}

/** How a tap that names no mode is read: picked words and short answers as they stand, a long answer as its summary. */
export function startMode(ask: Ask, segments: readonly Segment[]): ReadMode {
  if (ask.mode) return ask.mode;
  return ask.picks?.length || spokenWords(segments) <= GIST_MIN_WORDS ? "written" : "gist";
}

/** Words the voice says before a text that the screen says in its own way: in its first sentence, or alone where that is full. */
function led(lead: string, steps: readonly Step[]): Step[] {
  const [first, ...rest] = steps;
  if (!first) return [];
  const say = `${lead}: ${first.say}`;
  return say.length <= SAY_MAX_CHARS ? [{ ...first, say }, ...rest] : [{ say: `${lead}.`, show: "" }, ...steps];
}

/**
 * A model's text as sentences. A summary says out loud that it is one, and after it comes the question it left
 * out, as the answer asks it. `question`: where that starts.
 */
export function rewordedSteps(text: string, mode: "gist" | "reworded", question: string | null): { segments: Step[]; question: number | null } {
  const plain: Step[] = plainSegments(text);
  if (mode !== "gist") return { segments: plain, question: null };
  const summary = led("In short", plain), asked = question === null ? [] : led("The question", plainSegments(question));
  return { segments: [...summary, ...asked], question: asked.length ? summary.length : null };
}

export const hasAnswer = (turn: TranscriptTurn): boolean => answerOf(turn).some((p) => /\p{L}/u.test(p.text));

/** The newest finished turn with something to hear: while the session works, its newest turn is not finished. */
export function lastAnswer(turns: readonly TranscriptTurn[], working: boolean): TranscriptTurn | null {
  const started = turns.filter((t) => !t.queued);
  return (working ? started.slice(0, -1) : started).reverse().find(hasAnswer) ?? null;
}

// ── the reading ──

export type Status =
  /** its words are not here yet (a summary is being written) */ | "preparing"
  /** its words are here, the sound of the sentence on now is not */ | "loading"
  | "playing" | "paused" | "ended"
  /** there are no words to read, and `why` says why */ | "problem";

/** What a problem leaves the person to do: hear it as written, ask once more, hear it although it is not English. */
export type Offer = "written" | "again" | "anyway" | /** go on, now that it was said who writes */ "agree" | /** to the setting that says who writes */ "writer";

export interface Reading {
  readonly id: string;
  readonly sessionId: string;
  /** Null: which answer it is still has to be fetched. */
  readonly turnId: string | null;
  readonly mode: ReadMode;
  readonly status: Status;
  readonly segments: readonly Step[];
  /** The first sentence of the question read after a summary. */
  readonly question: number | null;
  /** The sentence on now. */
  readonly index: number;
  /** One more each time the sentence on now is to start from its beginning: what tells "again" from "go on". */
  readonly take: number;
  /** The silence before the sentence on now, left by the one before it. */
  readonly gapMs: number;
  /** The sentences whose sound is on this phone. */
  readonly held: readonly number[];
  /** The ones the desktop refused: asked for again when it is their turn, not before. */
  readonly refused: readonly number[];
  /** A sentence for the person: why it stopped by itself, or why there is nothing to read. */
  readonly why: string | null;
  readonly offers: readonly Offer[];
  /** Whom the person has to be told about before a summary is asked for; `why` then says it in one line. */
  readonly tell: Writer | null;
  /** Who wrote the words of a summary or a rewording, and in how many calls. */
  readonly by: { readonly who: WriterInfo; readonly calls: number } | null;
  /** Is a microphone open, is the desktop reachable. */
  readonly mic: boolean;
  readonly link: boolean;
  /** Characters said and how long that took, over the clips that came: the pace of this voice. */
  readonly pace: { readonly chars: number; readonly ms: number };
}

export type PlayerEvent =
  | { t: "start"; id: string; sessionId: string; turnId: string | null; mode: ReadMode; mic: boolean; link: boolean }
  | { t: "words"; id: string; segments: readonly Step[]; question: number | null; by?: Reading["by"] }
  | { t: "problem"; id: string; why: string; offers: readonly Offer[]; tell?: Writer }
  | { t: "play" } | { t: "pause" } | { t: "next" } | { t: "close" }
  /** `atMs`: how far into the sentence it is. */
  | { t: "back"; atMs: number }
  | { t: "jump"; index: number }
  | { t: "clip"; id: string; index: number; ms: number }
  | { t: "clipRefused"; id: string; index: number; why: string }
  | { t: "ended"; id: string; take: number }
  | { t: "soundFailed"; id: string; take: number; why: "blocked" | "broken" }
  | { t: "mic"; open: boolean }
  | { t: "link"; up: boolean }
  /** Another voice was chosen: what is on this phone was said by the last one. */
  | { t: "voice" };

/** Sooner than this into a sentence, "back" means the one before. */
export const BACK_MS = 1500;
/** Sounds asked for beyond the sentence on now; and kept behind it, for "back". */
export const AHEAD = 2, BEHIND = 3;
/** Asks on their way to the desktop at once: it makes one clip at a time. */
export const MAX_ASKS = 2;

export const MIC_ON = "The microphone is on. Press play when you have finished speaking.";
export const NOTHING = "There is nothing in these words that can be read aloud.";
const BLOCKED = "The browser wants a tap before it plays sound. Press play.";
const BROKEN = "This sentence did not play. Press play to fetch it again.";

const without = (list: readonly number[], i: number): readonly number[] => (list.includes(i) ? list.filter((x) => x !== i) : list);
const inReach = (r: Reading, i: number): boolean => i >= r.index - BEHIND && i <= r.index + AHEAD;
/** Would it be sounding if nothing had to be waited for? */
export const isGoing = (r: Reading): boolean => r.status === "preparing" || r.status === "loading" || r.status === "playing";

/** Sound on, as soon as there is some. An open microphone would record it, so then not. */
function go(r: Reading): Reading {
  if (r.mic) return { ...r, status: "paused", why: MIC_ON };
  if (!r.segments.length) return { ...r, status: "preparing", why: null };
  return { ...r, status: r.held.includes(r.index) ? "playing" : "loading", why: null, refused: without(r.refused, r.index) };
}

/** To the beginning of this sentence, going on or staying quiet. */
function moveTo(r: Reading, index: number, going: boolean, gapMs = 0): Reading {
  const at: Reading = { ...r, index, take: r.take + 1, gapMs, why: null, status: "paused" };
  const kept = { ...at, held: at.held.filter((i) => inReach(at, i)) };
  return going ? go(kept) : kept;
}

const over = (r: Reading): Reading => ({ ...r, status: "ended", why: null, gapMs: 0 });

export function step(r: Reading | null, e: PlayerEvent): Reading | null {
  if (e.t === "start") {
    const { t: _, ...what } = e;
    return go({ ...what, status: "preparing", segments: [], question: null, index: 0, take: 0, gapMs: 0, held: [], refused: [], why: null, offers: [], tell: null, by: null, pace: { chars: 0, ms: 0 } });
  }
  if (!r || ("id" in e && e.id !== r.id)) return r;
  switch (e.t) {
    case "close": return null;
    case "words": {
      if (r.segments.length || r.status === "problem") return r;
      if (!e.segments.length) return { ...r, status: "problem", why: NOTHING, offers: [] };
      const ready = { ...r, segments: e.segments, question: e.question, by: e.by ?? null };
      return r.status === "paused" ? ready : go(ready);
    }
    case "problem": return r.segments.length ? r : { ...r, status: "problem", why: e.why, offers: e.offers, tell: e.tell ?? null };
    case "play":
      if (r.status === "ended") return moveTo(r, 0, true);
      return r.status === "paused" ? go(r) : r;
    case "pause": return isGoing(r) ? { ...r, status: "paused", why: null } : r;
    case "next":
      if (!r.segments.length || r.status === "ended") return r;
      return r.index + 1 < r.segments.length ? moveTo(r, r.index + 1, isGoing(r)) : over(r);
    case "back":
      if (!r.segments.length) return r;
      if (r.status === "ended") return moveTo(r, r.index, true);
      return moveTo(r, Math.max(0, e.atMs < BACK_MS ? r.index - 1 : r.index), isGoing(r));
    case "jump": return e.index >= 0 && e.index < r.segments.length ? moveTo(r, e.index, true) : r;
    case "clip": {
      const said = r.segments[e.index];
      if (!said || r.held.includes(e.index) || !inReach(r, e.index)) return r;
      const got: Reading = { ...r, held: [...r.held, e.index], refused: without(r.refused, e.index), pace: { chars: r.pace.chars + said.say.length, ms: r.pace.ms + e.ms } };
      return e.index === r.index && r.status === "loading" ? go(got) : got;
    }
    case "clipRefused":
      if (e.index === r.index && isGoing(r)) return { ...r, status: "paused", why: e.why };
      return r.refused.includes(e.index) ? r : { ...r, refused: [...r.refused, e.index] };
    case "ended": {
      if (e.take !== r.take || (r.status !== "playing" && r.status !== "paused")) return r;
      if (r.index + 1 >= r.segments.length) return over(r);
      return moveTo(r, r.index + 1, r.status === "playing", r.segments[r.index]?.gapMs ?? 0);
    }
    case "soundFailed": {
      if (e.take !== r.take || r.status !== "playing") return r;
      if (e.why === "blocked") return { ...r, status: "paused", why: BLOCKED };
      return { ...r, status: "paused", why: BROKEN, take: r.take + 1, held: without(r.held, r.index) };
    }
    case "mic": {
      if (r.mic === e.open) return r;
      if (e.open) return isGoing(r) ? { ...r, mic: true, status: "paused", why: null } : { ...r, mic: true };
      return { ...r, mic: false, why: r.why === MIC_ON ? null : r.why };
    }
    case "link": return r.link === e.up ? r : { ...r, link: e.up };
    case "voice": {
      const fresh: Reading = { ...r, refused: [], pace: { chars: 0, ms: 0 } };
      // The sentence that sounds is said to its end; one that was paused is said again by the new voice.
      return r.status === "playing" ? { ...fresh, held: r.held.filter((i) => i === r.index) } : { ...fresh, held: [], take: r.take + 1 };
    }
  }
}

/** The clips to ask the desktop for now, the nearest first. `asking`: the ones of this reading already on their way. */
export function clipsToAsk(r: Reading | null, asking: readonly number[]): number[] {
  if (!r || !r.link || (r.status !== "loading" && r.status !== "playing")) return [];
  const want: number[] = [];
  for (let i = r.index; i <= r.index + AHEAD && i < r.segments.length; i++) {
    if (!r.held.includes(i) && !r.refused.includes(i) && !asking.includes(i)) want.push(i);
  }
  return want.slice(0, Math.max(0, MAX_ASKS - asking.length));
}

// ── what the screens say ──

/** What a voice needs for one character before any clip has shown its own pace (measured: ../README.md). */
const MS_PER_CHAR = 52;

/** How long the rest takes, from the sentence on now, at this speed. Null when there is no rest. */
export function msLeft(r: Reading, speed: number): number | null {
  if (!r.segments.length || r.status === "ended") return null;
  const each = r.pace.chars ? r.pace.ms / r.pace.chars : MS_PER_CHAR;
  return r.segments.slice(r.index).reduce((n, s) => n + s.say.length * each + (s.gapMs ?? 0), 0) / speed;
}

export interface Paragraph { readonly from: number; readonly to: number }
/** The sentences as the paragraphs they stand in: a paragraph ends where a pause is left. `to` is exclusive. */
export function paragraphsOf(segments: readonly Segment[], question: number | null): Paragraph[] {
  const out: Paragraph[] = [];
  let from = 0;
  segments.forEach((s, i) => {
    if (i + 1 < segments.length && !s.gapMs && i + 1 !== question) return;
    out.push({ from, to: i + 1 });
    from = i + 1;
  });
  return out;
}

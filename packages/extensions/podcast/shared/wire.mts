/**
 * Podcast: what the phone, or another extension on this desktop, asks the desktop for.
 *
 * One episode explains what the agents built since a moment, why, and what was hard, for one listener who has
 * not read the code. The desktop gathers the material, one model call writes the script, read aloud's voices
 * speak it, and the files stay on the desktop until they are removed.
 *
 * Nothing is written without a person's tap or the daily time they switched on: `make` is a paid call.
 */

export const PODCAST_ID = "podcast";

/** What an episode can be about. The order is the order on the screen. `ask` is what the writer is told. */
export const ASPECTS = [
  { id: "built", name: "What was built", ask: "what was built and what the owner can do now that they could not do before" },
  { id: "intent", name: "How my wishes changed", ask: "how the owner's own intention changed: what they first asked for, what they learned on the way, what they want now" },
  { id: "decisions", name: "Architecture decisions", ask: "architecture decisions: the need, the choice, what was given up for it" },
  { id: "architecture", name: "How the architecture changed", ask: "how the shape of the system changed: which part now does what, and what talks to what" },
  { id: "technology", name: "Technology choices", ask: "technology choices: which database, library, model or service was picked, and why that one" },
  { id: "security", name: "Security", ask: "security: who could have done what, and what stops them now" },
  { id: "bugs", name: "Serious bugs", ask: "serious bugs at a high level: what a person would have suffered, why it could happen, what makes it impossible now" },
  { id: "challenges", name: "What was hard", ask: "what was hard: the problems the agents had to think about, and the insight that solved them" },
] as const;
export type AspectId = typeof ASPECTS[number]["id"];
export const DEFAULT_ASPECTS: readonly AspectId[] = ["built", "intent", "decisions", "technology", "challenges"];

/** From when on. `last`: since the newest episode ended, else since yesterday. */
export const SPANS = ["last", "yesterday", "days3", "week"] as const;
export type SpanId = typeof SPANS[number];

export const MINUTES = [5, 10, 20] as const;
export type Minutes = typeof MINUTES[number];

/** `two`: one explains, one asks. `one`: a single voice. */
export type Voices = "two" | "one";

/** Who writes: the careful model, or the cheaper one. Names and prices are the desktop's to say (`Options.writers`). */
export type WriterChoice = "best" | "cheaper";

/** Everything a person picks for an episode. The last one made is the next one's starting point. */
export interface Choices {
  readonly span: SpanId;
  /** Repo ids; null = every project with work in that time. */
  readonly repos: readonly string[] | null;
  readonly aspects: readonly AspectId[];
  readonly minutes: Minutes;
  readonly voices: Voices;
  readonly writer: WriterChoice;
  /** The person's own words for today ("only the vault, and why the wall"). Empty = none. At most `NOTE_MAX`. */
  readonly note: string;
}
export const NOTE_MAX = 500;

export interface Line { readonly who: "A" | "B"; readonly text: string; /** Where the line starts in the chapter's sound, once there is one. */ readonly ms?: number;
  /** Says which project and chapter come next, after a pause. Set on the first line where the project changes; not the writer's words. */ readonly next?: true }

/** A session a chapter was told from: the way back to it (`conversationWay`). */
export interface Source {
  /** The conversation's id. */
  readonly id: string;
  /** Its name when the episode was made; empty = it had none. */
  readonly title: string;
  /** The checkout it ran in, null when no archive lists it. */
  readonly dir: string | null;
  /** When its last turn in the episode's time ended. */
  readonly at: number;
}
export const SOURCES_MAX = 6;

export interface Chapter {
  readonly project: string;
  readonly aspect: AspectId;
  readonly title: string;
  readonly lines: readonly Line[];
  /** How long the sound is; null = not spoken (no voice set up, or it failed: `Episode.soundWhy`). */
  readonly ms: number | null;
  /** Set on a chapter made by "go deeper" or by a question: the index of the chapter it belongs to, and what was asked. `talk`: it was
   *  answered while the person listened (`Talk.id`), so the phone that heard it then does not play it again a minute later. */
  readonly deeper?: { readonly of: number; readonly question: string; readonly talk?: string };
  /** The sessions it was told from, the most telling first. Absent: made before this was kept, or told from records and changes alone. */
  readonly sources?: readonly Source[];
}

/**
 * Names a chapter whatever its number becomes, before it has a sound and after: a chapter made by "go deeper" moves the numbers of
 * those behind it, and a phone may not have heard of it yet.
 */
export const keyOf = (c: Chapter): string => [c.project, c.aspect, c.title, c.deeper?.question ?? "", c.lines[0]?.text.slice(0, 40) ?? "", ...(c.deeper?.talk ? [c.deeper.talk] : [])].join("|");

export interface EpisodeHead {
  readonly id: string;
  readonly title: string;
  readonly madeAt: number;
  /** The time the episode covers. */
  readonly from: number;
  readonly to: number;
  readonly projects: readonly string[];
  readonly aspects: readonly AspectId[];
  readonly chapters: number;
  readonly ms: number | null;
  /** Bytes on the desktop's disk. */
  readonly bytes: number;
  /** Told from one conversation, from a place in the reader on (`fromHere`): no episode about what happened since the last one. */
  readonly here?: true;
}
/** One answer of a conversation, and what was asked for it. */
export interface HereTurn { readonly at: number; readonly ask: string; readonly answer: string }
/** The words a person wants to hear as a podcast, as their reader has them. */
export interface FromHere {
  /** The project's id, for "go deeper"; null = this phone does not list it. */
  readonly repoId: string | null;
  readonly project: string;
  readonly conversation: { readonly id: string; readonly title: string; readonly dir: string | null } | null;
  /** True: exactly these passages. False: from the first one's beginning to the end of the conversation. */
  readonly picked: boolean;
  /** Oldest first. */
  readonly turns: readonly HereTurn[];
}
export interface Episode extends EpisodeHead {
  readonly list: readonly Chapter[];
  /** At most three things that wait for the owner. Also spoken, as the last chapter's end. */
  readonly open: readonly string[];
  readonly writtenBy: string;
  /** Why there is no sound, as a sentence; null when every chapter has one. */
  readonly soundWhy: string | null;
  /** What was left out of the material because it did not fit, as a sentence; null = nothing. */
  readonly leftOut: string | null;
}

/** One at a time. `writing` has no percentage: it is one model call of about a minute. */
export type Job =
  | { readonly state: "idle" }
  | { readonly state: "running"; readonly step: "gathering" | "writing" | "speaking"; readonly done: number; readonly of: number; readonly since: number; readonly what: "episode" | "deeper"; readonly episodeId: string | null }
  | { readonly state: "failed"; readonly why: string; readonly at: number; readonly what: "episode" | "deeper"; /** Set for `deeper`, so that any phone says it on that chapter. */ readonly on?: AskedOn };

/** The chapter a "go deeper" was asked on (`keyOf`), and what was asked. */
export interface AskedOn { readonly episodeId: string; readonly key: string; readonly question: string }

/** One line of an answer, spoken as soon as it is written. */
export interface TalkLine { readonly who: "A" | "B"; readonly text: string; /** How long its own sound is; null = not spoken yet, or not at all (`Talk.why`). */ readonly ms: number | null;
  /** "Back to the episode.": for a listener whose episode now goes on. No part of the answer. */ readonly back?: true }
/**
 * A question put to the two voices while the person listens, and their answer as far as it is there. The newest one only. Its lines
 * can be fetched one by one (`clip`); the whole of it stays in the episode as a chapter under the one it was asked on.
 */
export interface Talk {
  /** Given by the phone that asks. */
  readonly id: string;
  readonly episodeId: string;
  /** The chapter it was asked on (`keyOf`). */
  readonly key: string;
  readonly question: string;
  readonly at: number;
  /** `answering`: lines are there and more may come. `done`: all of it is there. `failed`: there is no answer, `why` says it. */
  readonly state: "thinking" | "answering" | "done" | "failed";
  readonly lines: readonly TalkLine[];
  /** The chapter it became (`keyOf`); null until the words are saved. */
  readonly chapter: string | null;
  /** With `failed`; else why its lines have no sound. */
  readonly why: string | null;
}

export interface ProjectWork { readonly id: string; readonly name: string; /** Turns a person or an agent ended, and commits, in the span. */ readonly turns: number; readonly commits: number }
export interface WriterWords { readonly choice: WriterChoice; readonly name: string; /** Where the words go, as a sentence. */ readonly goes: string; /** About how much one episode costs at list price, in words; null = unknown. */ readonly price: string | null }

export interface Daily { readonly on: boolean; /** "07:00", the desktop's own clock. */ readonly at: string }

export interface Status {
  readonly job: Job;
  /** Beside the job, not instead of it: a question can be asked while an episode is made. */
  readonly talk: Talk | null;
  readonly episodes: readonly EpisodeHead[];
  readonly last: Choices;
  readonly daily: Daily;
  readonly writers: readonly WriterWords[];
  /** Null = read aloud can speak; else the sentence why not. An episode is then text only. */
  readonly voiceWhy: string | null;
}

export interface PodcastMethods {
  /** Read-only. */
  status: { args: Record<string, never>; result: Status };
  /** Read-only: which projects had work in that span. */
  projects: { args: { span: SpanId }; result: { from: number; to: number; projects: readonly ProjectWork[] } };
  /** A tap, paid: write and speak an episode. Answers at once; progress is the `status` push. Refused while one runs, or when nothing happened. */
  make: { args: { choices: Choices }; result: Status };
  /** A tap, paid: a short episode about these words, by the writer and with the voices of the last choices. Answers at once, like `make`. */
  fromHere: { args: { from: FromHere }; result: Status };
  /** A tap: stop the running job. Before the words are written nothing is left of it; after that they stay, with the sound there is. */
  cancel: { args: Record<string, never>; result: Status };
  /** Read-only. */
  episode: { args: { id: string }; result: Episode };
  /** A tap, confirmed: delete one episode from the desktop. */
  remove: { args: { id: string }; result: Status };
  /** Read-only: the sound of one chapter, as a one-time download path under `/api/`. With `key` (`keyOf`) it is that chapter's, whatever its number is by now. */
  sound: { args: { id: string; chapter: number; key?: string }; result: { path: string; name: string; mime: string; bytes: number; ms: number } };
  /** A tap, paid: explain one chapter in more depth, or answer a question about it. Adds a chapter after it. Answers at once, like `make`. */
  deeper: { args: { id: string; chapter: number; question: string }; result: Status };
  /** Read-only, free: somebody is about to ask about this episode, so its material is collected now (5 s) and kept for a while. */
  ready: { args: { id: string }; result: null };
  /** A tap, paid: the voices answer a question about a chapter, line by line as it is written (`Status.talk`). `ms`: where in the chapter
   *  the listener stopped it. `whole`: nobody hears the lines one by one, only the chapter it becomes. A new question ends the one before. */
  ask: { args: { id: string; chapter: number; key?: string; ms: number | null; question: string; talk: string; whole?: boolean }; result: Status };
  /** Read-only: the sound of one line of the newest answer, as a one-time download path under `/api/`. */
  clip: { args: { talk: string; line: number }; result: { path: string; name: string; mime: string; bytes: number; ms: number } };
  /** A tap, free: speak the chapters that have no sound yet (a voice that was missing, stopped or failed). Answers at once, like `make`. */
  speak: { args: { id: string }; result: Status };
  /** A tap: the daily episode, made with the last choices. Off until switched on. */
  daily: { args: Daily; result: Status };
}
/** What `deeper` asks when the person only tapped "go deeper". */
export const DEEPER_DEFAULT = "Explain this in more depth: how it works, why it was built this way, and what the alternatives would have cost.";
export const QUESTION_MAX = 1000;

/** `plugin.push` event: a new `Status`. */
export const STATUS_PUSH = "status";

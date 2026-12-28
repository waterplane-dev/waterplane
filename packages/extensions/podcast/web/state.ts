/**
 * What the Podcast screen knows, and its ONE writer: every answer and push of the desktop comes through here, and everything a tap asks
 * for goes out here. The desktop decides what is true (`status`); this phone holds what is ticked, typed and unfolded.
 *
 * Nothing is written, spoken or removed without a tap. A refusal is kept where it was tapped, in the desktop's words. Typed words are
 * kept on the phone with every letter and leave only when the desktop has them.
 */
import { core, createStore, extStorage, featureSheetId, pluginClient } from "@waterplane/sdk";
import { askConfirm } from "@waterplane/kit";
import {
  DEEPER_DEFAULT, PODCAST_ID, type Choices, type Daily, type Episode, type EpisodeHead, type PodcastMethods, type ProjectWork, type SpanId, type Status,
} from "../shared/wire.mts";
import { FIRST, madeNow, readChoices, sameChoices, spanOf, toMake } from "./formLogic.ts";
import { createSaves } from "./saves.ts";
import { sizeWord } from "./words.ts";

/** (Mapped, because an interface has no index signature.) */
export const desk = pluginClient<{ [K in keyof PodcastMethods]: PodcastMethods[K] }>(PODCAST_ID);
const kept = extStorage(PODCAST_ID);

/** Not persisted: after a reload it is one tap away. */
export const PODCAST_SHEET = featureSheetId("podcast", "home");
/** Always on the list with the player, also from the strip over "New episode". */
export const openPodcast = (): void => { formOpen.set(false); core().nav.open(PODCAST_SHEET); };
export const closePodcast = (): void => core().nav.close(PODCAST_SHEET);
/** Does the player stand at the foot of this screen now? The strip at the top then steps aside. */
export const onScreen = createStore(false);

// ── what the desktop said ──

export const status = createStore<Status | null>(null);
/** Why the last look failed; null after one that did not. */
export const trouble = createStore<string | null>(null);

/** An episode as it was read, with the head's own count of its chapters: when that moves, it is read again. */
interface Reading { readonly episode: Episode | null; readonly why: string | null; readonly chapters: number; readonly ms: number | null }
export const readings = createStore<ReadonlyMap<string, Reading>>(new Map());
/** Being read now, and those that changed meanwhile. */
const coming = new Map<string, Promise<Episode | null>>(), changed = new Set<string>();

async function read(id: string, head: EpisodeHead | undefined, was: Reading | undefined): Promise<Episode | null> {
  const r = await desk.read("episode", { id });
  // While it is read again the old words stay on screen, and stay when that fails.
  const next: Reading = r.ok ? { episode: r.result, why: null, chapters: head?.chapters ?? r.result.chapters, ms: head ? head.ms : r.result.ms } : { episode: was?.episode ?? null, why: r.error, chapters: was?.chapters ?? -1, ms: was?.ms ?? null };
  readings.set((m) => new Map(m).set(id, next));
  return r.ok ? r.result : null;
}

/** The episode in full: from here when it is still the one the desktop has, else read (`again`: read in any case). Null: `readings` says why. */
export function loadEpisode(id: string, again = false): Promise<Episode | null> {
  const on = coming.get(id);
  if (on) { if (again) changed.add(id); return on; }
  const head = status.get()?.episodes.find((e) => e.id === id), was = readings.get().get(id);
  if (!again && was?.episode && (!head || (head.chapters === was.chapters && head.ms === was.ms))) return Promise.resolve(was.episode);
  const p = read(id, head, was).finally(() => {
    coming.delete(id);
    // It moved while it was read: chapters are spoken one after the other.
    const then = status.get()?.episodes.find((e) => e.id === id);
    if (changed.delete(id) || (head && then && (then.chapters !== head.chapters || then.ms !== head.ms))) void loadEpisode(id, true);
  });
  coming.set(id, p);
  return p;
}

/** The id of the episode this app saw being made (`madeNow`): its card says so, until the screen is left. */
export const justMade = createStore<string | null>(null);

/** Every status the desktop sends, answers and pushes alike. */
function take(s: Status): void {
  const was = status.get();
  trouble.set(null);
  status.set(s);
  letGo(s);
  const held = justMade.get(), made = madeNow(held, was, s);
  justMade.set(made);
  if (made !== null && made !== held) void lookForWork(true);
  if (was?.job.state === "running" && s.job.state === "idle") deeperAsk.set(null);
  // It is being made, here or by another phone: how it goes stands on the list.
  if (s.job.state === "running" && s.job.what === "episode") formOpen.set(false);
  // The end of a job changes what an episode says of its sound, which its head does not show.
  const over = was?.job.state === "running" && s.job.state !== "running" ? was.job.episodeId : null;
  for (const id of readings.get().keys()) {
    if (s.episodes.some((e) => e.id === id)) void loadEpisode(id, id === over);
  }
}

/** The desktop's `status` push. Anything that is no status is dropped: the next look asks again. */
export function notePush(data: unknown): void {
  const s = data as Partial<Status> | null;
  if (s && typeof s === "object" && s.job && Array.isArray(s.episodes) && s.last && s.daily) take(s as Status);
}

export async function refresh(): Promise<void> {
  const r = await desk.read("status", {});
  if (r.ok) take(r.result); else trouble.set(r.error);
}

/** Send a tap. Null when it was taken, else why not. */
export async function ask<K extends keyof PodcastMethods>(method: K, args: PodcastMethods[K]["args"]): Promise<string | null> {
  const r = await desk.call(method, args);
  if (!r.ok) return r.error;
  take(r.result as Status);
  return null;
}

// ── a new episode ──

/** What is ticked and typed here; null = nothing touched yet, so the last episode's choices stand. */
const draft = createStore<Choices | null>(readChoices(kept.read<unknown>("draft", null)));
export const draftStore = draft;
export const choices = (): Choices => draft.get() ?? status.get()?.last ?? FIRST;
export function setChoices(next: Choices): void { draft.set(next); kept.write("draft", next); }
function dropDraft(): void { draft.set(null); kept.remove("draft"); }
/** What was sent to be made, and the draft it was made from. */
const sent = createStore<{ readonly from: Choices; readonly asked: Choices } | null>(null);
/** The draft goes once the desktop's `last` is what was sent. It saves that only when it has found work, which can be after its answer. */
function letGo(s: Status): void {
  const on = sent.get();
  if (!on || !sameChoices(s.last, on.asked)) return;
  // What was typed since the tap is newer, and stays.
  if (draft.get() === on.from) dropDraft();
  sent.set(null);
}

export interface Work { readonly span: SpanId; /** Null while the desktop looks. */ readonly projects: readonly ProjectWork[] | null; readonly why: string | null }
export const work = createStore<Work | null>(null);
/** Which projects had work in the time that is picked. */
export async function lookForWork(again = false): Promise<void> {
  const s = status.get();
  if (!s) return;
  const span = spanOf(choices(), s.episodes.length > 0), was = work.get();
  if (was?.span === span && !was.why && !again) return;
  // The same time looked at again keeps its rows until the new ones are here.
  work.set({ span, projects: was?.span === span ? was.projects : null, why: null });
  const r = await desk.read("projects", { span });
  if (work.get()?.span !== span) return; // another time was picked meanwhile
  work.set(r.ok ? { span, projects: r.result.projects, why: null } : { span, projects: null, why: r.error });
}

/** Why the last tap on make was not taken. A job that began and ended badly is the desktop's own `failed`. */
export const makeWhy = createStore<string | null>(null);
export async function make(): Promise<void> {
  const s = status.get(), c = choices();
  if (!s) return;
  makeWhy.set(null);
  const asked = toMake(c, work.get()?.projects ?? null, s.episodes.length > 0);
  sent.set({ from: c, asked });
  const why = await ask("make", { choices: asked });
  makeWhy.set(why);
  if (why) sent.set(null);
}
/** A free tap: a voice for the chapters that have none yet. */
export const speakWhy = createStore<{ readonly id: string; readonly why: string } | null>(null);
export async function speak(id: string): Promise<void> {
  speakWhy.set(null);
  const why = await ask("speak", { id });
  if (why) speakWhy.set({ id, why });
}
export const cancelWhy = createStore<string | null>(null);
export async function cancel(): Promise<void> { cancelWhy.set(null); cancelWhy.set(await ask("cancel", {})); }

// ── deeper ──

/** A chapter by its episode and its `keyOf`. */
export const chapterId = (episode: string, key: string): string => `${episode}#${key}`;
/** The chapter "go deeper" was tapped on last here, so that it says how that goes. The desktop's running job names only the episode. */
export const deeperAsk = createStore<{ readonly on: string; readonly id: string; readonly why: string | null } | null>(null);
export async function goDeeper(on: string, id: string, chapter: number): Promise<void> {
  const mine = { on, id, why: null };
  deeperAsk.set(mine);
  const why = await ask("deeper", { id, chapter, question: DEEPER_DEFAULT });
  if (why) deeperAsk.set((a) => (a === mine ? { ...mine, why } : a));
}

/** The question box at the foot of the player, about whatever is on. */
export const HERE = "here";
/** A chapter's own question box is on the screen. */
export const askBoxOnChapter = createStore(false);
/** Why a question was not answered, or could not be heard: by the box it was asked in, null when it has nothing to do with the words. */
export const askWhy = createStore<{ readonly on: string | null; readonly why: string } | null>(null);
/** Questions typed and not sent, by chapter (`chapterId`) or `HERE`. */
const words = (v: unknown): Record<string, string> => (v && typeof v === "object" ? Object.fromEntries(Object.entries(v).filter((e): e is [string, string] => typeof e[1] === "string")) : {});
export const questions = createStore<Readonly<Record<string, string>>>(words(kept.read<unknown>("questions", {})));
export function setQuestion(on: string, text: string): void {
  const { [on]: _was, ...rest } = questions.get();
  questions.set(text ? { ...rest, [on]: text } : rest);
  kept.write("questions", questions.get());
}

/** The chapter that is unfolded, and the one whose question box is open. */
export const unfolded = createStore<string | null>(null);
export const askingOn = createStore<string | null>(null);
/** The older episode that is open, over the list. */
export const opened = createStore<string | null>(null);
/** "New episode" is open, over the list. */
export const formOpen = createStore(false);
export function openForm(): void { makeWhy.set(null); formOpen.set(true); }

/** The screen is gone: what was said once is not said again next time, and next time it opens on the list. */
export function leaveScreen(): void { justMade.set(null); formOpen.set(false); askWhy.set(null); }

// ── the rest ──

export const dailyWhy = createStore<string | null>(null);
/** What was picked and is on its way; null when nothing is. */
export const dailyWanted = createStore<Daily | null>(null);
/** The switch and its time, each on its own: leaving the time for the switch saves twice, one right after the other. */
export const setDaily = createSaves<Daily>({
  now: () => status.get()?.daily ?? { on: false, at: "07:00" },
  show: (d) => dailyWanted.set(d),
  send: async (d) => { dailyWhy.set(null); dailyWhy.set(await ask("daily", d)); },
});

/** What a tap on an episode's row could not do, and why. */
export const rowWhy = createStore<{ readonly id: string; readonly why: string } | null>(null);
export async function remove(e: EpisodeHead): Promise<void> {
  if (!await askConfirm({ title: `Remove "${e.title}"?`, lines: [`It is deleted from the desktop (${sizeWord(e.bytes)}) and cannot be brought back.`], confirmLabel: "Remove", cancelLabel: "Keep it" })) return;
  rowWhy.set(null);
  const why = await ask("remove", { id: e.id });
  if (why) { rowWhy.set({ id: e.id, why: `Not removed: ${why}` }); return; }
  if (opened.get() === e.id) opened.set(null);
  readings.set((m) => { const next = new Map(m); next.delete(e.id); return next; });
}

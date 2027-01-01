/** The rules of "New episode", pure: what is ticked, what a tap changes, and why it cannot be made. */
import {
  ASPECTS, DEFAULT_ASPECTS, MINUTES, NOTE_MAX, SPANS, type AspectId, type Choices, type ProjectWork, type SpanId, type Status,
} from "../shared/wire.mts";
import { writerWhy } from "./words.ts";

export const FIRST: Choices = { span: "last", repos: null, aspects: DEFAULT_ASPECTS, minutes: 10, voices: "two", writer: "best", note: "" };

/** Choices kept on this phone, or null when they are not whole any more (an older build wrote them). */
export function readChoices(v: unknown): Choices | null {
  const c = v as Partial<Choices> | null;
  if (!c || typeof c !== "object") return null;
  const aspects = Array.isArray(c.aspects) ? ASPECTS.map((a) => a.id).filter((id) => c.aspects!.includes(id)) : null;
  const repos = c.repos === null ? null : Array.isArray(c.repos) ? c.repos.filter((r) => typeof r === "string") : undefined;
  if (!aspects || repos === undefined || !SPANS.includes(c.span!) || !MINUTES.includes(c.minutes!) || typeof c.note !== "string") return null;
  return { span: c.span!, repos, aspects, minutes: c.minutes!, voices: c.voices === "one" ? "one" : "two", writer: c.writer === "cheaper" ? "cheaper" : "best", note: c.note };
}

/** Is there an episode the next one can begin after? One from a single session is none. */
export const hasWhole = (s: Pick<Status, "episodes">): boolean => s.episodes.some((e) => !e.here);
/** "Since the last episode" says nothing while there is none: the desktop then takes yesterday, and so does the lit chip. */
export const spansFor = (hasEpisode: boolean): readonly SpanId[] => (hasEpisode ? SPANS : SPANS.filter((s) => s !== "last"));
export const spanOf = (c: Choices, hasEpisode: boolean): SpanId => (c.span === "last" && !hasEpisode ? "yesterday" : c.span);

export function toggleAspect(c: Choices, id: AspectId): Choices {
  const on = c.aspects.includes(id);
  return { ...c, aspects: ASPECTS.map((a) => a.id).filter((a) => (a === id ? !on : c.aspects.includes(a))) };
}

/** The ticked projects among those with work. Chosen ones that have none now count as no choice: all of them. */
export function tickedRepos(c: Choices, projects: readonly ProjectWork[]): string[] {
  const all = projects.map((p) => p.id);
  if (c.repos === null) return all;
  if (!c.repos.length) return [];
  const here = all.filter((id) => c.repos!.includes(id));
  return here.length ? here : all;
}
/** All of them ticked is "every project", so that one with work tomorrow is in it too. */
export function toggleRepo(c: Choices, projects: readonly ProjectWork[], id: string): Choices {
  const was = tickedRepos(c, projects), now = was.includes(id) ? was.filter((r) => r !== id) : [...was, id];
  return { ...c, repos: now.length === projects.length ? null : now };
}

/** Why it cannot be made now, as a sentence; null = it can. `projects` null: not known yet, the desktop says it then. */
export function whyNot(c: Choices, projects: readonly ProjectWork[] | null, s: Status, linked: boolean): string | null {
  if (!linked) return "There is no connection to the desktop.";
  if (s.job.state === "running") return `One at a time: ${s.job.what === "episode" ? "an episode" : "a chapter"} is being made now.`;
  const nobody = writerWhy(s, c.writer);
  if (nobody) return nobody;
  if (projects && !projects.length) return "Nothing was finished in that time. Pick a longer one.";
  if (projects && !tickedRepos(c, projects).length) return "Tick at least one project.";
  if (!c.aspects.length) return "Pick at least one topic.";
  if (c.note.length > NOTE_MAX) return `The note is ${c.note.length - NOTE_MAX} characters too long.`;
  return null;
}

/** Why the last episode was not made. A chapter's failure is never said here: what stands beside it makes a whole episode. */
export const makeFailure = (job: Status["job"]): { readonly why: string; readonly at: number } | null =>
  job.state === "failed" && job.what === "episode" ? { why: job.why, at: job.at } : null;

/** The episode this app saw being made, for as long as it is there: none while the next one is made, and none once it is removed. */
export function madeNow(held: string | null, was: Status | null, s: Status): string | null {
  const before = was?.job, newest = s.episodes[0];
  if (s.job.state === "running" && s.job.what === "episode") return null;
  // Made by that job, not only given its sound by it. Both times are the desktop's.
  if (before?.state === "running" && before.what === "episode" && s.job.state !== "running" && newest && newest.madeAt >= before.since) return newest.id;
  return held !== null && s.episodes.some((e) => e.id === held) ? held : null;
}

/** Is a running "go deeper" said on the chapter it was asked on? Only there, on the phone that asked, and while that chapter is unfolded. */
export const onChapter = (job: Status["job"], asked: { readonly on: string; readonly id: string } | null, unfolded: string | null, episodeId: string | undefined): boolean =>
  job.state === "running" && job.what === "deeper" && asked !== null && asked.id === episodeId && unfolded === asked.on;

/** The "go deeper" that failed on this chapter, by the desktop's word, so also after a reload and on another phone; else null. */
export const deeperFailure = (job: Status["job"], episodeId: string, key: string): { readonly why: string; readonly question: string } | null =>
  job.state === "failed" && job.on?.episodeId === episodeId && job.on.key === key ? { why: job.why, question: job.on.question } : null;

/** Does the desktop's `last` hold what was sent? Then the phone's copy of it may go. */
export const sameChoices = (a: Choices, b: Choices): boolean =>
  a.span === b.span && a.minutes === b.minutes && a.voices === b.voices && a.writer === b.writer && a.note === b.note
  && String(a.aspects) === String(b.aspects) && JSON.stringify(a.repos) === JSON.stringify(b.repos);

/** What goes to the desktop: only projects that are there, and "all" as all. */
export function toMake(c: Choices, projects: readonly ProjectWork[] | null, hasEpisode: boolean): Choices {
  const ticked = projects ? tickedRepos(c, projects) : c.repos;
  return { ...c, span: spanOf(c, hasEpisode), note: c.note.trim(), repos: projects && ticked?.length === projects.length ? null : ticked };
}

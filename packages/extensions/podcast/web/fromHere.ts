/**
 * "Podcast from here" in the reader: asks once, because it is a paid call, has the desktop make the episode, and plays it when it is
 * ready for a person who is still here and hears nothing else.
 */
import { core, readTurns, type ReaderPick } from "@waterplane/sdk";
import { askConfirm } from "@waterplane/kit";
import { repoShown } from "@waterplane/shared";
import type { FromHere } from "../shared/wire.mts";
import { hereAsk, onlyThese, restFrom } from "./fromHereLogic.ts";
import { playWhenQuiet, readySound } from "./player.ts";
import { ask, justMade, loadEpisode, openPodcast, readings, refresh, status, trouble } from "./state.ts";
import { writerOf, writerWhy } from "./words.ts";

/** Later than this the person has moved on, and a voice out of nowhere would only startle. */
const PLAYS_WITHIN_MS = 5 * 60_000;
/** The job this phone waits for, by when the desktop began it. */
const latch: { since: number | null; at: number; busy: boolean; /** Made, and not begun: its chapters are still read as they were before they had a sound. */ due: string | null } = { since: null, at: 0, busy: false, due: null };

/** The words of the reader, or why there are none. */
async function wordsOf(sessionId: string, picks: readonly ReaderPick[], from: boolean): Promise<FromHere | string> {
  const now = Date.now(), { world } = core();
  const session = world.sessions.find((s) => s.id === sessionId), repo = session ? world.repoForCwd(session.cwd) : null;
  let turns = from ? [] : onlyThese(picks, now);
  if (from) {
    const got = await readTurns(sessionId);
    if ("why" in got) return got.why;
    turns = restFrom(picks[0]!, got.turns, !!session?.running && !session.idle, now);
  }
  if (!turns.length) return "There is no answer in these words to make a podcast of.";
  const id = session?.claudeSessionId ?? session?.backendSessionId;
  return {
    repoId: repo?.id ?? null, project: repo ? repoShown(repo) : session?.title ?? "This session", picked: !from, turns,
    conversation: session && id ? { id, title: session.title, dir: repo?.worktreePath ?? null } : null,
  };
}

/** Why it is not made now, as a sentence; null once it is on its way or the person said no. */
async function make(sessionId: string, picks: readonly ReaderPick[], from: boolean): Promise<string | null> {
  if (core().conn.status !== "open") return "There is no connection to the desktop, which makes the podcast.";
  const [words] = await Promise.all([wordsOf(sessionId, picks, from), refresh()]);
  const s = status.get();
  if (typeof words === "string") return words;
  if (!s || trouble.get()) return trouble.get() ?? "The desktop did not answer. Try again.";
  if (s.job.state === "running") return "The desktop is making another episode or chapter now. Try again when it is done.";
  const writer = writerOf(s, s.last.writer), nobody = writerWhy(s, s.last.writer);
  if (nobody || !writer) return nobody ?? "The desktop did not say who would write it.";
  const yes = await askConfirm({ ...hereAsk(words.turns, words.picked, s, writer), confirmLabel: "make it", cancelLabel: "not now", tone: "info" });
  if (!yes) return null;
  // Still inside that tap: a browser plays later only through an element a tap has started.
  readySound();
  const why = await ask("fromHere", { from: words });
  if (why) return why;
  const { job } = status.get()!;
  latch.since = job.state === "running" ? job.since : null;
  latch.at = performance.now();
  openPodcast();
  return null;
}

export async function podcastFrom(sessionId: string, picks: readonly ReaderPick[], from: boolean): Promise<void> {
  if (latch.busy || !picks.length) return;
  latch.busy = true;
  try { const why = await make(sessionId, picks, from); if (why) core().say.toast(why); } finally { latch.busy = false; }
}

/** The person stopped it, so nothing starts by itself any more. */
export function forgetHere(): void { latch.since = null; latch.due = null; }

/** Begins the one that is due as soon as this phone has read it with its sound. */
function begin(): void {
  const id = latch.due, head = id ? status.get()?.episodes.find((e) => e.id === id) : undefined;
  if (!id || !head) { latch.due = null; return; }
  const read = readings.get().get(id), sounds = head.ms !== null && read?.episode?.ms === head.ms;
  if (head.ms !== null && !sounds && !read?.why) { void loadEpisode(id); return; }
  latch.due = null;
  const soon = performance.now() - latch.at < PLAYS_WITHIN_MS && document.visibilityState === "visible";
  if (sounds && soon && playWhenQuiet(id)) return;
  core().say.toast(head.ms === null ? "Your podcast is there to read, under Podcast." : "Your podcast is ready, under Podcast.");
}

/** Plays what was asked for here once it is made. For as long as the app runs. */
export function watchHere(): () => void {
  const offs = [
    // Another job, or a failure: the one that was waited for is over.
    status.subscribe(() => { const j = status.get()?.job; if (j?.state === "failed" || (j?.state === "running" && j.since !== latch.since)) latch.since = null; }),
    justMade.subscribe(() => {
      const id = justMade.get(), head = status.get()?.episodes.find((e) => e.id === id);
      if (latch.since === null || !head?.here || head.madeAt < latch.since) return;
      latch.since = null;
      latch.due = head.id;
      begin();
    }),
    readings.subscribe(() => { if (latch.due) begin(); }),
  ];
  return () => { for (const off of offs) off(); };
}

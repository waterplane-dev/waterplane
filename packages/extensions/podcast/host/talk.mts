/**
 * A question put to the voices while somebody listens. The writer's words are read as they come: a line that has ended is spoken while
 * the next one is written, so the first is heard after seconds. When the last is written the answer is saved as a chapter, and
 * only then spoken once more as that chapter's one sound.
 *
 * Beside the job of `job.mts`, never waiting for it. One answer at a time: a new question ends the one before, whose words stay when
 * they were all written. Nothing asked or answered is in a log line.
 */
import { rm } from "node:fs/promises";
import { addLocalDays, type PluginRepoWork, type PluginWorkApi } from "@waterplane/shared";
import { leadMs } from "../shared/next.mjs";
import { sourcesOf } from "../shared/script.mjs";
import { readTalk, talkRequest } from "../shared/talk.mjs";
import { keyOf, type Talk, type TalkLine, type WriterChoice } from "../shared/wire.mjs";
import { numberOf, placed, sounded, SPEAKING } from "./chapters.mjs";
import { Refusal, sentenceOf } from "./refusal.mjs";
import type { EpisodeStore, Stored } from "./store.mjs";
import { speak, voicePair, type Pair } from "./voices.mjs";
import { modelName } from "./writers.mjs";

/** The material of an episode somebody asks about is kept this long, and so is the last answer's sound. */
const KEEP_MS = 30 * 60_000;
/** An episode this new is asked about with what happened since: "does it run by now?" */
const FRESH_DAYS = 2;
/** A question soon after another one may go on from it. */
const JUST_NOW_MS = 10 * 60_000;
/** Quiet before a line, as between two lines of a chapter; the moment a phone needs to change over is the rest. */
const LINE_LEAD_MS = 200, BACK_LEAD_MS = 600;
export const BACK = "Back to the episode.";
const NO_ANSWER = "The writer sent no answer that could be used. Ask again.";
const ENDED = "The question was stopped.";

export interface TalkDeps {
  readonly api: Pick<PluginWorkApi, "recentWork" | "write" | "callPlugin"> & { log(m: string): void };
  readonly store: EpisodeStore;
  readonly now: () => number;
  readonly wait: (ms: number) => Promise<void>;
  readonly changed: () => void;
}
/** `at`: the chapter's number in `s`, as it is now. */
export interface Question { readonly s: Stored; readonly at: number; readonly line: number | null; readonly question: string; readonly id: string; readonly whole: boolean; readonly writer: WriterChoice }
interface Clip { readonly path: string; readonly mime: string; readonly ms: number }

export interface Talks {
  state(): Talk | null;
  /** Somebody is about to ask: collect now what the answer needs. */
  ready(s: Stored): void;
  /** Answers at once; the same id again is the same question. */
  ask(q: Question): void;
  clip(talk: unknown, line: unknown): Clip;
  /** The episode was removed. */
  drop(episodeId: string): void;
  stop(): void;
}

export function createTalks({ api, store, now, wait, changed }: TalkDeps): Talks {
  interface Mine { readonly stop: AbortController; talk: Talk; readonly clips: (Clip | undefined)[]; written: boolean; /** Another question came: its lines are heard by nobody any more. */ left: boolean; over: Promise<void> }
  let on: Mine | null = null, timer: NodeJS.Timeout | null = null;
  /** Also those before the newest one that still get their chapter's sound. */
  const running = new Set<Mine>();
  const asked: { readonly episodeId: string; readonly id: string; readonly at: number }[] = [];

  // ── the material, collected once for all questions about an episode ──
  let held: { readonly id: string; readonly work: Promise<PluginRepoWork[]>; readonly timer: NodeJS.Timeout } | null = null;
  const release = (): void => { if (held) clearTimeout(held.timer); held = null; };
  const gathered = (s: Stored): Promise<PluginRepoWork[]> => {
    const { id, from, to } = s.episode;
    if (held?.id === id) return held.work;
    release();
    const work = api.recentWork({ from, to: now() < addLocalDays(to, FRESH_DAYS) ? now() : to, repoIds: s.repos.map((r) => r.id) });
    const mine = { id, work, timer: setTimeout(() => { if (held === mine) held = null; }, KEEP_MS).unref() };
    held = mine;
    work.catch(() => { if (held === mine) release(); });
    return work;
  };

  // ── one answer ──
  const tell = (me: Mine, to: Partial<Talk>): void => { me.talk = { ...me.talk, ...to }; if (on === me) changed(); };
  const forget = (me: Mine): void => { for (const c of me.clips.splice(0)) if (c) void rm(c.path, { force: true }).catch(() => undefined); };
  const live = (me: Mine): void => { if (me.stop.signal.aborted) throw new Refusal(ENDED); };

  async function answer(me: Mine, q: Question): Promise<void> {
    const { list, id } = q.s.episode, key = keyOf(list[q.at]!), voices = list.some((c) => c.lines.some((l) => l.who === "B")) ? "two" : "one";
    const pair: Promise<Pair> = voicePair(api, voices === "two", { mayFetch: false, signal: me.stop.signal, wait, log: api.log });
    pair.catch(() => undefined);
    const work = await gathered(q.s);
    live(me);
    let voice = Promise.resolve(), mute: string | null = null;
    /** One line into a sound of its own, behind the lines before it. */
    const say = (n: number): void => {
      voice = voice.then(async () => {
        if (mute !== null || me.left || me.stop.signal.aborted) return;
        const { who, text, back } = me.talk.lines[n]!, path = store.scratch();
        try {
          const sound = await speak(api, [{ who, text }], await pair, path, me.stop.signal, n ? (back ? BACK_LEAD_MS : LINE_LEAD_MS) : 0);
          if (me.left || me.stop.signal.aborted) throw new Refusal(ENDED);
          me.clips[n] = { path, mime: sound.mime, ms: sound.ms };
          tell(me, { lines: me.talk.lines.map((l, i) => (i === n ? { ...l, ms: sound.ms } : l)) });
        } catch (e) {
          await rm(path, { force: true }).catch(() => undefined);
          mute = sentenceOf(e);
        }
      });
    };
    const add = (more: readonly TalkLine[]): void => {
      if (!more.length) return;
      const from = me.talk.lines.length;
      tell(me, { state: "answering", lines: [...me.talk.lines, ...more] });
      if (!q.whole) more.forEach((_, i) => say(from + i));
    };
    const heard = (text: string, all: boolean) => {
      const got = readTalk(text, voices, all);
      add(got.lines.slice(me.talk.lines.length).map((l) => ({ who: l.who, text: l.text, ms: null })));
      return got;
    };

    // One writer at a time: the one that was just stopped has to be gone.
    await Promise.all([...running].filter((it) => it !== me && !it.written).map((it) => it.over));
    live(me);
    const recent = asked.filter((a) => a.episodeId === id && now() - a.at < JUST_NOW_MS).map((a) => a.id);
    const request = talkRequest({ episode: q.s.episode, at: q.at, line: q.line, question: q.question, voices, justNow: recent, work });
    const got = await api.write({ system: request.system, prompt: request.prompt, writer: q.writer, signal: me.stop.signal, onText: (t) => { if (!me.stop.signal.aborted) heard(t, false); } });
    live(me);
    if (!got.ok) throw new Refusal(got.why);
    // The chapter is what was sent in the end. What was heard is the same, unless the writer began again in the middle.
    const { title, from, lines: all } = heard(got.text, true), lines = all.map(({ who, text }) => ({ who, text }));
    if (!lines.length) throw new Refusal(NO_ANSWER);
    me.written = true;
    api.log(`${modelName(got.model)} answered a question in ${Math.round(got.ms / 1000)} s${got.usd === null ? "" : `, $${got.usd.toFixed(2)} at list price`}`);

    // The words first: they were paid for, and a voice can fail.
    const there = store.read(id), at = numberOf(there, key);
    if (at < 0) throw new Refusal("The chapter you asked about is no longer in this episode.");
    const chapter = list[q.at]!, sources = sourcesOf(from, work.find((w) => w.name === chapter.project));
    const next = placed(there, at, { project: chapter.project, aspect: chapter.aspect, title: title || q.question.slice(0, 80), lines, ms: null, ...(sources.length ? { sources } : {}) }, { question: q.question, talk: q.id });
    store.save(next.stored);
    asked.push({ episodeId: id, id: q.id, at: now() });
    asked.splice(0, asked.length - 5);
    tell(me, { chapter: next.key });
    if (!q.whole) {
      add([{ who: voices === "two" ? "B" : "A", text: BACK, ms: null, back: true }]);
      await voice;
      tell(me, { state: "done", why: mute });
    }
    const why = await whole(me, id, next.key, pair);
    if (q.whole) tell(me, { state: "done", why });
  }

  /** The chapter's own sound, for the next time it is played, on a phone. Behind the lines somebody waits for. */
  async function whole(me: Mine, id: string, key: string, pair: Promise<Pair>): Promise<string | null> {
    while (on && on !== me) { const it: Mine = on; await it.over; if (on === it) break; }
    live(me);
    const out = store.scratch();
    let why: string | null = null;
    try {
      const s = store.read(id), i = numberOf(s, key);
      if (i < 0) return null;
      const sound = await speak(api, s.episode.list[i]!.lines, await pair, out, me.stop.signal, leadMs(s.episode.list, i));
      live(me);
      const then = store.read(id), k = numberOf(then, key);
      if (k < 0) return null;
      const done = sounded(then, k, store.adopt(id, out, sound.mime), sound);
      store.save({ ...done, episode: { ...done.episode, soundWhy: done.episode.list.some((c) => c.ms === null) ? done.episode.soundWhy : null } });
    } catch (e) {
      live(me);
      why = sentenceOf(e);
      const s = store.read(id);
      if (s.episode.soundWhy === null || s.episode.soundWhy === SPEAKING) store.save({ ...s, episode: { ...s.episode, soundWhy: why } });
    } finally { await rm(out, { force: true }).catch(() => undefined); }
    changed();
    return why;
  }

  const leave = (me: Mine | null): void => {
    if (!me) return;
    me.left = true;
    if (!me.written) me.stop.abort();
    forget(me);
  };
  const end = (which: (me: Mine) => boolean): void => {
    for (const me of new Set([...running, ...(on ? [on] : [])])) if (which(me)) { me.stop.abort(); forget(me); if (on === me) on = null; }
  };
  const clear = (): void => { if (timer) clearTimeout(timer); timer = null; };

  return {
    state: () => on?.talk ?? null,
    ready(s) { gathered(s).catch(() => undefined); },
    ask(q) {
      const { id, list } = q.s.episode;
      if ([on?.talk.id, ...asked.map((a) => a.id), ...list.map((c) => c.deeper?.talk)].includes(q.id)) return;
      leave(on);
      const me: Mine = { stop: new AbortController(), clips: [], written: false, left: false, over: Promise.resolve(),
        talk: { id: q.id, episodeId: id, key: keyOf(list[q.at]!), question: q.question, at: now(), state: "thinking", lines: [], chapter: null, why: null } };
      on = me;
      running.add(me);
      me.over = answer(me, q).catch((e: unknown) => {
        if (me.stop.signal.aborted) return;
        // Once it is written there is an answer: what failed after that is said beside it.
        tell(me, { state: me.written ? "done" : "failed", why: sentenceOf(e) });
      }).finally(() => { running.delete(me); });
      clear();
      timer = setTimeout(() => { if (on === me) { forget(me); on = null; changed(); } }, KEEP_MS).unref();
      changed();
    },
    clip(talk, line) {
      const c = on && on.talk.id === talk && typeof line === "number" ? on.clips[line] : undefined;
      if (!c) throw new Refusal("The sound of this answer is no longer on this desktop. Its words are in the episode.");
      return c;
    },
    drop(episodeId) {
      if (held?.id === episodeId) release();
      end((me) => me.talk.episodeId === episodeId);
    },
    stop() { clear(); release(); end(() => true); },
  };
}

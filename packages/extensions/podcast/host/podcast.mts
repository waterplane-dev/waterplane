/**
 * The host half put together: every method of `shared/wire.mts` over the parts beside this file.
 *
 * An episode is gathered, written by one model call, saved as words, and then spoken chapter by chapter; a voice that
 * fails leaves an episode to read. Paid calls happen for a tap (`make`, `fromHere`, `deeper`, `ask`) or for the daily time a person
 * switched on. What was asked, answered and written is in no log line.
 */
import { rmSync } from "node:fs";
import { rm } from "node:fs/promises";
import { join } from "node:path";
import type { HostPluginApi, PluginCaller, PluginRepoWork, PluginWorkApi } from "@waterplane/shared";
import { budgetFor } from "../shared/material.mjs";
import { fromHereRequest, readFromHere } from "../shared/fromHere.mjs";
import { announced, leadMs } from "../shared/next.mjs";
import { deeperRequest, episodeRequest, forbidden, openLines, readDeeper, readScript, repairRequest, sourcesOf, when, type Reading } from "../shared/script.mjs";
import { ASPECTS, DEEPER_DEFAULT, keyOf, QUESTION_MAX, SPANS, STATUS_PUSH, type Chapter, type Choices, type Episode, type FromHere, type PodcastMethods, type SpanId, type Status, type WriterChoice } from "../shared/wire.mjs";
import { dayOf, spanFrom, todayAt } from "./clock.mjs";
import { checkChoices, checkDaily, createConfig } from "./config.mjs";
import { numberOf, placed, sounded, SPEAKING } from "./chapters.mjs";
import { createJobs, type Run } from "./job.mjs";
import { NothingHappened, Refusal, sentenceOf } from "./refusal.mjs";
import { createStore, newId, type Stored } from "./store.mjs";
import { createTalks } from "./talk.mjs";
import { SET_UP, speak, voicePair, voiceWhy, type Pair } from "./voices.mjs";
import { modelName, writerWords } from "./writers.mjs";

/** The phones hear of a change at most this often. */
export const PUSH_EVERY_MS = 500;
const TICK_MS = 60_000;
/** `make` waits this long for the gathering, so that "nothing happened" is the answer to the tap. */
const GATHER_WAIT_MS = 3000;
const DAILY = "daily";
/** The phone's name for a question. */
const TALK_ID = /^[\w-]{6,60}$/;

const INTERRUPTED = "The desktop was interrupted while it was speaking this episode, so the rest is there to read.";
const STOPPED = "You stopped the voice, so the rest is there to read.";

export type Api = Pick<HostPluginApi, "dataDir" | "log" | "push" | "notify" | "offerFile"> & Pick<PluginWorkApi, "recentWork" | "write" | "writerInfo" | "callPlugin">;
type Methods = { [K in keyof PodcastMethods]: (args: unknown, caller: PluginCaller) => Promise<PodcastMethods[K]["result"]> };

export interface Options {
  readonly now?: () => number;
  readonly wait?: (ms: number) => Promise<void>;
  readonly pushEveryMs?: number;
  readonly tickMs?: number;
}

export interface Podcast {
  readonly methods: Methods;
  /** Clear what an earlier run left behind and start the clock. Before the first method is answered. */
  begin(): void;
  /** One look at the clock: makes the daily episode when it is due. Resolves when that is over. */
  tick(): Promise<void>;
  stop(): void;
}

const fields = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

export function createPodcast(api: Api, o: Options = {}): Podcast {
  const now = o.now ?? Date.now;
  const wait = o.wait ?? ((ms: number) => new Promise<void>((done) => { setTimeout(done, ms).unref(); }));
  const pushEvery = o.pushEveryMs ?? PUSH_EVERY_MS;
  const config = createConfig(join(api.dataDir, "config.json"), api.log);
  const store = createStore(api.dataDir, api.log);
  let stopped = false;

  // ── telling the phones ──
  /** As last looked at: a push says what is known, and asks read aloud nothing. */
  let voice: string | null = SET_UP;
  const snapshot = (): Status => {
    const { last, daily } = config.get();
    return { job: jobs.state(), talk: talks.state(), episodes: store.heads(), last, daily, writers: writerWords(api), voiceWhy: voice };
  };
  const status = async (): Promise<Status> => { voice = await voiceWhy(api); return snapshot(); };
  let timer: NodeJS.Timeout | null = null, pushedAt = -Infinity;
  const push = (): void => { timer = null; if (stopped) return; pushedAt = performance.now(); api.push(STATUS_PUSH, snapshot()); };
  const changed = (): void => {
    if (stopped || timer) return;
    const due = pushedAt + pushEvery - performance.now();
    if (due <= 0) push(); else { timer = setTimeout(push, due); timer.unref(); }
  };
  const jobs = createJobs(now, changed);
  const talks = createTalks({ api, store, now, wait, changed });

  // ── the work ──
  /** One about a single conversation told nothing of the rest, so the next one still begins where the last whole one ended. */
  const newestTo = (): number | null => store.heads().find((h) => !h.here)?.to ?? null;
  const any = (w: PluginRepoWork): boolean => w.turns.length + w.commits.length + w.notes.length > 0;

  const writerFor = (choice: WriterChoice): void => { const who = api.writerInfo(choice); if ("why" in who) throw new Refusal(who.why); };

  /** A chapter's sessions, or nothing at all: a chapter that names none has no empty list to show. */
  const sourced = (from: readonly string[], w: PluginRepoWork | undefined): Pick<Chapter, "sources"> => { const sources = sourcesOf(from, w); return sources.length ? { sources } : {}; };

  /** One paid call, read; when it is no JSON, one small one that repairs it. `waited`: a short one somebody waits for, which the core counts
   *  apart, so that a few of them do not use up the hour's episodes. */
  async function written<T>(run: Run, writer: WriterChoice, request: { system: string; prompt: string }, read: (text: string) => Reading<T>, waited = false): Promise<{ value: T; by: string }> {
    const ask = async (r: { system: string; prompt: string }) => {
      const answer = await api.write({ system: r.system, prompt: r.prompt, writer, signal: run.signal, ...(waited ? { onText: () => undefined } : {}) });
      run.live();
      if (!answer.ok) throw new Refusal(answer.why);
      api.log(`${modelName(answer.model)} wrote for ${Math.round(answer.ms / 1000)} s${answer.usd === null ? "" : `, $${answer.usd.toFixed(2)} at list price`}`);
      return answer;
    };
    const answer = await ask(request);
    let got = read(answer.text);
    if (!got.ok && !got.parsed && answer.text.trim()) {
      api.log("the answer was not in the form asked for; asking once for a repair");
      got = read((await ask(repairRequest(answer.text))).text);
    }
    if (!got.ok) throw new Refusal(got.why);
    return { value: got.value, by: modelName(answer.model) };
  }

  /** Speak the chapters `which` (`keyOf`) of a saved episode, one file each. The words are on the disk already, so a voice that fails is no
   *  failure. The episode is read again around each one: a question answered meanwhile puts a chapter in between. */
  async function spoken(run: Run, saved: Stored, which: readonly string[], voices: Promise<Pair>): Promise<void> {
    const { id } = saved.episode;
    let why: string | null = null, n = 0;
    run.step("speaking", 0, which.length);
    try {
      const pair = await voices;
      for (const key of which) {
        run.live();
        const { list } = store.read(id).episode, i = list.findIndex((c) => keyOf(c) === key), out = store.scratch();
        try {
          const say = () => speak(api, list[i]!.lines, pair, out, run.signal, leadMs(list, i));
          // Once more before giving up: there is no other way to a missing sound than a new episode.
          const sound = await say().catch(() => { run.live(); api.log(`chapter ${i + 1} could not be spoken, trying once more`); return say(); });
          run.live();
          const then = store.read(id);
          store.save(sounded(then, numberOf(then, key), store.adopt(id, out, sound.mime), sound));
          run.step("speaking", ++n, which.length);
        } finally { await rm(out, { force: true }).catch(() => undefined); }
      }
    } catch (e) {
      run.live();
      why = n ? `The voice stopped after ${n} of ${which.length} chapters; the rest is there to read. ${sentenceOf(e)}` : sentenceOf(e);
      api.log(`no sound for ${which.length - n} of ${which.length} chapters`);
    }
    run.live();
    // What may be missing besides is older, and has its reason, or it is an answer that is spoken beside this.
    const s = store.read(id), was = s.episode.soundWhy === SPEAKING ? null : s.episode.soundWhy;
    store.save({ ...s, speaking: false, episode: { ...s.episode, soundWhy: s.episode.list.some((c) => c.ms === null) ? why ?? was : null } });
  }
  /** A person stopped the voice. The words were paid for and are on the disk, so they stay, with the sound there is. */
  const silenced = (id: string): void => {
    const s = store.read(id);
    store.save({ ...s, speaking: false, episode: { ...s.episode, soundWhy: s.episode.list.some((c) => c.ms === null) ? STOPPED : null } });
  };
  /** Looked for while the writer writes, which takes about as long. A refusal waits for `spoken` to take it. */
  const voicesFor = (run: Run, two: boolean, mayFetch: boolean): Promise<Pair> => {
    const p = voicePair(api, two, { mayFetch, signal: run.signal, wait, log: api.log });
    p.catch(() => undefined);
    return p;
  };

  async function episode(run: Run, choices: Choices, how: { tap: boolean; gathered: () => void }): Promise<string> {
    voice = await voiceWhy(api);
    const to = now(), from = spanFrom(choices.span, to, newestTo());
    const work = (await api.recentWork({ from, to, ...(choices.repos ? { repoIds: choices.repos } : {}) })).filter(any);
    run.live();
    if (!work.length) throw new NothingHappened(`Nothing happened ${choices.repos ? "in the projects you picked" : "on this desktop"} since ${when(from)}, so there is nothing to tell.`);
    if (how.tap) { try { config.set({ last: choices }); } catch { api.log("the choices could not be saved for next time"); } }
    how.gathered();
    run.step("writing");
    const voices = voicesFor(run, choices.voices === "two", how.tap);
    const request = episodeRequest({ choices, work, from, to, budget: budgetFor(to - from) });
    const projects = work.map((w) => w.name);
    const { value: script, by } = await written(run, choices.writer, request, (text) => readScript(text, { projects, aspects: choices.aspects, voices: choices.voices }));
    const slips = forbidden(script.chapters);
    api.log(`an episode of ${script.chapters.length} chapters is written${slips ? `; it says ${slips} words it was told not to` : ""}`);
    const last = script.chapters.length - 1;
    const list = announced(script.chapters.map(({ from: told, ...c }, i): Chapter => ({
      ...c, lines: i === last ? [...c.lines, ...openLines(script.open)] : c.lines, ms: null, ...sourced(told, work.find((w) => w.name === c.project)),
    })), choices.voices);
    const id = newId(to);
    const made: Episode = {
      id, title: script.title, madeAt: to, from, to, projects: [...new Set(list.map((c) => c.project))],
      aspects: ASPECTS.map((a) => a.id).filter((a) => list.some((c) => c.aspect === a)), chapters: list.length, ms: null, bytes: 0,
      list, open: script.open, writtenBy: by, soundWhy: SPEAKING, leftOut: request.leftOut,
    };
    const saved = store.save({ v: 1, episode: made, sounds: list.map(() => null), repos: work.map((w) => ({ name: w.name, id: w.repoId })), speaking: true });
    run.writes(id, () => silenced(id));
    await spoken(run, saved, list.map(keyOf), voices);
    return id;
  }

  async function fromHere(run: Run, h: FromHere, { voices, writer }: Choices): Promise<void> {
    run.step("writing");
    const pair = voicesFor(run, voices === "two", true), request = fromHereRequest(h, voices);
    const { value: script, by } = await written(run, writer, request, (text) => readScript(text, { projects: [h.project], aspects: ASPECTS.map((a) => a.id), voices }), true);
    const c = h.conversation, last = script.chapters.length - 1, at = h.turns.at(-1)!.at, to = now(), id = newId(to);
    const list = script.chapters.map(({ from: _told, ...ch }, i): Chapter => ({
      ...ch, lines: i === last ? [...ch.lines, ...openLines(script.open)] : ch.lines, ms: null, ...(c ? { sources: [{ ...c, at }] } : {}),
    }));
    const made: Episode = {
      id, title: script.title, madeAt: to, from: Math.min(h.turns[0]!.at, to), to, projects: [h.project],
      aspects: ASPECTS.map((a) => a.id).filter((a) => list.some((x) => x.aspect === a)), chapters: list.length, ms: null, bytes: 0, here: true,
      list, open: script.open, writtenBy: by, soundWhy: SPEAKING, leftOut: request.leftOut,
    };
    const saved = store.save({ v: 1, episode: made, sounds: list.map(() => null), repos: h.repoId ? [{ name: h.project, id: h.repoId }] : [], speaking: true });
    run.writes(id, () => silenced(id));
    await spoken(run, saved, list.map(keyOf), pair);
  }

  async function deeper(run: Run, before: Stored, at: number, question: string, repoId: string, writer: WriterChoice): Promise<void> {
    const { id, from, to, list } = before.episode, chapter = list[at]!;
    // Claimed before the first wait, so that it cannot be deleted meanwhile. Until the chapter is saved there is nothing to take back.
    run.writes(id, () => undefined);
    const work = (await api.recentWork({ from, to, repoIds: [repoId] })).filter(any);
    run.live();
    if (!work.length) throw new Refusal("The conversations behind this chapter are no longer on this desktop, so there is nothing to go deeper into.");
    run.step("writing");
    const voices = list.some((c) => c.lines.some((l) => l.who === "B")) ? "two" : "one", pair = voicesFor(run, voices === "two", false);
    const request = deeperRequest({ chapter, question, voices, work, from, to, budget: budgetFor(to - from) });
    const { value } = await written(run, writer, request, (text) => readDeeper(text, voices));
    // Read again: what is saved is what is there now, not what was there at the tap.
    const there = store.read(id);
    const { stored, key } = placed(there, numberOf(there, keyOf(chapter)), { project: chapter.project, aspect: chapter.aspect, title: value.title || chapter.title, lines: value.lines, ms: null, ...sourced(value.from, work[0]) }, { question });
    const saved = store.save({ ...stored, speaking: true, episode: { ...stored.episode, soundWhy: stored.episode.soundWhy ?? SPEAKING } });
    run.writes(id, () => silenced(id));
    await spoken(run, saved, [key], pair);
  }

  // ── the daily one ──
  async function tick(): Promise<void> {
    const c = config.get();
    if (!c.daily.on || stopped || jobs.busy() || !config.known()) return;
    const at = now(), due = todayAt(at, c.daily.at), today = dayOf(at);
    if (at < due || due <= c.dailySetAt || c.dailyTried === today) return;
    // Written down first: whatever happens next, there is one a day.
    try { config.set({ dailyTried: today }); } catch { api.log("the daily episode was not begun: its day could not be written down"); return; }
    let id = "";
    // The words of one day and a longer span were for the episode they were typed for.
    const choices: Choices = { ...c.last, span: "last", note: "" };
    const end = await jobs.start("episode", async (run) => {
      run.tellsItself(true);
      id = await episode(run, choices, { tap: false, gathered: () => { run.tellsItself(false); writerFor(choices.writer); } });
    });
    // Stopped by a person who saw it run, or with the extension: nothing to tell.
    if (end === "stopped" || stopped) return;
    if (end instanceof NothingHappened) { api.log("no daily episode: nothing happened"); return; }
    if (end !== "done") { api.notify({ title: "Today's podcast could not be made", body: sentenceOf(end), tag: DAILY }); return; }
    const head = store.heads().find((h) => h.id === id);
    if (head) api.notify({ title: "Your podcast is ready", body: head.ms === null ? `${head.title}. It is there to read; there is no sound.` : head.title, tag: DAILY });
  }

  const chapterOf = (s: Stored, v: unknown): number => {
    if (typeof v !== "number" || !Number.isInteger(v) || !s.episode.list[v]) throw new Refusal("That chapter is not in this episode any more. Open the episode again.");
    return v;
  };

  /** By its name when one is given: the number is as old as what the phone last read, and the name then decides. */
  const namedChapter = (s: Stored, chapter: unknown, key: unknown): number => {
    if (typeof key !== "string") return chapterOf(s, chapter);
    const is = (c: Chapter): boolean => keyOf(c) === key, there = typeof chapter === "number" ? s.episode.list[chapter] : undefined;
    return chapterOf(s, there && is(there) ? chapter : s.episode.list.findIndex(is));
  };

  const offered = (file: string, name: string): { path: string; name: string; bytes: number } => {
    try { const offer = api.offerFile(file, { name }); return { path: offer.path, name, bytes: offer.size }; } catch (e) { rmSync(file, { force: true }); throw e; }
  };

  const methods: Methods = {
    status,
    async projects(args) {
      const { span } = fields(args);
      if (!(SPANS as readonly unknown[]).includes(span)) throw new Refusal("This desktop does not know the time the phone asked for. Reload the app and try again.");
      const to = now(), from = spanFrom(span as SpanId, to, newestTo());
      const work = (await api.recentWork({ from, to })).filter(any);
      const projects = work.map((w) => ({ id: w.repoId, name: w.name, turns: w.turns.length, commits: w.commits.length }));
      return { from, to, projects: projects.sort((a, b) => b.turns - a.turns || b.commits - a.commits) };
    },
    async make(args) {
      const choices = checkChoices(fields(args).choices);
      jobs.refuse();
      writerFor(choices.writer);
      let gathered = (): void => undefined;
      const ready = new Promise<void>((done) => { gathered = done; });
      let mine: Run | null = null;
      const over = jobs.start("episode", async (run) => {
        mine = run;
        run.tellsItself(true);
        await episode(run, choices, { tap: true, gathered: () => { run.tellsItself(false); gathered(); } });
      });
      const early = await Promise.race([over, ready, wait(GATHER_WAIT_MS)]);
      if (early === "stopped") throw new Refusal("The episode was stopped.");
      if (early instanceof Error) throw early;
      (mine as Run | null)?.tellsItself(false);
      return status();
    },
    async fromHere(args) {
      const h = readFromHere(fields(args).from), { last } = config.get();
      if (!h) throw new Refusal("There is no answer in these words to make a podcast of.");
      jobs.refuse();
      writerFor(last.writer);
      void jobs.start("episode", (run) => fromHere(run, h, last));
      return status();
    },
    async cancel() { jobs.cancel(); return status(); },
    async episode(args) { return store.read(fields(args).id).episode; },
    async remove(args) {
      const { id } = fields(args), s = store.read(id);
      if (jobs.writing() === s.episode.id) throw new Refusal("This episode is being made right now. Stop that first, then delete it.");
      talks.drop(s.episode.id);
      store.remove(s.episode.id);
      changed();
      return status();
    },
    async sound(args) {
      const a = fields(args), s = store.read(a.id), i = namedChapter(s, a.chapter, a.key), file = s.sounds[i], ms = s.episode.list[i]!.ms;
      if (!file || ms === null) throw new Refusal(s.episode.soundWhy ?? "This chapter has no sound. It is there to read.");
      return { ...offered(store.offered(s.episode.id, file), `podcast-${dayOf(s.episode.madeAt)}-${file.file}`), mime: file.mime, bytes: file.bytes, ms };
    },
    async deeper(args) {
      const a = fields(args), s = store.read(a.id), i = chapterOf(s, a.chapter);
      if (typeof a.question !== "string") throw new Refusal("The question could not be read. Reload the app and try again.");
      const question = a.question.trim() || DEEPER_DEFAULT;
      if (question.length > QUESTION_MAX) throw new Refusal(`Your question is longer than ${QUESTION_MAX} characters. Shorten it and try again.`);
      const repo = s.repos.find((r) => r.name === s.episode.list[i]!.project), { writer } = config.get().last;
      if (!repo) throw new Refusal("This desktop no longer knows which project this chapter is about.");
      jobs.refuse();
      writerFor(writer);
      void jobs.start("deeper", (run) => deeper(run, s, i, question, repo.id, writer), { episodeId: s.episode.id, key: keyOf(s.episode.list[i]!), question });
      return status();
    },
    async ready(args) { talks.ready(store.read(fields(args).id)); return null; },
    async ask(args) {
      const a = fields(args), s = store.read(a.id), at = namedChapter(s, a.chapter, a.key), question = typeof a.question === "string" ? a.question.trim() : "", { writer } = config.get().last;
      if (typeof a.talk !== "string" || !TALK_ID.test(a.talk)) throw new Refusal("The question could not be read. Reload the app and try again.");
      if (!question) throw new Refusal("There is no question to answer.");
      if (question.length > QUESTION_MAX) throw new Refusal(`Your question is longer than ${QUESTION_MAX} characters. Shorten it and try again.`);
      writerFor(writer);
      const { lines } = s.episode.list[at]!, ms = typeof a.ms === "number" ? a.ms : null, line = ms === null ? -1 : lines.findLastIndex((l) => l.ms !== undefined && l.ms <= ms);
      talks.ask({ s, at, line: line < 0 ? null : line, question, id: a.talk, whole: a.whole === true, writer });
      return status();
    },
    async clip(args) {
      const a = fields(args), c = talks.clip(a.talk, a.line), name = `podcast-answer-${Number(a.line) + 1}.${c.mime === "audio/wav" ? "wav" : "m4a"}`;
      return { ...offered(store.lent(c.path), name), mime: c.mime, ms: c.ms };
    },
    async speak(args) {
      const s = store.read(fields(args).id), missing = s.episode.list.flatMap((c) => (c.ms === null ? [keyOf(c)] : []));
      if (!missing.length) throw new Refusal("Every chapter of this episode has its sound.");
      const why = await voiceWhy(api);
      if (why) throw new Refusal(why);
      // Asked last: nothing may come between this and the start.
      jobs.refuse();
      const { id } = s.episode, two = s.episode.list.some((c) => c.lines.some((l) => l.who === "B"));
      void jobs.start("episode", async (run) => {
        const saved = store.save({ ...store.read(id), speaking: true });
        run.writes(id, () => silenced(id));
        await spoken(run, saved, missing, voicesFor(run, two, true));
      });
      return status();
    },
    async daily(args) {
      const next = checkDaily(args), was = config.get().daily;
      // Switched on or moved after today's time: that one is over, the next is tomorrow's.
      if (next.on !== was.on || next.at !== was.at) config.set({ daily: next, ...(next.on ? { dailySetAt: now() } : {}) });
      changed();
      return status();
    },
  };

  /** Only sentences leave, and a passive (a child's) device gets none of it. */
  const guarded = <K extends keyof Methods>(name: K): Methods[K] => (async (args: unknown, caller: PluginCaller) => {
    if (caller?.scope === "passive") throw new Refusal("This device cannot use the podcast.");
    try { return await methods[name](args, caller); } catch (e) { throw e instanceof Refusal ? e : new Refusal(sentenceOf(e)); }
  }) as Methods[K];

  let clock: NodeJS.Timeout | null = null;
  return {
    methods: {
      status: guarded("status"), projects: guarded("projects"), make: guarded("make"), fromHere: guarded("fromHere"), cancel: guarded("cancel"), episode: guarded("episode"),
      remove: guarded("remove"), sound: guarded("sound"), deeper: guarded("deeper"), ready: guarded("ready"), ask: guarded("ask"), clip: guarded("clip"), speak: guarded("speak"), daily: guarded("daily"),
    },
    begin() {
      store.begin(INTERRUPTED);
      clock = setInterval(() => { tick().catch(() => api.log("the daily episode could not be begun")); }, o.tickMs ?? TICK_MS);
      clock.unref();
    },
    tick,
    stop() {
      stopped = true;
      if (timer) clearTimeout(timer);
      if (clock) clearInterval(clock);
      jobs.stop();
      talks.stop();
    },
  };
}

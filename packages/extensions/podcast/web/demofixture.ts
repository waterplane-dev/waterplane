/**
 * The demo's answers for Podcast, so that the screen can be walked with nothing on a desktop. Listed only under `?demoPodcast`, so that
 * every other demo, film and aria snapshot stays as it was. `&demoPodcast=writing`, `=failed`, `=text` (no voice on the desktop),
 * `=stopped` (the voice was stopped half way) and `=empty` (no episode yet) open on that state; without one there are three episodes, and Make and "go deeper" run through every step.
 *
 * What was recorded for it (`demosounds.ts`) plays in the voices of a real episode. Any other words, and a file that does not come, are a
 * short soft tone where a line begins and silence between, as long as the line would take to say.
 */
import type { DemoPlugin } from "@waterplane/sdk";
import { addLocalDays, type PluginManifest } from "@waterplane/shared";
import { ASPECTS, DEFAULT_ASPECTS, keyOf, type Chapter, type Choices, type Episode, type EpisodeHead, type Job, type Line, type PodcastMethods, type Source, type Status, type Talk } from "../shared/wire.mts";
import { announced, leadMs } from "../shared/next.mts";
import { DEMO_CLIPS } from "./democlips.ts";
import { chapterOf, soundName, talkLines } from "./demosounds.ts";
import { ANSWER, DEEPER, OLDER, WEEK, WEEK_OPEN, WEEK_TITLE, type DemoChapter } from "./demowords.ts";
import { wavBytes } from "./sound.ts";
import { notePush } from "./state.ts";

const MANIFEST: PluginManifest = { id: "podcast", name: "Podcast", version: "0.1.0", apiVersion: "2.0", web: "web/index.ts", maturity: "preview" };
const HOUR = 3_600_000;
const daysBefore = (ts: number, n: number): number => addLocalDays(ts, -n);
const VOICE_WHY = "Read aloud has no voice on this desktop yet. Set it up first.";

const GOES = "The words go to Anthropic, on this desktop's Claude sign-in.";
const STOPPED = "You stopped the voice, so the rest is there to read.";
const MODES = ["ready", "writing", "failed", "text", "stopped", "empty"] as const;
export type DemoMode = typeof MODES[number];
export function demoMode(href: string = globalThis.location?.href ?? ""): DemoMode | null {
  try {
    const v = new URL(href).searchParams.get("demoPodcast");
    return v === null ? null : MODES.find((m) => m === v) ?? "ready";
  } catch { return null; }
}

/** At about 150 words a minute, with a breath between two lines. */
const msOf = (text: string): number => Math.round(text.split(/\s+/).length * 400 + 350);
/** The chapter with its sound: when each line begins, after the quiet it opens with. */
function voiced(list: readonly Chapter[], i: number): Chapter {
  const lead = leadMs(list, i), clip = DEMO_CLIPS[soundName({ lines: list[i]!.lines, lead })];
  if (clip) return { ...list[i]!, lines: list[i]!.lines.map((l, k): Line => ({ ...l, ms: clip.starts[k] ?? 0 })), ms: clip.ms };
  let ms = lead;
  const lines = list[i]!.lines.map((l): Line => { const at = ms; ms += msOf(l.text); return { ...l, ms: at }; });
  return { ...list[i]!, lines, ms };
}
/** The week as a list: a line says where the other project begins. */
function weekOf(week: readonly DemoChapter[], spoken: (i: number) => boolean, now: number): Chapter[] {
  const list = week.map((c, i): Chapter => (i ? chapterOf(c) : { ...chapterOf(c), sources: sourcesAt(now) }));
  return announced(list, "two").map((c, i, all) => (spoken(i) ? voiced(all, i) : c));
}
/** Behind the first chapter: a session that is open in the demo, a closed one, and one whose folder is gone. */
const sourcesAt = (now: number): Source[] => [
  { id: "c-garden-1", title: "Red edge for overdue", dir: "~/dev/todo-garden", at: now - 22 * 60_000 },
  { id: "c-garden-0", title: "Ticks that work without a connection", dir: "~/dev/todo-garden", at: now - 26 * HOUR },
  { id: "c-garden-x", title: "", dir: null, at: now - 30 * HOUR },
];
const headOf = ({ list, open: _o, writtenBy: _w, soundWhy: _s, leftOut: _l, ...e }: Episode): EpisodeHead => {
  const ms = list.reduce((n, c) => n + (c.ms ?? 0), 0);
  return { ...e, chapters: list.length, projects: [...new Set(list.map((c) => c.project))], aspects: ASPECTS.map((a) => a.id).filter((a) => list.some((c) => c.aspect === a)), ms: ms || null, bytes: 40_000 + ms * 6 };
};

const RATE = 4000;
/** One sound, by the address the demo's `sound` or `clip` answered with: `<name>_<where its lines begin>-<its length>`. */
export async function demoBytes(path: string): Promise<Blob> {
  const name = path.split("/").at(-1)!.split("_")[0]!;
  if (DEMO_CLIPS[name]) try {
    // eslint-disable-next-line no-restricted-globals -- a file of the page's own bundle, not the host's API
    const r = await fetch(`${import.meta.env.BASE_URL}demo/voice-podcast/${name}.m4a`);
    if (r.ok && /audio|mp4|octet/.test(r.headers.get("content-type") ?? "")) return new Blob([await r.arrayBuffer()], { type: "audio/mp4" });
  } catch { /* the tone below */ }
  const starts = path.split("_").at(-1)!.split("-").map(Number), ms = starts.pop()!;
  const samples = new Int16Array(Math.round((ms / 1000) * RATE));
  starts.forEach((at, i) => {
    const from = Math.round((at / 1000) * RATE), n = RATE / 4;
    for (let k = 0; k < n && from + k < samples.length; k++) samples[from + k] = Math.round(2500 * Math.sin((2 * Math.PI * (i % 2 ? 330 : 247) * k) / RATE) * Math.sin((Math.PI * k) / n));
  });
  return new Blob([wavBytes(samples, RATE)], { type: "audio/wav" });
}

export function demoFixture(mode: DemoMode | null = demoMode(), now = Date.now()): DemoPlugin {
  const spoken = mode !== "text";
  const make = (id: string, title: string, madeAt: number, from: number, list: readonly Chapter[], open: readonly string[]): Episode => {
    const e = { id, title, madeAt, from, to: madeAt, list, open, writtenBy: "Claude Opus 5.6", soundWhy: spoken ? null : VOICE_WHY, leftOut: null };
    return { ...e, ...headOf(e as unknown as Episode) };
  };
  const chapters = weekOf(WEEK, () => spoken, now);
  let episodes: Episode[] = mode === "empty" ? [] : [
    make("demo-3", WEEK_TITLE, now - 2 * HOUR, daysBefore(now, 3), chapters, WEEK_OPEN),
    ...OLDER.map((o, i) => make(`demo-${2 - i}`, o.title, daysBefore(now, o.days), daysBefore(now, o.days + 2), chapters.slice(0, o.take), [])),
  ];
  let last: Choices = { span: "last", repos: null, aspects: DEFAULT_ASPECTS, minutes: 5, voices: "two", writer: "best", note: "" };
  let daily = { on: false, at: "07:00" };
  let job: Job = mode === "writing" ? { state: "running", step: "writing", done: 0, of: 0, since: now - 40_000, what: "episode", episodeId: null }
    : mode === "failed" ? { state: "failed", why: "Claude's usage limit is reached on this desktop until 14:00. Nothing was written.", at: now - 4 * 60_000, what: "episode" } : { state: "idle" };
  let talk: Talk | null = null;
  /** Counts the jobs: a step of one that was cancelled does nothing. */
  let run = 0;
  if (mode === "stopped") episodes = episodes.map((e, i) => { if (i) return e; const half = { ...e, soundWhy: STOPPED, list: weekOf(WEEK, (k) => k < 2, now) }; return { ...half, ...headOf(half) }; });

  const status = (): Status => ({
    job, talk, episodes: episodes.map(headOf), last, daily, voiceWhy: spoken ? null : VOICE_WHY,
    writers: [
      { choice: "best", name: "Claude Opus 5.6", goes: GOES, price: "about $0.50 at list price for a full day of work, more for a whole week" },
      { choice: "cheaper", name: "Claude Sonnet 5.6", goes: GOES, price: "about $0.25 at list price for a full day of work, more for a whole week" },
    ],
  });
  const ok = () => ({ ok: true, result: status() }), no = (error: string) => ({ ok: false, error });
  const find = (id: string): Episode | undefined => episodes.find((e) => e.id === id);
  const put = (id: string, to: Partial<Episode>): void => { episodes = episodes.map((e) => (e.id === id ? { ...e, ...to, ...headOf({ ...e, ...to }) } : e)); };
  /** Gives the silent chapters their sound, one after the other. `n` counts the job, `since` when it began. */
  const say = (n: number, what: "episode" | "deeper", id: string, since: number): void => {
    const all = find(id)?.list.filter((c) => c.ms === null).length ?? 0;
    const next = (done: number): void => {
      if (n !== run) return;
      const list = find(id)?.list ?? [], i = list.findIndex((c) => c.ms === null);
      if (i < 0 || !spoken) { job = { state: "idle" }; if (spoken) put(id, { soundWhy: null }); notePush(status()); return; }
      job = { state: "running", step: "speaking", done, of: all, since, what, episodeId: id };
      notePush(status());
      setTimeout(() => {
        if (n !== run) return;
        put(id, { list: list.map((c, k) => (k === i ? voiced(list, i) : c)) });
        next(done + 1);
      }, 900);
    };
    next(0);
  };
  /** Collects, writes, and leaves the words with `written`, which answers with the episode they are in. */
  const write = (what: "episode" | "deeper", episodeId: string | null, written: () => string): void => {
    const n = ++run, since = Date.now();
    job = { state: "running", step: "gathering", done: 0, of: 0, since, what, episodeId };
    setTimeout(() => { if (n !== run) return; job = { state: "running", step: "writing", done: 0, of: 0, since, what, episodeId }; notePush(status()); }, 900);
    setTimeout(() => { if (n === run) say(n, what, written(), since); }, 3400);
  };

  const calls: { [K in keyof PodcastMethods]: (args: PodcastMethods[K]["args"]) => unknown } = {
    status: ok,
    projects: ({ span }) => {
      const k = span === "week" ? 3 : span === "days3" ? 2 : 1;
      return { ok: true, result: { from: daysBefore(now, k), to: now, projects: [
        { id: "demo-todo", name: "todo-garden", turns: 9 * k, commits: 14 * k }, { id: "demo-tide", name: "tide-tables", turns: 4 * k, commits: 6 * k },
        ...(k === 3 ? [{ id: "demo-recipes", name: "recipe-box", turns: 2, commits: 0 }] : []),
      ] } };
    },
    make: ({ choices }) => {
      if (job.state === "running") return no("One at a time: an episode is being made.");
      last = choices;
      write("episode", null, () => {
        const id = `demo-${episodes.length + 10}`;
        episodes = [make(id, "The garden list, without a connection", Date.now(), daysBefore(now, 1), weekOf(WEEK.slice(0, 2), () => false, Date.now()), WEEK_OPEN.slice(0, 1)), ...episodes];
        return id;
      });
      return ok();
    },
    fromHere: ({ from }) => {
      if (job.state === "running") return no("One at a time: an episode is being made.");
      write("episode", null, () => {
        const id = `demo-${episodes.length + 10}`;
        const list = weekOf(WEEK.slice(0, 1), () => false, Date.now()).map((c) => ({ ...c, project: from.project }));
        episodes = [{ ...make(id, list[0]!.title, Date.now(), from.turns[0]!.at, list, []), here: true }, ...episodes];
        return id;
      });
      return ok();
    },
    cancel: () => {
      run++;
      if (job.state === "running" && job.step === "speaking" && job.episodeId) put(job.episodeId, { soundWhy: STOPPED });
      job = { state: "idle" };
      return ok();
    },
    speak: ({ id }) => {
      if (!spoken) return no(VOICE_WHY);
      if (job.state === "running") return no("One at a time: a chapter is being made.");
      say(++run, "episode", id, Date.now());
      return ok();
    },
    episode: ({ id }) => { const e = find(id); return e ? { ok: true, result: e } : no("That episode is not on this desktop any more."); },
    remove: ({ id }) => { episodes = episodes.filter((e) => e.id !== id); return ok(); },
    sound: ({ id, chapter }) => {
      const list = find(id)?.list ?? [], c = list[chapter];
      if (!c?.ms) return no("That chapter has no sound.");
      return { ok: true, result: { path: `/api/plugin-file/podcast/${soundName({ lines: c.lines, lead: leadMs(list, chapter) })}_${[...c.lines.map((l) => l.ms ?? 0), c.ms].join("-")}`, name: "chapter.wav", mime: "audio/wav", bytes: Math.round(c.ms * 8), ms: c.ms } };
    },
    deeper: ({ id, chapter, question }) => {
      const e = find(id), c = e?.list[chapter];
      if (job.state === "running") return no("One at a time: a chapter is being made.");
      if (!e || !c) return no("That chapter is not on this desktop any more.");
      write("deeper", id, () => {
        const made: Chapter = { ...chapterOf({ ...DEEPER, project: c.project, aspect: c.aspect, title: `More on: ${c.title}` }), deeper: { of: chapter, question } };
        const moved = e.list.map((x) => (x.deeper && x.deeper.of > chapter ? { ...x, deeper: { ...x.deeper, of: x.deeper.of + 1 } } : x));
        put(id, { list: [...moved.slice(0, chapter + 1), made, ...moved.slice(chapter + 1)] });
        return id;
      });
      return ok();
    },
    ready: () => ({ ok: true, result: null }),
    ask: ({ id, chapter, question, talk: name }) => {
      const c = find(id)?.list[chapter];
      if (!c) return no("That chapter is not on this desktop any more.");
      if (/^fail/i.test(question)) return no("Claude's usage limit is reached on this desktop until 14:00.");
      const lines = talkLines(), mine: Talk = { id: name, episodeId: id, key: keyOf(c), question, at: Date.now(), state: "thinking", lines: [], chapter: null, why: null };
      talk = mine;
      const to = (more: Partial<Talk>): void => { if (talk?.id === name) { talk = { ...talk, ...more }; notePush(status()); } };
      const made: Chapter = { ...chapterOf({ ...ANSWER, project: c.project, aspect: c.aspect }), deeper: { of: chapter, question, talk: name } };
      lines.forEach(({ who, text }, i) => setTimeout(() => {
        const last = i === lines.length - 1;
        if (last && talk?.id === name) {
          const e = find(id)!, at = e.list.indexOf(c), moved = e.list.map((x) => (x.deeper && x.deeper.of > at ? { ...x, deeper: { ...x.deeper, of: x.deeper.of + 1 } } : x));
          const list = [...moved.slice(0, at + 1), { ...made, deeper: { ...made.deeper!, of: at } }, ...moved.slice(at + 1)];
          put(id, { list: spoken ? list.map((x, k) => (k === at + 1 ? voiced(list, k) : x)) : list });
        }
        to({ state: last ? "done" : "answering", lines: [...talk?.lines ?? [], { who, text, ms: spoken ? DEMO_CLIPS[soundName({ lines: [{ who, text }], lead: 0 })]?.ms ?? msOf(text) : null, ...(last ? { back: true as const } : {}) }], ...(last ? { chapter: keyOf(made), why: spoken ? null : VOICE_WHY } : {}) });
      }, 2500 + i * 900));
      return ok();
    },
    clip: ({ talk: name, line }) => {
      const line0 = talk?.id === name ? talk.lines[line] : undefined, ms = line0?.ms;
      return line0 && ms ? { ok: true, result: { path: `/api/plugin-file/podcast/${soundName({ lines: [{ who: line0.who, text: line0.text }], lead: 0 })}_0-${ms}`, name: "line.wav", mime: "audio/wav", bytes: ms * 8, ms } } : no("The sound of this answer is no longer on this desktop.");
    },
    daily: (d) => { daily = d; return ok(); },
  };
  return {
    always: true,
    calls: calls as DemoPlugin["calls"],
    pushes: () => [],
    ...(mode ? { listed: { manifest: MANIFEST, source: "demo", enabled: true, state: "active", values: {} } } : {}),
  };
}

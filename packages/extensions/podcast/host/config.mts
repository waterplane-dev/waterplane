/**
 * The last choices and the daily time: `config.json` in the extension's own folder, the same for every phone. A file
 * that does not parse is moved aside (`readStore`) and the defaults are used, with the daily episode off: it spends
 * money, so it runs only on a choice that can be read. One that could not be read just now is left alone, and a change is refused.
 */
import * as fs from "node:fs";
import { readStore, writeStore } from "@waterplane/shared";
import { ASPECTS, DEFAULT_ASPECTS, MINUTES, NOTE_MAX, SPANS, type AspectId, type Choices, type Daily, type Minutes, type SpanId } from "../shared/wire.mjs";
import { isTime } from "./clock.mjs";
import { Refusal } from "./refusal.mjs";

export const DEFAULT_CHOICES: Choices = { span: "last", repos: null, aspects: DEFAULT_ASPECTS, minutes: 10, voices: "two", writer: "best", note: "" };
const REPOS_MAX = 200, REPO_ID_MAX = 1000;

export interface Config {
  readonly last: Choices;
  readonly daily: Daily;
  /** When the daily time was set: a time that had passed by then is for tomorrow. */
  readonly dailySetAt: number;
  /** The day the last daily episode was begun, written down before it is: a restart does not make a second one. */
  readonly dailyTried: string | null;
}
const DEFAULTS: Config = { last: DEFAULT_CHOICES, daily: { on: false, at: "07:00" }, dailySetAt: 0, dailyTried: null };

const fieldsOf = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;

/** What a person chose, or a thrown sentence: an unknown value is refused, never adjusted. */
export function checkChoices(v: unknown): Choices {
  const o = fieldsOf(v);
  const no = (what: string): never => { throw new Refusal(`This desktop does not know ${what} the phone asked for. Reload the app and try again.`); };
  if (!(SPANS as readonly unknown[]).includes(o.span)) no("the time");
  if (!(MINUTES as readonly unknown[]).includes(o.minutes)) no("the length");
  if (o.voices !== "two" && o.voices !== "one") no("the voices");
  if (o.writer !== "best" && o.writer !== "cheaper") no("the writer");
  if (!Array.isArray(o.aspects) || o.aspects.some((a) => !ASPECTS.some((x) => x.id === a))) no("one of the aspects");
  const aspects = ASPECTS.map((a) => a.id).filter((id) => (o.aspects as unknown[]).includes(id));
  if (!aspects.length) throw new Refusal("Pick at least one thing the episode should be about.");
  let repos: string[] | null = null;
  if (o.repos !== null) {
    if (!Array.isArray(o.repos) || o.repos.length > REPOS_MAX || o.repos.some((r) => typeof r !== "string" || !r || r.length > REPO_ID_MAX)) no("one of the projects");
    repos = [...new Set(o.repos as string[])];
    if (!repos.length) throw new Refusal("Pick at least one project for the episode.");
  }
  if (typeof o.note !== "string") no("the note");
  const note = (o.note as string).trim();
  if (note.length > NOTE_MAX) throw new Refusal(`Your note is longer than ${NOTE_MAX} characters. Shorten it and try again.`);
  return { span: o.span as SpanId, repos, aspects: aspects as readonly AspectId[], minutes: o.minutes as Minutes, voices: o.voices as Choices["voices"], writer: o.writer as Choices["writer"], note };
}

export function checkDaily(v: unknown): Daily {
  const o = fieldsOf(v);
  if (typeof o.on !== "boolean" || !isTime(o.at)) throw new Refusal("The daily time could not be read. It is an hour and a minute, like 07:00.");
  return { on: o.on, at: o.at };
}

/** What a file says; a part that is no longer valid is its default, and a daily time that cannot be read is off. */
function cleanConfig(v: unknown): Config {
  const o = fieldsOf(v);
  let last = DEFAULTS.last, daily = DEFAULTS.daily;
  try { last = checkChoices(o.last); } catch { /* from another release */ }
  try { daily = checkDaily(o.daily); } catch { /* the same */ }
  return { last, daily, dailySetAt: typeof o.dailySetAt === "number" ? o.dailySetAt : 0, dailyTried: typeof o.dailyTried === "string" ? o.dailyTried : null };
}

export interface ConfigStore {
  get(): Config;
  /** False = the file could not be read just now, so `get()` is not what was chosen. */
  known(): boolean;
  set(change: Partial<Config>): Config;
}

export function createConfig(path: string, log: (m: string) => void): ConfigStore {
  let held: Config | null = null;
  const load = (): { config: Config; safe: boolean } => {
    if (held) return { config: held, safe: true };
    const r = readStore(fs, path);
    if (r.kind === "unreadable") {
      if (!r.corrupt || !r.movedTo) return { config: DEFAULTS, safe: false };
      log("the saved choices could not be read; the file was moved aside, the defaults are used and the daily episode is off");
    }
    held = r.kind === "ok" ? cleanConfig(r.value) : DEFAULTS;
    return { config: held, safe: true };
  };
  return {
    get: () => load().config,
    known: () => load().safe,
    set(change) {
      const { config, safe } = load();
      if (!safe) throw new Refusal("The saved choices cannot be read on this desktop right now, so nothing was changed. Try again.");
      const next = { ...config, ...change };
      try { writeStore(fs, path, next, { mode: 0o600, space: 2 }); }
      catch { throw new Refusal("The choice could not be saved on this desktop's disk, so it was not changed."); }
      held = next;
      return next;
    },
  };
}

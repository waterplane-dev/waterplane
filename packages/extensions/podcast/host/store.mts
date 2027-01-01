/**
 * The episodes on this desktop's disk: `episodes/<id>/episode.json` with one sound file per chapter beside it.
 *
 * A file is written beside its place and renamed into it. An `episode.json` that does not read as one is moved aside
 * and stays there; it is never written over and its folder never swept. `tmp` (sound being made, folders on their way
 * out) and `offers` (what a phone is fetching) are emptied at start.
 */
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import { basename, join } from "node:path";
import { readStore, writeStore } from "@waterplane/shared";
import { ASPECTS, type Chapter, type Episode, type EpisodeHead } from "../shared/wire.mjs";
import { Refusal } from "./refusal.mjs";

export const KEEP_EPISODES = 30;

export interface SoundFile { readonly file: string; readonly mime: string; readonly bytes: number }
export interface Stored {
  readonly v: 1;
  readonly episode: Episode;
  /** One per chapter of `episode.list`, in its order. */
  readonly sounds: readonly (SoundFile | null)[];
  /** Which repo each project name was. */
  readonly repos: readonly { readonly name: string; readonly id: string }[];
  /** Its sound is being made. Found at a start: the desktop went down over it. */
  readonly speaking: boolean;
}

const ID = /^\d{8}-\d{6}-[0-9a-f]{6}$/;
const FILE = /^ch-\d{2,4}\.(?:m4a|wav)$/;
export const isId = (v: unknown): v is string => typeof v === "string" && ID.test(v);
const two = (n: number): string => String(n).padStart(2, "0");
export function newId(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}-${randomBytes(3).toString("hex")}`;
}

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isTexts = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");
const isChapter = (v: unknown): v is Chapter => isObject(v) && typeof v.project === "string" && typeof v.title === "string" && ASPECTS.some((a) => a.id === v.aspect)
  && (v.ms === null || isNumber(v.ms)) && Array.isArray(v.lines) && v.lines.every((l) => isObject(l) && typeof l.text === "string" && (l.who === "A" || l.who === "B"));
const isSound = (v: unknown): v is SoundFile | null => v === null || (isObject(v) && typeof v.file === "string" && FILE.test(v.file) && typeof v.mime === "string" && isNumber(v.bytes));
function isStored(v: unknown, id: string): v is Stored {
  if (!isObject(v) || !isObject(v.episode) || !Array.isArray(v.sounds) || !Array.isArray(v.repos)) return false;
  const e = v.episode;
  return e.id === id && typeof e.title === "string" && [e.madeAt, e.from, e.to].every(isNumber) && isTexts(e.projects) && isTexts(e.open) && Array.isArray(e.aspects)
    && Array.isArray(e.list) && e.list.length > 0 && e.list.every(isChapter) && v.sounds.length === e.list.length && v.sounds.every(isSound);
}

const headOf = ({ id, title, madeAt, from, to, projects, aspects, chapters, ms, bytes, here }: Episode): EpisodeHead => ({ id, title, madeAt, from, to, projects, aspects, chapters, ms, bytes, ...(here === true ? { here } : {}) });

/** The head's sums, from the chapters and their files. */
export function summed(s: Stored): Stored {
  const { list } = s.episode;
  const ms = list.some((c) => c.ms !== null) ? list.reduce((n, c) => n + (c.ms ?? 0), 0) : null;
  return { ...s, episode: { ...s.episode, chapters: list.length, ms, bytes: s.sounds.reduce((n, x) => n + (x?.bytes ?? 0), 0) } };
}

export interface EpisodeStore {
  /** Clear what an earlier run left, and read what is there. */
  begin(interrupted: string): void;
  /** Newest first. */
  heads(): readonly EpisodeHead[];
  read(id: unknown): Stored;
  /** Sums the head up, writes it, and keeps the newest `KEEP_EPISODES`. */
  save(s: Stored): Stored;
  remove(id: string): void;
  /** Where the voice writes, before `adopt`. */
  scratch(): string;
  /** Take a finished sound file into an episode, under the next free name. */
  adopt(id: string, scratch: string, mime: string): SoundFile;
  dropSound(id: string, s: SoundFile): void;
  /** A second name for a sound file, which the core may delete once it is fetched. */
  offered(id: string, s: SoundFile): string;
  /** The same for one in `scratch`. */
  lent(path: string): string;
}

export function createStore(dataDir: string, log: (m: string) => void): EpisodeStore {
  const root = join(dataDir, "episodes"), tmp = join(dataDir, "tmp"), offers = join(dataDir, "offers");
  const dirOf = (id: string): string => join(root, id), jsonOf = (id: string): string => join(root, id, "episode.json");
  const heads = new Map<string, EpisodeHead>();
  /** There, but not readable just now: looked at again whenever the list is asked for. */
  const later = new Set<string>();
  const mine = (dir: string): void => { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); };

  const load = (id: string): Stored | "absent" | "later" | "damaged" => {
    const r = readStore(fs, jsonOf(id));
    if (r.kind === "absent") return "absent";
    if (r.kind === "unreadable") return r.corrupt && r.movedTo ? "damaged" : "later";
    if (isStored(r.value, id)) return r.value;
    // It parses and is no episode: aside, like one that does not parse.
    try { fs.renameSync(jsonOf(id), `${jsonOf(id)}.corrupt-${Date.now()}`); return "damaged"; } catch { return "later"; }
  };
  const look = (id: string): Stored | null => {
    const s = load(id);
    later.delete(id);
    if (typeof s !== "string") { heads.set(id, headOf(s.episode)); return s; }
    heads.delete(id);
    if (s === "later") later.add(id);
    if (s === "damaged") log("an episode's file was damaged; it was moved aside and the episode is no longer listed");
    return null;
  };
  const save = (s: Stored): Stored => {
    const next = summed(s), { id } = next.episode;
    mine(dirOf(id));
    writeStore(fs, jsonOf(id), next, { mode: 0o600 });
    heads.set(id, headOf(next.episode));
    return next;
  };
  const list = (): readonly EpisodeHead[] => {
    for (const id of [...later]) look(id);
    return [...heads.values()].sort((a, b) => b.madeAt - a.madeAt || (a.id < b.id ? 1 : -1));
  };
  const remove = (id: string): void => {
    mine(tmp);
    // Renamed away first: a folder half deleted would be an episode without its sound.
    const away = join(tmp, `${id}-${randomBytes(4).toString("hex")}`);
    fs.renameSync(dirOf(id), away);
    heads.delete(id);
    fs.rmSync(away, { recursive: true, force: true });
  };

  const lend = (from: string, name: string, gone: string): string => {
    if (!fs.lstatSync(from, { throwIfNoEntry: false })?.isFile()) throw new Refusal(gone);
    mine(offers);
    const to = join(offers, `${randomBytes(8).toString("hex")}-${name}`);
    // A disk without hard links gets a copy.
    try { fs.linkSync(from, to); } catch { fs.copyFileSync(from, to); }
    return to;
  };

  return {
    begin(interrupted) {
      for (const dir of [tmp, offers]) fs.rmSync(dir, { recursive: true, force: true });
      mine(root);
      for (const e of fs.readdirSync(root, { withFileTypes: true })) {
        if (!e.isDirectory() || !isId(e.name)) continue;
        const s = look(e.name);
        // Also one whose last answer had its words and not yet its sound.
        if (s && (s.speaking || (s.episode.soundWhy === null && s.episode.list.some((c) => c.ms === null)))) save({ ...s, speaking: false, episode: { ...s.episode, soundWhy: s.episode.list.some((c) => c.ms === null) ? interrupted : null } });
        // Never got its words, and holds nothing that was one: half-made.
        if (!s && !later.has(e.name) && !fs.readdirSync(dirOf(e.name)).some((f) => f.startsWith("episode.json"))) fs.rmSync(dirOf(e.name), { recursive: true, force: true });
      }
    },
    heads: list,
    read(id) {
      if (!isId(id) || (!heads.has(id) && !later.has(id))) throw new Refusal("That episode is no longer on this desktop.");
      const s = look(id);
      if (!s) throw new Refusal(later.has(id) ? "That episode cannot be read on this desktop right now. Try again."
        : fs.existsSync(dirOf(id)) ? "That episode's file is damaged, so it cannot be shown. It was moved aside on this desktop." : "That episode is no longer on this desktop.");
      return s;
    },
    save(s) {
      const next = save(s);
      for (const old of list().slice(KEEP_EPISODES)) if (old.id !== next.episode.id) { try { remove(old.id); } catch { log("an old episode could not be removed"); } }
      return next;
    },
    remove,
    scratch() { mine(tmp); return join(tmp, `${randomBytes(8).toString("hex")}.m4a`); },
    adopt(id, from, mime) {
      const ext = mime === "audio/mp4" ? "m4a" : mime === "audio/wav" ? "wav" : null;
      if (!ext) throw new Refusal("The voice made a kind of sound file this desktop does not know.");
      const taken = fs.readdirSync(dirOf(id)).map((f) => Number(/^ch-(\d+)\./.exec(f)?.[1] ?? 0));
      const file = `ch-${two(Math.max(0, ...taken) + 1)}.${ext}`, { size } = fs.statSync(from);
      if (!size) throw new Refusal("The voice made an empty sound file.");
      fs.renameSync(from, join(dirOf(id), file));
      return { file, mime, bytes: size };
    },
    dropSound(id, s) { fs.rmSync(join(dirOf(id), s.file), { force: true }); },
    offered: (id, s) => lend(join(dirOf(id), s.file), s.file, "The sound of this chapter is no longer on this desktop. Its words are still there to read."),
    lent: (path) => lend(path, basename(path), "The sound of this answer is no longer on this desktop. Its words are in the episode."),
  };
}

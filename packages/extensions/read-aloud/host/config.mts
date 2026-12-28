/**
 * Which engine and voice this desktop reads with, and who writes its summaries: `config.json` in the extension's own folder, the same for every
 * phone. A file that does not parse is moved aside (`readStore`) and the defaults are used; one that could not be
 * read at all is left alone, the defaults are used for now, and a change is refused rather than written over it.
 * Who writes has no default when a saved choice of it cannot be told: nobody writes until a person chooses.
 */
import * as fs from "node:fs";
import { readStore, writeStore } from "@waterplane/shared";
import { POCKET_DEFAULT_VOICE, pocketVoice } from "../shared/voices.mjs";
import { DEFAULT_SERVER, ENGINES, WRITERS, type EngineId, type LocalWriter, type ServerVoice, type WriterId } from "../shared/wire.mjs";
import { Refusal } from "./refusal.mjs";
import { checkServer } from "./server.mjs";
import { checkLocal } from "./writer.mjs";

export interface Choice { readonly engine: EngineId; readonly voice: string; readonly server: ServerVoice; readonly writer: WriterId; readonly local: LocalWriter | null }
export const DEFAULT_CHOICE: Choice = { engine: "pocket", voice: POCKET_DEFAULT_VOICE, server: DEFAULT_SERVER, writer: "session", local: null };

/** Nobody writes until a person chooses. It reads as `local` with no model, which never goes to Claude. */
const NOBODY = { writer: "local", local: null } as const;

const isEngine = (v: unknown): v is EngineId => (ENGINES as readonly unknown[]).includes(v);
const isWriter = (v: unknown): v is WriterId => (WRITERS as readonly unknown[]).includes(v);

/** What a file says, field by field: one that is no longer valid (a voice a later release dropped) is its default. */
export function cleanChoice(v: unknown): Choice {
  const whole = !!v && typeof v === "object" && !Array.isArray(v);
  const o = (whole ? v : {}) as Record<string, unknown>;
  let server = DEFAULT_SERVER;
  try { server = checkServer(o.server); } catch { /* none, or not one this release would accept */ }
  let local: LocalWriter | null = null;
  try { local = checkLocal(o.local); } catch { /* the same; `writer` still says local, so nothing goes to Claude unasked */ }
  // A file with no `writer` chose none. A file or a `writer` that says something else may have said local.
  const who = whole && o.writer === undefined ? { writer: DEFAULT_CHOICE.writer, local }
    : whole && isWriter(o.writer) ? { writer: o.writer, local } : NOBODY;
  return {
    engine: isEngine(o.engine) ? o.engine : DEFAULT_CHOICE.engine,
    voice: typeof o.voice === "string" && pocketVoice(o.voice) ? o.voice : DEFAULT_CHOICE.voice,
    server,
    ...who,
  };
}

/** What a person asked to change, or a thrown sentence: an unknown value is refused, never adjusted. */
export function checkChange(v: unknown, ownPort: number | null, now: Choice): Partial<Choice> {
  const o = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const out: { engine?: EngineId; voice?: string; server?: ServerVoice; writer?: WriterId; local?: LocalWriter } = {};
  if (o.engine !== undefined) {
    if (!isEngine(o.engine)) throw new Refusal("Read aloud knows two ways to a voice: Pocket and a speech server. Nothing was changed.");
    out.engine = o.engine;
  }
  if (o.voice !== undefined) {
    if (typeof o.voice !== "string" || !pocketVoice(o.voice)) throw new Refusal("This desktop does not know that voice. Nothing was changed.");
    out.voice = o.voice;
  }
  if (o.server !== undefined) out.server = checkServer(o.server, ownPort);
  if (o.local !== undefined) out.local = checkLocal(o.local, ownPort);
  if (o.writer !== undefined) {
    if (!isWriter(o.writer)) throw new Refusal("Read aloud knows three writers: the session's own assistant, this desktop's model and a local one. Nothing was changed.");
    if (o.writer === "local" && !out.local && !now.local) throw new Refusal("Choose one of the local models first. Nothing was changed.");
    out.writer = o.writer;
  }
  if (!Object.keys(out).length) throw new Refusal("There was nothing to change.");
  return out;
}

export interface ConfigStore {
  get(): Choice;
  /** Is `get()` what was saved (or was nothing saved)? False = the file could not be read just now. */
  known(): boolean;
  set(change: Partial<Choice>): Choice;
}

export function createConfig(path: string, log: (m: string) => void): ConfigStore {
  let held: Choice | null = null;
  const save = (c: Choice): void => writeStore(fs, path, c, { mode: 0o600, space: 2 });
  const load = (): { choice: Choice; safe: boolean } => {
    if (held) return { choice: held, safe: true };
    const r = readStore(fs, path);
    if (r.kind === "unreadable") {
      if (!r.corrupt || !r.movedTo) return { choice: DEFAULT_CHOICE, safe: false };
      log("the saved choices could not be read; the file was moved aside, the defaults are used, and no summary is written until somebody chooses who writes it");
      held = { ...DEFAULT_CHOICE, ...NOBODY };
      // Saved at once: after a restart, no file reads as nothing chosen.
      try { save(held); } catch { log("that could not be saved on this desktop's disk"); }
      return { choice: held, safe: true };
    }
    held = r.kind === "ok" ? cleanChoice(r.value) : DEFAULT_CHOICE;
    return { choice: held, safe: true };
  };
  return {
    get: () => load().choice,
    known: () => load().safe,
    set(change) {
      const { choice, safe } = load();
      if (!safe) throw new Refusal("The saved choices cannot be read on this desktop right now, so nothing was changed. Try again.");
      const next = { ...choice, ...change };
      try { save(next); }
      catch { throw new Refusal("The choice could not be saved on this desktop's disk, so it was not changed."); }
      held = next;
      return next;
    },
  };
}

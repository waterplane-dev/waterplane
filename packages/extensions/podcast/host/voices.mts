/**
 * The sound: read aloud's voices, asked in this process. A is the voice the person chose there, B one that is
 * clearly another speaker. Ids are Pocket's; a speech server speaks with its own voice whatever is asked.
 */
import type { PluginWorkApi } from "@waterplane/shared";
import { NEXT_GAP_MS } from "../shared/next.mjs";
import type { Line } from "../shared/wire.mjs";
import { Refusal } from "./refusal.mjs";

export const READ_ALOUD = "read-aloud";
export const SET_UP = "There is no voice on this desktop yet. Set up Read aloud in Settings, Look and feel; until then an episode is there to read.";
const COMING = "The voice of Read aloud is still being set up on this desktop. An episode made before it is ready is there to read.";

type Call = Pick<PluginWorkApi, "callPlugin">;
/** The part of read aloud's `status` that is needed here. */
interface Voices { readonly ready: boolean; readonly engine: string; readonly voice: string; readonly installed: readonly string[]; readonly setup: string }
/** Null = the engine's own voice. */
export interface Pair { readonly a: string | null; readonly b: string | null }

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);

async function voicesNow(api: Call): Promise<Voices | null> {
  const r = await api.callPlugin(READ_ALOUD, "status", {});
  return r.ok ? voicesOf(r.result) : null;
}
function voicesOf(v: unknown): Voices | null {
  if (!isObject(v) || typeof v.engine !== "string" || typeof v.voice !== "string") return null;
  return {
    ready: v.ready === true, engine: v.engine, voice: v.voice, setup: isObject(v.setup) ? String(v.setup.state) : "idle",
    installed: Array.isArray(v.voicesInstalled) ? v.voicesInstalled.filter((x): x is string => typeof x === "string") : [],
  };
}

/** Why an episode would have no sound, as a sentence; null = it can be spoken. */
export async function voiceWhy(api: Call): Promise<string | null> {
  const v = await voicesNow(api).catch(() => null);
  return v?.ready ? null : v?.setup === "running" ? COMING : SET_UP;
}

/** The lower voices, by whose recordings they are. The others are the higher ones. */
const LOW = new Set(["bill_boerst", "charles", "george", "javert", "marius", "michael", "paul", "peter_yearsley", "stuart_bell"]);
/** The second voice for a chosen one: the best of each kind first. */
const second = (a: string): string => (LOW.has(a) ? "alba" : "george");

/** A second voice that is there already: the wanted one, then any of the other kind, then any other at all. */
function otherOf(v: Voices): { voice: string | null; clear: boolean } {
  const others = v.installed.filter((x) => x !== v.voice), want = second(v.voice);
  const clear = others.includes(want) ? want : others.find((x) => LOW.has(x) !== LOW.has(v.voice));
  return clear ? { voice: clear, clear: true } : { voice: others[0] ?? null, clear: false };
}

export interface Waiting {
  /** May a missing second voice be downloaded (5.9 MB)? Only for a person's tap. */
  readonly mayFetch: boolean;
  readonly signal: AbortSignal;
  readonly wait: (ms: number) => Promise<void>;
  readonly log: (m: string) => void;
  readonly forMs?: number;
}
const FETCH_MS = 60_000, LOOK_MS = 1000;

/** The voices for an episode, or a refusal when nothing can speak. A second voice that cannot be had is no failure: one speaks. */
export async function voicePair(api: Call, two: boolean, o: Waiting): Promise<Pair> {
  const v = await voicesNow(api);
  if (!v?.ready) throw new Refusal(v?.setup === "running" ? COMING : SET_UP);
  if (v.engine !== "pocket") return { a: null, b: null };
  if (!two) return { a: v.voice, b: v.voice };
  let other = otherOf(v);
  if (!other.clear && o.mayFetch) {
    const want = second(v.voice), asked = await api.callPlugin(READ_ALOUD, "setup", { voice: want });
    if (asked.ok) {
      for (let left = o.forMs ?? FETCH_MS; left > 0 && !o.signal.aborted; left -= LOOK_MS) {
        const now = await voicesNow(api);
        if (now?.installed.includes(want)) { other = { voice: want, clear: true }; break; }
        if (now?.setup !== "running") break;
        await o.wait(LOOK_MS);
      }
    }
    if (!other.clear) o.log("a second voice could not be fetched in time");
  }
  if (!other.voice) o.log("there is one voice on this desktop, so it speaks both parts");
  return { a: v.voice, b: other.voice ?? v.voice };
}

export interface Spoken { readonly mime: string; readonly ms: number; readonly starts: readonly number[] }
const TURN_GAP_MS = 350;

/** One chapter into one sound file at `out`, after `lead` ms of quiet. `signal` aborted ends the voice there. */
export async function speak(api: Call, lines: readonly Line[], pair: Pair, out: string, signal: AbortSignal, lead = 0): Promise<Spoken> {
  const r = await api.callPlugin(READ_ALOUD, "render", {
    // A line with nothing to say is only its pause.
    lines: [...(lead ? [{ text: "", gapMs: lead }] : []), ...lines.map((l) => { const voice = l.who === "B" ? pair.b : pair.a; return { text: l.text, gapMs: l.next ? NEXT_GAP_MS : TURN_GAP_MS, ...(voice ? { voice } : {}) }; })],
    out,
    signal,
  });
  if (!r.ok) throw new Refusal(r.error);
  const v = r.result;
  if (!isObject(v) || typeof v.mime !== "string" || typeof v.ms !== "number" || !(v.ms > 0) || !Array.isArray(v.starts)) throw new Refusal("The voice's answer could not be understood.");
  return { mime: v.mime, ms: v.ms, starts: v.starts.slice(lead ? 1 : 0).map((x) => (typeof x === "number" && x >= 0 ? x : 0)) };
}

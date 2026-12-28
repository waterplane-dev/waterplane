/**
 * Does a model on this desktop's own model server run on this desktop?
 *
 * Ollama lists models of its cloud beside its own and passes their questions on. The mark in the name
 * (`gpt-oss:20b-cloud`) is gone as soon as somebody makes a model of their own from one, so Ollama is asked:
 * `/api/show` finds a model by the same rules as a question does, and names the machine it is passed on to. Asked
 * about a marked name it may leave that out, so the mark still counts (`awayAt`).
 *
 * Before words are sent it is asked each time (`place`), and when it does not answer nothing is sent. The settings
 * show what it said last (`known`) and never wait for it.
 */
import { atHome, type WriterInfo } from "../shared/writerName.mjs";
import { getJson, noServer, remoteHost } from "./writer.mjs";

/** How long the settings go by the last answer before it is asked again. */
const FRESH_MS = 30_000;
/** A server that is busy writing for somebody else can take a moment. */
const ASK_MS = 5000;

/** `base`: the server's address without the `/v1` that OpenAI's clients want. */
export type RunsAt = (base: string, model: string) => Promise<string | undefined>;

/** Undefined too where the server has no such route: one that is not Ollama does not say. Rejects when nobody answers. */
export const askRunsAt: RunsAt = async (base, model) => {
  const got = await getJson(`${base}/api/show`, { model }, ASK_MS), { origin } = new URL(base);
  if ("error" in got) throw noServer(origin, got.error);
  if (got.code >= 500) throw noServer(origin, `it answered ${got.code}`);
  return got.code === 200 ? remoteHost(got.body) : undefined;
};

/** Ollama may stand behind a path (`http://127.0.0.1:8080/ollama/v1`). */
export const baseOf = (url: string): string => url.replace(/\/$/, "").replace(/\/v1$/, "");

export interface Whereabouts {
  /** `by` with where it runs, asked now. `base`: where to ask, when it is not simply the origin. */
  place(by: WriterInfo, base?: string): Promise<WriterInfo>;
  /** `by` with where it ran when last asked. Asks again behind the answer, and says `changed` if that is news. */
  known<T extends WriterInfo>(by: T, base?: string): T;
  /** What a list of models said. */
  learn(base: string, model: string, at: string | undefined): void;
}

export function createWhereabouts(ask: RunsAt, changed: () => void, now: () => number = Date.now): Whereabouts {
  /** `at` null: asked, and no answer yet. */
  const last = new Map<string, { at: string | undefined | null; seen: number }>();
  const keyOf = (base: string, model: string) => `${base} ${model}`;
  const learn = (base: string, model: string, at: string | undefined) => { last.set(keyOf(base, model), { at, seen: now() }); };
  const withPlace = <T extends WriterInfo>(by: T, at: string | undefined): T => (at ? { ...by, runsAt: at } : by);
  /** One that is elsewhere anyway, or is known to pass things on, is already said to. */
  const asked = (by: WriterInfo): by is Extract<WriterInfo, { by: "server" }> => by.by === "server" && atHome(by) && !by.passesOn;
  return {
    learn,
    async place(by, base) {
      if (!asked(by)) return by;
      const from = base ?? by.origin, at = await ask(from, by.model);
      learn(from, by.model, at);
      return withPlace(by, at);
    },
    known(by, base) {
      if (!asked(by)) return by;
      const { model } = by, from = base ?? by.origin, was = last.get(keyOf(from, model)), at = was ? was.at : null;
      if (!was || now() - was.seen > FRESH_MS) {
        // Counted as seen while it is asked, and when nobody answers: the last answer stands until there is another.
        last.set(keyOf(from, model), { at, seen: now() });
        void ask(from, model).then((next) => { learn(from, model, next); if (next !== at) changed(); }, () => undefined);
      }
      return at === null ? { ...by, unasked: true } : withPlace(by, at);
    },
  };
}

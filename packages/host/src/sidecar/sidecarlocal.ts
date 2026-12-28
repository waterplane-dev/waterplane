/**
 * One completion on a model server of THIS desktop, for somebody who is waiting (`api.askModel({ local })`).
 *
 * `sidecaropenai.ts`'s sibling, apart because the contract is the other way round: that one is unattended and
 * answers "" for every failure; here a person tapped, so every failure is a sentence, and an answer that was cut
 * off is a failure rather than half a text.
 *
 * - **Loopback only**, checked here and not only by the plugin, and a redirect is refused: a person chose this so
 *   that their words stay on the desktop. It never falls back to another engine for the same reason. `node:http`
 *   and not `fetch`: an environment variable can send `fetch` through a proxy, and `localhost` is answered here
 *   rather than looked up.
 * - **Halted ⇒ refused**, and never a model swapped in under a coding turn (`localSwapGuard`).
 * - **Ollama is asked its own way** (`/api/chat`), because its OpenAI route has no field for the context window and
 *   its default grows with the machine's memory: up to 256k tokens, many GB for a summary of one page. The window
 *   is sized to the question, but a model already loaded keeps the window it has when that is large enough, since
 *   asking for another size reloads it. `truncate: false` makes a too long question an error, not a silent cut.
 * - **Thinking is off** where the server has a switch for it, and never the answer where it has none.
 */
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { LookupFunction } from "node:net";
import { BRAND, HALT_REFUSAL } from "@waterplane/shared";
import { isHalted } from "../halt.js";
import { isLoopbackUrl, localSwapGuard } from "../localslot.js";
import { ownRunnerCall } from "../localrt.js";
import { completionText } from "./sidecaropenai.js";
import type { CompletionRun } from "./sidecartasks.js";

/** A model that was not loaded has to be read off the disk first, which can take most of a minute. Under the
 *  phone's own 100 s for a plugin's answer (`web/core/pluginCall.ts`), so the reason still reaches the person. */
export const LOCAL_ASK_MS = 90_000;
/** A server that is busy answering somebody else can take a moment to say who it is. */
const PROBE_MS = 5000;
const MAX_BYTES = 8 * 1024 * 1024;
/** Few characters per token on purpose: code, numbers and German need more tokens than English prose. */
const CHARS_PER_TOKEN = 2.5;
const WINDOW_STEP = 4096;
/** The largest window asked for. Past it the question is refused: the memory it takes grows with it. */
export const LOCAL_MAX_WINDOW = 32_768;

export interface LocalServer { readonly baseURL: string; readonly model: string }
export interface LocalAsk { readonly system: string; readonly prompt: string; readonly maxChars: number; readonly timeoutMs?: number }

const no = (why: string): CompletionRun => ({ ok: false, why });
const tokensOf = (chars: number): number => Math.ceil(chars / CHARS_PER_TOKEN);

/** The context window one question needs with its answer, in whole steps; null when it is past the largest. */
export function windowFor(askChars: number, maxChars: number): number | null {
  const need = tokensOf(askChars) + tokensOf(maxChars) + 256;
  const size = Math.ceil(need / WINDOW_STEP) * WINDOW_STEP;
  return size <= LOCAL_MAX_WINDOW ? size : null;
}

const LOOPBACKS = [{ address: "127.0.0.1", family: 4 }, { address: "::1", family: 6 }];
const loopbackOnly = ((_host: string, o: { all?: boolean }, cb: (e: null, a: unknown, family?: number) => void) =>
  o.all ? cb(null, LOOPBACKS) : cb(null, "127.0.0.1", 4)) as unknown as LookupFunction;

type Reply = { readonly status: number; readonly text: string } | { readonly failed: string };
/** One request to this desktop. A redirect is an answer like any other, never followed. */
function ask(url: string, timeoutMs: number, body?: unknown): Promise<Reply> {
  return new Promise((resolve) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const headers = data ? { "content-type": "application/json", "content-length": data.length } : {};
    const end = (r: Reply) => { clearTimeout(timer); resolve(r); req.destroy(); };
    const send = url.toLowerCase().startsWith("https:") ? httpsRequest : httpRequest;
    const req = send(url, { method: data ? "POST" : "GET", headers, lookup: loopbackOnly, agent: false }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (d: Buffer) => { size += d.length; if (size > MAX_BYTES) end({ failed: "TOO_LONG" }); else parts.push(d); });
      res.on("error", () => end({ failed: "BROKEN_OFF" }));
      res.on("end", () => end({ status: res.statusCode ?? 0, text: Buffer.concat(parts).toString("utf8") }));
    });
    const timer = setTimeout(() => end({ failed: "TIMEOUT" }), timeoutMs);
    req.on("error", (e: NodeJS.ErrnoException) => end({ failed: e.code ?? "no code" }));
    req.end(data ?? undefined);
  });
}

const jsonOf = (r: Reply): unknown => {
  if ("failed" in r || r.status !== 200) return null;
  try { return JSON.parse(r.text); } catch { return null; }
};

/** The window a loaded model has now (`/api/ps`), or 0. */
async function loadedWindow(origin: string, model: string): Promise<number> {
  const list = (jsonOf(await ask(`${origin}/api/ps`, PROBE_MS)) as { models?: unknown } | null)?.models;
  const same = (n: unknown) => typeof n === "string" && (n === model || n === `${model}:latest`);
  const row = Array.isArray(list) ? (list as { name?: unknown; model?: unknown; context_length?: unknown }[]).find((m) => same(m?.name) || same(m?.model)) : undefined;
  return typeof row?.context_length === "number" ? row.context_length : 0;
}

export async function askLocalModel(server: LocalServer, q: LocalAsk): Promise<CompletionRun> {
  if (isHalted()) return no(HALT_REFUSAL);
  const model = server.model.trim();
  let base = server.baseURL.trim();
  while (base.endsWith("/")) base = base.slice(0, -1);
  if (!model || !/^https?:\/\//i.test(base) || !URL.canParse(base) || !isLoopbackUrl(base)) {
    return no("The local model needs a name and an address on this desktop, such as http://127.0.0.1:11434/v1. Nothing was sent.");
  }
  const origin = new URL(base).origin, at = `The model server at ${origin}`;
  const size = windowFor(q.system.length + q.prompt.length, q.maxChars);
  if (size === null) return no("This is too long for a model on this desktop.");
  if (localSwapGuard(base, model)) return no(`A coding session is working on another local model right now, and loading ${model} would interrupt it. Try again when it is done.`);

  const messages = [{ role: "system", content: q.system }, { role: "user", content: q.prompt }];
  const maxTokens = tokensOf(q.maxChars);
  const failed = (code: string, ms: number): CompletionRun => {
    if (code === "TIMEOUT") return no(`${at} did not answer within ${Math.round(ms / 1000)} seconds.`);
    if (code === "ECONNREFUSED") return no(`No model server answers at ${origin}. Start it on this desktop.`);
    // Only the errno: an error's own text may quote what was sent.
    console.error(`[${BRAND.slug}] a local model at ${origin} could not be asked (${code})`);
    return no(`${at} could not be asked.`);
  };
  // No answer is not "another server": asked the other way, Ollama would cut a long question without a word.
  const who = await ask(`${origin}/api/version`, PROBE_MS);
  if ("failed" in who) return failed(who.failed, PROBE_MS);
  const ollama = typeof (jsonOf(who) as { version?: unknown } | null)?.version === "string";
  const url = ollama ? `${origin}/api/chat` : `${base}/chat/completions`;
  const body = ollama
    ? { model, messages, stream: false, think: false, truncate: false, shift: false, options: { num_ctx: Math.max(size, await loadedWindow(origin, model)), num_predict: maxTokens } }
    : { model, messages, stream: false, max_tokens: maxTokens };
  const timeoutMs = q.timeoutMs ?? LOCAL_ASK_MS;
  const res = await ownRunnerCall(url, () => ask(url, timeoutMs, body));
  if ("failed" in res) return failed(res.failed, timeoutMs);
  if (res.status === 404) return no(`${at} has no model called ${model}.`);
  if (res.status !== 200) return no(`${at} refused the question (${res.status}).`);
  let got: { done_reason?: unknown; message?: unknown; choices?: { finish_reason?: unknown }[] };
  try { got = JSON.parse(res.text); } catch { return no(`${at} answered with something that could not be read.`); }
  const ended = ollama ? got?.done_reason : got?.choices?.[0]?.finish_reason;
  if (ended === "length") return no(`${model} did not finish its answer.`);
  const answer = completionText(ollama ? { choices: [{ message: got?.message }] } : got).slice(0, q.maxChars);
  return answer ? { ok: true, text: answer, engine: "openai-compat" } : no(`${model} gave no answer.`);
}

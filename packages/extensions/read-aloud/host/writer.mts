/**
 * The other way to a summary: a model server already running on this desktop, such as Ollama.
 *
 * The question itself goes through `api.askModel({ local })`, which checks the address again and never falls back
 * to Claude. This file is the person's half: what they may set, and which models that server has, asked only
 * when the screen that shows them is open. Same rules as the speech server's: loopback, no redirect, no proxy.
 */
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import type { LocalModel, LocalWriter } from "../shared/wire.mjs";
import { Refusal } from "./refusal.mjs";
import { checkAddress, checkName, loopbackOnly } from "./server.mjs";

const WHAT = "model server";
const LIST_MS = 3000, LIST_MAX_BYTES = 4 * 1024 * 1024, LIST_MAX = 60;

export function checkLocalUrl(url: unknown, ownPort: number | null = null): string {
  const ok = checkAddress(url, WHAT, ownPort);
  if (/[?#]/.test(ok)) throw new Refusal("The model server's address must end with its path, such as http://127.0.0.1:11434/v1.");
  return ok;
}

/** A local model as a person may set it, or a thrown sentence. Nothing in it is corrected. */
export function checkLocal(v: unknown, ownPort: number | null = null): LocalWriter {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return { url: checkLocalUrl(s.url, ownPort), model: checkName(s.model, "a model", WHAT) };
}

export type Got = { readonly code: number; readonly body: unknown } | { readonly error: string };

/** One question to a server of this desktop; with a `body` it is a POST. A redirect is an answer, never followed. */
export function getJson(url: string, body?: unknown, timeoutMs = LIST_MS): Promise<Got> {
  return new Promise((resolve) => {
    const data = body === undefined ? null : Buffer.from(JSON.stringify(body));
    const end = (g: Got) => { clearTimeout(timer); resolve(g); req.destroy(); };
    const send = url.toLowerCase().startsWith("https:") ? httpsRequest : httpRequest;
    const headers = { accept: "application/json", ...(data ? { "content-type": "application/json", "content-length": data.length } : {}) };
    const req = send(url, { method: data ? "POST" : "GET", headers, lookup: loopbackOnly, agent: false }, (res) => {
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (d: Buffer) => { size += d.length; if (size > LIST_MAX_BYTES) end({ error: "too much" }); else parts.push(d); });
      res.on("error", () => end({ error: "broken off" }));
      res.on("end", () => {
        let body: unknown = null;
        try { body = JSON.parse(Buffer.concat(parts).toString("utf8")); } catch { /* no JSON: the code says enough */ }
        end({ code: res.statusCode ?? 0, body });
      });
    });
    const timer = setTimeout(() => end({ error: "ETIMEDOUT" }), timeoutMs);
    req.on("error", (e: NodeJS.ErrnoException) => end({ error: e.code ?? "no answer" }));
    req.end(data ?? undefined);
  });
}

/** Why a server could not be asked, for the person. */
export const noServer = (origin: string, error: string): Refusal => new Refusal(error === "ECONNREFUSED"
  ? `No model server answers at ${origin}. Start it on this desktop, for example Ollama.` : `The model server at ${origin} could not be asked (${error}).`);

/**
 * The machine Ollama says it hands a model's questions on to, out of `/api/show` or a row of `/api/tags`; undefined
 * when it runs the model itself. It says so whatever the model is called, so this and not the name is what counts.
 */
export function remoteHost(doc: unknown): string | undefined {
  const d = (doc ?? {}) as { remote_host?: unknown; remote_model?: unknown };
  const said = typeof d.remote_host === "string" ? d.remote_host.trim() : "";
  if (!said) return typeof d.remote_model === "string" && d.remote_model ? "another machine" : undefined;
  const url = /^https?:\/\//i.test(said) ? said : `https://${said}`;
  return URL.canParse(url) ? new URL(url).origin : "another machine";
}

/** A model that only turns text into numbers cannot write; servers list it beside the others. */
const writes = (id: string): boolean => !/embed|rerank/i.test(id);

function rows(list: unknown, idOf: string): LocalModel[] {
  const seen = new Set<string>(), out: LocalModel[] = [];
  for (const m of Array.isArray(list) ? list as Record<string, unknown>[] : []) {
    const id = m?.[idOf], size = m?.size;
    try { checkName(id, "a model", WHAT); } catch { continue; }
    if (seen.has(id as string) || !writes(id as string)) continue;
    seen.add(id as string);
    const at = remoteHost(m);
    // What lies on the disk of one that runs elsewhere is a note of a few bytes, not its size.
    out.push({ id: id as string, bytes: !at && typeof size === "number" && size > 0 ? size : null, ...(at ? { runsAt: at } : {}) });
  }
  return out.sort((a, b) => a.id.localeCompare(b.id)).slice(0, LIST_MAX);
}

/** The models at `url`. Ollama's own list first, because only it says how large each one is. */
export async function listModels(url: string): Promise<LocalModel[]> {
  const origin = new URL(url).origin;
  const own = await getJson(`${origin}/api/tags`);
  if ("error" in own) throw noServer(origin, own.error);
  const tags = own.code === 200 ? (own.body as { models?: unknown } | null)?.models : undefined;
  if (Array.isArray(tags)) return rows(tags, "name");
  let base = url;
  while (base.endsWith("/")) base = base.slice(0, -1);
  const r = await getJson(`${base}/models`);
  const data = "code" in r && r.code === 200 ? (r.body as { data?: unknown } | null)?.data : undefined;
  if (!Array.isArray(data)) throw new Refusal(`The server at ${origin} did not say which models it has. Check the address: it usually ends in /v1.`);
  return rows(data, "id");
}

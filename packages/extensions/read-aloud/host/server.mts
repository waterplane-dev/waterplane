/**
 * The other way to a voice: a speech server already running on this desktop that speaks OpenAI's
 * `/v1/audio/speech` (Kokoro and others).
 *
 * The words never leave this desktop: the address must name it literally, `localhost` is connected to the two
 * loopback addresses whatever the hosts file says, a redirect is refused rather than followed, and no proxy is
 * asked. Waterplane's own port is refused too: it trusts what comes from this desktop more than a phone.
 */
import { request } from "node:http";
import type { LookupFunction } from "node:net";
import { BRAND } from "@waterplane/shared";
import type { ServerVoice } from "../shared/wire.mjs";
import { Refusal } from "./refusal.mjs";
import { NotSound, readWav, type Sound } from "./wav.mjs";

export const SERVER_MS = 60_000;
export const SERVER_MAX_BYTES = 16 * 1024 * 1024;
const URL_MAX = 300, NAME_MAX = 100;
const LOOPBACK_URL = /^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d{1,5})?(\/[^\s\\]*)?$/i;

/** An address on this desktop, or a thrown sentence. `what` is the kind of server it is for. */
export function checkAddress(url: unknown, what: string, ownPort: number | null = null): string {
  if (typeof url !== "string" || url.length > URL_MAX || !LOOPBACK_URL.test(url) || !URL.canParse(url)) {
    throw new Refusal(`The ${what}'s address must start with http://127.0.0.1, http://localhost or http://[::1]: words never leave this desktop.`);
  }
  // Node takes port 0 for no port and dials 80.
  if (new URL(url).port === "0") throw new Refusal(`The ${what}'s address names port 0, where nothing can listen.`);
  if (ownPort !== null && Number(new URL(url).port || 80) === ownPort) throw new Refusal(`That address is ${BRAND.name} itself, not a ${what}.`);
  return url;
}

export function checkName(x: unknown, what: string, server: string): string {
  if (typeof x !== "string" || !x.trim() || x.length > NAME_MAX || /[\u0000-\u001f\u007f]/.test(x)) throw new Refusal(`The ${server} needs the name of ${what}, at most ${NAME_MAX} characters.`);
  return x;
}

/** A server as a person may set it, or a thrown sentence. Nothing in it is corrected. */
export function checkServer(v: unknown, ownPort: number | null = null): ServerVoice {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const url = checkAddress(s.url, "speech server", ownPort);
  return { url, model: checkName(s.model, "a model", "speech server"), voice: checkName(s.voice, "a voice", "speech server") };
}

const LOOPBACKS = [{ address: "127.0.0.1", family: 4 }, { address: "::1", family: 6 }];
export const loopbackOnly = ((_host: string, opts: { all?: boolean }, cb: (e: null, a: unknown, f?: number) => void) =>
  opts.all ? cb(null, LOOPBACKS) : cb(null, "127.0.0.1", 4)) as unknown as LookupFunction;

/** One clip from the server. Rejects with a sentence that never quotes the text, nor what the server said. */
export function speakServer(server: ServerVoice, text: string, o: { signal?: AbortSignal; timeoutMs?: number; maxBytes?: number } = {}): Promise<Sound> {
  const url = new URL(server.url), at = `The speech server at ${url.origin}`;
  const timeoutMs = o.timeoutMs ?? SERVER_MS, maxBytes = o.maxBytes ?? SERVER_MAX_BYTES;
  const body = Buffer.from(JSON.stringify({ model: server.model, input: text, voice: server.voice, response_format: "wav" }));
  return new Promise<Sound>((resolve, reject) => {
    let over = false;
    const end = (fn: () => void) => { if (over) return; over = true; clearTimeout(timer); o.signal?.removeEventListener("abort", onStop); fn(); req.destroy(); };
    const fail = (why: string) => end(() => reject(new Refusal(why)));
    const onStop = () => fail("The voice was stopped.");
    const req = request(url, { method: "POST", headers: { "content-type": "application/json", accept: "audio/wav", "content-length": body.length }, lookup: loopbackOnly, agent: false }, (res) => {
      const code = res.statusCode ?? 0;
      if (code >= 300 && code < 400) { fail(`${at} answered with a redirect, which is not followed. Give the address of the speech route itself.`); return; }
      if (code === 404) { fail(`${at} has no speech route at that address (404).`); return; }
      if (code !== 200) { fail(`${at} refused (${code}). Check its model and voice names.`); return; }
      const parts: Buffer[] = [];
      let size = 0;
      res.on("data", (d: Buffer) => { size += d.length; if (size > maxBytes) fail(`${at} sent far more sound than the text could take, so it was cut off.`); else parts.push(d); });
      res.on("aborted", () => fail(`${at} broke off in the middle of its answer.`));
      res.on("error", () => fail(`${at} broke off in the middle of its answer.`));
      res.on("end", () => end(() => {
        try {
          const s = readWav(Buffer.concat(parts));
          if (s.samples.length) resolve(s); else reject(new Refusal(`${at} answered with an empty sound.`));
        } catch (e) { reject(new Refusal(e instanceof NotSound ? `${at} did not answer with a WAV sound this can use (16-bit, 24-bit or float).` : `${at} sent a sound that could not be read.`)); }
      }));
    });
    const timer = setTimeout(() => fail(`${at} did not finish within ${Math.round(timeoutMs / 1000)} seconds.`), timeoutMs);
    o.signal?.addEventListener("abort", onStop, { once: true });
    req.on("error", (e: NodeJS.ErrnoException) => fail(e.code === "ECONNREFUSED" ? `No speech server answers at ${url.origin}. Start it on this desktop, or choose Pocket.` : `${at} could not be asked (${e.code ?? "no answer"}).`));
    if (o.signal?.aborted) { onStop(); return; }
    req.end(body);
  });
}

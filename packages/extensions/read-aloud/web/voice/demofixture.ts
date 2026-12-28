/**
 * The demo's desktop for read aloud, so that every screen can be walked with no voice anywhere. Listed (switched on)
 * only under `?demoReadAloud`, with the voice ready, or under `?demoReadAloud=setup`, with nothing downloaded: every
 * other demo, docs film and aria snapshot stays as it was. A set-up takes a few seconds and fetches nothing, a clip
 * is a soft low tone as long as the words would take, and a summary is the answer's own first sentence. The scenario
 * `read-aloud` has it switched on by itself, with a written summary and clips of the real voice (`demowords.ts`).
 */
import type { DemoPlugin } from "@waterplane/sdk";
import type { PluginManifest } from "@waterplane/shared";
import { toSegments } from "../../shared/segments.mts";
import { POCKET_DEFAULT_VOICE, POCKET_MODEL, POCKET_PROGRAMS, POCKET_TOKENIZER, pocketVoice } from "../../shared/voices.mts";
import { DEFAULT_LOCAL_URL, DEFAULT_SERVER, type Clip, type ReadAloudMethods, type VoiceStatus } from "../../shared/wire.mts";
import { toldKey } from "../../shared/writerName.mts";
import { DEMO_CLIPS } from "./democlips.ts";
import { clipName, demoWords } from "./demowords.ts";
import { noteVoicePush } from "./state.ts";

const MANIFEST: PluginManifest = { id: "read-aloud", name: "Read aloud", version: "0.3.0", apiVersion: "2.25", web: "web/index.ts", maturity: "preview" };
const PROGRAM = POCKET_PROGRAMS["darwin-arm64"]?.bytes ?? 0;
const bytesOf = (voice: string): number => pocketVoice(voice)?.bytes ?? 0;

/** Which desktop the address asks for; null = read aloud is not in this demo. */
export function demoReadAloud(): "ready" | "setup" | null {
  try {
    const at = new URL(globalThis.location?.href ?? "").searchParams, q = at.get("demoReadAloud");
    if (q === null) return at.get("demo") === "read-aloud" ? "ready" : null;
    return q === "setup" ? "setup" : "ready";
  } catch { return null; }
}

const RATE = 8000;
/** One second of a quiet 110 Hz tone in mu-law. Whole waves fit the second, so repeating it makes no click. */
function toneSecond(): Uint8Array {
  return Uint8Array.from({ length: RATE }, (_, i) => {
    const v = Math.round(700 * Math.sin((2 * Math.PI * 110 * i) / RATE));
    const m = Math.min(Math.abs(v), 32635) + 0x84, e = 24 - Math.clz32(m);
    return ~((v < 0 ? 0x80 : 0) | (e << 4) | ((m >> (e + 3)) & 0x0f)) & 0xff;
  });
}

/** The real voice's clip of a sentence of the scenario `read-aloud`, or the tone: for any other words, and when the file does not come. */
async function demoSay(text: string, voice: string): Promise<Clip> {
  const name = clipName(text), ms = voice === POCKET_DEFAULT_VOICE ? DEMO_CLIPS[name] : undefined;
  if (ms === undefined) return demoClip(text);
  try {
    // eslint-disable-next-line no-restricted-globals -- a file of the page's own bundle, not the host's API
    const r = await fetch(`${import.meta.env.BASE_URL}demo/voice/${name}.m4a`);
    if (!r.ok || !/audio|mp4|octet/.test(r.headers.get("content-type") ?? "")) return demoClip(text);
    let raw = "";
    for (const b of new Uint8Array(await r.arrayBuffer())) raw += String.fromCharCode(b);
    return { codec: "m4a", rate: 24_000, ms, b64: btoa(raw) };
  } catch { return demoClip(text); }
}

/** About 160 words a minute, never under half a second. */
export function demoClip(text: string): Clip {
  const words = text.split(/\s+/).filter(Boolean).length;
  const n = Math.round(RATE * Math.max(0.5, words * 0.375)), second = toneSecond();
  let raw = "";
  for (let i = 0; i < n; i++) raw += String.fromCharCode(second[i % RATE] ?? 0xff);
  return { codec: "ulaw", rate: RATE, ms: Math.round((n / RATE) * 1000), b64: btoa(raw) };
}

/** A server without a model; any other address but Ollama's has no server at all. */
const EMPTY_URL = "http://127.0.0.1:1234/v1";

const later = <T,>(ms: number, v: T): Promise<T> => new Promise((done) => setTimeout(() => done(v), ms));

export function demoFixture(): DemoPlugin {
  const mode = demoReadAloud();
  let base = mode !== "setup"; // the program and the model
  let voices: readonly string[] = base ? [POCKET_DEFAULT_VOICE, "george"] : [];
  let choice: Pick<VoiceStatus, "engine" | "voice" | "server" | "writer" | "local"> = { engine: "pocket", voice: POCKET_DEFAULT_VOICE, server: DEFAULT_SERVER, writer: "session", local: null };
  let setup: VoiceStatus["setup"] = { state: "idle" };

  const baseBytes = PROGRAM + POCKET_MODEL.bytes + POCKET_TOKENIZER.bytes;
  const need = (voice: string): number => (base ? 0 : baseBytes) + (voices.includes(voice) ? 0 : bytesOf(voice));
  const status = (): VoiceStatus => {
    const ready = choice.engine === "server" || (base && voices.includes(choice.voice));
    return {
      ...choice, ready, why: ready ? null : "Read aloud has no voice on this desktop yet. Set it up first.", pocketRefusal: null,
      pocketInstalled: base, voicesInstalled: voices, needBytes: need(choice.voice), setup,
      diskBytes: (base ? baseBytes : 0) + voices.reduce((n, v) => n + bytesOf(v), 0),
      desktopWriter: { by: "claude", model: "haiku" },
    };
  };
  const ok = () => ({ ok: true, result: status() });
  const no = (error: string) => ({ ok: false, error });

  const STEPS = 12;
  const fetchVoice = (voice: string, step: number, totalBytes: number): void => {
    if (step <= STEPS) {
      const label = base ? `${pocketVoice(voice)?.name}'s voice` : step < 2 ? "the program" : step < STEPS ? "the English model" : "a first sentence, to check that it speaks";
      setup = { state: "running", label, doneBytes: Math.round((totalBytes * step) / STEPS), totalBytes };
      setTimeout(() => fetchVoice(voice, step + 1, totalBytes), 250);
    } else {
      base = true;
      voices = [...voices, voice];
      setup = { state: "idle" };
    }
    noteVoicePush(status());
  };

  const calls: { [K in keyof ReadAloudMethods]: (args: ReadAloudMethods[K]["args"]) => unknown } = {
    status: ok,
    setup: ({ voice = choice.voice }) => {
      const total = need(voice);
      if (total && setup.state !== "running") {
        setup = { state: "running", label: "getting ready", doneBytes: 0, totalBytes: total };
        setTimeout(() => fetchVoice(voice, 0, total), 250);
      }
      return ok();
    },
    configure: (change) => {
      if (change.server && !/^http:\/\/(127\.0\.0\.1|localhost|\[::1\])(:\d+)?(\/|$)/.test(change.server.url)) {
        return no("The speech server's address must start with http://127.0.0.1, http://localhost or http://[::1]: words never leave this desktop.");
      }
      choice = { ...choice, ...change };
      return ok();
    },
    models: ({ url = choice.local?.url ?? DEFAULT_LOCAL_URL }) => later(400, url === EMPTY_URL ? { ok: true, result: { url, models: [] } } : url === DEFAULT_LOCAL_URL
      ? { ok: true, result: { url, models: [{ id: "gemma4:e4b", bytes: 9_608_350_718 }, { id: "llama3.1:8b", bytes: 4_920_753_328 }, { id: "mistral-nemo:latest", bytes: 7_071_713_227 }] } }
      : no(`No model server answers at ${url}. Start it on this desktop, for example Ollama.`)),
    remove: () => { base = false; voices = []; setup = { state: "idle" }; return ok(); },
    reword: ({ mode: how, text, told }) => {
      const by = choice.writer === "local" && choice.local ? { by: "server" as const, model: choice.local.model, origin: new URL(choice.local.url).origin } : { by: "claude" as const, model: "haiku" };
      if (!told.includes(toldKey(by))) return later(200, { ok: true, result: { tell: by } });
      // A heading has no full stop, so the first piece that ends in one is the first thing the answer says.
      const first = toSegments(text).find((s) => /[.!?]$/.test(s.show))?.show ?? "This answer has no words of its own.";
      const own = demoWords(how, text);
      return later(900, { ok: true, result: { ms: 900, by, calls: 1, text: own ?? (how === "gist" ? `Here is the answer in short. ${first}` : `${first} The rest of the answer explains how it got there.`) } });
    },
    say: async ({ text, voice = choice.voice }) => later(350, { ok: true, result: await demoSay(text, voice) }),
  };
  return {
    always: true,
    calls: calls as DemoPlugin["calls"],
    pushes: () => [],
    ...(mode ? { listed: { manifest: MANIFEST, source: "demo", enabled: true, state: "active", values: {} } } : {}),
  };
}

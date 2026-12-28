// What the podcast host tests share: the compiled host half, a scratch folder, a clock that is moved by hand, and a
// fake api with a fake read aloud behind `callPlugin`. No model is asked, nothing speaks and nothing leaves here.
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export const D = process.env.PODCAST_DIST ?? "../../../host/dist/extensions/podcast";
export const load = (name) => import(`${D}/${name}.mjs`);
export const SECRET = "swordfish";

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, ms = 10_000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`never happened: ${what}`); await wait(5); }
}
/** A promise and its ends. */
export function gate() { let open, fail; const done = new Promise((a, b) => { open = a; fail = b; }); return { done, open, fail }; }

export function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "podcast-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export const at = (y, mo, d, h = 0, mi = 0) => new Date(y, mo - 1, d, h, mi).getTime();
export const NOON = at(2026, 12, 26, 12);
const H = 3_600_000;

export const turn = (over = {}) => ({ sessionId: "s1", at: NOON - 2 * H, ask: `Keep the ${SECRET} apart`, byPerson: true, answer: "The vault has its own account now.", ...over });
export const commit = (over = {}) => ({ sha: "a".repeat(40), at: NOON - H, subject: "Vault: its own account", body: "", ...over });
/** The conversations behind the turns, as the core names them. */
const behind = (r) => ({ conversations: [...new Set(r.turns.map((t) => t.sessionId))].map((id) => ({ id, title: `Session ${id}`, dir: r.dir })), ...r });
export const repo = (over = {}) => behind({ repoId: "r1", name: "harbour", dir: "/x/harbour", turns: [turn()], commits: [commit()], notes: [], ...over });
export const twoRepos = () => [repo(), repo({ repoId: "r2", name: "tide-tables", turns: [turn({ sessionId: "s2", ask: "Which database?", answer: "Postgres." })], commits: [] })];

export const chapter = (over = {}) => ({ project: "harbour", aspect: "decisions", title: "The vault gets its own account", lines: [{ who: "A", text: "This episode is about a wall." }, { who: "B", text: "Why a wall?" }], ...over });
export const script = (over = {}) => ({ title: "A vault behind a wall", chapters: [chapter(), chapter({ project: "tide-tables", aspect: "technology", title: "One database" })], open: ["Installing it waits for you."], ...over });
export const said = (o, over = {}) => ({ ok: true, text: typeof o === "string" ? o : JSON.stringify(o), ms: 46_000, model: "claude-opus-5-6", usd: 0.49, ...over });

export const CHOICES = { span: "yesterday", repos: null, aspects: ["decisions", "technology"], minutes: 5, voices: "two", writer: "best", note: "" };
export const PHONE = { kind: "tailscale", deviceId: "phone-1", deviceName: "phone" };
export const CHILD = { ...PHONE, scope: "passive" };
export const BESIDE = { kind: "unknown", deviceId: null, deviceName: null };

/** A fake read aloud: `voice.*` is what its status says, `render` may be replaced. */
export function fakeVoice(over = {}) {
  const voice = {
    on: true, ready: true, engine: "pocket", voice: "alba", installed: ["alba", "george"], setup: { state: "idle" }, setups: [], renders: [],
    /** A second for each line; one with nothing to say is only its pause, as in the real one. */
    async render({ lines, out }) {
      let ms = 0;
      const starts = lines.map((l) => { const at = ms; ms += l.text ? 1000 : l.gapMs; return l.text ? at : ms; });
      writeFileSync(out, `sound of ${lines.filter((l) => l.text).length}`);
      return { mime: "audio/mp4", bytes: 10, ms, starts };
    },
    onSetup(id) { voice.installed.push(id); },
    ...over,
  };
  voice.call = async (method, args) => {
    if (!voice.on) return { ok: false, error: "Read aloud is switched off." };
    try {
      if (method === "setup") { voice.setups.push(args.voice); voice.onSetup(args.voice); }
      if (method === "render") { voice.renders.push(args); return { ok: true, result: await voice.render(args) }; }
      return { ok: true, result: { ready: voice.ready, engine: voice.engine, voice: voice.voice, voicesInstalled: [...voice.installed], setup: voice.setup } };
    } catch (e) { return { ok: false, error: e.message }; }
  };
  return voice;
}

/** A fake `HostPluginApi & PluginWorkApi`. `work` and `write` may be replaced while a test runs. */
export function fakeApi(dataDir, over = {}) {
  mkdirSync(dataDir, { recursive: true });
  const api = {
    dataDir, pushes: [], logs: [], notes: [], asked: [], work: twoRepos(), workAsked: [], offers: [], voice: fakeVoice(),
    answer: said(script()),
    log: (m) => { api.logs.push(m); },
    push: (event, data) => { api.pushes.push({ event, data: structuredClone(data), at: performance.now() }); return null; },
    notify: (n) => { api.notes.push(n); },
    recentWork: async (q) => { api.workAsked.push(q); return typeof api.work === "function" ? api.work(q) : api.work; },
    write: async (req) => { api.asked.push(req); return typeof api.answer === "function" ? api.answer(req, api.asked.length) : api.answer; },
    writerInfo: (w) => ({ model: w === "best" ? "claude-opus-5-6" : "claude-sonnet-5-6", goes: "To Claude, by this desktop's sign-in." }),
    callPlugin: async (id, method, args) => (id === "read-aloud" ? api.voice.call(method, args) : { ok: false, error: "no such extension" }),
    /** As the core does it: refuses what is outside, and deletes the file once it was fetched. */
    offerFile: (file, { name }) => {
      if (!file.startsWith(dataDir) || !existsSync(file)) throw new Error("not a file of this plugin");
      const offer = { file, name, fetch: () => { const b = readFileSync(file); rmSync(file); return b.toString(); } };
      api.offers.push(offer);
      return { path: `/api/plugin-file/podcast/${api.offers.length}`, size: 1, expiresAt: 0, withdraw() {} };
    },
    ...over,
  };
  return api;
}

/** A desktop: the api, a clock moved by hand (`d.now`), and the podcast started on it. `start()` again is a restart. */
export async function desk(t, { api: more, dir = scratch(t), options = {} } = {}) {
  const { createPodcast } = await load("host/podcast");
  const d = { dir, api: fakeApi(join(dir, "podcast"), more), now: NOON };
  d.start = () => {
    d.it?.stop();
    d.it = createPodcast(d.api, { now: () => d.now, pushEveryMs: 1, wait: () => wait(5), tickMs: 3_600_000, ...options });
    d.it.begin();
    d.m = d.it.methods;
    t.after(() => d.it.stop());
    return d;
  };
  d.start();
  d.idle = () => until("the job ends", async () => { const s = await d.m.status({}, PHONE); return s.job.state === "running" ? null : s; });
  d.step = (step) => until(`the job is ${step}`, async () => { const s = await d.m.status({}, PHONE); return s.job.state === "running" && s.job.step === step ? s : null; });
  d.make = async (choices = {}) => { await d.m.make({ choices: { ...CHOICES, ...choices } }, PHONE); return d.idle(); };
  d.episode = (id) => d.m.episode({ id }, PHONE);
  d.folder = (id) => join(d.api.dataDir, "episodes", id);
  d.files = (id) => readdirSync(d.folder(id)).sort();
  d.leftovers = () => ["tmp", "offers"].flatMap((f) => (existsSync(join(d.api.dataDir, f)) ? readdirSync(join(d.api.dataDir, f)) : []));
  return d;
}

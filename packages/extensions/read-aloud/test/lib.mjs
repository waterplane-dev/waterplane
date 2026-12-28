// What the read-aloud host tests share: the compiled host half, scratch folders, a local server in the place of
// github.com and huggingface.co, a pinned catalogue of small files around the fake program, and a fake api.
// Nothing here loads a model or leaves this machine.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const D = process.env.READ_ALOUD_DIST ?? "../../../host/dist/extensions/read-aloud";
export const load = (name) => import(`${D}/${name}.mjs`);
const FAKE = fileURLToPath(new URL("./fakepocket.mjs", import.meta.url));

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export async function until(what, fn, ms = 20_000) {
  const end = Date.now() + ms;
  for (;;) { const v = await fn(); if (v) return v; if (Date.now() > end) throw new Error(`never happened: ${what}`); await wait(10); }
}

/** A folder that is gone when the test is over. */
export function scratch(t) {
  const dir = mkdtempSync(join(tmpdir(), "read-aloud-"));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

export const sha256 = (b) => createHash("sha256").update(b).digest("hex");
const pin = (base, file, bytes) => ({ file, url: `${base}/${file}`, bytes: bytes.length, sha256: sha256(bytes) });

/** A server for the pinned files. `files` maps a path to bytes or to a handler; `hits` lists what was asked. */
export async function fileServer(t, files = {}) {
  const hits = [];
  const srv = createServer((req, res) => {
    hits.push(req.url);
    const f = files[req.url.slice(1)];
    if (typeof f === "function") f(req, res);
    else if (f) { res.writeHead(200, { "content-length": f.length }); res.end(f); }
    else { res.writeHead(404); res.end("no such file"); }
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  t.after(() => new Promise((r) => { srv.closeAllConnections(); srv.close(r); }));
  return { base: `http://127.0.0.1:${srv.address().port}`, port: srv.address().port, files, hits };
}

/** A .tar.gz of `entries(dir)`'s making, as bytes. */
export function tarOf(dir, stem, make) {
  const root = join(dir, `src-${stem}-${Math.random().toString(36).slice(2)}`);
  mkdirSync(join(root, stem), { recursive: true });
  make(join(root, stem));
  const out = `${root}.tar.gz`;
  execFileSync("tar", ["-czf", out, "-C", root, stem], { env: { ...process.env, COPYFILE_DISABLE: "1" } });
  return readFileSync(out);
}

/** The fake program as the release packs the real one: `<stem>/pocket-tts` and a LICENSE. */
export function programArchive(dir, stem, { record, mode = "ok" }) {
  return tarOf(dir, stem, (at) => {
    const bin = join(at, "pocket-tts");
    writeFileSync(bin, `#!/bin/sh\nexec "${process.execPath}" "${FAKE}" "${record}" "${mode}" "$@"\n`);
    chmodSync(bin, 0o755);
    writeFileSync(join(at, "LICENSE"), "MIT\n");
  });
}

/** A whole catalogue served from `srv`, as `createReadAloud`'s options. `runs()` reads what the fake recorded. */
export function catalogue(dir, srv, { mode = "ok" } = {}) {
  const record = join(dir, "runs.jsonl"), stem = "pocket-tts-9.9.9-test";
  const put = (file, bytes) => { srv.files[file] = bytes; return pin(srv.base, file, bytes); };
  const voice = (id, name, n) => ({ id, name, from: "a test", licence: "CC0", ...put(`${id}.safetensors`, Buffer.alloc(n, id)) });
  return {
    options: {
      platform: "linux", arch: "arm64",
      programs: { "linux-arm64": put(`${stem}.tar.gz`, programArchive(dir, stem, { record, mode })) },
      model: put("model.safetensors", Buffer.alloc(300_000, "m")),
      tokenizer: put("tokenizer.json", Buffer.from('{"fake":true}')),
      voices: [voice("alba", "Alba", 5000), voice("anna", "Anna", 6000)],
      free: async () => 500e9,
      findEncoder: async () => null,
    },
    record,
    /** Lets every GATE piece go on. */
    open: () => writeFileSync(`${record}.go`, ""),
    runs: () => existsSync(record) ? readFileSync(record, "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)) : [],
  };
}

/** A fake `HostPluginApi`: what was pushed and logged, and a model that answers `reply`. */
export function fakeApi(dataDir, reply = { ok: true, text: "Fine.", ms: 5 }) {
  mkdirSync(dataDir, { recursive: true });
  const pushes = [], logs = [], asked = [], handlers = new Map();
  return {
    dataDir, pushes, logs, asked, handlers,
    log: (m) => { logs.push(m); },
    push: (event, data) => { pushes.push({ event, data: structuredClone(data), at: Date.now() }); return null; },
    askModel: async (req) => { asked.push(req); return typeof reply === "function" ? reply(req) : reply; },
    modelInfo: () => ({ by: "claude", model: "haiku" }),
    handle: (m, fn) => { handlers.set(m, fn); return () => handlers.delete(m); },
  };
}

export const PHONE = { kind: "tailscale", deviceId: "phone-1", deviceName: "phone" };
export const OTHER = { kind: "tailscale", deviceId: "phone-2", deviceName: "tablet" };

/** A WAV around `data`, every header field sayable. */
export function wav({ data, kind = 1, channels = 1, rate = 24000, bits = 16, riff, size, before = Buffer.alloc(0), after = Buffer.alloc(0) }) {
  const fmt = Buffer.alloc(24);
  fmt.write("fmt ", 0); fmt.writeUInt32LE(16, 4); fmt.writeUInt16LE(kind, 8); fmt.writeUInt16LE(channels, 10);
  fmt.writeUInt32LE(rate, 12); fmt.writeUInt32LE(rate * channels * bits / 8, 16); fmt.writeUInt16LE(channels * bits / 8, 20); fmt.writeUInt16LE(bits, 22);
  const head = Buffer.alloc(8);
  head.write("data", 0); head.writeUInt32LE(size ?? data.length, 4);
  const body = Buffer.concat([Buffer.from("WAVE"), fmt, before, head, data, after]);
  const top = Buffer.alloc(8);
  top.write("RIFF", 0); top.writeUInt32LE(riff ?? body.length, 4);
  return Buffer.concat([top, body]);
}
export const pcm16 = (values) => { const b = Buffer.alloc(values.length * 2); values.forEach((v, i) => b.writeInt16LE(v, i * 2)); return b; };
/** `ms` of a 220 Hz tone, as numbers. */
export const tone = (ms, rate = 24000, amp = 9000) => Array.from({ length: Math.round((rate * ms) / 1000) }, (_, i) => Math.round(amp * Math.sin((2 * Math.PI * 220 * i) / rate)));
export const silence = (ms, rate = 24000) => new Array(Math.round((rate * ms) / 1000)).fill(0);

// Makes the sounds the podcast's demo plays: each of its chapters, "go deeper", and the answer to a question, in the two voices
// an episode has by default. Run on a desktop whose own waterplane has read aloud set up with Pocket and both voices
// installed, and with ffmpeg; it asks that host over its socket, the way a phone does, and writes
// packages/web/public/demo/voice-podcast/*.m4a and web/democlips.ts. Nothing else changes on the host.
//   node packages/extensions/podcast/scripts/demo-voice.mjs
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { toSegments } from "../../read-aloud/shared/segments.mts";
import { demoSounds, soundName } from "../web/demosounds.ts";
import { NEXT_GAP_MS } from "../shared/next.mts";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../../../..");
const OUT = path.join(ROOT, "packages/web/public/demo/voice-podcast"), LIST = path.join(HERE, "../web/democlips.ts");
const VOICE = { A: "alba", B: "george" }, RATE = 24_000, TURN_GAP_MS = 350; // as host/voices.mts
const WebSocket = createRequire(path.join(ROOT, "packages/host/package.json"))("ws");
const ws = new WebSocket("ws://127.0.0.1:8770/ws");
await new Promise((ok, no) => { ws.on("open", ok); ws.on("error", no); });
let asked = 0;
const say = (text, voice) => new Promise((ok, no) => {
  const ackId = `demo-podcast-${++asked}-${Date.now()}`;
  const on = (raw) => {
    const m = JSON.parse(raw);
    if (m.t !== "plugin.reply" || m.ackId !== ackId) return;
    ws.off("message", on);
    m.ok ? ok(m.result) : no(new Error(m.error ?? "refused"));
  };
  ws.on("message", on);
  ws.send(JSON.stringify({ t: "plugin.call", plugin: "read-aloud", method: "say", args: { text, reading: "demo-podcast", voice }, ackId }));
});

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wp-podcast-voice-"));
const ffmpeg = (args, input) => execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", ...args], { input, maxBuffer: 1 << 28 });
const quiet = (ms) => Buffer.alloc(Math.round((ms / 1000) * RATE) * 2);
const msOf = (pcm) => Math.round((pcm.length / 2 / RATE) * 1000);
const spoken = new Map();
/** One line as 16-bit samples. */
async function pcmOf({ who, text }) {
  const key = `${who}:${text}`;
  if (!spoken.has(key)) {
    const parts = [];
    for (const s of toSegments(text)) {
      const clip = await say(s.say, VOICE[who]), file = path.join(tmp, "line");
      if (clip.codec !== "m4a") throw new Error(`the host sent ${clip.codec}, not m4a`);
      fs.writeFileSync(file, Buffer.from(clip.b64, "base64"));
      parts.push(ffmpeg(["-i", file, "-f", "s16le", "-ac", "1", "-ar", String(RATE), "pipe:1"]), quiet(s.gapMs ?? 0));
    }
    spoken.set(key, Buffer.concat(parts));
  }
  return spoken.get(key);
}

const made = {};
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const sound of demoSounds()) {
  const parts = [quiet(sound.lead)], starts = [];
  let ms = sound.lead;
  for (const [i, line] of sound.lines.entries()) {
    const pcm = await pcmOf(line), gap = i < sound.lines.length - 1 ? quiet(line.next ? NEXT_GAP_MS : TURN_GAP_MS) : Buffer.alloc(0);
    starts.push(ms);
    parts.push(pcm, gap);
    ms += msOf(pcm) + msOf(gap);
  }
  const name = soundName(sound);
  ffmpeg(["-f", "s16le", "-ar", String(RATE), "-ac", "1", "-i", "pipe:0", "-map_metadata", "-1", "-c:a", "aac", "-b:a", "28k", "-movflags", "+faststart", path.join(OUT, `${name}.m4a`)], Buffer.concat(parts));
  made[name] = { ms, starts };
}
ws.close();
fs.rmSync(tmp, { recursive: true, force: true });
fs.writeFileSync(LIST, `/** A sound of the demo (\`demosounds.ts\`) → its length and where each line begins, in ms. Written by \`../scripts/demo-voice.mjs\`, never by hand. */
export const DEMO_CLIPS: Readonly<Record<string, { readonly ms: number; readonly starts: readonly number[] }>> = {
${Object.entries(made).map(([k, v]) => `  "${k}": ${JSON.stringify(v)},`).join("\n")}
};\n`);
const bytes = fs.readdirSync(OUT).reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`${Object.keys(made).length} sounds, ${Math.round(bytes / 1024)} KB, ${Math.round(Object.values(made).reduce((n, v) => n + v.ms, 0) / 1000)} s`);

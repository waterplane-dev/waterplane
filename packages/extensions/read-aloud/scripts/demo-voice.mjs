// Makes the clips the demo speaks with: every sentence of the scenario `read-aloud` in its three ways to be heard, and
// the sample behind "hear it", in the default voice. Run on a desktop whose own waterplane has read aloud set up with
// Pocket, and with ffmpeg; it asks that host over its socket, the way a phone does, and writes public/demo/voice/*.m4a and the list of
// them. Nothing else changes on the host.   node packages/extensions/read-aloud/scripts/demo-voice.mjs
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { SYNC_ANSWER } from "../../../web/src/demo/scenarios/read-aloud.ts";
import { POCKET_DEFAULT_VOICE } from "../shared/voices.mts";
import { clipName } from "../web/voice/demowords.ts";
import { demoSentences } from "../web/voice/demosentences.mjs";

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, "../../../..");
const OUT = path.join(ROOT, "packages/web/public/demo/voice"), LIST = path.join(HERE, "../web/voice/democlips.ts");
const WebSocket = createRequire(path.join(ROOT, "packages/host/package.json"))("ws");
const ws = new WebSocket("ws://127.0.0.1:8770/ws");
await new Promise((ok, no) => { ws.on("open", ok); ws.on("error", no); });
const say = (text) => new Promise((ok, no) => {
  const ackId = `demo-voice-${clipName(text)}-${Date.now()}`;
  const on = (raw) => {
    const m = JSON.parse(raw);
    if (m.t !== "plugin.reply" || m.ackId !== ackId) return;
    ws.off("message", on);
    m.ok ? ok(m.result) : no(new Error(m.error ?? "refused"));
  };
  ws.on("message", on);
  ws.send(JSON.stringify({ t: "plugin.call", plugin: "read-aloud", method: "say", args: { text, reading: "demo-voice", voice: POCKET_DEFAULT_VOICE }, ackId }));
});

const made = {};
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
for (const text of demoSentences(SYNC_ANSWER)) {
  const clip = await say(text);
  if (clip.codec !== "m4a") throw new Error(`the host sent ${clip.codec}, and the demo's files are m4a`);
  // Half the bit rate the phone gets: speech stays clear, and the demo's bundle stays small.
  const file = path.join(OUT, `${clipName(text)}.m4a`), full = `${file}.full`;
  fs.writeFileSync(full, Buffer.from(clip.b64, "base64"));
  execFileSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", full, "-vn", "-map_metadata", "-1", "-c:a", "aac", "-b:a", "32k", "-movflags", "+faststart", file]);
  fs.rmSync(full);
  made[clipName(text)] = clip.ms;
}
ws.close();
fs.writeFileSync(LIST, `/** Clip name (\`clipName\`) → its length in ms. Written by \`../../scripts/demo-voice.mjs\`, never by hand. */
export const DEMO_CLIPS: Readonly<Record<string, number>> = ${JSON.stringify(made, null, 2)};\n`);
const bytes = fs.readdirSync(OUT).reduce((n, f) => n + fs.statSync(path.join(OUT, f)).size, 0);
console.log(`${Object.keys(made).length} clips, ${Math.round(bytes / 1024)} KB, ${Math.round(Object.values(made).reduce((a, b) => a + b, 0) / 1000)} s`);

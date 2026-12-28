// A stand-in for the pocket-tts program: takes the arguments the real one takes, refuses any others, reads the
// text on stdin and writes a WAV to stdout the way a program that streams does (sizes it cannot know yet).
//
//   fakepocket.mjs <record file> <mode> generate -q --config … --voice … --text - --output-path -
//
// It appends one JSON line per run to the record file: its environment, its arguments, how long the text was.
// `mode` fails every run (`fail`, `glibc`, `silent`); a text that starts with a word in capitals fails one.
// HANG is spoken until it is killed, GATE until the file `<record file>.go` is there (`open()` in lib.mjs).
import { appendFileSync, existsSync, readFileSync } from "node:fs";

const [record, mode, ...args] = process.argv.slice(2);
const chunks = [];
for await (const c of process.stdin) chunks.push(c);
const text = Buffer.concat(chunks).toString("utf8");
appendFileSync(record, JSON.stringify({ env: { ...process.env }, args, chars: text.length, at: Date.now() }) + "\n");

const [cmd, q, configFlag, config, voiceFlag, voice, textFlag, dash, outFlag, out] = args;
const shape = [cmd, q, configFlag, voiceFlag, textFlag, dash, outFlag, out].join(" ");
if (shape !== "generate -q --config --voice --text - --output-path -" || args.length !== 10) { console.error("bad arguments"); process.exit(2); }
const paths = [voice, ...[...readFileSync(config, "utf8").matchAll(/_path: "([^"]+)"/g)].map((m) => m[1])];
if (paths.length !== 3 || !paths.every((p) => p.startsWith("/") && existsSync(p))) { console.error("missing file"); process.exit(2); }

const how = /^[A-Z]{4,}/.exec(text)?.[0] ?? mode;
if (how === "FAIL" || how === "fail") { console.error(`could not say: ${text}`); process.exit(3); }
if (how === "glibc") { console.error("/lib/libc.so.6: version `GLIBC_2.38' not found (required by pocket-tts)"); process.exit(1); }
if (how === "HANG") { process.stdout.write("RIFF"); setInterval(() => {}, 1000); await new Promise(() => {}); }
if (how === "FLOOD") { for (;;) if (!process.stdout.write(Buffer.alloc(65536))) await new Promise((r) => process.stdout.once("drain", r)); }
if (how === "GATE") while (!existsSync(`${record}.go`)) await new Promise((r) => setTimeout(r, 10));
if (how === "SLOW") await new Promise((r) => setTimeout(r, 400));
if (how === "PROSE") { process.stdout.write("this is no sound"); process.exit(0); }

const rate = 24000, quiet = Math.round(rate * 0.3), loud = Math.round(rate * 0.5);
const pcm = Buffer.alloc((quiet + loud + quiet) * 2);
if (how !== "silent") for (let i = 0; i < loud; i++) pcm.writeInt16LE(Math.round(9000 * Math.sin((2 * Math.PI * 220 * i) / rate)), (quiet + i) * 2);
const h = Buffer.alloc(44);
h.write("RIFF", 0); h.writeUInt32LE(0xffffffff, 4); h.write("WAVEfmt ", 8); h.writeUInt32LE(16, 16);
h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(rate, 24); h.writeUInt32LE(rate * 2, 28);
h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(0xffffffff, 40);
process.stdout.write(Buffer.concat([h, pcm]));

/**
 * Kyutai's Pocket TTS, run once for each clip: text on stdin, WAV on stdout, local files only.
 *
 * Its own `serve` mode would answer faster by nothing that is heard, and would keep 0.6 GB and an open port that
 * any page in a browser on this desktop could post to. A run for one sentence takes 0.4 s and leaves nothing.
 *
 * The text goes over stdin because a process list shows arguments to every user of the machine. The environment is
 * four lines: nothing the daemon was given (keys, tokens) reaches a downloaded program.
 */
import { randomBytes } from "node:crypto";
import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pocketConfig, type PinnedFile } from "../shared/voices.mjs";
import { modelPath, privateDir, programPath, voicePath, type Layout } from "./files.mjs";
import type { Programs } from "./proc.mjs";
import { Refusal } from "./refusal.mjs";
import { NotSound, readWav, type Sound } from "./wav.mjs";

export const POCKET_MS = 30_000;
/** Over a minute of the program's 24 kHz 16-bit sound: `SAY_MAX_CHARS` never comes near it. */
export const POCKET_MAX_BYTES = 4 * 1024 * 1024;

export interface PocketFiles { readonly program: PinnedFile; readonly model: PinnedFile; readonly tokenizer: PinnedFile }

export const pocketEnv = (l: Layout): NodeJS.ProcessEnv => ({ HF_HUB_OFFLINE: "1", HOME: l.tmp, TMPDIR: l.tmp, PATH: "/usr/bin:/bin" });

/** The config with this desktop's paths, written when it is missing or names others (the state folder was moved). */
async function configFile(l: Layout, f: PocketFiles): Promise<string> {
  const path = join(l.model, "pocket.yaml"), want = pocketConfig(modelPath(l, f.model), modelPath(l, f.tokenizer));
  if (await readFile(path, "utf8").catch(() => null) === want) return path;
  await privateDir(l.model);
  const tmp = join(l.tmp, `${randomBytes(8).toString("hex")}.yaml`);
  await writeFile(tmp, want, { mode: 0o600, flag: "wx" });
  await rename(tmp, path);
  return path;
}

/** Say `text` with this installed voice. Rejects with a sentence that never quotes the text. */
export async function speakPocket(programs: Programs, l: Layout, f: PocketFiles, voice: PinnedFile, text: string, o: { signal?: AbortSignal; timeoutMs?: number } = {}): Promise<Sound> {
  await privateDir(l.tmp);
  const args = ["generate", "-q", "--config", await configFile(l, f), "--voice", voicePath(l, voice), "--text", "-", "--output-path", "-"];
  const timeoutMs = o.timeoutMs ?? POCKET_MS;
  const r = await programs.run(programPath(l, f.program), args, {
    env: pocketEnv(l), cwd: l.tmp, timeoutMs, maxBytes: POCKET_MAX_BYTES, input: text, ...(o.signal ? { signal: o.signal } : {}),
  });
  if (r.ended === "stopped") throw new Refusal("The voice was stopped.");
  if (r.ended === "time") throw new Refusal(`The voice did not finish within ${Math.round(timeoutMs / 1000)} seconds, so it was stopped. This desktop may be busy; try again.`);
  if (r.ended === "size") throw new Refusal("The voice did not stop talking, so it was stopped. Try again.");
  if (r.spawnError) throw new Refusal(`The voice program could not be started on this desktop (${r.spawnError}).`);
  // The one failure of an otherwise good set-up worth naming: a Linux older than the release was built for.
  const glibc = /GLIBC_[\d.]+/.exec(r.stderr);
  if (r.code !== 0 && glibc) throw new Refusal(`The voice program needs a newer Linux than this one (${glibc[0].replace("_", " ")}).`);
  if (r.code !== 0) throw new Refusal(`The voice program stopped with an error (${r.signal ?? `exit ${r.code}`}). Try again.`);
  try {
    const s = readWav(r.stdout);
    if (s.samples.length) return s;
  } catch (e) { if (!(e instanceof NotSound)) throw e; }
  throw new Refusal("The voice program made no sound. Try again.");
}

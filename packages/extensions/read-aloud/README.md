# Read aloud

Reads an answer out loud, with a voice that runs on your own desktop. A long answer starts as a short spoken summary; you can also hear it as it is written, or reworded for listening.

The voice is Kyutai's Pocket TTS. One tap downloads it to the desktop (about 233 MB) and checks it; 19 voices can be chosen, and each further one is 4 to 8 MB. If you already run a speech server on the desktop, such as Kokoro, that can read instead. What is read is turned into sound on the desktop and is sent to no speech service. A summary or a rewording is an extra model call. By default the assistant the session runs on writes it: Claude Haiku for a Claude session, the session's own model for one on a local model or another server. The settings can fix it to Claude Haiku or to one model on the desktop. With a model on the desktop nothing leaves it (except with an Ollama model marked `-cloud` or `:cloud`, which runs on Ollama's own servers), but the local models tried got more than twice as many summaries wrong (12 or 13 of 24 for the two best, 5 of 24 for Haiku). The first time, the player says who writes, where the answer's text goes and what it costs, and nothing is sent until you agree; it says so again when another service would write.

It reads English. It works on a Mac, on Linux, and on Windows when waterplane runs inside WSL. It is a beta. You can switch it off under Plugins.

## Where to find it
- **Reader** — the headphones button in the head row of an answer. Long press on a paragraph and pick "Listen from here" to start there, or pick lines and tap "listen to these".
- **Session ☰ menu, "Listen to the last answer"** — the same without opening the reader.
- **The bar at the top of every screen, while something is read** — the sentence being said, back, pause, next and stop. A phone 360 px wide or narrower has no room for next there. Tap the words for the player: all of the text, every key, the speed, and the three ways to hear it.
- **Settings, Look and feel, "Read aloud"** — set the voice up, choose another one, choose the voice engine and who writes the summaries, or remove the voice from the desktop.
- **The question mark, in the player and in its settings** — how all of this works, and what runs where.

## For developers

The contract between the two halves is `shared/wire.mts`.

**The desktop remembers nothing about a reading.** `say` turns one piece of text into one clip, so a phone whose
link dropped asks again. The phone holds the place, the order and what comes next.

| `shared/` | |
|---|---|
| `answer.mts` | which blocks of a turn are its answer, and the question it ends with |
| `markdown.mts`, `segments.mts` | the answer cut into sentences, one per clip, each with the lines it came from |
| `speakable.mts` | numbers and symbols as words, before any voice gets them |
| `reword.mts` | what the model is asked for a summary and for a rewording |
| `writerName.mts` | what a person calls the model that writes |
| `voices.mts` | every download, pinned by size and sha256, with its licence |

| `host/` | |
|---|---|
| `readaloud.mts` | the phone's seven methods: every argument checked, every refusal one sentence |
| `setup.mts`, `files.mts` | the download on a tap: size and sha256 pinned (`shared/voices.mts`), 2 GB of disk kept free, one job, a first spoken sentence before it counts as ready |
| `pocket.mts` | one run of the program per clip: text on stdin, WAV on stdout, four lines of environment |
| `server.mts` | the other engine: OpenAI's `/v1/audio/speech` on a loopback address, nothing else |
| `writer.mts` | the models a server on this desktop offers, and the check of an address before it is kept |
| `wav.mts`, `encode.mts` | the sound read as it is, silence cut at both ends, then AAC (`afconvert`, else `ffmpeg`) or mu-law |
| `queue.mts` | one clip at a time; a new reading drops that phone's older asks |
| `inprocess.mts` | `render` and `prepare`, for another extension on this desktop only (`ReadAloudInProcess`): a phone is refused |

| `web/` | |
|---|---|
| `playerLogic.ts` | the reading as one value, and every change to it; pure |
| `engine.ts`, `player.ts` | does what that says: asks for clips, plays, pauses; and the same with the real sound, desktop and reader plugged in |
| `sound.ts` | the one `<audio>` element, and a clip as a file it plays |
| `PlayerBar.tsx`, `PlayerSheet.tsx`, `words.ts` | the bar, the player and what they say |
| `HelpSheet.tsx`, `helpWords.ts` | the help screen, worded from what the desktop says it uses |
| `VoiceRow.tsx` | the row in Settings |
| `voice/` | the voice screen, its state and rules, and `demofixture.ts`: the demo's desktop, under `?demo=first-look&demoReadAloud` with a voice and `&demoReadAloud=setup` without one. `?demo=read-aloud` speaks with the real voice: `scripts/demo-voice.mjs` makes its clips |

Files live in `<state dir>/plugins/read-aloud/`: `program/`, `model/`, `voices/`, `tmp/` (what "remove" deletes) and
`config.json` (the choice, which stays).

**Another extension on this desktop** can have a sound file made: `render` says up to 400 lines (60,000 characters),
a voice and a pause each, and writes one m4a (WAV without an encoder) into its folder under `<state dir>/plugins/`. It
takes the voice one sentence at a time, so a phone's reading waits for one sentence at most. `prepare` gives it the lines
of one answer: as written, or summarised as `reword` does, with the closing question beside them.

**A clip has to fit one reply of 512 KB.** AAC at 48 kbit/s holds about a minute. Mu-law at 24 kHz holds 16 s, less
than 280 characters read slowly, so a longer clip goes out at 12 kHz, which holds 32 s.

Measured on 2026-12-24 on an Apple silicon Mac, Pocket 3.3.0 with the voice Alba, from the ask to the finished clip:

| text | time | speech | clip |
|---|---|---|---|
| 49 characters | 0.24 s | 2.8 s | 21 KB AAC |
| 143 characters | 0.44 s | 7.0 s | 47 KB AAC |
| 240 characters | 0.67 s | 12.8 s | 81 KB AAC, 307 KB mu-law |

The tests of the desktop half (`test/`) run against a fake program and a local server; none loads a model or uses the
internet. The phone half's stand beside its files (`web/*.test.mjs`).

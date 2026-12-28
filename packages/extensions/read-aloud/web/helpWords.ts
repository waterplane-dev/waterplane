/**
 * What the help screen says, pure: how to start, the three ways to hear an answer, what runs where on this desktop
 * right now, and what to expect. A label in quotes stands as it is drawn, and `helpWords.test.mjs` looks each one up.
 */
import { GIST_MAX_WORDS } from "../shared/reword.mts";
import { pocketVoice } from "../shared/voices.mts";
import { GIST_MIN_WORDS, type VoiceStatus } from "../shared/wire.mts";
import { awayAt, modelName, passedTo } from "../shared/writerName.mts";
import { CLAUDE_GOES } from "./tellWords.ts";
import { MODE_WORDS } from "./words.ts";

/** `lead`: the word the line is about, drawn bold with a colon after it. */
export interface HelpLine { readonly lead?: string; readonly text: string }
/** `door`: the words on the button to the settings, under this section. */
export interface HelpSection { readonly title: string; readonly lines: readonly HelpLine[]; readonly door?: string }

/** A desktop of an older version leaves the writer out of its status, whatever the type says. */
type Told = Omit<VoiceStatus, "writer" | "local" | "desktopWriter"> & Partial<Pick<VoiceStatus, "writer" | "local" | "desktopWriter">>;

const originOf = (url: string): string => { try { return new URL(url).origin; } catch { return url; } };

function voiceLine(s: Told | null): string {
  if (!s) return "it speaks on your desktop, and your phone plays the sound.";
  if (s.engine === "server") return `your speech server at ${originOf(s.server.url)} speaks, with the voice ${s.server.voice}.`;
  if (!s.ready) return s.pocketRefusal ?? s.why ?? "not set up on your desktop yet.";
  return `${pocketVoice(s.voice)?.name ?? s.voice}, one of the voices of Kyutai's Pocket TTS, speaks on your desktop.`;
}

/** Nothing is sent before it has answered (`host/whereabouts.mts`). */
export const UNASKED = "Its server has not said yet whether it runs on your desktop.";

function servedBy(model: string, away: string | null, otherwise: string): string {
  return away ? `${model} writes them. It runs on ${away}, so the answer's text leaves your desktop.` : otherwise;
}

function writerLine(s: Told | null): string {
  if (s?.writer === "local") {
    return s.local
      ? servedBy(s.local.model, awayAt(s.local), s.local.unasked ? `${s.local.model} writes them. ${UNASKED}`
        : `${s.local.model} writes them on your desktop, and the answer's text stays there.`)
      : "no model is chosen, so neither can be written.";
  }
  const by = s?.desktopWriter;
  if (by && s?.writer === "session") {
    const claude = by.by === "claude" ? `${modelName(by)}, and the text goes ${CLAUDE_GOES[by.goes ?? "login"]}` : by.by === "server" ? `${modelName(by)} at ${by.origin}` : "nobody right now";
    return `the assistant the session runs on writes them, each as an extra call. For a Claude session that is ${claude}. A session on a local model or another server uses that model.`;
  }
  if (!by) return "your desktop asks a model to write them.";
  if (by.by === "none") return by.why;
  return by.by === "server"
    ? servedBy(by.model, passedTo(by), `${modelName(by)} at ${by.origin} writes them.`)
    : `${modelName(by)} writes them, so the answer's text goes ${CLAUDE_GOES[by.goes ?? "login"]}.`;
}

/** Measured with Claude's small model. Another one takes as long as it takes, the first time above all. */
const waitLine = (s: Told | null): string =>
  s?.writer === "local" || s?.desktopWriter?.by === "server" ? "How soon it begins depends on the model that writes it." : "It takes about 5 to 15 seconds to begin.";

/** A sentence of Pocket's is made in under a second (../README.md); how fast a server of the person's own is, nobody here knows. */
const startLine = (s: Told | null): string => (s?.engine === "server" ? "it begins soonest" : "it begins in about a second");

/** `s`: the desktop's last word on the voice, null while it has said nothing. */
export function helpWords(s: VoiceStatus | null): readonly HelpSection[] {
  const told: Told | null = s;
  return [
    {
      title: "Start listening",
      lines: [
        { text: "Tap the headphones on an answer in a session's reader." },
        { text: 'Press and hold a paragraph and tap "Listen from here". For single parts, tap "Pick lines" there, tap the parts, then "listen to these".' },
        { text: 'The session\'s ☰ menu has "Listen to the last answer".' },
        { text: "A strip stays at the top of every screen while it reads. Tap its words to open the player, and tap a sentence there to jump to it." },
      ],
    },
    {
      title: "Three ways to hear it",
      lines: [
        { lead: MODE_WORDS.gist, text: `the main point in at most ${GIST_MAX_WORDS} words, then the question the answer ends with, word for word. Long answers start this way. ${waitLine(told)} It can leave a detail out or get one wrong, so use "${MODE_WORDS.written}" when it matters.` },
        { lead: MODE_WORDS.written, text: `the answer itself, and ${startLine(told)}. Code and large tables are named, not read. Answers of up to ${GIST_MIN_WORDS} words and parts you pick start this way.` },
        { lead: MODE_WORDS.reworded, text: "the whole answer in words made for listening. It is the longest wait." },
      ],
    },
    {
      title: "What runs where",
      lines: [
        { lead: "Voice", text: voiceLine(told) },
        { lead: `${MODE_WORDS.gist} and ${MODE_WORDS.reworded}`, text: writerLine(told) },
        { lead: MODE_WORDS.written, text: "uses no model." },
      ],
      door: !told || told.writer ? "change the voice or the model" : "change the voice",
    },
    {
      title: "Good to know",
      lines: [
        { text: "It reads English only." },
        { text: "Opening the microphone pauses the reading. Tap play to go on." },
        { text: "The screen stays on while it reads. Reading with the phone locked does not work yet." },
        { text: "Your desktop makes the sound sentence by sentence, so the phone has to reach it." },
      ],
    },
  ];
}

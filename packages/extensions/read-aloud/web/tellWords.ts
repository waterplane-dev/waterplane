/**
 * What a person is told before the first summary or rewording, and once more when somebody else would write it: who
 * that is, where the answer's text goes, and that each one is a call of its own. Also the line over a finished one. Pure.
 */
import { atHome, modelName, passedTo, staysHere, type Writer, type WriterInfo } from "../shared/writerName.mts";
import { MODE_WORDS } from "./words.ts";

/** `lead`: what the line is about, drawn bold with a colon after it. */
export interface TellLine { readonly lead: string; readonly text: string }

/** Claude Code on the desktop need not be signed in to Claude: it can use a key, or another company's cloud. */
export const CLAUDE_GOES = {
  login: "to Anthropic, through your desktop's Claude login", key: "to Anthropic, with the API key set up on your desktop",
  elsewhere: "to the cloud or address that Claude Code on your desktop is set up for, not to your Claude login",
} as const;
const CLAUDE_COSTS = { login: "counts toward your Claude usage", key: "is paid for on that API key", elsewhere: "that service may charge for" } as const;
/** Where a server's text ends up, as far as it is known. */
const place = (w: Extract<Writer, { by: "server" }>): string => (passedTo(w) ?? w.origin);

function whereTo(w: Writer): string {
  const name = modelName(w);
  if (w.by === "claude") return `${name} writes it. The answer's text goes ${CLAUDE_GOES[w.goes ?? "login"]}.`;
  if (staysHere(w)) return `${name}, a model on your desktop, writes it. The answer's text stays there.`;
  if (atHome(w) && w.passesOn) return `${name} writes it. The answer's text goes to a server on your desktop, ${w.origin}, which may pass it on to another service.`;
  return `${name} writes it. The answer's text goes to ${place(w)}${atHome(w) ? "" : ", which may pass it on to another service"}.`;
}

function cost(w: Writer): string {
  if (w.by === "claude") return `every new summary is an extra call that ${CLAUDE_COSTS[w.goes ?? "login"]}. A rewording is one too, and a long one can take two.`;
  return staysHere(w) ? "nothing. Every new summary or rewording is an extra run of that model." : "every new summary or rewording is an extra call, which that service may charge for.";
}

export const tellLines = (w: Writer): readonly TellLine[] => [
  { lead: "Voice", text: "your desktop makes the sound. No speech service hears your answers." },
  { lead: `${MODE_WORDS.gist} and ${MODE_WORDS.reworded}`, text: whereTo(w) },
  { lead: "Cost", text: cost(w) },
  { lead: MODE_WORDS.written, text: "uses no model, so nothing is sent and nothing is spent." },
];

/** The same in one line, for the strip. */
export const tellShort = (w: Writer): string => `Not sent yet: ${modelName(w)} would write it.`;

export const ONCE = "From now on each new summary is written without asking. Change who writes it under settings, above. You are asked again before the text goes to another service.";
/** While the desktop is asked who it is now, after another was chosen. */
export const WHO_NOW = "Not sent yet: asking your desktop who would write it now.";

/** Nobody can write for this session: `why` is the desktop's sentence. */
export const nobodyWords = (why: string): string => `${why} Choose who writes its summaries, or hear it as written.`;

/** Over the words of a finished one. `calls`: what this one took. */
export function byLine(w: WriterInfo, calls: number): string {
  if (w.by === "none") return "";
  const extra = calls === 1 ? "one extra call" : `${calls} extra calls`;
  if (w.by === "claude") return `Written by ${modelName(w)}: ${extra}${w.goes ? "" : " on your Claude account"}.`;
  return staysHere(w) ? `Written by ${w.model} on your desktop.` : `Written by ${w.model} at ${place(w)}: ${extra}.`;
}

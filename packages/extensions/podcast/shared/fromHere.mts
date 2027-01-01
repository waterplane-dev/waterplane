/**
 * An episode about ONE conversation from a place in the reader on ("Podcast from here"): what the phone sends, the strict
 * reading of it, and what the writer is told. Pure. The answer is read by `readScript`, like any episode's.
 */
import type { PluginRepoWork } from "@waterplane/shared";
import { BUDGET_CHARS, material } from "./material.mts";
import { DATA, enclosed, flat, HONEST, join, markFor, NEVER, plain, SPEAK_TO, TITLE_MAX, type Request } from "./script.mts";
import { ASPECTS, type FromHere, type HereTurn, type Voices } from "./wire.mts";

const ASK_MAX = 20_000, ANSWER_MAX = 60_000, ID_MAX = 1000;

const fields = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
const text = (v: unknown, max: number): string => (typeof v === "string" ? v.slice(0, max) : "");

/** What a phone sent, cut to its bounds; null when there is no answer in it or it is no such thing. */
export function readFromHere(v: unknown): FromHere | null {
  const o = fields(v), c = fields(o.conversation);
  if (!Array.isArray(o.turns)) return null;
  const turns = o.turns.map((raw): HereTurn => {
    const t = fields(raw);
    return { at: typeof t.at === "number" && Number.isFinite(t.at) ? t.at : 0, ask: text(t.ask, ASK_MAX), answer: text(t.answer, ANSWER_MAX) };
  }).filter((t) => t.answer.trim() && t.at > 0);
  if (!turns.length) return null;
  return {
    repoId: text(o.repoId, ID_MAX) || null, project: plain(o.project, TITLE_MAX) || "This session",
    conversation: typeof c.id === "string" && c.id ? { id: text(c.id, ID_MAX), title: plain(c.title, TITLE_MAX), dir: text(c.dir, ID_MAX) || null } : null,
    picked: o.picked === true, turns,
  };
}

const words = (h: FromHere): number => h.turns.reduce((n, t) => n + (t.answer.match(/\S+/g) ?? []).length, 0);
/** How many words the episode may have: never more than the answers themselves, and about five minutes at most. */
export const lengthOf = (h: FromHere): number => Math.max(100, Math.min(700, Math.round((words(h) * 0.6) / 50) * 50));

const WHO = `You turn a part of ONE conversation between the owner of a software project and a coding agent into a short private podcast for that owner. They were reading it on a phone and would rather listen from here on. The owner gave the direction and has NOT read the code. After listening they must know what the agent told them, why, and what it wants from them. They see nothing while they listen.`;
const TWO = `TWO VOICES. "A" explains, and knows the work. "B" is a sharp colleague who asks what the owner would ask: why this way, what does it cost me, what can go wrong. B's lines are short and move the story on. No small talk, no praise, no "great question", no recap of what was just said. ${SPEAK_TO}`;
const ONE = `ONE VOICE. "A" explains, and knows the work. A line is one thought, two to four sentences. No small talk, no praise, no questions put to the listener for effect.`;
const TELL = `TELL. Begin with the main point. Keep every conclusion, every recommendation with its reason, every warning and every choice the agent leaves to the owner; drop working details. Later words replace earlier ones. Explain every technical term the first time in half a sentence. What the agent proposes is a proposal, not something that was done.`;
const ASKED = `Where the owner asked about exactly one of these, say it in plain words after all.`;
const FORM = `FORM. Spoken English whatever language the conversation is in, short sentences, numbers as words a person would say, no symbols, no markdown. Each line at most 60 words.`;
const json = (v: Voices): string => `Answer with JSON only: {"title": string, "chapters": [{"project": string, "aspect": string, "title": string, "lines": [{"who": ${v === "two" ? `"A"|"B"` : `"A"`}, "text": string}]}], "open": [string]}
"project" is the project's name as the material heads it. "aspect" is the closest of: ${ASPECTS.map((a) => a.id).join(", ")}. Titles have at most eight words. "open" is at most three things the agent still waits for the owner to answer or decide, each one sentence that speaks to the owner and names the options; it is read at the end, so the lines do not say it too. It is empty when nothing waits.`;

/** One short episode about the rest of a conversation. */
export function fromHereRequest(h: FromHere, voices: Voices): Request {
  const work: PluginRepoWork = {
    repoId: "", name: h.project, dir: "", commits: [], notes: [], conversations: [],
    turns: h.turns.map((t) => ({ sessionId: "here", at: t.at, ask: t.ask, byPerson: true, answer: t.answer })),
  };
  const fitted = material([work], BUDGET_CHARS), mark = markFor(fitted.text), most = lengthOf(h);
  const prompt = [
    `Project: ${flat(h.project)}.`,
    h.picked ? "The owner picked these passages of the agent's answers. Tell what they say and nothing else; the owner's words before them are only there to understand them."
      : "The first answer begins at the place the owner chose, so it can start in the middle. What came before it they have read: do not tell it.",
    `Length: about ${most} words in total and never above ${Math.round(most * 1.2)}, fewer when there is less to say. ${most > 450 ? "One to three chapters" : "One chapter"}.`,
    "",
    enclosed(mark, fitted),
    "",
    "Now write it, as JSON only.",
  ].join("\n");
  return { system: join(WHO, voices === "two" ? TWO : ONE, `${TELL}\n${NEVER} ${ASKED}`, HONEST, FORM, json(voices), DATA(mark)), prompt, leftOut: fitted.leftOut };
}

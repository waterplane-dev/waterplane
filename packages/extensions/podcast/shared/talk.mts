/**
 * A question asked while an episode is listened to: what the two voices are told, and the reading of their answer while it is still
 * being written. Pure, like `script.mts`, whose rules of what is said and what never is hold here too.
 *
 * The answer comes as lines of speech, not as JSON: a line that has ended can be spoken while the next one is written.
 */
import type { PluginRepoWork, PluginWorkNote, PluginWorkTurn } from "@waterplane/shared";
import { material } from "./material.mts";
import { DATA, enclosed, flat, fromOf, HONEST, join, LINE_MAX_WORDS, markFor, NEVER, NEWEST, plain, quoted, SPEAK_TO, splitLine, TITLE_MAX, when, type Request } from "./script.mts";
import { SOURCES_MAX, type Chapter, type Episode, type Line, type Voices } from "./wire.mts";

/** The most material one question takes along, in characters beside the episode's own words: about 15,000 tokens. */
export const TALK_CHARS = 60_000;
/** An answer is one or two minutes; whatever comes after this many lines is not spoken. */
const LINES_MAX = 24;

// ── which part of the work a question is about ──

/** Words that name nothing. Short ones are left out anyway. */
const COMMON = new Set("about after again also because been before being could does done from have here into just like make more most much need only other over really should some than that their them then there these they thing this those through under very want was were what when where which while will with would your aber auch dass denn dies diese doch eine einen einer haben hier ich ist kann mehr mich nicht noch oder sich sind und warum was wenn werden wie wird wurde".split(" "));
export const wordsOf = (text: string): Set<string> => new Set((text.toLowerCase().match(/[\p{L}\p{N}]{3,}/gu) ?? []).filter((w) => !COMMON.has(w)));

/** The longest an answer can weigh here: `material` shortens it to fit. */
const WEIGH_MAX = 6000;
type Unit = { readonly repo: number; readonly at: number; readonly size: number; readonly score: number } & ({ readonly turn: PluginWorkTurn } | { readonly note: PluginWorkNote });

/**
 * The part of the work that goes along: the conversations the chapter was told from, what shares words with the question, then the
 * chapter's own project, newest first. The rest stays here, for it costs time and money at every question.
 */
export function focused(work: readonly PluginRepoWork[], q: { readonly project: string; readonly sources: readonly string[]; readonly question: string; readonly budget?: number }): PluginRepoWork[] {
  const budget = q.budget ?? TALK_CHARS, asked = [...wordsOf(q.question)], told = new Set(q.sources);
  const hits = (text: string): number => { const low = text.toLowerCase(); return asked.reduce((n, w) => n + (low.includes(w) ? 1 : 0), 0); };
  const units: Unit[] = work.flatMap((w, repo) => {
    const own = w.name === q.project ? 2 : 0;
    return [
      ...w.turns.map((turn): Unit => ({ repo, turn, at: turn.at, size: Math.min(WEIGH_MAX, turn.ask.length + turn.answer.length), score: own + (told.has(turn.sessionId) ? 5 : 0) + (turn.byPerson ? 1 : 0) + 3 * hits(`${turn.ask}\n${turn.answer}`) })),
      ...w.notes.map((note): Unit => ({ repo, note, at: 0, size: Math.min(WEIGH_MAX, note.text.length), score: own + 3 * hits(`${note.path}\n${note.text}`) })),
    ];
  }).sort((a, b) => b.score - a.score || b.at - a.at);
  const turns = new Set<PluginWorkTurn>(), notes = new Set<PluginWorkNote>();
  let left = budget;
  for (const u of units) {
    if (left <= 0) break;
    if ("turn" in u) turns.add(u.turn); else notes.add(u.note);
    left -= u.size;
  }
  return work.map((w) => ({ ...w, turns: w.turns.filter((t) => turns.has(t)), notes: w.notes.filter((n) => notes.has(n)), commits: w.commits.filter((c) => hits(c.subject) > 0).slice(0, 40).map((c) => ({ ...c, body: "" })) }))
    .filter((w) => w.turns.length + w.notes.length + w.commits.length > 0);
}

// ── what the voices are told ──

const WHO = `You are the voices of a private podcast for ONE listener: the owner of the software projects below. Coding agents did the work; the owner gave the direction and has NOT read the code. The owner has just stopped the episode to ask you something. Answer now, out loud. They listen while driving or walking and see nothing.`;
const TWO = `TWO VOICES. "A" explains, and knows the work. "B" is a sharp colleague. B opens: takes the question up in half a sentence, in other words, and hands it to A. A answers it in the very next line: the answer itself first, the reason after it. Then at most three short turns more, in which B asks the one thing that follows from the answer and A says it. No greeting, no praise, no "great question", no recap at the end, no going back to the episode: that is said for you. ${SPEAK_TO}`;
const ONE = `ONE VOICE. "A" explains, and knows the work. A answers in the first line: the answer itself first, the reason after it. No greeting, no praise, no recap at the end, no going back to the episode: that is said for you. A speaks to the owner as "you".`;
const ANSWER = `ANSWER what was asked and nothing else. Explain every technical term the first time in half a sentence. If the material does not answer it, A says so in the first line and then tells what it does say about it. What a term or a technology is in general you may explain from what you know, tied to this work. Do not tell again what the episode already said, unless that is what they ask for. The question was often spoken and written down by a machine: take a word that makes no sense as the one from the episode it sounds like.`;
const FORM = (v: Voices): string => `FORM. Spoken English, whatever language the question is in. Short sentences, numbers as words a person would say, no symbols, no markdown. Each line at most 45 words. About 150 words in all and never above 230, unless they ask for something long or in every detail: then up to 450.
Every line of speech stands on a line of its own and begins with ${v === "two" ? `"A: " or "B: "` : `"A: "`}. After the last one come two lines more, which are never spoken: "TITLE: " and at most eight words that say what was explained, then "FROM: " and the conversations it was told from, each by the eight characters after the word "conversation" in the material, the most telling first, at most ${SOURCES_MAX}, or nothing. Write nothing else, and nothing before the first line.`;

const spoken = (lines: readonly { readonly who: string; readonly text: string; readonly next?: true }[]): string => lines.filter((l) => !l.next).map((l) => `${l.who}: ${flat(l.text)}`).join("\n");

/** `at`: the chapter it is asked on; `line`: the one that was heard, null when it was not being played; `justNow`: the questions of the last
 *  minutes (`deeper.talk`), which this one may go on from. */
export function talkRequest(q: { episode: Pick<Episode, "list" | "from" | "to">; at: number; line: number | null; question: string; voices: Voices; justNow: readonly string[]; work: readonly PluginRepoWork[]; budget?: number }): Request {
  const { list, from, to } = q.episode, chapter = list[q.at]!, budget = q.budget ?? TALK_CHARS;
  const fitted = material(focused(q.work, { project: chapter.project, sources: chapter.sources?.map((s) => s.id) ?? [], question: `${q.question} ${chapter.title}`, budget }), budget);
  const words = (c: Chapter, i: number): string => `## ${flat(c.title)} (${flat(c.project)})${c.deeper ? `, asked by the owner: ${quoted(c.deeper.question)}` : ""}${i === q.at ? ", the chapter they ask about" : ""}\n${spoken(c.lines)}`;
  const isLate = (c: Chapter): boolean => !!c.deeper?.talk && q.justNow.includes(c.deeper.talk);
  const told = list.flatMap((c, i) => (isLate(c) ? [] : [words(c, i)])), late = q.justNow.flatMap((id) => { const i = list.findIndex((c) => c.deeper?.talk === id); return i < 0 ? [] : [words(list[i]!, i)]; });
  const text = ["# The episode", ...told, ...(late.length ? ["# Asked and answered just now, the newest last", ...late] : []), fitted.text].join("\n\n");
  const mark = markFor(text), heard = q.line === null ? undefined : chapter.lines[q.line]?.text;
  const prompt = [
    enclosed(mark, { text }),
    "",
    `The material covers ${when(from)} to ${when(to)}.`,
    `The owner asks about the chapter ${quoted(chapter.title)}${heard ? `, and stopped it at this line: ${quoted(heard)}` : ""}.${late.length ? " It may follow from what they asked just now." : ""}`,
    `The question: ${quoted(q.question)}`,
    "",
    "Answer now.",
  ].join("\n");
  return { system: join(WHO, q.voices === "two" ? TWO : ONE, `${ANSWER}\n${NEVER}`, `${HONEST} ${NEWEST}`, FORM(q.voices), DATA(mark)), prompt, leftOut: fitted.leftOut };
}

// ── reading the answer ──

export interface Answer { readonly lines: readonly Line[]; readonly title: string; readonly from: readonly string[] }

/** The answer as far as it is written. Until it is `whole` its last line may still grow, so it is left out: a line once read stays as it is. */
export function readTalk(raw: string, voices: Voices, whole: boolean): Answer {
  const rows = raw.split("\n");
  if (!whole) rows.pop();
  const lines: Line[] = [];
  let title = "", from: string[] = [];
  for (const row of rows) {
    const m = /^[\s>*_"-]*(A|B|TITLE|FROM)[*_"]*\s*:(.*)$/i.exec(row);
    if (!m) {
      // A line broken in two goes on with its speaker; a fence, a remark before the first one and an empty line are no speech.
      const last = lines.at(-1), more = last && !title && /^\s*\p{L}/u.test(row) ? plain(row, 4000) : "";
      if (more) for (const text of splitLine(more, LINE_MAX_WORDS)) if (lines.length < LINES_MAX) lines.push({ who: last!.who, text });
      continue;
    }
    const kind = m[1]!.toUpperCase(), rest = m[2]!.replace(/^[\s*_]+/, "");
    if (kind === "TITLE") title = plain(rest, TITLE_MAX);
    else if (kind === "FROM") from = fromOf(rest.split(/[,;\s]+/));
    else {
      const who = kind === "B" && voices === "two" ? "B" : "A", said = plain(rest, 4000);
      if (said) for (const text of splitLine(said, LINE_MAX_WORDS)) if (lines.length < LINES_MAX) lines.push({ who, text });
    }
  }
  return { lines, title, from };
}

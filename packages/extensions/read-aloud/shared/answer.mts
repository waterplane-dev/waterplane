/**
 * What there is to listen to: which of a turn's text is its answer, what that answer asks at its end, and
 * whether an English voice can read it at all. Rules only, no model.
 */
import { sentencesOf, unitsOf, type Unit } from "./markdown.mts";
import { speakable } from "./speakable.mts";

/** An ending shorter than this is a sign-off ("Done, pushed."); the answer itself then stands earlier. */
const SHORT_ENDING_WORDS = 25;
/** Text between two tool calls is narration, unless there is this much of it. */
const EARLIER_ANSWER_WORDS = 60;

interface Part { block: number; text: string }
/** What is looked at of a turn: a `TranscriptTurn` has it, and so does a caller that only knows text from the rest. */
export interface AnswerTurn { readonly blocks: readonly { readonly kind: string; readonly text?: unknown }[] }
const wordCount = (parts: readonly Part[]): number => parts.reduce((n, p) => n + p.text.split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length, 0);

/**
 * The turn's answer: its text after the last tool call; when that is only a sign-off, the last longer text
 * before it as well, in order. `block` is the index in `turn.blocks`. When nothing follows the last tool call
 * (the turn is still working, or it ended by saving something), text before it counts only when it is no
 * mere narration.
 */
export function answerOf(turn: AnswerTurn): Part[] {
  const runs: Part[][] = [[]];
  turn.blocks.forEach((b, block) => {
    if (b.kind === "tool") runs.push([]);
    else if (b.kind === "text" && typeof b.text === "string" && b.text.trim()) runs[runs.length - 1]?.push({ block, text: b.text });
  });
  const last = runs.pop() ?? [], words = wordCount(last);
  if (words >= SHORT_ENDING_WORDS) return last;
  const earlier = runs.reverse().find((r) => wordCount(r) >= (last.length ? EARLIER_ANSWER_WORDS : SHORT_ENDING_WORDS));
  return [...(earlier ?? []), ...last];
}

/** The parts as one markdown text, for a model. */
export const answerText = (parts: readonly { text: string }[]): string => parts.map((p) => p.text.trim()).join("\n\n");

/** A code span keeps its marks: the question is read as markdown again, and a bare `rm -rf ~` would lose its "~". */
const sentences = (md: string): string[] => sentencesOf(md, true);
const isQuestion = (sentence: string): boolean => /\?["'”’)\]`]*$/.test(sentence);
/** Asked of the reader, and not a question the writer answers itself. */
const TO_READER = /\b(?:(?:should|shall|may|can|could|do|must) (?:I|we)|(?:do|did|would|will|can|could|are|have|should|shall) you|want me|(?:is|are) (?:that|this|it|these|those|you) (?:ok|okay|fine|right|all right|good)|ok (?:to|if|with)|okay (?:to|if|with)|which (?:one|of (?:these|those|them|the)|way|option)|what would you|how would you|you(?:r)? (?:want|prefer|like|call|pick))\b/i;
/** A heading or lead-in over things the reader is asked; `DECIDED` is the same words over things already settled. */
const ASKS = /\b(?:questions?|decisions?|(?:to|you) decide|your (?:call|turn|input|answer)|(?:need|needs|needed|want|waiting) (?:from|on|for) you|for you to (?:answer|choose|pick|confirm)|please (?:answer|choose|pick|confirm|decide)|which (?:one|of|do you|would you))\b/i;
const DECIDED = /\b(?:made|took|taken|answered|settled|resolved|decided|already|earlier|yesterday|no (?:open )?(?:questions?|decisions?))\b/i;
/** Longer than this it is not a question any more but a part of the answer. */
const MAX_CHARS = 1500, MAX_ITEMS = 8, SHORT_AFTER_WORDS = 30;

type Prose = Extract<Unit, { md: string }>;
const isLead = (u: Unit | undefined): u is Prose =>
  !!u && !u.quoted && (u.kind === "heading" || (u.kind === "text" && (/^\s*\*\*[^*]+\*\*:?\s*$/.test(u.md) || /:\**\s*$/.test(u.md) || sentences(u.md).length === 1)));
const words = (u: Prose): string => sentences(u.md).join(" ");
const allQuestions = (u: Prose): boolean => { const s = sentences(u.md); return s.length > 0 && s.every(isQuestion); };
const endsAsking = (u: Prose): boolean => { const s = sentences(u.md); return s.length > 0 && isQuestion(s[s.length - 1] ?? ""); };

/** A closing list as one text; its numbers in words, because it is heard. */
const listed = (items: readonly Prose[]): string => items.map((u) => {
  const n = u.kind === "item" && u.label !== undefined ? speakable(String(u.label)).replace(/^./, (c) => c.toUpperCase()) : "";
  const text = words(u);
  return (n ? `${n}: ` : "") + (/[.!?:;]["'”’)\]`]*$/.test(text) ? text : `${text}.`);
}).join(" ");

/** The questions of one paragraph: every one that ends it, or that is put to the reader in it. */
function questionsIn(u: Prose): string[] {
  const all = sentences(u.md);
  const tail = all.length - 1 - [...all].reverse().findIndex((s) => !isQuestion(s));
  return all.filter((s, i) => isQuestion(s) && (tail === all.length || i > tail || TO_READER.test(s)));
}

function ending(units: readonly Unit[]): string | null {
  const last = units[units.length - 1];
  if (!last || !("md" in last) || last.quoted) return null;
  const at = units.length - 1;

  if (last.kind === "item") {
    let first = at;
    while (first > 0 && units[first - 1]?.kind === "item" && !units[first - 1]?.quoted) first--;
    const items = units.slice(first) as Prose[], lead = units[first - 1];
    const tops = items.filter((u) => u.kind === "item" && !u.nested);
    const leadWords = lead && "md" in lead && !lead.quoted ? words(lead) : "";
    const asked = tops.filter((u) => questionsIn(u).length > 0).length;
    if (items.length <= MAX_ITEMS) {
      const underAsk = isLead(lead) && ASKS.test(leadWords) && !DECIDED.test(leadWords);
      // "Questions:" over statements is a list of what is unknown, not of what the reader is asked.
      if (underAsk && (asked * 2 >= tops.length || (!/\bquestions?\b/i.test(leadWords) && !endsAsking(lead)))) return listed(items);
      if (asked === tops.length && tops.every((u) => endsAsking(u) || questionsIn(u).some((q) => TO_READER.test(q)))) return listed(items);
      // "Which one should I take?" and then the options.
      const choice = lead && "md" in lead && !lead.quoted ? sentences(lead.md).pop() ?? "" : "";
      if (isQuestion(choice) && TO_READER.test(choice)) return `${choice} ${listed(items)}`;
    }
    const own = questionsIn(last).filter((q) => TO_READER.test(q));
    return own.length && endsAsking(last) ? own.join(" ") : null;
  }

  if (last.kind === "heading") return null;
  let asked = questionsIn(last);
  if (!asked.length) return null;
  // Questions in paragraphs of their own, one after the other.
  for (let i = at - 1; i >= 0; i--) {
    const u = units[i];
    if (u?.kind !== "text" || u.quoted || !allQuestions(u)) break;
    asked = [...sentences(u.md), ...asked];
  }
  return asked.join(" ");
}

/**
 * What the answer asks its reader at the end, word for word without the markdown but for code spans: the last block's question
 * sentences, or a closing list of questions with its numbers in words. Null when it asks nothing, and when
 * that is not certain: a missed question is still in the text, an invented one is not.
 */
export function closingQuestion(markdown: string): string | null {
  const units = unitsOf(markdown).filter((u) => u.kind !== "code" && (!("md" in u) || /[\p{L}\p{N}]/u.test(u.md)));
  let found = ending(units);
  const last = units[units.length - 1];
  // One short remark may follow the question ("I have left the server running.").
  if (found === null && last?.kind === "text" && !last.quoted && words(last).split(" ").length <= SHORT_AFTER_WORDS) {
    const before = ending(units.slice(0, -1));
    if (before !== null && TO_READER.test(before)) found = before;
  }
  return found !== null && found.length <= MAX_CHARS ? found : null;
}

const ENGLISH = "the and of to is it that for on are with as be this not by from have but they at which or you we an will can has when if there i do it's i'm i'll don't".split(" ");
/** Each language's commonest words, without those that are English words too ("die", "in", "was", "no", "as", "do"). */
const OTHERS: readonly string[][] = [
  "der das und ist nicht ein eine einen den dem mit für auf von zu im es sich auch wird wurde sind noch wenn aber oder ich wir sie bei nach aus nur werden kann jetzt",
  "le la les des et est une un pas que qui dans pour sur avec ce sont plus par au aux du il elle nous vous mais ou où être cette c'est",
  "el los las una que de y es en por para se del lo su más pero está son ya al este esta con como hay",
  "il gli di che è una un per non sono del della nel dei ma anche questo più si da le la con ho",
  "os um uma de que e é em para com não por se na mais foi são está você mas ao dos das",
  "het een van en niet dat voor op met zijn er maar ook aan om te wordt deze naar je ik wij bij nog kan",
].map((l) => l.split(" "));

/** False only when the text is clearly German, French, Spanish, Italian, Portuguese or Dutch. */
export function looksEnglish(text: string): boolean {
  const all = text.replace(/```[\s\S]*?(?:```|$)|`[^`\n]*`|https?:\/\/\S+/g, " ").toLowerCase().replace(/’/g, "'").match(/[\p{L}']+/gu) ?? [];
  if (all.length < 8) return true;
  const count = (list: readonly string[]): number => { const set = new Set(list); return all.filter((w) => set.has(w)).length; };
  const other = Math.max(...OTHERS.map(count));
  return other < 4 || other < all.length * 0.12 || other <= count(ENGLISH) * 2;
}

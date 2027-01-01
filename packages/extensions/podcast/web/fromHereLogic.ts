/** "Podcast from here", pure: which words of a conversation go to the desktop, and what is said before the tap that pays. */
import type { TranscriptTurn } from "@waterplane/shared";
import type { ReaderPick } from "@waterplane/sdk";
import type { HereTurn, Status, WriterWords } from "../shared/wire.mts";
import { count, hereCall } from "./words.ts";

type Turn = Pick<TranscriptTurn, "id" | "blocks" | "prompt"> & Partial<Pick<TranscriptTurn, "sentAt" | "endedAt" | "marker" | "queued" | "local">>;
export type Pick0 = Pick<ReaderPick, "block" | "l0" | "l1"> & { readonly turn: Turn };

/** Fewer words after the last tool call are a sign-off ("Done, pushed."): the answer then stands earlier in the turn. */
const SIGN_OFF_WORDS = 25;
const textOf = (b: Turn["blocks"][number] | undefined): string => (b?.kind === "text" ? b.text : "");
const wordsIn = (s: string): number => (s.match(/\S+/g) ?? []).length;
const joined = (parts: readonly string[]): string => parts.map((p) => p.trim()).filter(Boolean).join("\n\n");

/** What a turn answered: its text after the last tool call, or all of its text when that is only a sign-off. */
export function answerOf(turn: Turn): string {
  const end = joined(turn.blocks.slice(turn.blocks.findLastIndex((b) => b.kind === "tool") + 1).map(textOf));
  return wordsIn(end) >= SIGN_OFF_WORDS ? end : joined(turn.blocks.map(textOf));
}
const linesOf = (p: Pick0, to?: number): string => textOf(p.turn.blocks[p.block]).split("\n").slice(p.l0 - 1, to).join("\n");
const row = (t: Turn, answer: string, now: number): HereTurn => ({ at: t.endedAt ?? t.sentAt ?? now, ask: t.prompt, answer });

/** The rest of the conversation from the picked place on. `working`: its newest turn is not finished, so that one counts only when it was picked itself. */
export function restFrom(pick: Pick0, turns: readonly Turn[], working: boolean, now: number): HereTurn[] {
  const at = turns.findIndex((t) => t.id === pick.turn.id);
  const later = at < 0 ? [] : turns.slice(at + 1, working ? -1 : undefined).filter((t) => !t.marker && !t.queued && !t.local);
  const first = joined([linesOf(pick), ...pick.turn.blocks.slice(pick.block + 1).map(textOf)]);
  return [row(pick.turn, first, now), ...later.map((t) => row(t, answerOf(t), now))].filter((t) => t.answer);
}

/** Exactly the picked passages, each under its own turn. */
export function onlyThese(picks: readonly Pick0[], now: number): HereTurn[] {
  const by = new Map<string, Pick0[]>();
  for (const p of picks) by.set(p.turn.id, [...(by.get(p.turn.id) ?? []), p]);
  return [...by.values()].map((ps) => row(ps[0]!.turn, joined(ps.map((p) => linesOf(p, p.l1))), now)).filter((t) => t.answer);
}

/** The question before the paid call. */
export function hereAsk(turns: readonly HereTurn[], picked: boolean, s: Pick<Status, "last" | "voiceWhy">, w: WriterWords): { title: string; lines: string[] } {
  const more = turns.length - 1;
  const what = picked ? "the parts you picked" : more ? `the rest of this answer and the ${more === 1 ? "one" : count(more, "answer")} after it` : "the rest of this answer";
  return {
    title: picked ? "Make a podcast of these?" : "Make a podcast from here?",
    lines: [
      s.voiceWhy ? `A short episode about ${what}. It will be there to read, not to hear: ${s.voiceWhy}` : `${s.last.voices === "two" ? "Two voices talk" : "One voice talks"} you through ${what}. It takes a minute or two and then plays by itself.`,
      hereCall(w),
    ],
  };
}

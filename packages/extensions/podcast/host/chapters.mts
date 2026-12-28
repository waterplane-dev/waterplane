/** Finding a chapter by its name and putting one in between. Numbers move whenever something is asked, so nothing that waited keeps one. */
import { keyOf, type Chapter } from "../shared/wire.mjs";
import type { SoundFile, Stored } from "./store.mjs";

/** `soundWhy` while a job speaks the episode. */
export const SPEAKING = "It is being spoken right now.";

export const numberOf = (s: Stored, key: string): number => s.episode.list.findIndex((c) => keyOf(c) === key);
const replaced = <T,>(list: readonly T[], i: number, x: T): T[] => list.map((old, n) => (n === i ? x : old));

/** `added` behind the chapter `at` and what was asked about it before; the chapters after it move by one, and what points at them too. */
export function placed(s: Stored, at: number, added: Omit<Chapter, "deeper">, asked: Omit<NonNullable<Chapter["deeper"]>, "of">): { readonly stored: Stored; readonly key: string } {
  const { list } = s.episode, chapter: Chapter = { ...added, deeper: { of: at, ...asked } };
  let to = at + 1;
  while ((list[to]?.deeper?.of ?? -1) >= at) to++;
  const moved = list.map((c): Chapter => (c.deeper && c.deeper.of >= to ? { ...c, deeper: { ...c.deeper, of: c.deeper.of + 1 } } : c));
  return { stored: { ...s, sounds: s.sounds.toSpliced(to, 0, null), episode: { ...s.episode, list: moved.toSpliced(to, 0, chapter) } }, key: keyOf(chapter) };
}

/** The chapter `i` with its sound: how long it is, and when each line begins. */
export function sounded(s: Stored, i: number, file: SoundFile, sound: { readonly ms: number; readonly starts: readonly number[] }): Stored {
  const c = s.episode.list[i]!, lines = c.lines.map((l, k) => ({ ...l, ms: sound.starts[k] ?? 0 }));
  return { ...s, sounds: replaced(s.sounds, i, file), episode: { ...s.episode, list: replaced(s.episode.list, i, { ...c, lines, ms: sound.ms }) } };
}

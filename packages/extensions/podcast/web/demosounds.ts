/**
 * What the demo's two voices have been recorded saying: which sounds there have to be, and what each is called. A sound is one file with a
 * whole chapter in it, or one line of the answer to a question, as the desktop would have made it. Shared by the fixture that plays them,
 * the script that makes them (`../scripts/demo-voice.mjs`) and the test that holds the two together.
 */
import { announced, leadMs } from "../shared/next.mts";
import type { Chapter, Line } from "../shared/wire.mts";
import { ANSWER, DEEPER, WEEK, type DemoChapter } from "./demowords.ts";

export interface DemoSound { readonly lines: readonly Line[]; /** The quiet it begins with. */ readonly lead: number }

export const chapterOf = (c: DemoChapter): Chapter => ({ project: c.project, aspect: c.aspect, title: c.title, lines: c.lines.map(([who, text]): Line => ({ who, text })), ms: null });
export const BACK: DemoChapter["lines"][number] = ["B", "Back to the episode."];
export const talkLines = (): Line[] => [...ANSWER.lines, BACK].map(([who, text]) => ({ who, text }));

/** Its name: another word, another voice or another quiet is another sound (FNV-1a over all of it). */
export function soundName({ lines, lead }: DemoSound): string {
  const s = `${lead}|${lines.map((l) => `${l.who}:${l.text}`).join("|")}`;
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(16).padStart(8, "0");
}

/** Every sound the demo can come to: the week, "go deeper", and the answer both line by line and as the chapter it stays as. */
export function demoSounds(): DemoSound[] {
  const week = announced(WEEK.map(chapterOf), "two");
  const added = [week[0]!, chapterOf({ ...DEEPER, project: week[0]!.project }), chapterOf({ ...ANSWER, project: week[0]!.project })];
  return [
    ...week.map((c, i) => ({ lines: c.lines, lead: leadMs(week, i) })),
    ...added.slice(1).map((c, i) => ({ lines: c.lines, lead: leadMs(added, i + 1) })),
    ...talkLines().map((l) => ({ lines: [l], lead: 0 })),
  ];
}

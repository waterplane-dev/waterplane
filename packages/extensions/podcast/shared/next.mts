/**
 * What stands between two chapters, so that a listener who sees nothing knows where one ends: a breath, and where another project
 * begins a longer quiet and a line that says which. Pure. Both are in the chapter's own sound: the phone and a file both have them.
 */
import type { Chapter, Line, Voices } from "./wire.mts";

const CHAPTER_GAP_MS = 900, PROJECT_GAP_MS = 1500;
/** After the line that says what comes next. */
export const NEXT_GAP_MS = 700;
/** The quiet chapter `i` begins with. */
export const leadMs = (list: readonly { readonly lines: readonly Line[] }[], i: number): number => (i === 0 ? 0 : list[i]?.lines[0]?.next ? PROJECT_GAP_MS : CHAPTER_GAP_MS);

/** A sentence, whatever it ended with. */
export const ended = (s: string): string => (/[.!?…]["'”’)]{0,2}$/.test(s) ? s : `${s}.`);
/** "garden-monorepo" as it is said: "Garden Monorepo". */
export const projectWord = (name: string): string => name.replace(/[-_./\s]+/g, " ").trim().replace(/(^| )(\p{Ll})/gu, (_, gap: string, c: string) => gap + c.toUpperCase());

/** Where the project changes, a line says what comes next. With two voices it is the one who asks: another voice is heard at once. */
export function announced<C extends Pick<Chapter, "project" | "title" | "lines">>(list: readonly C[], voices: Voices): C[] {
  return list.map((c, i) => (i === 0 || c.project === list[i - 1]!.project ? c
    : { ...c, lines: [{ who: voices === "two" ? "B" : "A", text: `Next: ${projectWord(c.project) || c.project}. ${ended(c.title)}`, next: true }, ...c.lines] }));
}

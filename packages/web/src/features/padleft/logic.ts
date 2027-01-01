/** The words of what could not leave the pad, and when two readings of it are the same. */
import type { PadNote } from "@waterplane/shared";
import type { PadLeft } from "./store";

export function sameLeft(a: PadLeft, b: PadLeft): boolean {
  return a.unread === b.unread && a.notes.length === b.notes.length && a.notes.every((n, i) => n.key === b.notes[i]!.key && n.why === b.notes[i]!.why);
}

/** A reason as a sentence of its own: some come as one, some as half of one. */
const sentence = (why: string): string => `${why.charAt(0).toUpperCase()}${why.slice(1).replace(/\.$/, "")}.`;

/** The standing line: how many, each note counted once, and under it the reason when they share one. */
export function leftWords(left: PadLeft): { title: string; sub: string } {
  const n = left.notes.length, whys = new Set(left.notes.map((x) => sentence(x.why)));
  const text = "Text on the pad could not be read as notes";
  if (!n) return { title: text, sub: "" };
  return {
    title: `${n === 1 ? "1 note" : `${n} notes`} from the pad could not be moved`,
    sub: [whys.size === 1 ? [...whys][0] : "Each says why.", left.unread === null ? "" : `${text}.`].filter(Boolean).join(" "),
  };
}

/** The whole note as one text, for the clipboard: the steps with an empty line between them. */
export const noteText = (n: PadNote): string => [n.text, ...(n.steps ?? [])].join("\n\n");

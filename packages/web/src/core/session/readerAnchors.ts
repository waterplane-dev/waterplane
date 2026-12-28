/**
 * From a place in the reader back to the words it was drawn from: a turn, one of its text blocks, and the SOURCE lines
 * inside that block's markdown.
 *
 * Two halves. `textAnchor` marks the box one text block of an answer is drawn in (`TvBlocks.tsx`) with its turn and its
 * index in `turn.blocks`; `Markdown` marks every block inside with its lines (`data-l0`/`data-l1`, `lineTag`). The turn
 * itself is held beside the box rather than looked up by id, so a pick names exactly the document that was on screen.
 *
 * Answers only. Thinking, prompts, tool results and a compaction's summary are drawn by the same `Markdown` and carry no
 * anchor, so nothing in them resolves.
 */
import type { TranscriptTurn } from "@waterplane/shared";
import type { ReaderMark, ReaderPick } from "../../sdk/types.ts";

const boxes = new WeakMap<Element, { turn: TranscriptTurn; block: number }>();
const noTag = () => ({});

/** What an answer's text block gives `Markdown`: the lines of every block and of every list item, and no other change. */
export const ANCHOR_LINES = { lineTag: noTag, subLines: true } as const;

/** The attributes of the box text block `block` of `turn` is drawn in. */
export function textAnchor(turn: TranscriptTurn, block: number) {
  return {
    "data-turn": turn.id,
    "data-block": block,
    ref: (el: HTMLElement | null) => { if (el) boxes.set(el, { turn, block }); },
  };
}

/** A block's words as they are drawn. An ordered list's numbers are the browser's, not the text's, so they are put back on. */
export function blockText(el: HTMLElement): string {
  const t = el.innerText.trim();
  const ol = el.tagName === "LI" ? el.parentElement : null;
  if (ol?.tagName !== "OL") return t;
  const start = Number((ol as HTMLOListElement).start) || 1;
  return `${start + [...ol.children].indexOf(el)}. ${t}`;
}

/** The answer's block `from` stands in, or null outside an answer's text. The innermost tagged one: a sub-item is itself,
 *  a paragraph inside a quote is the quote, because those are the lines that are known. */
export function pickAt(from: Element | null): ReaderPick | null {
  const el = from?.closest<HTMLElement>("[data-l0]");
  const box = el?.closest("[data-turn]");
  const at = box ? boxes.get(box) : undefined;
  if (!el || !at) return null;
  return { turn: at.turn, block: at.block, l0: Number(el.dataset.l0), l1: Number(el.dataset.l1), text: blockText(el) };
}

/** What an extension is handed for the ticked blocks: document order whatever order they were ticked in, those outside an
 *  answer (null) left out, and one entry for two ticks on the same lines (two paragraphs of one quote). */
export function pickList(picks: readonly (ReaderPick | null)[]): ReaderPick[] {
  const out = new Map<string, ReaderPick>();
  for (const p of picks) if (p) out.set(`${p.turn.id}\u0000${p.block}:${p.l0}-${p.l1}`, p);
  return [...out.values()].sort((a, b) => a.turn.n - b.turn.n || a.block - b.block || a.l0 - b.l0 || b.l1 - a.l1);
}

/** The boxes of the reader under `body` that draw the mark's text block: one, or none while that turn is not on the page. */
export function markedIn(body: HTMLElement, m: ReaderMark): HTMLElement[] {
  const box = body.querySelector(`[data-turn="${CSS.escape(m.turnId)}"][data-block="${m.block}"]`);
  if (!box) return [];
  const els = [...box.querySelectorAll<HTMLElement>("[data-l0]")];
  return linesMatch(els.map((e) => ({ l0: Number(e.dataset.l0), l1: Number(e.dataset.l1) })), m).flatMap((i) => els[i] ?? []);
}

/**
 * Which of the tagged blocks (document order, a list item before the sub-items inside it) lines `l0`..`l1` mean:
 * those drawn from exactly these lines; else every one that lies inside them, without what is nested in one already
 * taken; else the innermost one they lie inside (a list item's own line, while its sublist makes it longer).
 */
export function linesMatch(tags: readonly Lines[], at: Lines): number[] {
  const all = tags.map((t, i) => ({ t, i }));
  const inside = (a: Lines, b: Lines) => a.l0 >= b.l0 && a.l1 <= b.l1;
  const same = all.filter(({ t }) => t.l0 === at.l0 && t.l1 === at.l1);
  if (same[0]) return [same[0].i];
  const within = all.filter(({ t }) => inside(t, at));
  if (within.length) return within.filter(({ t, i }) => !within.some((o) => o.i < i && inside(t, o.t))).map(({ i }) => i);
  const holds = all.filter(({ t }) => inside(at, t));
  const last = holds[holds.length - 1];
  return last ? [last.i] : [];
}
interface Lines { readonly l0: number; readonly l1: number }

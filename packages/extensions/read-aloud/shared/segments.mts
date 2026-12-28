/**
 * An answer's markdown as the pieces it is read in: one segment is one clip, one highlight, one step of "next".
 *
 * A segment is a sentence. Over `SAY_MAX_CHARS` it is cut where a reader would breathe; a tiny one joins its
 * neighbour in the same block, or "No." would be a clip of its own. What cannot be heard is named instead
 * ("There is a code block on the screen."), so a listener knows something is there to look at.
 */
import { SAY_MAX_CHARS, type Segment, type SourceAt } from "./wire.mts";
import { lineOf, piecesOf, sentenceEnds, unitsOf, type Line, type Piece, type Unit } from "./markdown.mts";
import { speakable } from "./speakable.mts";

/** Below this many characters a sentence is said together with its neighbour. */
const TINY = 30;
const TABLE_MAX_COLS = 3, TABLE_MAX_ROWS = 8;
const GAP: Readonly<Record<Unit["kind"], number>> = { heading: 500, text: 400, item: 250, table: 250, code: 400 };

interface Said { show: string; say: string }
const audible = (say: string): boolean => /\p{L}/u.test(say);

/** Past the words themselves there is no better place left: by words, or by characters when it is one word. */
function chop(it: Said): Said[] {
  const out: string[] = [];
  for (const word of it.say.split(" ").flatMap((w) => w.match(new RegExp(`.{1,${SAY_MAX_CHARS}}`, "gsu")) ?? [])) {
    const last = out[out.length - 1];
    if (last !== undefined && last.length + 1 + word.length <= SAY_MAX_CHARS) out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out.filter(audible).map((say) => ({ show: it.show, say }));
}

/** One stretch of a line, cut in two at its best breathing place until every part fits one clip. */
function fit(line: Line, a: number, b: number): Said[] {
  const { show, raw } = line.cut(a, b);
  const say = speakable(raw);
  if (!audible(say)) return [];
  if (say.length <= SAY_MAX_CHARS) return [{ show, say }];
  const middle = (a + b) / 2, edge = (b - a) / 5;
  let best: { at: number; cost: number } | null = null;
  for (const m of line.show.slice(a, b).matchAll(/([;:,—–)]?)\s+/gu)) {
    const at = a + m.index + (m[1] ?? "").length;
    if (at <= a || at >= b || line.solid(at) || !line.show.slice(a, at).trim() || !line.show.slice(at, b).trim()) continue;
    // A semicolon beats a comma beats a bare space; a place near the ends beats nothing but having none.
    const rank = /[;:—–]/.test(m[1] ?? "") ? 0 : /[,)]/.test(m[1] ?? "") ? 1 : 2;
    const cost = rank * (b - a) + Math.abs(at - middle) + (at - a < edge || b - at < edge ? 3 * (b - a) : 0);
    if (!best || cost < best.cost) best = { at, cost };
  }
  return best ? [...fit(line, a, best.at), ...fit(line, best.at, b)] : chop({ show, say });
}

/** A block's pieces → what is said, sentence by sentence; `pack` = how short a sentence joins its neighbour. */
function said(pieces: readonly Piece[], pack = TINY): Said[] {
  const line = lineOf(pieces), out: Said[] = [];
  let from = 0;
  for (const end of sentenceEnds(line)) {
    const parts = fit(line, from, end);
    from = end;
    const lastPart = parts[parts.length - 1];
    // Without a full stop a voice stays in the air.
    const open = lastPart?.say.replace(/[;,]$/, "") ?? "";
    if (lastPart && !/[.!?:]$/.test(open) && open.length < SAY_MAX_CHARS) lastPart.say = `${open}.`;
    for (const p of parts) {
      const before = out[out.length - 1];
      if (before && (before.say.length < pack || p.say.length < pack) && before.say.length + 1 + p.say.length <= SAY_MAX_CHARS) {
        before.show += ` ${p.show}`;
        before.say += ` ${p.say}`;
      } else out.push({ ...p });
    }
  }
  return out;
}

const same = (text: string): Said => ({ show: text, say: speakable(text) });

/** A small table is said row by row: the row's name, then each column's name and what stands there. */
function table(u: Extract<Unit, { kind: "table" }>): Said[] {
  const n = u.rows.length;
  if (u.header.length > TABLE_MAX_COLS || n > TABLE_MAX_ROWS || !n) return [same(`There is a table with ${n || "no"} ${n === 1 ? "row" : "rows"} on the screen.`)];
  return u.rows.flatMap((row, r) => {
    const pieces: Piece[] = [];
    row.forEach((cell, c) => {
      const words = piecesOf(cell);
      if (!words.some((p) => /[^\s–—-]/u.test(p.show))) return;
      const head = piecesOf(u.header[c] ?? "").map((p) => p.show).join("").trim().replace(/:$/, "");
      // The first column names the row; its own name is said once, then the rows speak for themselves.
      if (head && (c > 0 || r === 0)) pieces.push({ show: `${head}: ` });
      pieces.push(...words);
      if (!/[.!?]\s*$/.test(words[words.length - 1]?.show ?? "")) pieces.push({ show: "." });
      pieces.push({ show: " " });
    });
    return said(pieces, SAY_MAX_CHARS);
  });
}

function item(u: Extract<Unit, { kind: "item" }>): Said[] {
  const box = /^\[([ xX])\]\s+/.exec(u.md);
  const lead: Piece[] = [];
  if (u.label !== undefined) lead.push({ show: `${u.label}. `, say: `${speakable(String(u.label)).replace(/^./, (c) => c.toUpperCase())}: ` });
  if (box) lead.push({ show: box[0], say: box[1] === " " ? "Still to do: " : "Done: " });
  return said([...lead, ...piecesOf(u.md.slice(box?.[0].length ?? 0))]);
}

function unitWords(u: Unit): Said[] {
  switch (u.kind) {
    case "code": return [same(/^(mermaid|dot|plantuml)$/i.test(u.lang) ? "There is a diagram on the screen." : "There is a code block on the screen.")];
    case "table": return table(u);
    case "item": return item(u);
    default: return said(piecesOf(u.md));
  }
}

function segmentsOf(units: readonly Unit[], at: (u: Unit) => SourceAt | null): Segment[] {
  return units.flatMap((u) => {
    const words = unitWords(u), where = at(u);
    return words.map((w, i): Segment => ({
      say: w.say, show: w.show, ...(where ? { at: where } : {}), ...(i === words.length - 1 ? { gapMs: GAP[u.kind] } : {}),
    }));
  });
}

/**
 * An answer's markdown → its segments, in order.
 *
 * `block`: the reader block the markdown is, carried in `at` with the block's source lines; without it no `at`.
 * `from`: start at the block that holds this source line, or the next one after it. `only`: just the blocks
 * these line ranges touch.
 */
export function toSegments(markdown: string, opts: { block?: number; from?: { l0: number }; only?: readonly { l0: number; l1: number }[] } = {}): Segment[] {
  const { block, from, only } = opts;
  // A top item is where its own words are: a pick of one of its sub-items must not read the item around it.
  const units = unitsOf(markdown).filter((u) => (!from || (u.own ?? u.l1) >= from.l0) && (!only || only.some((r) => u.l0 <= r.l1 && (u.own ?? u.l1) >= r.l0)));
  return segmentsOf(units, (u) => (block === undefined ? null : { block, l0: u.l0, l1: u.l1 }));
}

/** A model's plain sentences → segments. They stand nowhere in the reader, so there is no `at`. */
export const plainSegments = (text: string): Segment[] => segmentsOf(unitsOf(text), () => null);

/** How many words a reading speaks: what `GIST_MIN_WORDS` is compared with. */
export const spokenWords = (segments: readonly Segment[]): number =>
  segments.reduce((n, s) => n + s.say.split(/\s+/).filter((w) => /\p{L}/u.test(w)).length, 0);

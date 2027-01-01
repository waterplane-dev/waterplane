/**
 * How a reader table's columns behave when the table is wider than the screen
 * — pure, so the rule is node-tested (`tableFit.test.mjs`).
 *
 * Every cell used to be `nowrap`, so a table with one sentence-long column
 * scrolled sideways for screens. Wrapping EVERYTHING is wrong the other way: a
 * price, a round number or `2 (vault)` broken over two lines reads worse than
 * a scroll. So each column is judged by its BODY cells (a long header over a
 * column of short numbers wraps itself, never the numbers):
 *
 *  - `keep` — every cell is short: it stays on one line.
 *  - `wrap` — prose: it wraps, but never narrower than `minCh` (its longest
 *    word, clamped), so a squeezed column does not turn into a word per line.
 *
 * The browser's auto table layout only breaks a line when the table would not
 * fit otherwise, so a table that fits is drawn exactly as before.
 */

export type ColFit = { kind: "keep" } | { kind: "wrap"; minCh: number };

/** A body cell this long (visible characters) or shorter never forces a column to wrap. */
export const KEEP_MAX_CH = 16;
/** A wrapping column's floor, in `ch`: its longest word, clamped to this range. */
export const WRAP_MIN_CH = 10;
export const WRAP_MAX_CH = 22;

/** The cell as it will READ — markdown markers out, link targets dropped. */
export function visibleText(cell: string): string {
  // `](target)` is dropped by hand: a regex for it backtracks quadratically.
  let out = "";
  for (let i = 0; i < cell.length; i++) {
    const ch = cell[i];
    if (ch === undefined) continue;
    if (ch === "]" && cell[i + 1] === "(") {
      const close = cell.indexOf(")", i + 2);
      if (close !== -1) { i = close; continue; }
    }
    if ("`*_~[!".includes(ch) && !(ch === "!" && cell[i + 1] !== "[")) continue;
    out += ch;
  }
  return out.trim();
}

/** One piece of a cell: words (a "\n" is a line break), or a list whose items are such words. */
export type CellPart = { kind: "text"; text: string } | { kind: "list"; ordered: boolean; items: string[] };

/**
 * A markdown table row is one line, so an agent that wants a list or a second
 * line in a cell can only write HTML: `<ul><li>…</li></ul>`, `<br>`. Those tags
 * (and no others) are read here; the words between them stay markdown. A tag in
 * a code span is code, and list tags count only as a real list (`<ul>`/`<ol>`
 * AND `<li>`), so a sentence naming one tag keeps it. A nested list's items
 * join the list around it. Unclosed tags are fine: a row arrives streamed.
 */
export function cellParts(cell: string): CellPart[] {
  if (!cell.includes("<")) return [{ kind: "text", text: cell }];
  const marks = [...cell.matchAll(/`[^`]*`|<(\/?)(ul|ol|li|br)(?:\s[^<>]*)?\/?>/gi)]
    .filter((m) => m[2] !== undefined)
    .map((m) => ({ at: m.index, end: m.index + m[0].length, close: m[1] === "/", name: (m[2] ?? "").toLowerCase() }));
  const isList = marks.some((m) => m.name === "li") && marks.some((m) => !m.close && (m.name === "ul" || m.name === "ol"));
  const out: CellPart[] = [];
  let depth = 0, last = 0, newItem = false;
  const add = (text: string) => {
    const part = out[out.length - 1];
    if (depth && part?.kind === "list") {
      if (newItem || !part.items.length) { if (!text.trim()) return; part.items.push(text); newItem = false; }
      else part.items[part.items.length - 1] += text;
    } else if (part?.kind === "text") part.text += text;
    else out.push({ kind: "text", text });
  };
  for (const m of marks) {
    if (m.name !== "br" && !isList) continue;
    add(cell.slice(last, m.at));
    last = m.end;
    if (m.name === "br") add("\n");
    else if (m.name === "li") newItem = true;
    else if (m.close) { depth = Math.max(0, depth - 1); newItem = true; }
    else if (depth++ === 0) { out.push({ kind: "list", ordered: m.name === "ol", items: [] }); newItem = true; }
  }
  add(cell.slice(last));
  const tidy = (s: string) => s.split("\n").map((l) => l.trim()).join("\n").trim();
  return out
    .map((p): CellPart => p.kind === "text" ? { ...p, text: tidy(p.text) } : { ...p, items: p.items.map(tidy) })
    .filter((p) => p.kind === "text" ? p.text : p.items.length);
}

/** The lines a cell is drawn as when nothing wraps. */
const cellLines = (cell: string): string[] =>
  cellParts(cell).flatMap((p) => (p.kind === "text" ? [p.text] : p.items).flatMap((s) => s.split("\n")));

export function columnFits(body: readonly (readonly string[])[], cols: number): ColFit[] {
  const out: ColFit[] = [];
  for (let c = 0; c < cols; c++) {
    let longest = 0, word = 0;
    for (const row of body) {
      for (const line of cellLines(row[c] ?? "")) {
        const t = visibleText(line);
        longest = Math.max(longest, t.length);
        for (const w of t.split(/\s+/)) word = Math.max(word, w.length);
      }
    }
    out.push(longest <= KEEP_MAX_CH
      ? { kind: "keep" }
      : { kind: "wrap", minCh: Math.min(WRAP_MAX_CH, Math.max(WRAP_MIN_CH, word)) });
  }
  return out;
}

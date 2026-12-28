/**
 * An answer's markdown, cut the way the reader cuts it: blocks with their source lines, each block's words
 * without the marks. Used by the readings (`segments.mts`), the closing question (`answer.mts`) and the
 * clean-up of a model's text (`reword.mts`).
 *
 * `unitsOf` mirrors `packages/web/src/Markdown.tsx` (the fences split on ```, the list rule with its one level
 * of nesting, a run of `>` lines as one quote, a table by its delimiter row): a unit carries the lines of the
 * block the reader TAGS (`data-l0`/`data-l1`), so a mark or a pick there and a segment here mean the same
 * block. A top item's lines cover its whole sublist, a nested one has its own. Change the two together.
 */

import { HTML_TAG } from "./speakable.mts";

interface Lines { readonly l0: number; readonly l1: number }
/** `text`: paragraph. `item`: one list item, `label` its number in an ordered list. `quoted`: inside a quote. `own`: the
 *  last line of a top item's own words, where its sublist makes `l1` later. */
export type Unit = Lines & { readonly quoted?: boolean; readonly own?: number } & (
  | { readonly kind: "text" | "heading"; readonly md: string }
  | { readonly kind: "item"; readonly md: string; readonly label?: number; readonly nested?: boolean }
  | { readonly kind: "code"; readonly lang: string }
  | { readonly kind: "table"; readonly header: readonly string[]; readonly rows: readonly (readonly string[])[] });

/** `fileRefs.ts` `stripHtmlComments`, which an extension may not import: comments go, their line breaks stay, an unclosed one stays whole. */
const withoutComments = (text: string): string =>
  text.includes("<!--") ? text.replace(/(`{1,2})[\s\S]*?\1|<!--[\s\S]*?(-->|$)/g, (m, tick, close) => (tick || !close ? m : m.replace(/[^\n]/g, ""))) : text;

function rowCells(line: string): string[] {
  const s = line.trim();
  const cells = s.replace(/\\\|/g, "\u0001").split("|").map((c) => c.replace(/\u0001/g, "|").trim());
  if (!cells[0] && s.startsWith("|")) cells.shift();
  if (cells.length && !cells[cells.length - 1] && s.endsWith("|")) cells.pop();
  return cells;
}
const isDelimiter = (line: string): boolean => {
  if (!line.includes("|") || !line.includes("-")) return false;
  const cells = rowCells(line);
  return cells.length > 0 && cells.every((c) => /^:?-+:?$/.test(c));
};

type Item = { md: string; label?: number; nested?: boolean };
interface List { ordered: boolean; start: number; indent: number; items: { at: number; to: number; main: Item; subs: { at: number; to: number; item: Item }[]; sub: { ordered: boolean; start: number; n: number } | null }[] }

/** Quotes and markdown fences inside one another: deeper than this they are read as plain lines. */
const MAX_DEPTH = 6;

function prose(lines: readonly string[], start: number, depth: number, push: (u: Unit) => void): void {
  let para: string[] = [], paraAt = 0;
  let list: List | null = null;
  const flushPara = () => {
    if (para.length) push({ kind: "text", md: para.join("\n"), l0: start + paraAt + 1, l1: start + paraAt + para.length });
    para = [];
  };
  const flushList = () => {
    for (const it of list?.items ?? []) {
      const first = it.subs[0];
      push({ kind: "item", ...it.main, l0: start + it.at + 1, l1: start + it.to + 1, ...(first ? { own: start + first.at } : {}) });
      for (const s of it.subs) push({ kind: "item", ...s.item, l0: start + s.at + 1, l1: start + s.to + 1 });
    }
    list = null;
  };
  const flush = () => { flushPara(); flushList(); };
  for (let li = 0; li < lines.length; li++) {
    const line = (lines[li] ?? "").trimEnd();
    if (line.includes("|") && isDelimiter(lines[li + 1] ?? "")) {
      flush();
      const rows: string[][] = [];
      let j = li + 2;
      for (; j < lines.length && (lines[j] ?? "").includes("|"); j++) rows.push(rowCells(lines[j] ?? ""));
      push({ kind: "table", header: rowCells(line), rows, l0: start + li + 1, l1: start + j });
      li = j - 1;
      continue;
    }
    const head = /^#{1,6}\s+(\S.*)$/.exec(line);
    const mark = /^(\s*)(?:[-*+]|(\d+)[.)])\s+(\S.*)$/.exec(line);
    if (head) {
      flush();
      push({ kind: "heading", md: (head[1] ?? "").replace(/\s#{1,6}$/, ""), l0: start + li + 1, l1: start + li + 1 });
    } else if (mark) {
      flushPara();
      const ordered = mark[2] !== undefined, n0 = ordered ? Number(mark[2]) : 1, md = mark[3] ?? "", indent = (mark[1] ?? "").length;
      const top = list?.items[list.items.length - 1];
      if (list && top && indent > list.indent) {
        if (top.sub?.ordered === ordered) top.sub.n++;
        else top.sub = { ordered, start: n0, n: 0 };
        top.subs.push({ at: li, to: li, item: { md, nested: true, ...(ordered ? { label: top.sub.start + top.sub.n } : {}) } });
        top.to = li;
        continue;
      }
      if (list && list.ordered !== ordered) flushList();
      const L: List = list ??= { ordered, start: n0, indent, items: [] };
      L.items.push({ at: li, to: li, main: { md, ...(ordered ? { label: L.start + L.items.length } : {}) }, subs: [], sub: null });
    } else if (line.startsWith(">") && depth < MAX_DEPTH) {
      flush();
      const body: string[] = [];
      let j = li;
      for (let m; j < lines.length && (m = /^>\s?(.*)$/.exec((lines[j] ?? "").trimEnd())); j++) body.push(m[1] ?? "");
      const at = { l0: start + li + 1, l1: start + j };
      for (const { own: _, ...u } of unitsOf(body.join("\n"), depth + 1)) push({ ...u, ...at, quoted: true });
      li = j - 1;
    } else if (!line.trim()) flush();
    else if (list && /^\s/.test(line)) {
      const top = list.items[list.items.length - 1];
      const sub = top?.subs[top.subs.length - 1];
      if (top) { (sub?.item ?? top.main).md += `\n${line.trim()}`; top.to = li; }
      if (sub) sub.to = li;
    } else {
      flushList();
      if (!para.length) paraAt = li;
      para.push(line);
    }
  }
  flush();
}

/** The blocks in order. Lines are 1-based and inclusive over `src`, as the reader counts them. */
export function unitsOf(src: string, depth = 0): Unit[] {
  const out: Unit[] = [];
  let base = 0;
  src.split(/```/).forEach((part, pi) => {
    const start = base;
    base += part.split("\n").length - 1;
    if (pi % 2 === 0) { prose(withoutComments(part).split("\n"), start, depth, (u) => out.push(u)); return; }
    const nl = part.indexOf("\n");
    const lang = nl === -1 ? "" : part.slice(0, nl).trim(), code = nl === -1 ? part : part.slice(nl + 1);
    const at = { l0: start + 1, l1: base + 1 };
    // The reader draws a markdown fence as a document, so it is read as one.
    if (/^(md|markdown|mdx)$/i.test(lang)) for (const { own: _, ...u } of unitsOf(code.replace(/\n$/, ""), depth + 1)) out.push({ ...u, ...at });
    else if (code.trim()) out.push({ kind: "code", lang, ...at });
  });
  return out;
}

/** A stretch of a block. `say` is set when it is said in other words than it is written, or must not be cut. */
export interface Piece { readonly show: string; readonly say?: string; readonly code?: boolean }

const FILE_EXT = "tsx?|mts|cts|mjs|cjs|jsx?|jsonl?|mdx?|txt|ya?ml|toml|s?css|html?|xml|svg|png|jpe?g|gif|webp|mp4|mov|webm|wav|mp3|m4a|pdf|csv|tsv|sql|sh|zsh|bash|py|rb|go|rs|java|kts?|swift|cpp|hpp|php|lua|ipynb|log|lock|conf|cfg|ini|plist|gradle|apk|aab|ipa|dmg|zip|tar|t?gz|onnx|safetensors|wasm";
const EXT = new RegExp(String.raw`\.(?:${FILE_EXT})$`, "i");
const LIBRARY = /^(?:node|next|vue|nuxt|react|three|d3|chart|express|ember|day|moment|alpine|p5)\.js$/i;

/** "SessionTabsBar", "num_ctx", "arch/top5" → words. A long shouted word is lowered, or a voice spells it. */
function nameWords(name: string): string {
  return name.replace(/([\p{Ll}\d])(?=\p{Lu})/gu, "$1 ").replace(/(\p{Lu})(?=\p{Lu}\p{Ll})/gu, "$1 ").replace(/[-_:/\\*]+|\.(?!\d)|(?<!\d)\./g, " ").replace(/\s+/g, " ")
    .replace(/\p{Lu}{5,}/gu, (w) => (/[AEIOU]/.test(w) ? w.toLowerCase() : w))
    // A folder `etc`, spelled: as letters it would be taken for "and so on".
    .replace(/(?<!\p{L})etc(?!\p{L})/gu, "E T C").trim();
}

/** Files known by their whole name: "claude" alone would be the program. */
const WHOLE_NAME = /^(?:CLAUDE|AGENTS|SKILL|MEMORY|GEMINI)\.md$/;

/** A path or a file name is its last name, without the extension; ":12" stays a line. */
function pathWords(path: string): string {
  if (path.includes("*")) return globWords(path);
  const m = /^(.*?)(?::(\d+)(?:-(\d+))?(?::\d+)?)?$/.exec(path) ?? [];
  const last = (m[1] ?? path).split("/").filter((p) => p && !/^\*+$/.test(p)).pop() ?? "";
  if (WHOLE_NAME.test(last)) return `${last.slice(0, -3).toLowerCase()} dot M D${m[2] ? ` line ${m[2]}` : ""}`;
  const bare = last.replace(/(?:\.d)?\.[a-z0-9]+$/i, (ext) => (EXT.test(ext) && ext !== last ? "" : ext));
  const words = (/^\./.test(bare) ? "dot " : "") + nameWords(/^README$/i.test(bare) ? "readme" : bare);
  return words.trim() + (m[2] ? ` ${m[3] ? `lines ${m[2]} to ${m[3]}` : `line ${m[2]}`}` : "");
}

const SYMBOLS: Readonly<Record<string, string>> = { "~": "tilde", "*": "star", "/": "slash", ".": "dot", "-": "dash", "_": "underscore", "|": "pipe", "&": "ampersand", "#": "hash sign", "$": "dollar sign", "@": "at sign", ";": "semicolon", ":": "colon", ",": "comma", "%": "percent sign", "!": "exclamation mark", "?": "question mark", "+": "plus", "=": "equals sign", "`": "backtick", "^": "caret", "\\": "backslash", "±": "plus or minus" };
const CODE_WORDS_MAX = 8;

/** A pattern is what a command would hit: all of it is said, its signs as words ("star dot log"). */
function globWords(glob: string): string {
  return glob.split(/([*/~?.])/).flatMap((part) => {
    if (part.length === 1 && SYMBOLS[part]) return [SYMBOLS[part]];
    // A dash or underscore at an end of a part is part of the pattern; inside a name it is a space.
    let a = 0, z = part.length;
    while (part[a] === "-" || part[a] === "_") a++;
    while (z > a && (part[z - 1] === "-" || part[z - 1] === "_")) z--;
    const signs = (t: string) => [...t].map((c) => SYMBOLS[c]);
    return [...signs(part.slice(0, a)), nameWords(part.slice(a, z)), ...signs(part.slice(z))];
  }).filter(Boolean).join(" ");
}

/** What a `code span` is called when it is heard. `speakable` still words the numbers in it. */
function codeWords(code: string): string {
  // "+/-" is one sign: taken apart at its slash it would lose the minus.
  const c = code.trim().replace(/^!\s+/, "").replace(/\+\/[-−]/g, "±");
  if (!/[\p{L}\p{N}]/u.test(c)) {
    const one = new Set(c).size === 1 ? SYMBOLS[c[0] ?? ""] : undefined;
    const target = /^[~./*]{1,6}$/.test(c) ? [...c].map((x) => SYMBOLS[x]).join(" ") : undefined;
    return ` ${one ?? target ?? "a symbol on the screen"} `;
  }
  // A hash, an id, a colour, a number, a version, an address, a comparison: `speakable` knows those as they stand.
  if (/^[0-9a-f]{7,64}$|^[0-9a-f-]{36}$|^#[0-9a-f]{3,8}$|^0x|^https?:/i.test(c) || /^[-+~$€£:<>=≤≥v]*\s?\d[\d.,:/%\sx×–-]*\p{L}{0,3}$/u.test(c)) return c;
  const tokens = c.split(/\s+/);
  if (tokens.length > CODE_WORDS_MAX || /[{}|;]|&&|\$\(|=>/.test(c)) return " a piece of code on the screen ";
  // `*` between two numbers or letters is "times", and a `-` in the middle a minus; elsewhere they are what a command acts on.
  const operand = (w = "") => /^\(?(?:-?\d[\d.,]*|\p{L})\)?$/u.test(w);
  const target = (t: string, i: number) => (t === "*" && !(operand(tokens[i - 1]) && operand(tokens[i + 1]))) || (t === "-" && i === tokens.length - 1);
  return tokens.map((t, i) => (target(t, i) ? SYMBOLS[t] : tokenWords(t))).filter(Boolean).join(" ");
}

/** A comparison glued to its sides (`x!=0`, `n>5`). A `<` or `>` of an arrow or a redirect is none. */
const COMPARISON = /!==?|===?|>=|<=|≠|≥|≤|(?<![-=<>&|])[<>](?![<>=&|/])/g;
/** The first one that stands outside a call's brackets. */
function comparisonIn(s: string): RegExpMatchArray | null {
  for (const m of s.matchAll(COMPARISON)) {
    const before = s.slice(0, m.index);
    if (before.split("(").length <= before.split(")").length) return m;
  }
  return null;
}
/** A branch or a remote's name, however many slashes it has: no path, so no part of it is left out. */
const GIT_REF = /^(?:origin|upstream|refs|remotes|feat|feature|fix|bugfix|hotfix|chore|release|dependabot|claude)\//;
/** A place on the disk by its start or its end, whatever its first folder is called. */
const ROOTED = /^(?:~|\.{1,2})?\/|\/$|\/[^/]*:\d+(?:-\d+)?$/;
/**
 * A git ref or an npm package: a name with slashes, said whole. Code and prose both ask this, so they cannot
 * disagree; any other path is said as its last name.
 */
function isRef(t: string): boolean {
  return (GIT_REF.test(t) || /^@[\w.-]+\/[\w.-]/.test(t)) && !ROOTED.test(t) && !EXT.test(t.replace(/:[\d-]+$/, ""));
}

function tokenWords(t: string): string {
  let bare = t.replace(/^["'(]{1,3}|["'),]{1,3}$/g, "");
  // `<name>`, `Array<string>`: brackets round a word compare nothing.
  for (let before = ""; before !== bare;) {
    before = bare;
    bare = bare.replace(/<\/?([\p{L}_][\p{L}\p{N}_ .,:|?[\]-]*)>/gu, " $1 ").trim();
  }
  // A "not" is never lost.
  if (bare === "!") return "not";
  if (bare === "!important") return "important";
  if (/^![\p{L}_$([.!~-]/u.test(bare)) return `not ${tokenWords(bare.slice(1))}`;
  if (/^(?:[!=<>]=?=?|[-+*&])$/.test(bare) || /^[-+]?[.,]?\d[\d.,]*$/.test(bare)) return bare;
  // "/", "~", ".", "..", "./*": what a command acts on.
  if (bare && [...bare].every((c) => c in SYMBOLS)) return [...bare].map((c) => SYMBOLS[c]).join(" ");
  if (/^-\p{L}{1,2}$/u.test(bare)) return bare;
  const flag = /^--?([\p{L}][\w-]*)(?:=(.*))?$/u.exec(bare);
  if (flag) return `${nameWords(flag[1] ?? "")}${flag[2] ? ` ${tokenWords(flag[2])}` : ""}`;
  if (/^\/[\w:-]+\/?$/.test(bare)) return `slash ${nameWords(bare.slice(1))}`;
  if (LIBRARY.test(bare)) return bare;
  if (/^localhost|^[\d.]+:\d+$|^https?:/.test(bare)) return bare;
  const cmp = comparisonIn(bare);
  if (cmp) return [tokenWords(bare.slice(0, cmp.index)), cmp[0], tokenWords(bare.slice((cmp.index ?? 0) + cmp[0].length))].filter(Boolean).join(" ");
  if (/^[\p{L}_$][\w$.]*\(.*$/u.test(bare)) return nameWords(bare.slice(0, bare.indexOf("(")).replace(/\$/g, ""));
  if (bare.includes("*") && !/\d\*{1,2}\d/.test(bare)) return globWords(bare);
  // "n/a", "I/O": two letters each side make no path.
  const slashed = bare.includes("/") && !isRef(bare) && bare.split("/").some((p) => p.length > 2);
  if (slashed || ROOTED.test(bare) || EXT.test(bare.replace(/:\d+(-\d+)?$/, "")) || /^\.\w/.test(bare)) return pathWords(bare);
  const set = /^([\p{L}_][\w.-]*)=(.+)$/u.exec(bare);
  return set ? `${nameWords(set[1] ?? "")} = ${tokenWords(set[2] ?? "")}` : nameWords(bare.replace(/[$<>[\]"'!]/g, ""));
}

/** The reader's inline forms (`INLINE_RE` in Markdown.tsx), plus the bare paths and file names of prose. */
const INLINE = new RegExp([
  "<(https?:\\/\\/[^\\s<>]+)>", "`([^`\\n]+)`", "\\*\\*([^*]+)\\*\\*",
  // "*.log", "test-*.mjs", "notes.*" in prose: a pattern, before its star is taken for italics.
  "(?<![^\\s(\\[\"'“‘])(\\*{1,2}\\.[A-Za-z0-9]+(?:\\.(?:[A-Za-z0-9]+|\\*))*|\\*{1,2}\\/[\\w@.*/-]*[\\w*]|[\\w@.-]*[\\w@-]\\*\\.[A-Za-z0-9]+|[\\w@-]+\\.\\*)(?![\\p{L}\\p{N}_*/])",
  "\\*([^*\\s](?:[^*]*[^*\\s])?)\\*", "~~([^~]+)~~",
  "(!?)\\[([^\\]]{1,500})\\]\\(([^)\\s]{1,2000})\\)", "(https?:\\/\\/[^\\s<>()\"']*[^\\s<>()\"'.,;:!?])",
  "(?<![\\p{L}\\p{N}_/.@$-])((?:~|\\.{1,2})?[\\w@.-]*(?:\\/[\\w@.*-]+)+\\/?(?::\\d+(?:-\\d+)?)?)",
  `(?<![\\p{L}\\p{N}_/.@-])((?:[\\w-]+\\.)+(?:${FILE_EXT})(?::\\d+(?:-\\d+)?)?)(?![\\p{L}\\p{N}_/-]|\\.[\\p{L}\\p{N}])`,
].join("|"), "gu");
const TAG = new RegExp(HTML_TAG, "gi");

/** Is "a/b" a path, or two words with a slash between them? */
function isPath(t: string): boolean {
  if (!/\p{L}/u.test(t)) return false;
  const parts = t.split("/").filter(Boolean);
  if (/\*\.\w|\*\/|\/\*{1,2}$/.test(t)) return true;
  return (/^(?:~|\.{1,2})?\//.test(t) && (parts.length > 1 || /^[~.]/.test(t))) || EXT.test(t.replace(/:[\d-]+$/, "")) || (parts.length > 2 && /[._-]/.test(t) && !isRef(t)) || t.startsWith(".");
}

const plain = (t: string): string => t.replace(TAG, (tag) => (/^<br/i.test(tag) ? ", " : "")).replace(/\*\*/g, "")
  .replace(/\\([\\`*_{}[\]()#+.!|~>-])/g, "$1").replace(/(?<![\p{L}\p{N}_])_{1,2}([^_\s](?:[^_]*[^_\s])?)_{1,2}(?![\p{L}\p{N}_])/gu, "$1").replace(/\s+/g, " ");

/** One block's inline markdown as pieces: joined `show`s are the text without its marks. */
export function piecesOf(md: string): Piece[] {
  const out: Piece[] = [];
  const text = (t: string) => { const show = plain(t); if (show) out.push({ show }); };
  let last = 0;
  for (const m of md.matchAll(INLINE)) {
    const [all, auto, code, bold, glob, italic, struck, bang, label, , url, path, file] = m;
    if (path !== undefined && !isPath(path.replace(/\.{1,3}$/, ""))) continue;
    text(md.slice(last, m.index));
    last = m.index + all.length;
    const link = auto ?? url;
    if (code !== undefined) out.push({ show: code, say: codeWords(code), code: true });
    else if (glob !== undefined) out.push({ show: glob, say: globWords(glob) });
    else if (bold !== undefined || italic !== undefined) out.push(...piecesOf(bold ?? italic ?? ""));
    else if (struck !== undefined) out.push({ show: plain(struck), say: `${plain(struck)}, crossed out,` });
    else if (link !== undefined) {
      const [site = "", ...rest] = link.replace(/^https?:\/\/(?:www\.)?/i, "").split(/[/?#]/);
      out.push({ show: rest.some(Boolean) ? `${site}/…` : site, say: link });
    }
    else if (label !== undefined) out.push(...(bang ? [{ show: label, say: `a picture on the screen, ${label},` }] : piecesOf(label)));
    else {
      // The full stop after a path ends the sentence, not the name.
      const raw = path ?? file ?? "", name = raw.replace(/\.{1,3}$/, "");
      last -= raw.length - name.length;
      out.push({ show: name, say: LIBRARY.test(name) ? name : pathWords(name) });
    }
  }
  text(md.slice(last));
  return out;
}

/** The pieces as one string, and what a slice of it is shown and said as. */
export interface Line { readonly show: string; cut(a: number, b: number): { show: string; raw: string }; solid(i: number): boolean }
export function lineOf(pieces: readonly Piece[]): Line {
  let show = "";
  const spans = pieces.map((p) => { const a = show.length; show += p.show; return { a, b: show.length, say: p.say }; });
  return {
    show,
    cut: (a, b) => ({
      show: show.slice(a, b).replace(/\s+/g, " ").trim(),
      raw: spans.filter((s) => s.b > a && s.a < b).map((s) => s.say ?? show.slice(Math.max(a, s.a), Math.min(b, s.b))).join(""),
    }),
    solid: (i) => spans.some((s) => s.say !== undefined && i > s.a && i < s.b),
  };
}

/** Never the end of a sentence, whatever follows. */
const NEVER_END = /(?:^|[^\p{L}])(?:e\.\s?g|i\.\s?e|vs|cf|approx|incl|excl|resp|ca|fig|sec|dept|est|mr|mrs|ms|dr|prof|st)\.$/iu;
/** Only when a capital follows ("logs, pictures, etc. The rest"). */
const MAY_END = /(?:^|[^\p{L}])(?:etc|inc|ltd|co|corp|jr|sr|max|min|no|nr|vol|a\.m|p\.m|u\.s|jan|feb|mar|apr|jun|jul|aug|sept?|oct|nov|dec)\.$/iu;

/** Where each sentence of a line ends: offsets just past its closing mark, the last one the line's length. */
export function sentenceEnds(line: Line): number[] {
  const s = line.show, ends: number[] = [];
  let from = 0;
  for (const m of s.matchAll(/[.!?…]{1,4}["'”’»)\]]{0,4}(?=\s)/gu)) {
    const end = m.index + m[0].length;
    if (line.solid(m.index) || line.solid(end)) continue;
    const before = s.slice(from, m.index + 1), next = s.slice(end).trimStart()[0] ?? "";
    if (/^\.$/.test(m[0])) {
      // "J. Smith", "0. Local demo", "No. 5"
      if (NEVER_END.test(before) || /(?:^|[\s(])\p{Lu}\.$/u.test(before) || /^\s*[\d–-]+\p{Ll}?\.$/u.test(before)) continue;
      if (MAY_END.test(before) && !/\p{Lu}/u.test(next)) continue;
      if (/\p{Ll}/u.test(next) && !/\p{L}{3}\.$/u.test(before)) continue;
    } else if (/[….]$/.test(m[0]) && /\p{Ll}/u.test(next)) continue;
    else if (/^[!?…]+["'”’»)\]]+$/u.test(m[0]) && /\p{Ll}/u.test(next)) continue;
    ends.push(end);
    from = end;
  }
  if (s.slice(from).trim()) ends.push(s.length);
  return ends;
}

/** A block's sentences without the marks. `keepCode`: code spans stay marked, for words that are read as markdown again. */
export function sentencesOf(md: string, keepCode = false): string[] {
  const pieces = piecesOf(md);
  const line = lineOf(keepCode ? pieces.map((p) => (p.code ? { ...p, show: `\`${p.show}\`` } : p)) : pieces);
  let from = 0;
  return sentenceEnds(line).map((end) => { const t = line.cut(from, end).show; from = end; return t; }).filter(Boolean);
}

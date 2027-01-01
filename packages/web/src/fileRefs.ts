/**
 * Transport-dir file references inside conversation text.
 *
 * The phone↔repo transport dirs (`.claude/inbox/`, `.claude/outbox/`, the
 * top-level `.outbox/` some repos use — same set as the host's OUTBOX_SUBDIRS)
 * get named constantly in prompts and in what the agent writes back
 * ("saved to .claude/outbox/report.md"). In the reader view those were dead
 * text: the file sits one tap away in the gallery, but you had to go find it.
 * Recognising them turns every mention into the file itself — a thumbnail for
 * an image, a tappable chip for anything else.
 *
 * Matching is deliberately narrow: only paths that contain a transport dir, so
 * an ordinary source path in a diff stays plain text.
 */

const SEG = "[A-Za-z0-9._~@%+-]+";
const SEG_CHAR = /[A-Za-z0-9._~@%+-]/;
/** The part every transport path has: its dir. `fileRefAt` finds the rest of the path from there. */
export const FILE_REF_DIR_SRC = "\\.(?:claude/(?:inbox|outbox)|outbox)/";
const REF_DIR = new RegExp(FILE_REF_DIR_SRC, "g");
const REF_TAIL = new RegExp(`${SEG}(?:/${SEG})*`, "y");
const LATER_DIR = new RegExp(`/${FILE_REF_DIR_SRC}${SEG}`);
/** What opens a blank to be filled in: `review-<date>.md`, `review-*.md`, `review-{n}.md`, `review-$DAY.md`, `out/<name>.md`. */
const BLANK_NEXT = /\/?(?:[<{$]|\*[\w.-])/y;
const HAS_EXT = /\.[A-Za-z0-9]{1,8}$/;

/**
 * The transport path around the transport dir at `dir`…`dirEnd`, with an absolute/relative lead-in when it has
 * one (`/Users/me/dev/repo/.claude/inbox/x.png`, `~/repo/.outbox/y.md`), not reaching back past `from`. null
 * for a bare dir, and for a name with a blank in it. Else it is what this regex finds, whose `SEG` is the class above:
 *   /?(?:SEG/)*\.(?:claude/(?:inbox|outbox)|outbox)/SEG(?:/SEG)*
 * Searched for as a regex, it starts over at every letter of every word and reads to the word's end each time,
 * so a long run of path letters cost the square of its length. From the dir outwards each letter is read once.
 */
export function fileRefAt(text: string, dir: number, dirEnd: number, from: number): { at: number; end: number } | null {
  REF_TAIL.lastIndex = dirEnd;
  if (!REF_TAIL.test(text)) return null;
  const end = REF_TAIL.lastIndex;
  // A name with a blank in it is a pattern, not a file: its first half would be looked for and called missing.
  // An extension before it means the name was over (`**a.png**`).
  BLANK_NEXT.lastIndex = end;
  if (BLANK_NEXT.test(text) && !HAS_EXT.test(text.slice(dirEnd, end))) return null;
  let at = dir;
  // `x/a.claude/inbox/b`: a dir glued to a word has no lead-in, unless the path goes on to a dir that is not.
  if (at > from && text[at - 1] !== "/" && !LATER_DIR.test(text.slice(dir, end))) return { at, end };
  while (at > from && (text[at - 1] === "/" ? text[at] !== "/" : SEG_CHAR.test(text[at - 1] ?? ""))) at--;
  return { at, end };
}

/** Every transport path in `text`, in order. */
function fileRefRuns(text: string): { at: number; end: number }[] {
  const out: { at: number; end: number }[] = [];
  REF_DIR.lastIndex = 0;
  for (let m = REF_DIR.exec(text), from = 0; m; m = REF_DIR.exec(text)) {
    const run = fileRefAt(text, m.index, REF_DIR.lastIndex, from);
    if (!run) continue;
    out.push(run);
    REF_DIR.lastIndex = from = run.end;
  }
  return out;
}

const TRANSPORT_RE = /\.claude\/(?:inbox|outbox)\/|(?:^|\/)\.outbox\//;

const IMAGE_RE = /\.(png|jpe?g|gif|webp|bmp|avif|heic|svg)$/i;
const VIDEO_RE = /\.(mp4|webm|mov|m4v|ogv|mkv)$/i;

export interface FileRef {
  /** The text as written (what stays visible as the label). */
  raw: string;
  /** Repo-relative path, i.e. from the transport dir onwards — what the
   *  artifact endpoint wants. */
  relPath: string;
  name: string;
  image: boolean;
  video: boolean;
}

/**
 * Parse one matched run into a ref. Returns null when it isn't actually a
 * transport path (or is bare directory), so callers can fall back to plain text.
 * Trailing sentence punctuation is trimmed off the match — "see .claude/outbox/a.md."
 * must not resolve to `a.md.`.
 */
export function parseFileRef(match: string): FileRef | null {
  let end = match.length;
  while (end > 0 && ".,;:!?)]".includes(match[end - 1] ?? "")) end--;
  const raw = match.slice(0, end);
  if (!raw) return null;
  const m = TRANSPORT_RE.exec(raw);
  if (!m) return null;
  // Slice from the transport dir itself: `/Users/x/repo/.claude/inbox/a.png`
  // → `.claude/inbox/a.png`, which is what the repo-scoped endpoints take.
  const cut = raw.indexOf(".claude/") >= 0 ? raw.indexOf(".claude/") : raw.indexOf(".outbox/");
  const relPath = raw.slice(cut);
  const name = relPath.split("/").pop() || "";
  if (!name || name === "inbox" || name === "outbox") return null;
  return { raw, relPath, name, image: IMAGE_RE.test(name), video: VIDEO_RE.test(name) };
}

/** Whole-string test — used for `code spans` and markdown link targets, where
 *  the whole content (not a run inside prose) is the candidate. */
export function wholeFileRef(text: string): FileRef | null {
  const t = text.trim();
  const run = fileRefRuns(t)[0];
  return run?.at === 0 && run.end === t.length ? parseFileRef(t) : null;
}

/**
 * Every transport-dir path a piece of text names, in the order written and
 * deduped by path.
 *
 * The markdown renderer walks text token by token because it has to keep the
 * prose around it; the queue and the pad want the opposite — the FILES, without
 * the sentence. Both ask `fileRefAt`, so a path the reader turns into a
 * thumbnail is exactly one the queue can check the existence of.
 */
export function refsIn(text: string): FileRef[] {
  const out: FileRef[] = [];
  const seen = new Set<string>();
  for (const { at, end } of fileRefRuns(text)) {
    const r = parseFileRef(text.slice(at, end));
    if (!r || seen.has(r.relPath)) continue;
    seen.add(r.relPath);
    out.push(r);
  }
  return out;
}

/**
 * The text with every mention of `relPath` taken out — the strip's X.
 *
 * Removes the whole written run (an absolute lead-in included, so no orphan
 * `/Users/me/repo/` is left behind) and only the run: trailing sentence
 * punctuation stays with the sentence, and so does every OTHER file. Then the
 * hole is tidied — a doubled space closed, a line left empty dropped — and
 * nothing else is touched, so a deliberate blank line between paragraphs
 * survives.
 */
export function dropFileRef(text: string, relPath: string): string {
  const lines: string[] = [];
  let hit = false;
  for (const line of text.split("\n")) {
    let cut = "", from = 0;
    for (const { at, end } of fileRefRuns(line)) {
      const r = parseFileRef(line.slice(at, end));
      if (r?.relPath !== relPath) continue;
      cut += line.slice(from, at);
      from = at + r.raw.length;
    }
    cut += line.slice(from);
    if (cut === line) { lines.push(line); continue; }
    hit = true;
    const tidy = cut.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,;:!?])/g, "$1").trimEnd();
    // A line that WAS only the mention goes with it; a blank line that was
    // already there is the writer's and stays.
    if (tidy.trim()) lines.push(tidy);
  }
  return hit ? lines.join("\n").trim() : text;
}

/**
 * A BARE filename, resolved against a listing of what is actually in the
 * transport dirs.
 *
 * The narrow rule above wants the transport dir written out, and that is the
 * right rule for prose: a bare `foo.png` in a diff, a log line or a stack trace
 * is not a file mention this reader should hijack. But the commonest way an
 * agent lists what it produced names the dir ONCE and then the files —
 *
 *     GIFs (in `.claude/outbox/`):
 *     - `boulder-top-out-10-flow.gif` — full lap
 *
 * — and every one of those came out as dead text while the pictures sat one tap
 * away in the gallery. So a name is resolved, but only where guessing is cheap
 * and wrong guesses are not:
 *
 *   1. CODE SPANS ONLY (the caller decides — see Markdown.tsx). Prose is left
 *      exactly as it was.
 *   2. MEDIA ONLY. `report.md` or `api.ts` in backticks stays a code span; the
 *      false-positive risk is all in the file types a repo is full of.
 *   3. IT MUST EXIST, in this repo's transport dirs, exactly once. An unknown
 *      name is not a file reference, and an ambiguous one (same basename in
 *      inbox and outbox) is refused rather than resolved to a coin flip.
 *
 * `known` is the listing — repo-relative transport paths, i.e. what
 * `api.artifacts()` / `api.inbox()` hand back. An empty or missing listing
 * resolves nothing, which is the pre-existing behaviour: this degrades to plain
 * text, never to a thumbnail of the wrong file.
 */
const BARE_NAME_RE = new RegExp(`^${SEG}$`);

export function bareFileRef(text: string, known: readonly string[] | undefined): FileRef | null {
  if (!known || !known.length) return null;
  const name = text.trim();
  if (!BARE_NAME_RE.test(name)) return null;
  const image = IMAGE_RE.test(name), video = VIDEO_RE.test(name);
  if (!image && !video) return null;
  let hit: string | null = null;
  for (const rel of known) {
    if ((rel.split("/").pop() || "") !== name) continue;
    if (!TRANSPORT_RE.test(rel)) continue;
    if (hit && hit !== rel) return null; // ambiguous — two files, one name
    hit = rel;
  }
  if (!hit) return null;
  return { raw: name, relPath: hit, name, image, video };
}

/**
 * A markdown IMAGE link — `![alt](docs/assets/hero.svg)` — resolved against
 * the document it is written in, the way GitHub resolves it.
 *
 * The transport-dir rule above exists because prose is full of paths nobody
 * meant as pictures. An image link is not prose: the author asked for the
 * picture, so any relative media path in one is a reference. Without this a
 * README's hero image read as its alt text plus a dead path.
 *
 * `docPath` is the repo-relative path of the document. A leading `/` is the
 * repo root (GitHub's reading too). A URL, a `..` that climbs out of the repo,
 * or a non-media target is null — the caller then renders the link as it did
 * before, never a broken picture and never a path outside the tree.
 */
export function docImageRef(href: string, docPath: string): FileRef | null {
  const target = href.replace(/[?#][\s\S]*/, "");
  if (!target || /^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("//")) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(target); } catch { return null; }
  const name = decoded.split("/").pop() || "";
  const image = IMAGE_RE.test(name), video = VIDEO_RE.test(name);
  if (!image && !video) return null;
  const relPath = resolveDocPath(decoded, docPath);
  return relPath == null ? null : { raw: href, relPath, name, image, video };
}

/** A decoded relative path, resolved against the folder of `docPath` (a
 *  leading `/` is the repo root). null when a `..` climbs out of the repo. */
function resolveDocPath(decoded: string, docPath: string): string | null {
  const parts = decoded.startsWith("/") ? [] : docPath.split("/").slice(0, -1);
  for (const seg of decoded.split("/")) {
    if (!seg || seg === ".") continue;
    if (seg === "..") { if (!parts.length) return null; parts.pop(); continue; }
    parts.push(seg);
  }
  return parts.length ? parts.join("/") : null;
}

/** Where a document's own non-URL link points: a heading in this document
 *  (`#install`) or another file in the repo (`SECURITY.md`, `docs/x.md#y`). */
export type DocLink = { kind: "anchor"; slug: string } | { kind: "file"; relPath: string };

/**
 * A relative markdown link in a DOCUMENT, resolved the way GitHub resolves it.
 *
 * The reader never emits a relative `<a href>` (Markdown.tsx's `linkNode` says
 * why: in the APK that replaces the app with a 404). But a README's link row —
 * `[Install](#install) · [Security](SECURITY.md)` — drew as label plus a code
 * span of the target, which reads as broken. In a document there is a right
 * thing to do with each: scroll to the heading, or open the file in the viewer.
 *
 * null for a URL, a scheme, a folder (trailing `/`: the viewer opens files), or
 * a `..` that climbs out of the repo — the caller keeps the old rendering.
 */
export function docLinkTarget(href: string, docPath: string): DocLink | null {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) return null;
  if (href.startsWith("#")) {
    let slug: string;
    try { slug = decodeURIComponent(href.slice(1)); } catch { return null; }
    return slug ? { kind: "anchor", slug: slug.toLowerCase() } : null;
  }
  const target = href.replace(/[?#][\s\S]*/, "");
  if (!target || target.endsWith("/")) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(target); } catch { return null; }
  const relPath = resolveDocPath(decoded, docPath);
  return relPath == null ? null : { kind: "file", relPath };
}

/**
 * GitHub's anchor for a heading: the TEXT (link targets, backticks and
 * emphasis markers gone), lower-cased, punctuation dropped, spaces to hyphens.
 * "Your own buttons: plugins" → `your-own-buttons-plugins`. Duplicate headings
 * get no `-1` suffix here; a link to one finds the first.
 */
export function headingSlug(text: string): string {
  // A `[…` that is no link is taken whole and put back: the brackets inside it end at the same `]`, so none of
  // them is a link either, and each trying again would read a long run once per bracket.
  const end = text.lastIndexOf(")") + 1;
  const words = text.slice(0, end).replace(/!?\[([^\]]*)(\]\([^)]*\))?/g, (m, label: string, target?: string) => target ? label : m);
  return (words + text.slice(end))
    .replace(/[`*]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "")
    .replace(/\s/g, "-");
}

/**
 * HTML comments out of markdown, the way GitHub hides them. A README carries
 * `<!-- site:intro -->` markers for the site build (scripts/site/), and the
 * reader drew them as text. Each comment keeps only its NEWLINES, so a
 * comment on its own line becomes a blank line (it is an HTML block, which
 * ends the paragraph above) and the line numbers a review remark names stay
 * true. A comment inside a code span is text and stays; an unclosed one stays.
 * Fenced code is the caller's to skip. The unclosed one is matched to the end
 * of the text and put back, or every `<!--` after it would look for its end too.
 */
export function stripHtmlComments(text: string): string {
  if (!text.includes("<!--")) return text;
  return text.replace(/(`+)[\s\S]*?\1|<!--[\s\S]*?(-->|$)/g, (m, tick, close) => tick || !close ? m : m.replace(/[^\n]/g, ""));
}

/** One picture, wrapped in a link or not, as `linkedImages` finds it; `href` is `src` for a bare one. */
export interface LinkedImage { at: number; end: number; alt: string; src: string; href: string }

const attr = (attrs: string, name: string) => new RegExp(`\\b${name}="([^"]*)"`, "i").exec(attrs)?.[1];
const unescapeHtml = (s: string) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");

/** The layout tags a README wraps its pictures in (`<p align="center">`, `<div>`, `<br>`) become spaces. Only up to the
 *  last `>`: past it no tag ends, and each `<p` there would read to the end of the text to find that out. */
export function dropLayoutTags(text: string): string {
  const end = text.lastIndexOf(">") + 1;
  return (text.slice(0, end).replace(/<\/?(?:p|div|center)\b[^>]*>|<br\s*\/?>/gi, " ") + text.slice(end)).trim();
}

/*
 * The two finders below take the place of one regex each:
 *   /\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)/g
 *   /<a\s[^>]*?\bhref="([^"]+)"[^>]*>\s*<img\s([^>]*?)\/?>\s*<\/a>/gi
 * and find exactly what those find (`fileRefs.test.mjs` compares them). A regex starts over at every opening and
 * reads to the far end each time, so openings that never close cost the square of the text, the second one the cube:
 * 16 KB of `<a href="a` took 5 s on a desktop, twice that 40 s. All openings before the same closing sign share what
 * follows it, so here the first one answers for all of them, and the text is read once.
 */

/** Where `stop` (a global regex) first matches at or after `from`, or the text's end. For a `from` that never goes back. */
function nextAt(text: string, stop: RegExp): (from: number) => number {
  let hit = -1;
  return (from) => {
    if (hit < from) { stop.lastIndex = from; hit = stop.exec(text)?.index ?? text.length; }
    return hit;
  };
}

/** Every `[![alt](src)](href)`. */
function* mdLinkedImages(text: string): Generator<LinkedImage> {
  const open = /\[!\[/g;
  const srcEnd = nextAt(text, /[)\s]/g), hrefEnd = nextAt(text, /[)\s]/g);
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const altEnd = text.indexOf("]", open.lastIndex);
    if (altEnd < 0) return;
    const alt = text.slice(open.lastIndex, altEnd);
    open.lastIndex = altEnd;
    const src = altEnd + 2;
    if (text[altEnd + 1] !== "(") continue;
    const a = srcEnd(src);
    if (a === src || !text.startsWith(")](", a)) continue;
    const href = a + 3, b = hrefEnd(href);
    if (b === href || text[b] !== ")") continue;
    yield { at: m.index, end: b + 1, alt, src: text.slice(src, a), href: text.slice(href, b) };
    open.lastIndex = b + 1;
  }
}

/** Every `<a … href="…"><img …></a>`, its picture's attributes still unread. */
function* htmlLinkedImages(text: string): Generator<{ at: number; end: number; href: string; attrs: string }> {
  const open = /<a\s/gi, rest = /\s*<img\s([^>]*?)\/?>\s*<\/a>/iy;
  for (let m = open.exec(text); m; m = open.exec(text)) {
    const close = text.indexOf(">", open.lastIndex);
    if (close < 0) return;
    const tag = text.slice(open.lastIndex, close);
    open.lastIndex = close;
    // The href that closes inside the tag; or the tag's last one, whose value holds the `>` and ends at a later quote.
    const ends: [href: string, close: number][] = [];
    const inside = /\bhref="([^"]+)"/i.exec(tag)?.[1];
    if (inside) ends.push([inside, close]);
    const quote = tag.lastIndexOf('"') + 1;
    if (/\bhref="$/i.test(tag.slice(0, quote))) {
      const from = m.index + m[0].length + quote, to = text.indexOf('"', from);
      const after = to < 0 ? -1 : text.indexOf(">", to);
      if (after >= 0) ends.push([text.slice(from, to), after]);
    }
    for (const [href, tagEnd] of ends) {
      rest.lastIndex = tagEnd + 1;
      const img = rest.exec(text);
      if (!img) continue;
      yield { at: m.index, end: rest.lastIndex, href, attrs: img[1] ?? "" };
      open.lastIndex = rest.lastIndex;
      break;
    }
  }
}

/**
 * A docs gif whose tap opens the whole film, in either spelling a README uses:
 * `[![alt](a.gif)](a.mp4)`, or `<a href="a.mp4"><img src="a.gif" width="270" alt="…"></a>`
 * — the HTML one exists because markdown cannot say how WIDE to show a picture,
 * and a 540 x 1280 phone film at its natural size overflows a laptop screen.
 * A bare `<img src width>` (a README's sized hero, its side-by-side stills) is
 * found too, its tap opening the picture itself — or the reader printed the tag
 * as text. In text order; a width is GitHub's business, the phone draws the
 * picture its own size.
 */
export function linkedImages(text: string): LinkedImage[] {
  const out: LinkedImage[] = [];
  for (const m of mdLinkedImages(text)) out.push(m);
  for (const m of htmlLinkedImages(text)) {
    const src = attr(m.attrs, "src");
    if (src) out.push({ at: m.at, end: m.end, alt: unescapeHtml(attr(m.attrs, "alt") ?? ""), src: unescapeHtml(src), href: unescapeHtml(m.href) });
  }
  // One inside a link is that link's picture, found above. No `<img` past the last `>` ever closes.
  const linked = out.slice().sort((a, b) => a.at - b.at);
  let next = 0, linkedTo = 0;
  for (const m of text.slice(0, text.lastIndexOf(">") + 1).matchAll(/<img\s([^>]*?)\/?>/gi)) {
    for (let l = linked[next]; l && l.at <= m.index; l = linked[++next]) linkedTo = Math.max(linkedTo, l.end);
    const src = attr(m[1] ?? "", "src");
    if (!src || m.index < linkedTo) continue;
    out.push({ at: m.index, end: m.index + m[0].length, alt: unescapeHtml(attr(m[1] ?? "", "alt") ?? ""), src: unescapeHtml(src), href: unescapeHtml(src) });
  }
  return out.sort((a, b) => a.at - b.at);
}

/** A line cut at the names a tap can open (a fan-out lead's repos): exact words only, so `trading` is not found in
 *  `trading-peer`, `/dev/trading/x` or `trading.md`, and the longest name wins. */
export function splitNames(text: string, names: Iterable<string>): { text: string; name?: string }[] {
  const byLength = [...names].filter(Boolean).sort((a, b) => b.length - a.length);
  const out: { text: string; name?: string }[] = [];
  let from = 0;
  for (let i = 0; i < text.length; i++) {
    if (i > 0 && /[\p{L}\p{N}_/.@~-]/u.test(text[i - 1] ?? "")) continue;
    const name = byLength.find((n) => text.startsWith(n, i) && !/^(?:[\p{L}\p{N}_/@-]|\.[\p{L}\p{N}])/u.test(text.slice(i + n.length, i + n.length + 2)));
    if (!name) continue;
    if (i > from) out.push({ text: text.slice(from, i) });
    out.push({ text: name, name });
    from = i + name.length;
    i = from - 1;
  }
  if (from < text.length) out.push({ text: text.slice(from) });
  return out;
}

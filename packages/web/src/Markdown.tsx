import type { JSX } from "react";
import { createContext, useContext, useState } from "react";
import { FileText, SquareTerminal } from "lucide-react";
import { FILE_REF_DIR_SRC, bareFileRef, docImageRef, docLinkTarget, dropLayoutTags, fileRefAt, headingSlug, linkedImages, parseFileRef, splitNames, stripHtmlComments, wholeFileRef, type FileRef } from "./fileRefs";
import { pickThumbWidth, viewerWidth } from "./media";
import { useFileMtime } from "./fileMtime";
import { cacheThumb } from "./thumbCache";
import { useThumbSrc } from "./thumbSrc";
import { useWide } from "./core/layout/layout";
import { Button } from "./kit/Button";
import { CopyButton } from "./kit/CopyButton";
import { bangLine, shellBlock } from "./bangLine";
import { MdTable } from "./MdTable";
import { cellParts } from "./tableFit";

/**
 * Markdown-lite renderer, shared by the reader view (TranscriptView) and the
 * gallery's document preview. Deliberately not a full parser and deliberately
 * dependency-free: everything it emits is React nodes, never
 * dangerouslySetInnerHTML, so an agent-written .md file can never inject HTML.
 *
 * `q` is the active find query — every text run routes through `hl()` so a hit
 * is highlighted wherever it lands. Pass "" when there is no find.
 */

/** Wrap every case-insensitive occurrence of `q` in <mark> (the find highlight). */
export function hl(text: string, q: string): (string | JSX.Element)[] | string {
  if (!q) return text;
  const lc = text.toLowerCase(), needle = q.toLowerCase();
  if (!lc.includes(needle)) return text;
  const out: (string | JSX.Element)[] = [];
  let from = 0, at = lc.indexOf(needle), n = 0;
  while (at !== -1) {
    if (at > from) out.push(text.slice(from, at));
    out.push(<mark key={n++} className="tr-hit">{text.slice(at, at + q.length)}</mark>);
    from = at + q.length;
    at = lc.indexOf(needle, from);
  }
  if (from < text.length) out.push(text.slice(from));
  return out;
}

/**
 * How the renderer turns a transport-dir path (see `fileRefs.ts`) into
 * something tappable. Supplied by whoever knows which repo the text belongs to
 * (the reader view, the gallery's document preview); omitted = paths stay plain
 * text, which is what every other caller gets.
 */
export interface FileRefCtx {
  /** Which repo these paths belong to — what makes an mtime lookup possible
   *  (fileMtime.ts), and with it a thumbnail this device may keep. */
  repoId: string;
  /** URL for the file, or a thumbnail of it at `width`. `mtime` versions that
   *  thumbnail URL; without one the response is cacheable by nobody. null = not
   *  resolvable. */
  url(relPath: string, width?: number, mtime?: number): string | null;
  /** Tap handler — open it in the viewer / a tab. */
  open(relPath: string): void;
  /** What is actually in this repo's transport dirs (repo-relative paths).
   *  Supplied, a code span holding a BARE media filename that exists there
   *  resolves to that file — see `bareFileRef`. Omitted, only written-out
   *  paths are recognised, which is what every caller got before. */
  known?: readonly string[];
  /** Repo-relative path of the document being read. Supplied, an image link
   *  (`![alt](docs/hero.svg)`) resolves against its folder and draws as the
   *  picture at reading width (`docImageRef`); omitted, only transport paths
   *  turn into pictures, which is right for a transcript. */
  docPath?: string;
  /** The heading anchors of that document (`headingSlug`), set by `Markdown`
   *  itself when `docPath` is: a `[x](#slug)` becomes a jump only when its
   *  heading exists, never a tap that does nothing. */
  slugs?: ReadonlySet<string>;
  /** Put a command in the session's shell box (`features/shells` `lineToShell`).
   *  Supplied, a `! cmd` code span and a shell fence carry a "shell" button
   *  (`bangLine.ts`); omitted — a document, a shell session — they are plain code. */
  toShell?(line: string): void;
}

/** CSS width of a mentioned image: big enough that you can tell WHICH
 *  screenshot it is without opening it. On the wide layout there is room to
 *  read it in place — 132px of a 2624px screenshot on a desktop was a smudge.
 *  Keep in step with `.fileref-img img` (07-reader.css, 18-wide-layout.css). */
const THUMB_CSS = 132;
const THUMB_CSS_WIDE = 420;

/**
 * A mentioned inbox/outbox file, rendered as the file itself: a thumbnail for
 * an image, a chip for anything else, both tapping through to the viewer.
 * Falls back to the chip when the thumbnail can't load (file deleted, or the
 * path belongs to a different repo than the one being read).
 *
 * The picture comes from THIS DEVICE when it has it (`useThumbSrc`), which is
 * what makes a transcript readable with the tunnel down — and the URL is
 * mtime-versioned (`useFileMtime`) because that is the only form any cache here
 * is allowed to keep. A thumbnail drawn LIVE is then remembered, so the same
 * screenshot is one request ever, not one per reader session.
 */
// `opens`: what a tap opens when it is not the picture itself — a linked image's target.
function FileRefNode({ fref: r, ctx, q, wide, opens }: { fref: FileRef; ctx: FileRefCtx; q: string; wide?: boolean; opens?: string }) {
  const [broken, setBroken] = useState(false);
  const mtime = useFileMtime(ctx.repoId, r.relPath);
  const roomy = useWide();
  // `wide` is a document's own image link: drawn at reading width, not as a
  // thumbnail. A GIF is asked for whole — the host's thumbnail of one is a
  // still JPEG, and a GIF in a README is there to move.
  const width = !wide ? pickThumbWidth(roomy ? THUMB_CSS_WIDE : THUMB_CSS) : /\.gif$/i.test(r.relPath) ? undefined : viewerWidth();
  const url = r.image && !broken ? ctx.url(r.relPath, width, mtime) : null;
  const { src, live } = useThumbSrc(url);
  // A thumbnail this device is still looking up draws as the chip rather than
  // as a gap: the label is the point, the picture is the bonus.
  if (url) {
    return (
      <button type="button" className={`fileref fileref-img${wide ? " fileref-wide" : ""}`} title={`${opens ?? r.relPath} — tap to open`} onClick={() => ctx.open(opens ?? r.relPath)}>
        {src && <img
          src={src}
          alt={r.name}
          loading="lazy"
          // It drew, so the bytes are in the browser's own HTTP cache and (with
          // `v`) the host marked them immutable — remembering them is a local
          // read, not a second trip over Tailscale (thumbCache.ts).
          onLoad={() => { if (live && mtime && width) cacheThumb(url); }}
          onError={() => setBroken(true)}
        />}
        <span className="fileref-name">{hl(r.raw, q)}</span>
      </button>
    );
  }
  return (
    <button type="button" className="fileref" title={`${r.relPath} — tap to open`} onClick={() => ctx.open(r.relPath)}>
      <FileText size={12} />{hl(r.raw, q)}
    </button>
  );
}

// Inline markdown: `code`, **bold**, *italic*, [label](url), bare URLs (tappable), and
// inbox/outbox file paths. The file-ref branch is LAST so a URL that happens to
// contain `.claude/outbox/` still renders as the link it is (alternation picks
// the leftmost match, and a URL starts earlier than the path inside it).
// A link and a file path are only SPOTTED here, by their `[` and their dir, and read by
// `inlineMarks`: spelled out in the regex, both were tried again at every `[` and every
// letter, to the far end each time.
const INLINE_RE = new RegExp(
  "`([^`\\n]+)`" +
  // Emphasis and link labels may cross a soft line break: a paragraph holds
  // no blank line, and a hard-wrapped README splits them anywhere.
  "|\\*\\*([^*]+)\\*\\*" +
  "|\\*([^*\\s](?:[^*]*[^*\\s])?)\\*" +
  "|(\\[)" +
  "|(https?://[^\\s<>()\"']+)" +
  `|(${FILE_REF_DIR_SRC})`,
  "g",
);

/** One inline mark: where it stands, and the one field that says which it is (`href` comes with `label`). */
interface InlineMark { at: number; end: number; code?: string; bold?: string; italic?: string; label?: string; href?: string; url?: string; file?: string }

/** Every inline mark of a paragraph, in order. Exported for `fileRefsLinear.test.mjs`. */
export function* inlineMarks(text: string): Generator<InlineMark> {
  // Own copy: emphasis recurses into this function, and a shared global
  // regex's lastIndex would be reset under the outer loop.
  const re = new RegExp(INLINE_RE), hrefEnd = /[)\s]/g;
  // The first `]` after a `[`, and the first `)` or blank after a `](`: kept, because every `[` before it has the same one.
  let close = -1, stop = -1;
  for (let m = re.exec(text), last = 0; m; m = re.exec(text)) {
    const at = m.index;
    let mark: InlineMark | null = null;
    if (m[4] !== undefined) {
      if (close <= at) { close = text.indexOf("]", at); if (close < 0) close = text.length; }
      const href = close + 2;
      if (close > at + 1 && text[close + 1] === "(") {
        if (stop < href) { hrefEnd.lastIndex = href; stop = hrefEnd.exec(text)?.index ?? text.length; }
        if (stop > href && text[stop] === ")") mark = { at, end: stop + 1, label: text.slice(at + 1, close), href: text.slice(href, stop) };
      }
    } else if (m[6] !== undefined) {
      const run = fileRefAt(text, at, re.lastIndex, last);
      if (run) mark = { ...run, file: text.slice(run.at, run.end) };
    } else mark = { at, end: re.lastIndex, code: m[1], bold: m[2], italic: m[3], url: m[5] };
    if (!mark) continue; // the search goes on behind the `[` or the dir
    yield mark;
    re.lastIndex = last = mark.end;
  }
}

/**
 * A markdown href, rendered only where following it can lead somewhere.
 *
 * `target="_blank"` is not a new window in the Android shell — the WebView has
 * multiple windows off, so it is a SAME-FRAME navigation. A relative href then
 * resolves against Capacitor's own local server, which allows it (same host)
 * and has nothing there: the whole app is replaced by a blank 404, silently, on
 * one tap in a transcript. The bundle is loaded out of the APK precisely so a
 * dead tunnel cannot do that, and a link was doing it anyway.
 *
 * So an anchor is emitted only for an ABSOLUTE http(s) or mailto: URL — the
 * ones that genuinely belong in a browser. A relative target is a path inside
 * the repo, and this reader has one right way to show one of those: as a file
 * reference (`.claude/…` paths already take that branch above). Anything else
 * stays as the label plus the path in a code span — visible, copyable, and
 * incapable of navigating anywhere.
 *
 * Except in a DOCUMENT (`docPath`), where a relative link has a right place to
 * go without navigating: `#install` scrolls to that heading, `SECURITY.md`
 * opens in the viewer (`docLinkTarget`). Both are buttons, not anchors.
 */
function linkNode(href: string, label: string, q: string, key: string, files?: FileRefCtx): JSX.Element {
  if (/^(?:https?:|mailto:)/i.test(href)) {
    return <a key={key} href={href} target="_blank" rel="noreferrer">{hl(label, q)}</a>;
  }
  const doc = files?.docPath != null ? docLinkTarget(href, files.docPath) : null;
  if (doc?.kind === "file" && files) {
    const rel = doc.relPath;
    return <button key={key} type="button" className="md-link" title={rel} onClick={() => files.open(rel)}>{hl(label, q)}</button>;
  }
  if (doc?.kind === "anchor" && files?.slugs?.has(doc.slug)) {
    return <button key={key} type="button" className="md-link" onClick={(e) => jumpToHeading(e.currentTarget, doc.slug)}>{hl(label, q)}</button>;
  }
  // [SECURITY.md](SECURITY.md): the label already IS the path — print it once.
  if (label.trim() === href.trim()) return <code key={key}>{hl(href, q)}</code>;
  return <span key={key}>{hl(label, q)}{" "}<code>{href}</code></span>;
}

/** Scroll to the heading `slug` nearest the tapped link — the nearest ancestor
 *  holding one, so a second document on screen is never the one that moves. */
function jumpToHeading(from: HTMLElement, slug: string) {
  const sel = `[data-slug="${CSS.escape(slug)}"]`;
  for (let el = from.parentElement; el; el = el.parentElement) {
    const hit = el.querySelector(sel);
    if (hit) { hit.scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  }
}

/** Names in the prose a tap opens, name to tap (`features/fanout/LeadLinks.tsx`). Null = plain words, every other reader. */
export const NameLinks = createContext<ReadonlyMap<string, () => void> | null>(null);

/** Plain words, with any known name in them drawn as the link it is. */
function Words({ text, q }: { text: string; q: string }) {
  const links = useContext(NameLinks);
  if (!links?.size) return <span>{hl(text, q)}</span>;
  return <span>{splitNames(text, links.keys()).map((p, i) => p.name
    ? <button key={i} type="button" className="md-link" title={`open the session in ${p.name}`} onClick={links.get(p.name)}>{hl(p.text, q)}</button>
    : <span key={i}>{hl(p.text, q)}</span>)}</span>;
}

/** A code span; one that is exactly a known name is a link too. */
function CodeWord({ text, q }: { text: string; q: string }) {
  const tap = useContext(NameLinks)?.get(text.trim());
  const code = <code>{hl(text, q)}</code>;
  return tap ? <button type="button" className="md-link" title={`open the session in ${text.trim()}`} onClick={tap}>{code}</button> : code;
}

function inline(text: string, q: string, key: string, files?: FileRefCtx): (string | JSX.Element)[] {
  const out: (string | JSX.Element)[] = [];
  let last = 0, n = 0;
  // A parsed ref drops trailing sentence punctuation ("…/a.png." → "…/a.png"),
  // so the caller gets back what still has to be emitted as plain text.
  const fileNode = (raw: string, k: string): { node: JSX.Element; rest: string } | null => {
    if (!files) return null;
    const r = parseFileRef(raw);
    if (!r) return null;
    return { node: <FileRefNode key={k} fref={r} ctx={files} q={q} />, rest: raw.slice(r.raw.length) };
  };
  for (const m of inlineMarks(text)) {
    const bang = m.label !== undefined && text[m.at - 1] === "!" && m.at > last;
    if (m.at > last) {
      // `![alt](path)` — the bang belongs to the image syntax, not the prose.
      let pre = text.slice(last, m.at);
      if (bang) pre = pre.slice(0, -1);
      if (pre) out.push(<Words key={`${key}t${n++}`} text={pre} q={q} />);
    }
    if (m.code !== undefined) {
      // A code span that is ONLY a transport path is a file mention too — agents
      // write them in backticks about as often as bare.
      // …and a code span holding a bare media filename IS one too, when the
      // repo's listing says that file exists (bareFileRef) — the "dir named
      // once, then the files" list agents write constantly.
      const bare = wholeFileRef(m.code) ? null : bareFileRef(m.code, files?.known);
      const asFile = wholeFileRef(m.code) ? fileNode(m.code.trim(), `${key}f${n++}`)
        : bare && files ? { node: <FileRefNode key={`${key}f${n++}`} fref={bare} ctx={files} q={q} />, rest: "" }
        : null;
      const cmd = !asFile && files?.toShell ? bangLine(m.code) : null;
      out.push(asFile ? asFile.node : <CodeWord key={`${key}c${n++}`} text={m.code} q={q} />);
      // `! cmd` — a line the agent asks the person to run: one tap puts it in
      // the session's shell box, never runs it.
      if (cmd && files?.toShell) {
        const run = files.toShell;
        out.push(<Button key={`${key}s${n++}`} className="md-toshell" title={`put "${cmd}" in the shell`} onClick={() => run(cmd)}><SquareTerminal size={12} /> shell</Button>);
      }
    }
    // Emphasis holds inline forms of its own: **[a link](…)**, **`code` in bold**.
    else if (m.bold !== undefined) out.push(<b key={`${key}b${n++}`}>{inline(m.bold, q, `${key}b${n}`, files)}</b>);
    else if (m.italic !== undefined) out.push(<i key={`${key}i${n++}`}>{inline(m.italic, q, `${key}i${n}`, files)}</i>);
    else if (m.label !== undefined) {
      // ![alt](.claude/outbox/x.png) / [label](…) pointing at a transport file.
      const href = m.href ?? "";
      const asFile = wholeFileRef(href) ? fileNode(href, `${key}f${n++}`) : null;
      // An IMAGE link in a document (a README's hero) is the picture itself,
      // resolved against that document's folder; the alt text is its label.
      const img = !asFile && bang && files?.docPath != null ? docImageRef(href, files.docPath) : null;
      out.push(asFile ? asFile.node
        : img && files ? <FileRefNode key={`${key}f${n++}`} fref={{ ...img, raw: m.label }} ctx={files} q={q} wide />
        : linkNode(href, m.label, q, `${key}a${n++}`, files));
    }
    else if (m.url !== undefined) out.push(<a key={`${key}u${n++}`} href={m.url} target="_blank" rel="noreferrer">{hl(m.url, q)}</a>);
    else {
      const raw = m.file ?? "";
      const asFile = fileNode(raw, `${key}f${n++}`);
      if (asFile) {
        out.push(asFile.node);
        if (asFile.rest) out.push(<span key={`${key}t${n++}`}>{hl(asFile.rest, q)}</span>);
      } else out.push(<span key={`${key}t${n++}`}>{hl(raw, q)}</span>);
    }
    last = m.end;
  }
  if (last < text.length) out.push(<Words key={`${key}t${n++}`} text={text.slice(last)} q={q} />);
  return out;
}

// `[![alt](a.gif)](a.mp4)` — or its sized HTML spelling, `<a href><img width></a>`
// (`linkedImages`) — in a document: a README's looping gif whose tap opens the
// whole film — and a bare `<img>`, its tap opening the picture. Drawn as the
// picture; the tap opens the link's target when it is a picture or a video of
// this repo (the viewer plays it with controls), the picture itself otherwise.
// Split out before `inline` because its link pattern would take the outer
// brackets for a label, and it prints HTML tags as text. The layout tags a
// README wraps them in say nothing on a phone and are dropped, never printed.
function inlineDoc(text: string, q: string, key: string, files?: FileRefCtx): (string | JSX.Element)[] {
  if (files?.docPath == null || !/\[!\[|<(?:a|img|p|div|br|center)\b|<\/(?:p|div|center)>/i.test(text)) return inline(text, q, key, files);
  text = dropLayoutTags(text);
  const out: (string | JSX.Element)[] = [];
  let last = 0, n = 0;
  for (const m of linkedImages(text)) {
    const img = docImageRef(m.src, files.docPath);
    if (!img?.image || m.at < last) continue;
    if (m.at > last) out.push(...inline(text.slice(last, m.at), q, `${key}l${n}`, files));
    const target = docImageRef(m.href, files.docPath);
    out.push(<FileRefNode key={`${key}v${n++}`} fref={{ ...img, raw: m.alt }} ctx={files} q={q} wide opens={target?.relPath} />);
    last = m.end;
  }
  if (last < text.length) out.push(...inline(text.slice(last), q, `${key}l${n}`, files));
  return out;
}

/** A table cell: inline markdown, plus the `<br>` and `<ul>/<ol>/<li>` a one-line row needs HTML for (`cellParts`). */
function cellMd(text: string, q: string, key: string, files?: FileRefCtx): (string | JSX.Element)[] {
  const lines = (s: string, k: string) => s.split("\n").flatMap((l, i) =>
    [...(i ? [<br key={`${k}br${i}`} />] : []), ...inline(l, q, `${k}n${i}`, files)]);
  return cellParts(text).flatMap((p, pi) => {
    const k = `${key}p${pi}`;
    if (p.kind === "text") return lines(p.text, k);
    const lis = p.items.map((it, i) => <li key={i}>{lines(it, `${k}i${i}`)}</li>);
    return [p.ordered ? <ol className="tr-list" key={k}>{lis}</ol> : <ul className="tr-list" key={k}>{lis}</ul>];
  });
}

type Align = "left" | "center" | "right"; // MdTable.tsx names the same three

// GFM pipe-table row → cells. Splits on unescaped `|`, drops the optional
// leading/trailing pipe. No lookbehind (older mobile Safari), so scan by hand.
function rowCells(line: string): string[] {
  const s = line.trim();
  const cells: string[] = [];
  let cur = "";
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (ch === "\\" && s[i + 1] === "|") { cur += "|"; i++; continue; }
    if (ch === "|") { cells.push(cur); cur = ""; continue; }
    cur += ch;
  }
  cells.push(cur);
  if (cells.length && !cells[0]?.trim() && s.startsWith("|")) cells.shift();
  if (cells.length && !cells[cells.length - 1]?.trim() && s.endsWith("|")) cells.pop();
  return cells.map((c) => c.trim());
}

// `|---|:--:|---:|` — the row that turns the line above it into a header.
function delimAligns(line: string): Align[] | null {
  if (!line.includes("|") || !line.includes("-")) return null;
  const cells = rowCells(line);
  if (!cells.length) return null;
  const aligns: Align[] = [];
  for (const c of cells) {
    if (!/^:?-+:?$/.test(c)) return null;
    aligns.push(c.startsWith(":") && c.endsWith(":") ? "center" : c.endsWith(":") ? "right" : "left");
  }
  return aligns;
}

/**
 * A fenced block that is itself markdown (```md / ```markdown) — a spec, a
 * README chunk, a doc the agent is drafting. Showing that as raw monospace
 * source is the thing this whole view exists to avoid, so it renders formatted
 * with a toggle back to the source. Nesting is bounded: a fence inside a fence
 * would have closed the outer one, so the recursion can't run away.
 */
function MdSnippet({ src, q, files }: { src: string; q: string; files?: FileRefCtx }) {
  const [raw, setRaw] = useState(false);
  return (
    <div className="tr-code tr-mdsnip">
      <div className="tr-code-head">
        <span>markdown</span>
        <span className="tr-code-acts">
          <Button onClick={() => setRaw((v) => !v)}>{raw ? "rendered" : "source"}</Button>
          <CopyButton title="copy" text={src} icon={12} />
        </span>
      </div>
      {raw
        ? <pre>{hl(src, q)}</pre>
        : <div className="tr-mdsnip-body"><Markdown src={src} q={q} files={files} /></div>}
    </div>
  );
}

/** Every heading anchor in a document's prose parts (fenced code skipped). */
function docSlugs(parts: string[]): Set<string> {
  const out = new Set<string>();
  parts.forEach((p, i) => {
    if (i % 2) return;
    for (const m of p.matchAll(/^#{1,6}\s+(.*)$/gm)) out.add(headingSlug(m[1] ?? ""));
  });
  return out;
}

/** What a block tagged with its source lines also carries (`lineTag`). */
export interface LineTag {
  className?: string;
  /** Drawn as a corner badge by the review mode's CSS (`data-n`). */
  badge?: string;
}

/**
 * Markdown-lite → DOM. Deliberately not a full parser: headings, lists,
 * blockquotes, fenced code and the inline forms above cover what Claude
 * actually writes, with no dependency and no HTML injection path (everything
 * is React nodes, never dangerouslySetInnerHTML).
 */
export function Markdown({ src, q, files, lineTag, subLines }: {
  src: string; q: string; files?: FileRefCtx;
  /**
   * Tag every top-level block with the SOURCE lines it was drawn from
   * (`data-l0`/`data-l1`, 1-based, inclusive) plus whatever this returns — the
   * file viewer's review mode (`FileReview.tsx`) marks a rendered README by
   * the lines a remark will name. Absent everywhere else, and then nothing
   * here changes.
   */
  lineTag?: (l0: number, l1: number) => LineTag;
  /** With `lineTag`: a nested list's items carry their OWN lines as well, inside the item that holds them (whose lines
   *  still cover its whole sublist). The reader asks for it, where one sub-item can be picked or marked; the review mode
   *  does not, because a remark there names the whole item. */
  subLines?: boolean;
}) {
  const nodes: JSX.Element[] = [];
  // HTML comments are hidden, as on GitHub — outside fenced code only.
  const parts = src.split(/```/).map((p, i) => i % 2 ? p : stripHtmlComments(p));
  if (files?.docPath != null && !files.slugs) files = { ...files, slugs: docSlugs(parts) };
  /** 0-based line the current part starts on. The fences hold no newline, so
   *  counting the part's own is the whole bookkeeping. */
  let base = 0;
  const tag = (l0: number, l1: number, cls: string) => {
    if (!lineTag) return { className: cls };
    const t = lineTag(l0 + 1, l1 + 1);
    return { className: [cls, t.className].filter(Boolean).join(" ") || undefined, "data-l0": l0 + 1, "data-l1": l1 + 1, "data-n": t.badge };
  };
  parts.forEach((part, pi) => {
    const start = base;
    base += part.split("\n").length - 1;
    if (pi % 2 === 1) {
      // Fenced code: first line may be the language tag.
      const nl = part.indexOf("\n");
      const lang = nl === -1 ? "" : part.slice(0, nl).trim();
      const code = (nl === -1 ? part : part.slice(nl + 1)).replace(/\n$/, "");
      if (/^(md|markdown|mdx)$/i.test(lang)) {
        const snip = <MdSnippet key={`m${pi}`} src={code} q={q} files={files} />;
        nodes.push(lineTag ? <div key={`m${pi}`} {...tag(start, base, "tr-mdsnip-wrap")}>{snip}</div> : snip);
        return;
      }
      const toShell = files?.toShell;
      const block = toShell ? shellBlock(lang, code) : null;
      nodes.push(
        <div {...tag(start, base, "tr-code")} key={`c${pi}`}>
          <div className="tr-code-head">
            <span>{lang || "code"}</span>
            <span className="tr-code-acts">
              {block && toShell && <Button title="put these lines in the shell" onClick={() => toShell(block)}><SquareTerminal size={12} /> shell</Button>}
              <CopyButton title="copy code" text={code} icon={12} />
            </span>
          </div>
          <pre>{hl(code, q)}</pre>
        </div>,
      );
      return;
    }
    const lines = part.split("\n");
    let para: string[] = [];
    let paraAt = 0;
    // One level of nesting: an item indented past its list's own marker is a
    // sub-item of the item above, never a list of its own — Claude writes
    // `1.` items with `   -` bullets under them, and splitting there restarted
    // every `<ol>` at 1. `start` keeps the written number when a list resumes.
    type Sub = { ordered: boolean; start: number; items: string[]; at: number[]; to: number[] };
    let list: { ordered: boolean; start: number; indent: number; items: string[]; subs: Sub[][]; at: number[]; to: number[] } | null = null;
    const flushPara = (k: string) => {
      if (!para.length) return;
      const text = para.join("\n");
      nodes.push(<p {...tag(start + paraAt, start + paraAt + para.length - 1, "tr-p")} key={k}>{inlineDoc(text, q, k, files)}</p>);
      para = [];
    };
    const flushList = (k: string) => {
      if (!list) return;
      const L = list;
      const subList = (S: Sub, key: string) => {
        const lis = S.items.map((it, j) => (
          <li {...(lineTag && subLines ? tag(start + (S.at[j] ?? 0), start + (S.to[j] ?? 0), "") : {})} key={j}>{inlineDoc(it, q, `${key}-${j}`, files)}</li>
        ));
        return S.ordered
          ? <ol className="tr-list tr-sub" start={S.start === 1 ? undefined : S.start} key={key}>{lis}</ol>
          : <ul className="tr-list tr-sub" key={key}>{lis}</ul>;
      };
      const items = L.items.map((it, i) => (
        <li {...(lineTag ? tag(start + (L.at[i] ?? 0), start + (L.to[i] ?? 0), "") : {})} key={i}>
          {inlineDoc(it, q, `${k}i${i}`, files)}
          {(L.subs[i] ?? []).map((S, si) => subList(S, `${k}i${i}s${si}`))}
        </li>
      ));
      nodes.push(L.ordered
        ? <ol className="tr-list" start={L.start === 1 ? undefined : L.start} key={k}>{items}</ol>
        : <ul className="tr-list" key={k}>{items}</ul>);
      list = null;
    };
    for (let li = 0; li < lines.length; li++) {
      const k = `${pi}-${li}`;
      const line = (lines[li] ?? "").trimEnd();
      const aligns = line.includes("|") ? delimAligns(lines[li + 1] ?? "") : null;
      if (aligns) {
        // header row + delimiter + body rows until a line without a pipe
        flushPara(`p${k}`); flushList(`l${k}`);
        const header = rowCells(line);
        const body: string[][] = [];
        let j = li + 2;
        for (; j < lines.length && (lines[j] ?? "").includes("|"); j++) body.push(rowCells(lines[j] ?? ""));
        nodes.push(
          <MdTable key={`tw${k}`} outer={tag(start + li, start + j - 1, "tr-table-block")} header={header} body={body} aligns={aligns}
            cell={(text, r, c) => cellMd(text, q, r < 0 ? `th${k}-${c}` : `td${k}-${r}-${c}`, files)} />,
        );
        li = j - 1;
        continue;
      }
      const head = /^(#{1,6})\s+(.*)$/.exec(line);
      const bullet = /^\s*[-*+]\s+(.*)$/.exec(line);
      const ordered = /^\s*\d+[.)]\s+(.*)$/.exec(line);
      const num = /^\s*(\d+)[.)]/.exec(line);
      const indent = /^\s*/.exec(line)![0].length;
      const quote = /^>\s?(.*)$/.exec(line);
      if (head) {
        flushPara(`p${k}`); flushList(`l${k}`);
        nodes.push(<div {...tag(start + li, start + li, `tr-h tr-h${(head[1] ?? "").length}`)} data-slug={files?.slugs ? headingSlug(head[2] ?? "") : undefined} key={`h${k}`}>{inline(head[2] ?? "", q, `h${k}`, files)}</div>);
      } else if (bullet || ordered) {
        flushPara(`p${k}`);
        const isOrdered = !!ordered;
        const item = (bullet ?? ordered)?.[1] ?? "";
        const n0 = num ? Number(num[1]) : 1;
        if (list && list.items.length && indent > list.indent) {
          const n = list.items.length - 1;
          const subs = list.subs[n] ?? [];
          const last = subs[subs.length - 1];
          if (last && last.ordered === isOrdered) { last.items.push(item); last.at.push(li); last.to.push(li); }
          else subs.push({ ordered: isOrdered, start: n0, items: [item], at: [li], to: [li] });
          list.to[n] = li;
          continue;
        }
        if (list && list.ordered !== isOrdered) flushList(`l${k}`);
        list ??= { ordered: isOrdered, start: n0, indent, items: [], subs: [], at: [], to: [] };
        list.items.push(item);
        list.subs.push([]);
        list.at.push(li);
        list.to.push(li);
      } else if (quote) {
        // A run of `>` lines is ONE quote, its body markdown of its own — a
        // README hard-wraps its callouts, and a quote per line drew every
        // wrapped line as a separate boxed paragraph.
        flushPara(`p${k}`); flushList(`l${k}`);
        const body = [quote[1] ?? ""];
        let j = li + 1;
        for (let m; j < lines.length && (m = /^>\s?(.*)$/.exec((lines[j] ?? "").trimEnd())); j++) body.push(m[1] ?? "");
        nodes.push(
          <blockquote {...tag(start + li, start + j - 1, "tr-quote")} key={`q${k}`}>
            <Markdown src={body.join("\n")} q={q} files={files} />
          </blockquote>,
        );
        li = j - 1;
      } else if (!line.trim()) {
        flushPara(`p${k}`); flushList(`l${k}`);
      } else if (list && /^\s/.test(line)) {
        // An indented line straight under an item continues it — a README
        // hard-wraps its bullets, and a new paragraph there broke each one in two.
        const n = list.items.length - 1;
        const subs = list.subs[n] ?? [];
        const last = subs[subs.length - 1];
        if (last) { last.items[last.items.length - 1] += "\n" + line.trim(); last.to[last.to.length - 1] = li; }
        else list.items[n] += "\n" + line.trim();
        list.to[n] = li;
      } else {
        flushList(`l${k}`);
        if (!para.length) paraAt = li;
        para.push(line);
      }
    }
    flushPara(`pe${pi}`); flushList(`le${pi}`);
  });
  return <>{nodes}</>;
}

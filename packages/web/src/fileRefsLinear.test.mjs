/**
 * What a document can cost the phone. The reader runs `linkedImages`, `dropLayoutTags`, `headingSlug`,
 * `stripHtmlComments` and `inlineMarks` on text somebody else wrote (any README the person opens, an answer while it
 * streams in), on the thread that draws; the file finders (`refsIn`, `dropFileRef`) read prompts too. Each was a
 * regex whose time grew with the square of a run of openings that never close, `<a href="a` with its cube: 16 KB took
 * 5 s on a desktop, 64 KB would take minutes. For links and file paths plain letters were enough.
 *
 * So two things are pinned: the answers are the old regexes' own (which stand here, not in the code), on random
 * strings built from the pieces that matter and on this repo's documents; and hostile text is read in linear time.
 */
import "../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { docImageRef, dropFileRef, dropLayoutTags, headingSlug, linkedImages, parseFileRef, refsIn, stripHtmlComments, wholeFileRef } from "./fileRefs.ts";

const { Markdown, inlineMarks } = await import("./Markdown.tsx");

const attr = (attrs, name) => new RegExp(`\\b${name}="([^"]*)"`, "i").exec(attrs)?.[1];
const unescapeHtml = (s) => s.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const SEG = "[A-Za-z0-9._~@%+-]+";
const FILE_REF_SRC = `/?(?:${SEG}/)*\\.(?:claude/(?:inbox|outbox)|outbox)/${SEG}(?:/${SEG})*`;
const INLINE_RE = new RegExp("`([^`\\n]+)`|\\*\\*([^*]+)\\*\\*|\\*([^*\\s](?:[^*]*[^*\\s])?)\\*|\\[([^\\]]+)\\]\\(([^)\\s]+)\\)|(https?://[^\\s<>()\"']+)" + `|(${FILE_REF_SRC})`, "g");
const old = {
  linkedImages(text) {
    const out = [];
    for (const m of text.matchAll(/\[!\[([^\]]*)\]\(([^)\s]+)\)\]\(([^)\s]+)\)/g)) out.push({ at: m.index, end: m.index + m[0].length, alt: m[1], src: m[2], href: m[3] });
    for (const m of text.matchAll(/<a\s[^>]*?\bhref="([^"]+)"[^>]*>\s*<img\s([^>]*?)\/?>\s*<\/a>/gi)) {
      const src = attr(m[2], "src");
      if (src) out.push({ at: m.index, end: m.index + m[0].length, alt: unescapeHtml(attr(m[2], "alt") ?? ""), src: unescapeHtml(src), href: unescapeHtml(m[1]) });
    }
    const linked = out.slice();
    for (const m of text.matchAll(/<img\s([^>]*?)\/?>/gi)) {
      const src = attr(m[1], "src");
      if (!src || linked.some((l) => m.index >= l.at && m.index < l.end)) continue;
      out.push({ at: m.index, end: m.index + m[0].length, alt: unescapeHtml(attr(m[1], "alt") ?? ""), src: unescapeHtml(src), href: unescapeHtml(src) });
    }
    return out.sort((a, b) => a.at - b.at);
  },
  dropLayoutTags: (text) => text.replace(/<\/?(?:p|div|center)\b[^>]*>|<br\s*\/?>/gi, " ").trim(),
  headingSlug: (text) => text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*]/g, "").trim().toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-"),
  stripHtmlComments: (text) => text.replace(/(`+)[\s\S]*?\1|<!--[\s\S]*?-->/g, (m, tick) => tick ? m : m.replace(/[^\n]/g, "")),
  inlineMarks: (text) => Array.from(text.matchAll(INLINE_RE), (m) => {
    const [all, code, bold, italic, label, href, url, file] = m;
    return defined({ at: m.index, end: m.index + all.length, code, bold, italic, label, href, url, file });
    // Since 2027-01-01 a name with a blank in it (`review-<date>.md`) is no file; the old regex took its first half.
  }).filter((m) => !m.file || /\.\w{1,8}$/.test(m.file) || !/^\/?(?:[<{$]|\*[\w.-])/.test(text.slice(m.end))),
  parseFileRef(match) {
    const raw = match.replace(/[.,;:!?)\]]+$/, "");
    if (!raw || !/\.claude\/(?:inbox|outbox)\/|(?:^|\/)\.outbox\//.test(raw)) return null;
    const relPath = raw.slice(raw.indexOf(raw.includes(".claude/") ? ".claude/" : ".outbox/"));
    const name = relPath.split("/").pop();
    if (!name || name === "inbox" || name === "outbox") return null;
    return { raw, relPath, name, image: /\.(png|jpe?g|gif|webp|bmp|avif|heic|svg)$/i.test(name), video: /\.(mp4|webm|mov|m4v|ogv|mkv)$/i.test(name) };
  },
  wholeFileRef: (text) => new RegExp(`^(?:${FILE_REF_SRC})$`).test(text.trim()) ? old.parseFileRef(text.trim()) : null,
  refsIn(text) {
    const refs = (text.match(new RegExp(FILE_REF_SRC, "g")) ?? []).map(old.parseFileRef).filter(Boolean);
    return refs.filter((r, i) => refs.findIndex((x) => x.relPath === r.relPath) === i);
  },
  /** Every file the text names is taken out of it in turn. */
  dropFileRef: (text) => old.refsIn(text).map(({ relPath }) => {
    const lines = [];
    let hit = false;
    for (const line of text.split("\n")) {
      const cut = line.replace(new RegExp(FILE_REF_SRC, "g"), (m) => { const r = old.parseFileRef(m); return r?.relPath === relPath ? m.slice(r.raw.length) : m; });
      if (cut === line) { lines.push(line); continue; }
      hit = true;
      const tidy = cut.replace(/[ \t]{2,}/g, " ").replace(/[ \t]+([.,;:!?])/g, "$1").trimEnd();
      if (tidy.trim()) lines.push(tidy);
    }
    return hit ? lines.join("\n").trim() : text;
  }),
};
const defined = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
const now = {
  linkedImages, dropLayoutTags, headingSlug, stripHtmlComments, parseFileRef, wholeFileRef, refsIn,
  inlineMarks: (text) => Array.from(inlineMarks(text), defined),
  dropFileRef: (text) => refsIn(text).map((r) => dropFileRef(text, r.relPath)),
};

/** mulberry32: the same strings on every run. */
function random(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PIECES = {
  html: ["<a ", "<a\n", "<A ", "<a", 'href="', 'href="u"', 'href=""', 'data-href="v"', 'xhref="w"', 'HREF="z>y"', '"', "'", ">", ">", "/>", "/", " ", "\n", "x", "<img ", "<img",
    '<img src="s">', '<img alt="q&quot;" src="t" />', 'src="r"', 'src=""', 'alt="b"', "</a>", "</A>", "</a", '<a href="l"><img src="p"></a>', "[![k](g)](m)"],
  md: ["[![", "[![", "![", "[", "]", "](", ")](", "(", ")", " ", "\n", "a", "b.gif", "!", "[![k](g)](m)", "![i](j)", '<img src="p">', '<a href="l"><img src="p"></a>'],
  tags: ["<p", "<p>", '<p align="center">', "</p>", "<pre>", "<div ", "</div", "</DIV>", "<center", "<br", "<br/>", "<br />", "<br  ", ">", "/>", " ", "\n", "x", "<"],
  comments: ["<!--", "-->", "<!-- x -->", "`", "``", "`", "\n", "x", "--", ">", "<!-", " "],
  inline: ["[", "[", "]", "](", "](u)", "[a](b)", "(", ")", "!", "`", "`c`", "*", "*", "**", "**b**", "http", "https://", "http://h.x/", ":", "/", " ", "\n", "a", "b", ".", ".claude/outbox/", ".outbox/o.png", "~/r/.claude/inbox/i.md"],
  paths: ["/", "/", "//", "a", "b.c", "~", ".", ".claude/", ".claude/inbox/", ".claude/outbox/", ".outbox/", ".outbox", "outbox/", "inbox", "x.png", "y.mp4.", "...", ",", ")", " ", " ", "\n", "https://h/", "http", "é", "/.claude/outbox/z"],
};
const FOR = {
  html: ["linkedImages"], md: ["linkedImages", "headingSlug"], tags: ["dropLayoutTags"], comments: ["stripHtmlComments"],
  inline: ["inlineMarks"], paths: ["inlineMarks", "refsIn", "dropFileRef", "wholeFileRef", "parseFileRef"],
};

for (const [kind, names] of Object.entries(FOR)) for (const name of names) {
  test(`${name} answers what its old regexes did, on random ${kind} text`, () => {
    const next = random(20261227), pieces = PIECES[kind];
    let found = 0;
    for (let i = 0; i < 40_000; i++) {
      const text = Array.from({ length: 1 + Math.floor(next() * 14) }, () => pieces[Math.floor(next() * pieces.length)]).join("");
      const want = old[name](text);
      assert.deepEqual(now[name](text), want, JSON.stringify(text));
      if (Array.isArray(want) ? want.length : want !== text && want !== null) found++;
    }
    assert.ok(found > 1000, `only ${found} of the random texts held anything to find`);
  });
}

test("this repo's documents read as they did", () => {
  const root = new URL("../../../", import.meta.url);
  const docs = ["README.md", "packages/app/README.md", ...["docs/", "docs/notes/", "docs/guide/"].flatMap((d) => {
    try { return readdirSync(new URL(d, root)).filter((f) => f.endsWith(".md")).map((f) => d + f); } catch { return []; }
  })];
  let pictures = 0, links = 0, files = 0;
  for (const doc of docs) {
    const text = readFileSync(new URL(doc, root), "utf8");
    for (const part of [text, ...text.split(/\n\s*\n/)]) {
      for (const name of Object.keys(now)) assert.deepEqual(now[name](part), old[name](part), `${name} on ${doc}`);
    }
    pictures += linkedImages(text).length;
    links += Array.from(inlineMarks(text)).filter((m) => m.href).length;
    files += refsIn(text).length;
  }
  assert.ok(pictures > 0, "no document had a picture");
  // Low on purpose: the public snapshot leaves docs out and names 4 file paths where this repo names more.
  assert.ok(links > 100 && files > 0, `the documents held ${links} links and ${files} file paths`);
});

const HOSTILE = {
  linkedImages: ['<a href="a', "<a ", "<a href=", '<a href="a" ', '<a href="a">', '<a href=">', '<a href="a"> <img ', '<a href="a"><img src="a">', '<a href="a"><img src="a"></a>',
    "<img ", '<img src="', '<img src="a">', "[![", "[![a](", "[![a](b)](", "[![a](b) ", "[![a](b)](c)", '<a href="a" [![a]('],
  dropLayoutTags: ["<p ", "<div", "</p", "<br ", "<br", "<p>", " "],
  headingSlug: ["[", "![", "[a](", "[a]", "[a](b)", "!", " "],
  stripHtmlComments: ["<!--", "<!-- -->", "<!--`", "``a`", "`a"],
  inlineMarks: ["[", "![", "[a", "[a]", "[a](", "[a](b ", "[a](b", "[a](b)", "`", "`a", "`a\n", "*", "* ", "*a", "*a ", "**", "**a", "http", "https://", "http://a", "a", "a ", "a/", "/", "//", ".", "~/.claude/", ".claude/inbox/",
    ".outbox/", ".outbox//", ".outbox/a//", ".outbox/a ", "a.outbox/b/", "a.outbox/b//", "/.outbox/a", " "],
  refsIn: ["a", "a/", "/", ".", "~/.claude/", ".claude/inbox/", ".outbox/", ".outbox//", ".outbox/a//", ".outbox/a ", "a.outbox/b/", "a.outbox/b//"],
  dropFileRef: ["a", "a/", "~/.claude/", ".outbox/", ".outbox/a//", ".outbox/a ", " ", "\t "],
  wholeFileRef: ["a", "a/", "~/.claude/", ".claude/inbox/", ".outbox/", ".outbox/a/", ".outbox/a//", " "],
  parseFileRef: [".", ".,", "a", "/", ".outbox/"],
  docImageRef: ["?", "#", "a/", "../", "%20", "."],
};
const timed = {
  ...now,
  // One file taken off, as the person's tap does it, however many the text names.
  dropFileRef: (text) => dropFileRef(`.outbox/one.png ${text}`, ".outbox/one.png"),
  docImageRef: (text) => { docImageRef(`a.png${text}\nx`, "README.md"); docImageRef(`${text}.png`, "README.md"); },
};

for (const [name, fragments] of Object.entries(HOSTILE)) {
  test(`${name} reads 256 KB of hostile text in linear time`, () => {
    for (const fragment of fragments) for (const end of ["", ">", '">', ")", "]", "](", " x"]) {
      // Small first: the cubic regex fails at 8 or 16 KB, in seconds, and never gets to the size that would hang the run.
      for (const size of [8, 16, 64, 256]) {
        const text = fragment.repeat(Math.ceil((size * 1024) / fragment.length)) + end;
        const t0 = performance.now();
        timed[name](text);
        const ms = performance.now() - t0;
        assert.ok(ms < 700, `${size} KB of ${JSON.stringify(fragment)} and ${JSON.stringify(end)} took ${Math.round(ms)} ms`);
      }
    }
  });
}

test("the reader itself draws a hostile document in linear time", () => {
  const files = { docPath: "README.md", known: [], open() {} };
  const blanks = " ".repeat(64 * 1024);
  for (const src of [`# a${blanks}x`, `a${blanks}x`, `- a${blanks}x`, `> a${blanks}x`, `<p>${'<a href="a'.repeat(1600)}`, `<p>${"<p ".repeat(80_000)}`, `<p>${"<img ".repeat(50_000)}`, `a ${"<!--".repeat(64_000)}`,
    "[".repeat(256_000), "a".repeat(256_000), "~/.claude/".repeat(25_000), `\`${".outbox/a/".repeat(25_000)}!\``, `[a](${".outbox/a/".repeat(25_000)}!)`, `**${"[a](".repeat(64_000)}**`, `.outbox/${".".repeat(256_000)}x`]) {
    const t0 = performance.now();
    Markdown({ src, q: "", files });
    const ms = performance.now() - t0;
    assert.ok(ms < 700, `${src.length} characters of ${JSON.stringify(src.slice(0, 16))} took ${Math.round(ms)} ms`);
  }
});

test("a heading's anchor is the one its words give, blanks after them or not", () => {
  const linkButtons = (src) => {
    const got = [];
    const walk = (n) => {
      if (Array.isArray(n)) return n.forEach(walk);
      if (!n?.props) return;
      if (n.props.className === "md-link") got.push(n.props.children);
      walk(n.props.children);
    };
    walk(Markdown({ src, q: "", files: { docPath: "README.md", known: [], open() {} } }));
    return got.length;
  };
  assert.equal(linkButtons("# How it works  \n\n[a](#how-it-works) [b](#how-it-works-) [c](#other)\n\n##  Other\t\n"), 2);
});

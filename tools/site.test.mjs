/**
 * waterplane.dev cannot fall behind the README.
 *
 * The site's sections are generated from README.md blocks marked `<!-- site:NAME -->`
 * (scripts/site/site-lib.mjs). The generated page is committed, so a README edit without
 * `npm run site` would ship a stale site: before this, the two were kept in step by hand and
 * the site still told people to `curl` an installer URL the README had already moved.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, normalize } from "node:path";
import { build } from "../scripts/site/build-site.mjs";
import { extractBlocks, inline, parseImage, renderSection, siteHref, slug, tokenize } from "../scripts/site/site-lib.mjs";

const ROOT = new URL("..", import.meta.url).pathname;
const ctx = { repoUrl: "https://github.com/o/r", siteIds: new Set(["install"]) };
const dims = () => ({ width: 10, height: 20 });

test("site/index.html is what the README says (else: npm run site)", () => {
  const current = readFileSync(join(ROOT, "site/index.html"), "utf8");
  assert.ok(build().html === current, "site/index.html is behind README.md: run `npm run site` and commit the result");
});

// The public tree carries no film at all (they are hosted, deploy/public-media.json), and the site is not published from there.
test("every picture and film the site shows exists in the repo", () => {
  const films = readdirSync(join(ROOT, "docs/media")).some((f) => f.endsWith(".mp4"));
  for (const src of build().media) if (films || !src.endsWith(".mp4")) assert.ok(existsSync(join(ROOT, src)), src);
});

// An agent is sent to these files by the README's prompt; a moved file would be a 404 it reports as "nothing there".
test("R-content-023: every file llms.txt and docs/ideas.md send an agent to is in the repo", () => {
  const llms = readFileSync(join(ROOT, "site/llms.txt"), "utf8");
  const raw = [...llms.matchAll(/raw\.githubusercontent\.com\/waterplane-dev\/waterplane\/main\/([^\s)]+)/g)].map((m) => m[1]);
  assert.ok(raw.includes("docs/ideas.md"), "llms.txt does not link docs/ideas.md");
  const ideas = readFileSync(join(ROOT, "docs/ideas.md"), "utf8");
  const local = [...ideas.matchAll(/\]\(([^)#\s]+)(#[^)]*)?\)/g)].map((m) => normalize(join(dirname("docs/ideas.md"), m[1])));
  assert.ok(local.length > 10, "no links read out of docs/ideas.md");
  for (const f of [...raw, ...local]) assert.ok(existsSync(join(ROOT, f)), `${f} is linked for agents but is not in the repo`);
});

// The star is the person's: every text an agent reads says to ask first (R-content-023).
test("R-content-023: no text for agents tells them to star without asking", () => {
  const readme = readFileSync(join(ROOT, "README.md"), "utf8");
  assert.match(extractBlocks(readme).get("steal"), /ask me whether I want to star/);
  assert.match(readFileSync(join(ROOT, "site/llms.txt"), "utf8"), /do not star it without asking/);
  assert.match(readFileSync(join(ROOT, "deploy/agent/waterplane/SKILL.md"), "utf8"), /never set it yourself unless they ask/);
});

test("links: on-page anchors stay, other anchors and paths go to GitHub", () => {
  assert.equal(siteHref("#install", ctx), "#install");
  assert.equal(siteHref("#known-limits", ctx), "https://github.com/o/r#known-limits");
  assert.equal(siteHref("docs/install.md#x", ctx), "https://github.com/o/r/blob/main/docs/install.md#x");
  assert.equal(siteHref("https://a.b/c", ctx), "https://a.b/c");
});

test("inline: code is literal, links inside code-bearing text survive", () => {
  assert.equal(inline("a `<b>` **c** *d*", ctx), "a <code>&lt;b&gt;</code> <strong>c</strong> <em>d</em>");
  assert.equal(inline("[`x` y](docs/a.md)", ctx), '<a href="https://github.com/o/r/blob/main/docs/a.md"><code>x</code> y</a>');
});

test("slug matches GitHub's heading anchors", () => {
  assert.equal(slug("Your own buttons: plugins"), "your-own-buttons-plugins");
  assert.equal(slug("Queue it now, or schedule it"), "queue-it-now-or-schedule-it");
});

test("pictures: markdown, linked and HTML forms", () => {
  assert.deepEqual(parseImage("![a](x.svg)"), { alt: "a", src: "x.svg" });
  assert.deepEqual(parseImage('<a href="v.mp4"><img src="x.gif" width="270" alt="b"></a>'), { alt: "b", src: "x.gif" });
  assert.equal(parseImage("text ![a](x.svg)"), null);
});

test("a section: phone picture to the figure, its video caption dropped", () => {
  const md = '### Hi there\n\n<a href="v.mp4"><img src="docs/media/x.gif" alt="A"></a>\n\n*[video](v.mp4)*\n\nBody.';
  const r = renderSection("x", md, ctx, dims);
  assert.equal(r.id, "hi-there");
  assert.deepEqual(r.media, ["docs/media/x.gif"]);
  assert.match(r.html, /<figure class="phone"><img src="assets\/x.gif" width="10" height="20" loading="lazy" alt="A"><\/figure>/);
  assert.doesNotMatch(r.html, /video/);
});

test("a film with sound: folded away, silent until played, and the same page from the public repo's hosted link", () => {
  const md = (at) => `### Hear\n\n<a href="docs/media/x.mp4"><img src="docs/media/x.gif" width="270" alt="A"></a>\n\n*A short loop. [Video](docs/media/x.mp4), or [hear it](${at}).*\n`;
  const here = renderSection("hear", md("docs/media/x-sound.mp4"), ctx, dims), there = renderSection("hear", md("https://o.github.io/media/x-sound-0123456789.mp4"), ctx, dims);
  assert.match(here.html, /<details class="hear"><summary>Hear it, with sound<\/summary><video controls playsinline preload="none"[^>]* src="assets\/x-sound\.mp4">/);
  assert.doesNotMatch(here.html, /autoplay/);
  assert.equal(there.html, here.html);
  assert.deepEqual([here.media, there.media], [["docs/media/x-sound.mp4", "docs/media/x.gif"], ["docs/media/x.gif"]]);
});

test("a block without a heading is the hero, opening with a bold sentence", () => {
  const r = renderSection("intro", "**Big claim.** The rest.", ctx, dims);
  assert.match(r.html, /<h1>Big claim\.<\/h1>\n<p class="lede">The rest\.<\/p>/);
  assert.throws(() => renderSection("intro", "No lead.", ctx, dims), /bold sentence/);
});

test("what the site cannot draw is refused, naming the block", () => {
  assert.throws(() => tokenize("| a | b |\n| - | - |", "t"), /block "t": a table/);
  assert.throws(() => extractBlocks("<!-- site:a -->\nx\n"), /no matching/);
});

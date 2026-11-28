// Which CACHED file listing may answer which question (`shared/src/gallery.ts`).
// The rule is strict containment, never a broadness score — images-all-time and
// everything-4h are incomparable, and a scalar rank would serve one for the other.
import test from "node:test";
import assert from "node:assert/strict";
import {
  coversQuery, filterGalleryRows, galleryCacheKey, galleryScopeKey, pickCoveringListing,
} from "../dist/index.js";

const H = 3600;

test("kind containment: all covers everything, image and doc cover only themselves", () => {
  assert.equal(coversQuery({ kind: "all" }, { kind: "image" }), true);
  assert.equal(coversQuery({ kind: "all" }, { kind: "doc" }), true);
  assert.equal(coversQuery({ kind: "image" }, { kind: "image" }), true);
  assert.equal(coversQuery({ kind: "image" }, { kind: "doc" }), false);
  assert.equal(coversQuery({ kind: "image" }, { kind: "all" }), false);
});

test("window containment: all-time covers any window, a window covers no wider one", () => {
  assert.equal(coversQuery({ kind: "all" }, { kind: "all", since: 4 * H }), true);
  assert.equal(coversQuery({ kind: "all", since: 4 * H }, { kind: "all" }), false);
  assert.equal(coversQuery({ kind: "all", since: 24 * H }, { kind: "all", since: 4 * H }), true);
  assert.equal(coversQuery({ kind: "all", since: 4 * H }, { kind: "all", since: 24 * H }), false);
  assert.equal(coversQuery({ kind: "all", since: 4 * H }, { kind: "all", since: 4 * H }), true);
});

test("the two incomparable listings never answer for each other", () => {
  const imagesAllTime = { kind: "image" };
  const everything4h = { kind: "all", since: 4 * H };
  assert.equal(coversQuery(imagesAllTime, everything4h), false);
  assert.equal(coversQuery(everything4h, imagesAllTime), false);
});

test("pickCoveringListing prefers an exact coverage, then the freshest", () => {
  const want = { kind: "image", since: 4 * H };
  const wider = { kind: "all", since: 24 * H, savedAt: 900 };
  const exact = { kind: "image", since: 4 * H, savedAt: 100 };
  assert.equal(pickCoveringListing([wider, exact], want), exact);

  const olderExact = { kind: "image", since: 4 * H, savedAt: 10 };
  const newerExact = { kind: "image", since: 4 * H, savedAt: 20 };
  assert.equal(pickCoveringListing([olderExact, newerExact], want), newerExact);

  assert.equal(pickCoveringListing([{ kind: "doc", savedAt: 1 }], want), null);
  assert.equal(pickCoveringListing([], want), null);
});

test("filterGalleryRows cuts on mtime, kind and a case-insensitive name substring", () => {
  const now = 1_000_000_000;
  const isImage = (p) => p.endsWith(".png") || p.endsWith(".mp4");
  const rows = [
    { name: "Shot.png", relPath: "out/Shot.png", mtime: now - 1000 },
    { name: "clip.mp4", relPath: "out/clip.mp4", mtime: now - 1000 },
    { name: "notes.md", relPath: "out/notes.md", mtime: now - 1000 },
    { name: "old.png", relPath: "out/old.png", mtime: now - 10 * H * 1000 },
  ];
  const names = (want) => filterGalleryRows(rows, want, isImage, now).map((r) => r.name);

  // kind=image includes video, matching the host's own rule.
  assert.deepEqual(names({ kind: "image" }), ["Shot.png", "clip.mp4", "old.png"]);
  assert.deepEqual(names({ kind: "doc" }), ["notes.md"]);
  assert.deepEqual(names({ kind: "all", since: 4 * H }), ["Shot.png", "clip.mp4", "notes.md"]);
  assert.deepEqual(names({ kind: "all", query: "SHOT" }), ["Shot.png"]);
  assert.deepEqual(names({ kind: "all", query: "   " }), rows.map((r) => r.name)); // blank ⇒ no filter
});

test("cache keys separate the tabs, and the incomparable coverages inside one", () => {
  assert.notEqual(galleryScopeKey("all", "r1", "r1,r2"), galleryScopeKey("all", "r1", "r1,r2,r3"));
  assert.notEqual(galleryScopeKey("outbox", "r1"), galleryScopeKey("inbox", "r1"));
  const k = galleryScopeKey("outbox", "r1");
  assert.notEqual(galleryCacheKey(k, { kind: "image" }), galleryCacheKey(k, { kind: "all", since: 4 * H }));
  assert.equal(galleryCacheKey(k, { kind: "all" }), galleryCacheKey(k, { kind: "all", since: undefined }));
});

// ── Moved from scripts/e2e-gallery.mjs ──────────────────────────────
// Too generous and a stored listing answers a question it does not cover (the
// grid hides files that exist, or shows ones filtered out on purpose); too strict
// and the offline gallery is empty again.

test("a 4h listing must NOT answer 24h or all time; a wider window covers a narrower kind", () => {
  assert.equal(coversQuery({ kind: "all", since: 86400 }, { kind: "doc", since: 14400 }), true);
  assert.equal(coversQuery({ kind: "all", since: 14400 }, { kind: "all", since: 86400 }), false, "the missing rows exist, they were just never fetched");
  assert.equal(coversQuery({ kind: "image" }, { kind: "image", since: 600 }), true);
  assert.equal(coversQuery({ kind: "all", since: 600 }, { kind: "all", since: 600 }), true, "same tab, link now down");
});

test("pickCoveringListing over a mixed store: exact wins, else wider filtered locally, else freshest, else null", () => {
  const entries = [
    { kind: "all", since: undefined, savedAt: 1_000, tag: "broad-old" },
    { kind: "all", since: 14400, savedAt: 9_000, tag: "exact-new" },
    { kind: "image", since: undefined, savedAt: 8_000, tag: "images" },
  ];
  assert.equal(pickCoveringListing(entries, { kind: "all", since: 14400 })?.tag, "exact-new");
  assert.equal(pickCoveringListing(entries, { kind: "doc", since: 86400 })?.tag, "broad-old", "the 4h one cannot answer 24h");
  assert.equal(pickCoveringListing(entries, { kind: "image", since: 86400 })?.tag, "images", "saved a minute ago beats broader, saved long before");
  assert.equal(pickCoveringListing(entries, { kind: "all", since: 600 })?.tag, "exact-new", "4h answers 10m; the all-time one is older and loses the tie-break");
  assert.equal(pickCoveringListing([{ kind: "all", since: 600, savedAt: 5 }], { kind: "all" }), null, "never a best-effort guess");
  assert.equal(pickCoveringListing([], { kind: "all" }), null, "an empty cache is not an empty listing");
});

test("filterGalleryRows: the window cut drops the day-old report; kind + window + query compose", () => {
  const isImage = (p) => /\.(png|jpe?g|gif|webp|svg|heic|mp4|webm|mov)$/i.test(p);
  const NOW = 1_000_000_000;
  const rows = [
    { name: "shot.png", relPath: ".claude/outbox/shot.png", mtime: NOW - 60_000 },
    { name: "report.md", relPath: ".claude/outbox/report.md", mtime: NOW - 60_000 },
    { name: "old-report.md", relPath: ".claude/outbox/old-report.md", mtime: NOW - 90_000_000 },
  ];
  const names = (want) => filterGalleryRows(rows, want, isImage, NOW).map((f) => f.name);
  assert.deepEqual(names({ kind: "doc" }), ["report.md", "old-report.md"]);
  assert.deepEqual(names({ kind: "all", query: "REPORT" }), ["report.md", "old-report.md"]);
  assert.deepEqual(names({ kind: "doc", since: 14400, query: "report" }), ["report.md"]);
});

test("cache identity: a repo tab keys on the repo, and all time is spelled out in the key", () => {
  assert.equal(galleryScopeKey("outbox", "repo-1"), "repo-1|outbox");
  assert.equal(galleryCacheKey("repo-1|outbox", { kind: "image" }), "repo-1|outbox|image|all");
  assert.notEqual(galleryCacheKey("repo-1|outbox", { kind: "all", since: 14400 }), galleryCacheKey("repo-1|outbox", { kind: "all" }));
});

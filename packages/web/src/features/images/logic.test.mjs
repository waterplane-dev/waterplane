/**
 * The images feature's pure half: where an annotated picture is parked and
 * where closing the annotator returns to, the strip's merge/trim/drop, the
 * re-mark swap, and the gallery's cuts.
 */
import test from "node:test";
import assert from "node:assert/strict";

import {
  NEWIMG_CAP, annReturnOverlay, dropStrip, findInStrips, galleryCtxForFile, isViewable, isVideoPath, markedRef,
  mergeNewImages, newFilesToast, ocrBlock, outboxCut, panelFacts, parkLane, pasteRepeatsHeld, pasteBox, pasteRoute, swapInDraft, trimNewImages, viewableStrip,
} from "./logic.ts";
import { cleanFavs, favLabel, favsOf, isFav, withFav } from "./logic.ts";

const im = (relPath, extra = {}) => ({ name: relPath.split("/").pop(), relPath, mtime: 1, ...extra });

test("a picture is parked in the lane its path will be SENT from", () => {
  assert.equal(parkLane("session", "/r", "s1"), "s1");
  assert.equal(parkLane("session", "/r", null), "/r");
  assert.equal(parkLane("send", "/r", "s1", "/w"), "create:/w");
  assert.equal(parkLane("send", "/r", "s1", null), "create:/r");
});

test("R-plugins-071 a combined picture says what each panel is, by its place, and skips the ones nobody described", () => {
  assert.equal(panelFacts(["fenix 8", undefined, "Pixel 9"]), "panel 1: fenix 8; panel 3: Pixel 9");
  assert.equal(panelFacts([undefined, undefined]), "");
});

test("closing the annotator puts back the sheet it replaced", () => {
  assert.equal(annReturnOverlay("send", true), "send");
  assert.equal(annReturnOverlay("send", false), null);
  assert.equal(annReturnOverlay("session", true), null);
});

test("re-marking swaps the path AND its old note, nested parentheses included", () => {
  const t = "fix a.png (marked: 1 box top-left (x 12%, y 8%)) please";
  assert.equal(swapInDraft(t, "a.png", "b.png (marked: 2)"), "fix b.png (marked: 2) please");
  assert.equal(swapInDraft("no ref here", "a.png", "b.png"), null, "the caller adds it instead");
  assert.equal(markedRef("x.png"), "x.png");
  assert.equal(markedRef("x.png", "1 box"), "x.png (marked: 1 box)");
});

test("the strip merges by path, keeps arrival order, and tags the repo", () => {
  const a = mergeNewImages(new Map(), "s", "r1", [im("o/a.png"), im("o/b.png")]);
  const b = mergeNewImages(a, "s", "r1", [im("o/b.png"), im("o/c.png")]);
  assert.deepEqual(b.get("s").map((x) => x.relPath), ["o/a.png", "o/b.png", "o/c.png"]);
  assert.equal(b.get("s")[0].repoId, "r1");
  assert.notEqual(a, b);
});

test("dropping a session with no strip returns the same map (no emit)", () => {
  const m = new Map([["s", [im("a.png", { repoId: "r" })]]]);
  assert.equal(dropStrip(m, "nope"), m);
  assert.equal(dropStrip(m, "s").has("s"), false);
});

test("the persisted strip drops empties and keeps the newest CAP", () => {
  const many = Array.from({ length: NEWIMG_CAP + 5 }, (_, i) => im(`o/${i}.png`, { repoId: "r" }));
  const out = trimNewImages(new Map([["a", many], ["b", []]]));
  assert.deepEqual(Object.keys(out), ["a"]);
  assert.equal(out.a.length, NEWIMG_CAP);
  assert.equal(out.a[0].relPath, "o/5.png");
});

test("a notification's picture opens at its place in a strip, preferring the named session", () => {
  const strips = new Map([
    ["s1", [im("o/x.png", { repoId: "r" })]],
    ["s2", [im("o/y.png", { repoId: "r" }), im("o/x.png", { repoId: "r" })]],
  ]);
  assert.deepEqual(findInStrips(strips, { repoId: "r", relPath: "o/x.png" }), { sessionId: "s1", i: 0 });
  assert.deepEqual(findInStrips(strips, { repoId: "r", relPath: "o/x.png" }, "s2"), { sessionId: "s2", i: 1 });
  assert.equal(findInStrips(strips, { repoId: "other", relPath: "o/x.png" }), null);
});

test("viewable is pictures and videos; everything else is a download", () => {
  assert.equal(isViewable("a/b.PNG"), true);
  assert.equal(isViewable("a/b.mov"), true);
  assert.equal(isVideoPath("a/b.mov"), true);
  assert.equal(isViewable("a/b.zip"), false);
});

test("a file opens the gallery all-time on its outbox, named by basename when unnamed", () => {
  const c = galleryCtxForFile({ repoId: "r", relPath: ".claude/outbox/shot.png" }, "notifications");
  assert.equal(c.scope, "outbox");
  assert.equal(c.allTime, true);
  assert.equal(c.returnTo, "notifications");
  assert.equal(c.openFile.name, "shot.png");
});

test("the outbox badge's cut is its own edge and number, absent when nothing is counted", () => {
  assert.deepEqual(outboxCut({ outboxSeenAt: 5, outboxCount: 3 }), { since: 5, count: 3 });
  assert.equal(outboxCut({ outboxSeenAt: 5, outboxCount: 0 }), undefined);
  assert.equal(outboxCut({ outboxCount: 3 }), undefined);
  assert.equal(outboxCut(undefined), undefined);
});

test("text read off a photo goes in fenced and labelled, a fence inside it is out-fenced", () => {
  const b = ocrBlock("  Error: boom\nat x  ");
  assert.match(b, /^Text read off a photo .*not sent/);
  assert.ok(b.includes("\n```\nError: boom\nat x\n```\n"));
  const nested = ocrBlock("see ```js\ncode\n```");
  assert.ok(nested.includes("\n````\nsee ```js"));
});

test("a pasted file goes to the session only from its own box or from nowhere editable", () => {
  const base = { files: 1, editable: false, inCompose: false, sheet: false, annotating: false, repoId: "r" };
  assert.equal(pasteRoute(base), "route");
  assert.equal(pasteRoute({ ...base, editable: true, inCompose: true }), "route");
  // The compose box takes it even with the annotator's column beside it…
  assert.equal(pasteRoute({ ...base, editable: true, inCompose: true, sheet: true }), "route");
  // …but another sheet's field, or a bare sheet, keeps its own attach route.
  assert.equal(pasteRoute({ ...base, editable: true }), "ignore");
  assert.equal(pasteRoute({ ...base, sheet: true }), "ignore");
  // Text only, or no repo to put it in: the browser's own paste.
  assert.equal(pasteRoute({ ...base, files: 0 }), "ignore");
  assert.equal(pasteRoute({ ...base, repoId: null }), "ignore");
  // A picture being marked is never replaced by the next paste: append or leave it.
  assert.equal(pasteRoute({ ...base, inCompose: true, editable: true, annotating: true }), "ask");
  // The compose box's own onPaste took it first: never a second copy.
  assert.equal(pasteRoute({ ...base, editable: true, inCompose: true, handled: true }), "ignore");
});

test("R-tabs-026 with the start page and a session both on screen a paste goes where it was pasted, else to the session", () => {
  assert.equal(pasteBox({ inStart: true, inCompose: false, session: true }), "start");
  assert.equal(pasteBox({ inStart: false, inCompose: true, session: true }), "session");
  assert.equal(pasteBox({ inStart: false, inCompose: false, session: true }), "session");
  // The start page alone: nothing else could take it.
  assert.equal(pasteBox({ inStart: false, inCompose: false, session: false }), "start");
});

test("a rewritten markdown file moves to the strip's end; a rewritten picture stays one thumb", () => {
  const a = mergeNewImages(new Map(), "s", "r", [im("docs/a.md"), im("o/x.png"), im("docs/b.md", { changed: true })]);
  const b = mergeNewImages(a, "s", "r", [im("docs/a.md", { mtime: 2, changed: true }), im("o/x.png", { mtime: 2 })]);
  assert.deepEqual(b.get("s").map((x) => x.relPath), ["o/x.png", "docs/b.md", "docs/a.md"]);
  // New to this strip's run, then rewritten: still new, not "edited".
  assert.equal(b.get("s")[2].changed, undefined);
  assert.equal(b.get("s")[2].mtime, 2);
  const c = mergeNewImages(b, "s", "r", [im("docs/b.md", { mtime: 3, changed: true })]);
  assert.equal(c.get("s")[2].changed, true);
  // The same report twice is a no-op.
  assert.deepEqual(mergeNewImages(c, "s", "r", [im("docs/b.md", { mtime: 3, changed: true })]).get("s"), c.get("s"));
});

test("the viewer swipes the strip's pictures only, and a notification finds its place among them", () => {
  const strip = [im("docs/a.md"), im("o/x.png"), im("o/y.mp4")].map((x) => ({ ...x, repoId: "r" }));
  assert.deepEqual(viewableStrip(strip).map((x) => x.relPath), ["o/x.png", "o/y.mp4"]);
  assert.deepEqual(findInStrips(new Map([["s", strip]]), { repoId: "r", relPath: "o/x.png" }), { sessionId: "s", i: 0 });
});

test("a turn's toast counts pictures, new markdown and edited markdown apart", () => {
  assert.equal(newFilesToast([im("a.png"), im("b.png")]), "2 new images");
  assert.equal(newFilesToast([im("a.png"), im("n.md"), im("e.md", { changed: true })]), "1 new image · 1 new markdown · 1 markdown edited");
});

test("a paste of the picture already being marked is a repeat, never a second copy", () => {
  const b = (...xs) => Uint8Array.from(xs);
  assert.equal(pasteRepeatsHeld([b(1, 2, 3)], [b(1, 2, 3)]), true);
  assert.equal(pasteRepeatsHeld([b(1, 2, 3)], [b(9), b(1, 2, 3)]), true, "anywhere in the batch");
  assert.equal(pasteRepeatsHeld([b(1, 2, 4)], [b(1, 2, 3)]), false, "same size, other bytes");
  assert.equal(pasteRepeatsHeld([b(1, 2, 3), b(7)], [b(1, 2, 3)]), false, "one new picture: still asked");
  assert.equal(pasteRepeatsHeld([], [b(1)]), false);
});

// ── Favourite files ──

test("cleanFavs drops junk and folds duplicates to the first star", () => {
  assert.deepEqual(cleanFavs(null), []);
  assert.deepEqual(cleanFavs([1, null, { repoId: "r" }, { path: "a" }, { repoId: "r", path: "a.md", at: 5 }, { repoId: "r", path: "a.md", at: 9 }]),
    [{ repoId: "r", path: "a.md", at: 5 }]);
  assert.deepEqual(cleanFavs([{ repoId: "r", path: "b", at: "x" }]), [{ repoId: "r", path: "b", at: 0 }]);
});

test("withFav appends, keeps a re-star's place, and removes", () => {
  let l = withFav([], { repoId: "r", path: "a" }, true, 1);
  l = withFav(l, { repoId: "r", path: "b" }, true, 2);
  l = withFav(l, { repoId: "r", path: "a" }, true, 3);
  assert.deepEqual(l.map((f) => [f.path, f.at]), [["a", 1], ["b", 2]]);
  l = withFav(l, { repoId: "r", path: "a" }, false, 4);
  assert.deepEqual(l.map((f) => f.path), ["b"]);
});

test("favsOf is one repo's list in starring order; the same path in two repos is two favourites", () => {
  const l = [{ repoId: "x", path: "n", at: 3 }, { repoId: "r", path: "b", at: 2 }, { repoId: "r", path: "a", at: 1 }];
  assert.deepEqual(favsOf(l, "r").map((f) => f.path), ["a", "b"]);
  assert.deepEqual(favsOf(l, null), []);
  assert.equal(isFav(l, "x", "n"), true);
  assert.equal(isFav(l, "r", "n"), false);
});

test("favLabel splits name and folder", () => {
  assert.deepEqual(favLabel("docs/acronyms.md"), { name: "acronyms.md", dir: "docs" });
  assert.deepEqual(favLabel("README.md"), { name: "README.md", dir: null });
});

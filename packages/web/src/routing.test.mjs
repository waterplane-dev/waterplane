/**
 * The half of a route the URL is allowed to forget.
 *
 * `routing.ts` is pure (no DOM), so `node --test` runs it straight over the
 * TypeScript and `npm run test:unit` discovers it.
 *
 *     node --test packages/web/src/routing.test.mjs
 *
 * The case that matters is the one that lost a typed prompt: the Send sheet is
 * transient, so `routeToHash` writes no `o=` for it — but its history ENTRY
 * exists, keyed on `routeKey`. Unwinding back into it (which is exactly what
 * the annotator's return does) fires popstate, and re-deriving the overlay from
 * the hash alone read "no overlay" for a screen that plainly had one: the app
 * landed on the launcher with the words stranded in a draft nothing opens.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { FEATURE_SHEET_RE, PERSISTED_OVERLAYS, WIDE_FULL, isWideFull, featureSheetId, isFeatureSheetId, VACANT, overlayFromKey, parseHash, routeFromPop, routeKey, routeStep, routeToHash, routeToUrl, screenOfKey, setWaitingCarrier, stepKey, waitingAlias } from "./routing.ts";

test("a key names the overlay its own hash cannot", () => {
  for (const o of ["send", "pad", "image", "collage", "queue"]) {
    assert.equal(routeToHash(null, o), "", `${o} must not be in the hash`);
    assert.equal(overlayFromKey(routeKey(null, o, null)), o);
  }
});

test("round trip, with an active session and a focused repo", () => {
  for (const a of [null, "s1"]) {
    for (const r of [null, "myapp"]) {
      for (const o of [null, "send", "gallery"]) {
        assert.equal(overlayFromKey(routeKey(a, o, r)), o, `${a}|${o}|${r}`);
      }
    }
  }
});

test("a persisted overlay agrees with the hash it writes", (t) => {
  const hash = globalThis.location;
  t.after(() => { if (hash === undefined) delete globalThis.location; else globalThis.location = hash; });
  for (const o of PERSISTED_OVERLAYS) {
    globalThis.location = { hash: routeToHash("s1", o), search: "" };
    assert.equal(parseHash().overlay, waitingAlias(o) ? "waiting" : o, "an old id of the Backlog lands on it");
    assert.equal(overlayFromKey(routeKey("s1", o, null)), o);
  }
});

// ── routeFromPop: what a Back, a swipe or a `history.go` means ───────

/** The stack the annotator's return unwinds through: launcher → Send → mark. */
const SENDING = [routeKey(null, null, null), routeKey(null, "send", null), routeKey(null, "image", null)];
const at = (d, stack) => ({ navRoute: stack[d], navDepth: d });

test("unwinding into a transient sheet lands ON the sheet, not under it", () => {
  // The hash for the Send sheet carries no overlay — that is by design — so the
  // URL alone says "launcher". The prompt typed in that sheet is stranded the
  // moment this answers null.
  const r = routeFromPop(at(1, SENDING), { activeId: null, overlay: null }, SENDING);
  assert.equal(r.overlay, "send");
  assert.equal(r.depth, 1);
});

test("a persisted overlay agrees whichever way it is read", () => {
  const stack = [routeKey(null, null, null), routeKey("s1", null, null), routeKey("s1", "gallery", null)];
  const r = routeFromPop(at(2, stack), { activeId: "s1", overlay: "gallery" }, stack);
  assert.equal(r.overlay, "gallery");
  assert.equal(r.activeId, "s1");
});

test("a key this document never pushed is not trusted", () => {
  // Survived a reload in `history.state`: the entry claims a sheet whose state
  // died with the old document, so the hash wins and the sheet is not painted.
  const r = routeFromPop({ navRoute: routeKey(null, "send", null), navDepth: 1 }, { activeId: null, overlay: null }, []);
  assert.equal(r.overlay, null);
  assert.equal(r.key, routeKey(null, "send", null));
});

test("an entry that disagrees with our stack is not trusted either", () => {
  const r = routeFromPop({ navRoute: routeKey(null, "pad", null), navDepth: 1 }, { activeId: null, overlay: null }, SENDING);
  assert.equal(r.overlay, null);
});

// ── a hand-edited hash: an entry the browser made, with no key of ours ──

test("a stateless entry is adopted ONE ABOVE where we were, under its URL's key", () => {
  // Launcher at depth 0, then `location.hash = "#o=clihealth"`.
  const r = routeFromPop(null, { activeId: null, overlay: "clihealth" }, [routeKey(null, null, null)], 0);
  assert.equal(r.adopt, true);
  assert.equal(r.depth, 1);
  assert.equal(r.key, routeKey(null, "clihealth", null));
  assert.equal(r.overlay, "clihealth");
});

test("the adopted key is the one the routing effect will compute — so it pushes no twin", () => {
  // The bug: the effect compared routeKey(active, overlay, focus) against a
  // state-less entry, found it unknown, and PUSHED a copy on top. The sheet's
  // back button then unwound onto the stateless entry, whose hash re-opened it.
  const r = routeFromPop(undefined, { activeId: "s1", overlay: "gallery", focusRepo: "myapp" }, [], 2);
  assert.deepEqual([r.depth, r.key, r.activeId, r.overlay], [3, routeKey("s1", "gallery", "myapp"), "s1", "gallery"]);
  // …and once stamped, the next pop onto it is an ordinary entry of ours.
  const stack = [];
  stack[r.depth] = r.key;
  const again = routeFromPop({ navRoute: r.key, navDepth: r.depth }, { activeId: "s1", overlay: "gallery" }, stack, 3);
  assert.deepEqual([again.adopt, again.depth, again.overlay], [false, 3, "gallery"]);
});

test("a hand-edited transient overlay is adopted as the screen the hash CAN carry", () => {
  // parseHash already filtered `#o=send` to null; the key must agree with it.
  const r = routeFromPop(null, { activeId: null, overlay: null }, [routeKey(null, null, null)], 0);
  assert.equal(r.key, routeKey(null, null, null));
  assert.equal(r.overlay, null);
});

test("a keyed entry is never adopted", () => {
  const r = routeFromPop(at(1, SENDING), { activeId: null, overlay: null }, SENDING, 2);
  assert.equal(r.adopt, false);
  assert.equal(r.depth, 1);
});

test("the launcher stays the launcher", () => {
  const r = routeFromPop(at(0, SENDING), { activeId: null, overlay: null }, SENDING);
  assert.equal(r.overlay, null);
  assert.equal(r.depth, 0);
});

// ── routeStep: a tap that changes the screen — and why a close is ONE Back ──

const K = (a, o, r = null) => routeKey(a, o, r);

test("closing a sheet opened from a sheet returns to that sheet, not the session", () => {
  // The reported bug: the in-app arrow on the second sheet unwound past the
  // first to the bare session, while the gesture popped one entry. Both must
  // land on the first sheet.
  const stack = [K(null, null), K("s1", null), K("s1", "settings"), K("s1", "storage")];
  assert.deepEqual(routeStep(stack, 3, K("s1", null)), { kind: "go", delta: -1 });
});

test("closing the only sheet lands on its session, as before", () => {
  const stack = [K(null, null), K("s1", null), K("s1", "waiting")];
  assert.deepEqual(routeStep(stack, 2, K("s1", null)), { kind: "go", delta: -1 });
});

test("a sheet over the LAUNCHER closes to the sheet below on the launcher", () => {
  const stack = [K(null, null), K(null, "settings"), K(null, "apps")];
  assert.deepEqual(routeStep(stack, 2, K(null, null)), { kind: "go", delta: -1 });
});

test("a close whose entry below is another session is not a Back into it", () => {
  // s2 was opened from s1's backlog: closing s2's sheet lands on s2, which is
  // in the stack — the one-step rule does not apply across sessions.
  const stack = [K(null, null), K("s1", null), K("s1", "waiting"), K("s2", null), K("s2", "git")];
  assert.deepEqual(routeStep(stack, 4, K("s2", null)), { kind: "go", delta: -1 });
  // …and a close with nothing of this session below it is pushed.
  const lone = [K(null, null), K("s1", "waiting"), K("s2", "git")];
  assert.deepEqual(routeStep(lone, 2, K("s2", null)), { kind: "push" });
});

test("leaving a session started from a launcher sheet returns to that sheet", () => {
  // The reported bug: launcher → Backlog → start → the new session; the header
  // arrow (setActiveId(null)) unwound to the bare launcher while the gesture
  // popped one entry into the Backlog. Both must land on the Backlog.
  const stack = [K(null, null), K(null, "waiting"), K("s1", null)];
  assert.deepEqual(routeStep(stack, 2, K(null, null)), { kind: "go", delta: -1 });
  // …under a focused repo too, and past a dead step slot over the session
  const focused = [K(null, null, "app"), K(null, "waiting", "app"), K("s1", null, "app"), VACANT];
  assert.deepEqual(routeStep(focused, 3, K(null, null, "app")), { kind: "go", delta: -2 });
});

test("leaving a session never lands on a transient launcher sheet under it (NAV-2)", () => {
  // openSend then enterPending: Send is not persisted, so a Back onto it
  // reopens it emptied. The arrow searches for the bare launcher instead.
  assert.deepEqual(routeStep(["||", "|send|", "pending:1||"], 2, "||"), { kind: "go", delta: -2 });
  assert.deepEqual(routeStep([K(null, null), K(null, "send"), K("s1", null)], 2, K(null, null)), { kind: "go", delta: -2 });
  // a feature sheet is scoped to memory too, never a landing
  const f = featureSheetId("requirements", "list");
  assert.deepEqual(routeStep([K(null, null), K(null, f), K("s1", null)], 2, K(null, null)), { kind: "go", delta: -2 });
  // …and with no bare launcher below, it is pushed, never the Send
  assert.deepEqual(routeStep([K(null, "send"), K("s1", null)], 1, K(null, null)), { kind: "push" });
  // a persisted launcher sheet (and the bare launcher) still is one Back
  assert.deepEqual(routeStep([K(null, null), K(null, "git"), K("s1", null)], 2, K(null, null)), { kind: "go", delta: -1 });
});

test("R-tabs-023: the top-left button lands on the start page itself, past the sheets a close or the arrow stops at", () => {
  const L = K(null, null);
  // A plain session: exactly the header arrow's step, so Back afterwards is the same too.
  const plain = [L, K("s1", null)];
  assert.deepEqual(routeStep(plain, 1, L, true), routeStep(plain, 1, L));
  assert.deepEqual(routeStep([L, K(null, "settings"), K(null, "apps")], 2, L, true), { kind: "go", delta: -2 });
  assert.deepEqual(routeStep([L, K(null, "waiting"), K("s1", null)], 2, L, true), { kind: "go", delta: -2 });
  assert.deepEqual(routeStep([L, K("s1", null), K("s1", "waiting"), K("s1", "git")], 3, L, true), { kind: "go", delta: -3 });
  // Under a repo focus the start page is the focused one, and dead step slots go with the screen.
  assert.deepEqual(routeStep([L, K(null, null, "app"), K("s1", null, "app"), VACANT], 3, K(null, null, "app"), true), { kind: "go", delta: -2 });
});

test("leaving a session opened from another session still goes to the launcher", () => {
  const stack = [K(null, null), K("s1", null), K("s2", null)];
  assert.deepEqual(routeStep(stack, 2, K(null, null)), { kind: "go", delta: -2 });
  // a launcher sheet on a DIFFERENT focus is not where this arrow goes
  const other = [K(null, null), K(null, "waiting", "app"), K("s1", null)];
  assert.deepEqual(routeStep(other, 2, K(null, null)), { kind: "go", delta: -2 });
});

test("opening a new screen pushes; reaching one already in the stack unwinds to it", () => {
  const stack = [K(null, null), K("s1", null), K("s1", "waiting")];
  assert.deepEqual(routeStep(stack, 2, K("s1", "git")), { kind: "push" });
  assert.deepEqual(routeStep(stack, 2, K(null, null)), { kind: "go", delta: -2 });
  assert.deepEqual(routeStep(stack, 2, K("s1", "waiting")), { kind: "stay" });
});

test("a sheet closed with a step open takes the step with it", () => {
  // The file browser with a file open: the arrow on the browser itself (or a
  // close from inside the file) lands on the session, never on the browser.
  const browse = K("s1", "browse");
  const stack = [K(null, null), K("s1", null), browse, stepKey(browse, 7)];
  assert.deepEqual(routeStep(stack, 3, K("s1", null)), { kind: "go", delta: -2 });
});

test("a vacant step slot is searched past, never landed on", () => {
  const stack = [K(null, null), K("s1", null), K("s1", "browse"), VACANT, K("s1", "image")];
  // closing the image returns to the browser under the dead step
  assert.deepEqual(routeStep(stack, 4, K("s1", null)), { kind: "go", delta: -2 });
  // a vacant TOP: the screen under it is where we are
  const top = [K(null, null), K("s1", null), VACANT];
  assert.deepEqual(routeStep(top, 2, K("s1", null)), { kind: "go", delta: -1 });
  assert.deepEqual(routeStep(top, 2, K("s1", "git")), { kind: "push" });
});

test("a step key names its sheet and is never mistaken for a screen", () => {
  const browse = K("s1", "browse", "myapp");
  const k = stepKey(browse, 3);
  assert.equal(overlayFromKey(k), "browse");
  assert.equal(screenOfKey(k), browse);
  assert.notEqual(k, browse);
  assert.equal(screenOfKey(browse), browse);
});

// ── extension sheets: feature:<id>/<sheet> ──

test("featureSheetId builds and validates", () => {
  assert.equal(featureSheetId("requirements", "list"), "feature:requirements/list");
  assert.ok(isFeatureSheetId("feature:requirements/list"));
  for (const [f, sh] of [["req|x", "list"], ["req#", "list"], ["Req", "list"], ["requirements", "Lis"], ["requirements", ""], ["", "list"], ["a", "list"], ["req", "a/b"]]) {
    assert.throws(() => featureSheetId(f, sh), /not a feature sheet id/, `${f}/${sh}`);
  }
  for (const bad of ["feature:requirements", "feature:/list", "feature:requirements/", "backlog", null, 3]) assert.ok(!isFeatureSheetId(bad), String(bad));
  assert.ok(FEATURE_SHEET_RE.test("feature:ab/c"));
});

test("a feature sheet id survives the route key and is never persisted", () => {
  const o = featureSheetId("requirements", "list");
  assert.equal(overlayFromKey(routeKey("s1", o, "myapp")), o);
  assert.equal(overlayFromKey(routeKey(null, o, null)), o);
  assert.ok(!PERSISTED_OVERLAYS.has(o));
  assert.equal(routeToHash("s1", o), "#a=s1", "the hash names the session and no overlay");
});

test("a door onto a sheet lower in the stack pushes it again, so Back returns to the opener", () => {
  const lower = [K(null, null), K("s1", "tokenStats"), K("s1", "setup")];
  assert.deepEqual(routeStep(lower, 2, K("s1", "tokenStats")), { kind: "push" }, "even directly below: Back from it returns to the opener");
  const deep = [...lower, K("s1", "alwayson")];
  assert.deepEqual(routeStep(deep, 3, K("s1", "tokenStats")), { kind: "push" }, "two below: push, never unwind past the opener");
});

test("a feature sheet over the backlog closes to the backlog in one Back", () => {
  const o = featureSheetId("requirements", "list");
  const stack = [K(null, null), K("s1", null), K("s1", "waiting"), K("s1", o)];
  assert.deepEqual(routeStep(stack, 3, K("s1", null)), { kind: "go", delta: -1 }, "a close names the bare session: one Back onto the backlog");
  const back = routeFromPop({ navRoute: K("s1", o), navDepth: 3 }, { activeId: "s1", overlay: null }, stack, 2);
  assert.equal(back.overlay, o, "a pop inside our own stack restores the sheet");
});

test("a hand-edited #o=feature:… opens nothing", () => {
  globalThis.location = { hash: "#a=s1&o=feature:requirements/list" };
  try { assert.equal(parseHash().overlay, null); } finally { delete globalThis.location; }
});

test("a route keeps ?demo= — the URL is what keeps a URL-entered demo across a reload", () => {
  const had = globalThis.location;
  try {
    globalThis.location = { pathname: "/", search: "?demo=first-look", hash: "" };
    assert.equal(routeToUrl("demo-g1", null, null), "/?demo=first-look#a=demo-g1");
    assert.equal(routeToUrl(null, null, "todo"), "/?demo=first-look&repo=todo");
    globalThis.location = { pathname: "/", search: "?repo=x", hash: "" };
    assert.equal(routeToUrl(null, null, null), "/", "focus is still the route's own to drop");
  } finally {
    if (had === undefined) delete globalThis.location; else globalThis.location = had;
  }
});

// ── WIDE_FULL: which sheets take the main pane on a wide window ─────

/** The literal names of the `Overlay` union, read off the source — the type
 *  has no runtime value, and a misspelt name in the set would silently panel. */
function overlayNames() {
  const src = readFileSync(new URL("./routing.ts", import.meta.url), "utf8");
  const line = src.split("\n").find((l) => l.startsWith("export type Overlay ="));
  assert.ok(line, "the Overlay union is on one line");
  return new Set([...line.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
}

test("WIDE_FULL is a subset of the Overlay names", () => {
  const names = overlayNames();
  assert.ok(names.size > 40);
  for (const o of WIDE_FULL) assert.ok(names.has(o), `${o} is not an Overlay`);
});

test("isWideFull: the canvas and chart sheets yes, everything else a panel", () => {
  for (const o of ["swipe", "image", "clip", "collage", "tokens", "context", "repohealth", "scrollback", "git", "text", "outline"]) {
    assert.equal(isWideFull(o), true, o);
  }
  for (const o of [null, "send", "settings", "backlog", "gallery", "queue", featureSheetId("demo", "main")]) {
    assert.equal(isWideFull(o), false, String(o));
  }
});

test("pluginSettings (a plugin's Settings over the manager) is never reload-persisted", () => {
  assert.ok(!PERSISTED_OVERLAYS.has("pluginSettings"));
  assert.equal(routeToHash(null, "pluginSettings"), "");
});

test("the session's arrow lands on a sheet below that comes back WHOLE: persisted, or one that keeps its cut", async () => {
  const { noteKeptOverlay, comesBackWhole } = await import("./routing.ts");
  const L = routeKey(null, null), sc = routeKey(null, "setupcheck"), s = routeKey("s1", null);
  // before the sheet table says the Setup check keeps its cut, the arrow searches for the bare launcher
  assert.equal(comesBackWhole("setupcheck"), false);
  assert.deepEqual(routeStep([L, sc, s], 2, L), { kind: "go", delta: -2 });
  noteKeptOverlay("setupcheck");
  assert.equal(comesBackWhole("setupcheck"), true);
  assert.deepEqual(routeStep([L, sc, s], 2, L), { kind: "go", delta: -1 });
  assert.equal(comesBackWhole("send"), false, "Send reopens empty");
});

test("the Backlog's address carries its group and its repo, and a reload reads them back", (t) => {
  const had = globalThis.location;
  t.after(() => { setWaitingCarrier(() => ({})); if (had === undefined) delete globalThis.location; else globalThis.location = had; });
  setWaitingCarrier(() => ({ page: "tap", repo: "/dev/my repo & more" }));
  const hash = routeToHash("s1", "waiting");
  globalThis.location = { hash, search: "" };
  assert.deepEqual([parseHash().overlay, parseHash().waiting], ["waiting", { page: "tap", repo: "/dev/my repo & more" }]);
  assert.ok(!/w[tr]=/.test(routeToHash("s1", "backlog")), "another screen's address has neither");
  setWaitingCarrier(() => ({}));
  globalThis.location = { hash: routeToHash("s1", "waiting"), search: "" };
  assert.deepEqual(parseHash().waiting, { page: undefined, repo: undefined });
});

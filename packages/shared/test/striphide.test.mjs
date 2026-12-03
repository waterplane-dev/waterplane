import test from "node:test";
import assert from "node:assert/strict";

import {
  SESS_OFF_CAP, STRIP_SHOWN, anyStripHidden, cleanSessOff, cleanStripHide, stripHidden, stripHideNote, stripHideToast,
  stripRepoKey, withRepoHidden, withSessOff,
} from "../dist/index.js";

test("a stored value of any shape reads as a clean StripHide; junk is shown", () => {
  assert.deepEqual(cleanStripHide(null), STRIP_SHOWN);
  assert.deepEqual(cleanStripHide("x"), STRIP_SHOWN);
  assert.deepEqual(cleanStripHide({ all: "yes", repos: ["a", 3, "", "a", "b"] }), { all: false, repos: ["a", "b"] });
  assert.deepEqual(cleanStripHide({ all: true }), { all: true, repos: [] });
  assert.deepEqual(cleanSessOff(["s1", 2, "s2"]), ["s1", "s2"]);
});

test("one predicate: everywhere, this repo, or this session hides it", () => {
  const none = STRIP_SHOWN;
  assert.equal(stripHidden(none, [], "s1", "r1"), false);
  assert.equal(stripHidden({ all: true, repos: [] }, [], "s1", "r1"), true);
  assert.equal(stripHidden({ all: false, repos: ["r1"] }, [], "s1", "r1"), true);
  assert.equal(stripHidden({ all: false, repos: ["r1"] }, [], "s1", "r2"), false);
  assert.equal(stripHidden({ all: false, repos: ["r1"] }, [], "s1", undefined), false);
  assert.equal(stripHidden(none, ["s1"], "s1", "r2"), true);
  assert.equal(stripHidden(none, ["s1"], "s2", "r2"), false);
});

test("a repo is named by folder, with the twin part when there is one", () => {
  assert.equal(stripRepoKey({ repoName: "app" }), "app");
  assert.equal(stripRepoKey({ repoName: "app", where: "garmin/" }), "garmin/app");
});

test("adding is idempotent and the session list is capped, newest kept", () => {
  const h = withRepoHidden(STRIP_SHOWN, "r1");
  assert.equal(withRepoHidden(h, "r1"), h);
  let l = [];
  for (let i = 0; i < SESS_OFF_CAP + 5; i++) l = withSessOff(l, `s${i}`);
  assert.equal(l.length, SESS_OFF_CAP);
  assert.equal(l.at(-1), `s${SESS_OFF_CAP + 4}`);
  assert.equal(l[0], "s5");
  assert.deepEqual(withSessOff(["a"], "a"), ["a"]);
});

test("the Settings note says what is off; the reset is offered only when something is", () => {
  assert.equal(anyStripHidden(STRIP_SHOWN, []), false);
  assert.equal(anyStripHidden(STRIP_SHOWN, ["s"]), true);
  assert.equal(stripHideNote(STRIP_SHOWN, []), "", "the cant line alone says it; no second sentence");
  assert.match(stripHideNote({ all: true, repos: ["r"] }, []), /every session of every repo/);
  assert.equal(stripHideNote({ all: false, repos: ["a", "b"] }, ["s1", "s2"]),
    "Hidden in a, b; hidden in 2 sessions on this phone. Files a turn makes are still in Images & documents.");
});

test("every remembered answer's receipt names the way back; clearing remembers nothing", () => {
  for (const s of ["session", "repo", "all"]) assert.match(stripHideToast(s, "waterplane"), /Settings › Look and feel › new files strip/);
  assert.doesNotMatch(stripHideToast("clear", "x"), /Settings/);
  assert.match(stripHideToast("repo", "waterplane"), /every waterplane session/);
});

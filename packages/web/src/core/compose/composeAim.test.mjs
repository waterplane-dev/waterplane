/**
 * Where the compose bar's words go (`composeAim.ts`): an `other` aim whose
 * session has gone REFUSES — it never falls back to the session on screen.
 */
import test from "node:test";
import assert from "node:assert/strict";

import { aimedSessionOf, composeAimOf, composeSendSeed, screenAim } from "./composeAim.ts";
import { WHERE_UNPICKED_TOAST, whereGoneToast } from "../../composeSend.ts";

const here = { id: "s1", cwd: "/r/a", running: true, title: "here" };
const there = { id: "s2", cwd: "/r/b", running: true, title: "there" };
const gone = { id: "s3", cwd: "/r/c", running: false, title: "gone one" };
const all = [here, there, gone];

test("composeAimOf: nothing on screen refuses silently", () => {
  assert.deepEqual(composeAimOf(null, "this", null, all), { refuse: "" });
});

test("composeAimOf: this / new", () => {
  assert.deepEqual(composeAimOf(here, "this", "s2", all), { target: { kind: "session", sessionId: "s1", cwd: "/r/a" } });
  assert.deepEqual(composeAimOf(here, "new", null, all), { target: { kind: "repo", cwd: "/r/a" } });
});

test("composeAimOf: other — picked and running, unpicked, closed, unknown", () => {
  assert.deepEqual(composeAimOf(here, "other", "s2", all), { target: { kind: "session", sessionId: "s2", cwd: "/r/b" } });
  assert.deepEqual(composeAimOf(here, "other", null, all), { refuse: WHERE_UNPICKED_TOAST });
  assert.deepEqual(composeAimOf(here, "other", "s3", all), { refuse: whereGoneToast("gone one") });
  assert.deepEqual(composeAimOf(here, "other", "nope", all), { refuse: whereGoneToast(null) });
});

test("aimedSessionOf: only a running session an `other` aim names", () => {
  assert.equal(aimedSessionOf("other", "s2", all), there);
  assert.equal(aimedSessionOf("other", "s3", all), null);
  assert.equal(aimedSessionOf("other", null, all), null);
  assert.equal(aimedSessionOf("this", "s2", all), null);
  assert.equal(aimedSessionOf("new", "s2", all), null);
});

test("screenAim: `+ later` arms when-free into a new session; otherwise the repo's memory", () => {
  const mem = { "/r/a": { mode: "idle", at: 1 } };
  assert.deepEqual(screenAim({ later: true, pending: false }, mem, "/r/a"), { mode: "idle", where: "new" });
  assert.deepEqual(screenAim({ later: false, pending: false }, {}, "/r/a"), { mode: "now", where: "this" });
  assert.deepEqual(screenAim({ later: false, pending: false }, {}, undefined), { mode: "now", where: "this" });
  assert.equal(screenAim({ later: false, pending: true }, mem, "/r/a").where, "this");
});

test("screenAim: a repo left on when-free comes back armed that way", () => {
  assert.equal(screenAim({ later: false, pending: false }, { "/r/a": { mode: "idle", at: 1 } }, "/r/a").mode, "idle");
});

test("composeSendSeed: seeded to the aim, an empty box is one empty prompt", () => {
  const aim = composeAimOf(here, "other", "s2", all);
  assert.deepEqual(composeSendSeed({ compose: "", aim, active: here, repo: { id: "r1" }, recalled: null }),
    { prompts: [""], target: { kind: "session", sessionId: "s2", cwd: "/r/b" }, cwdHint: "/r/a", repoId: "r1", origin: "here" });
});

test("composeSendSeed: an aim that refuses falls back to the session on screen", () => {
  const aim = composeAimOf(here, "other", "s3", all);
  const seed = composeSendSeed({ compose: "words", aim, active: here, repo: null, recalled: null });
  assert.deepEqual(seed.target, { kind: "session", sessionId: "s1", cwd: "/r/a" });
  assert.deepEqual(seed.prompts, ["words"]);
  assert.equal(seed.repoId, null);
  assert.equal("when" in seed, false);
});

test("composeSendSeed: a recalled WHEN rides, and anything but now is SAID in the origin", () => {
  const aim = composeAimOf(here, "this", null, all);
  const now = composeSendSeed({ compose: "w", aim, active: here, repo: { id: "r1", repoName: "alpha" }, recalled: { kind: "now" } });
  assert.deepEqual(now.when, { kind: "now" });
  assert.equal(now.origin, "here");
  const idle = composeSendSeed({ compose: "w", aim, active: here, repo: { id: "r1", repoName: "alpha" }, recalled: { kind: "idle" } });
  assert.match(idle.origin, /^here · .*alpha/);
  const bare = composeSendSeed({ compose: "w", aim, active: here, repo: null, recalled: { kind: "idle" } });
  assert.match(bare.origin, /^here · .*\ba\b/, "no repo known: the cwd's base name");
});

import assert from "node:assert/strict";
import test from "node:test";
import { NOTE_MAX } from "../shared/wire.mts";
import { deeperFailure, FIRST, madeNow, onChapter, readChoices, spanOf, spansFor, tickedRepos, toMake, toggleAspect, toggleRepo, whyNot, makeFailure, sameChoices } from "./formLogic.ts";

const P = [{ id: "a", name: "a", turns: 3, commits: 1 }, { id: "b", name: "b", turns: 1, commits: 0 }];
const S = { job: { state: "idle" }, episodes: [], last: FIRST, daily: { on: false, at: "07:00" }, writers: [], voiceWhy: null };

test("every project is ticked until one is taken out, and all of them ticked again is every project", () => {
  assert.deepEqual(tickedRepos(FIRST, P), ["a", "b"]);
  const one = toggleRepo(FIRST, P, "a");
  assert.deepEqual(one.repos, ["b"]);
  assert.equal(toggleRepo(one, P, "a").repos, null);
  assert.deepEqual(tickedRepos(toggleRepo(one, P, "b"), P), [], "none is none, not all");
});

test("the last episode's projects without work now do not leave an empty choice", () => {
  assert.deepEqual(tickedRepos({ ...FIRST, repos: ["gone"] }, P), ["a", "b"]);
  assert.deepEqual(tickedRepos({ ...FIRST, repos: ["gone", "b"] }, P), ["b"]);
});

test("a topic goes in and out, and the order stays the screen's", () => {
  const c = toggleAspect({ ...FIRST, aspects: ["challenges"] }, "built");
  assert.deepEqual(c.aspects, ["built", "challenges"]);
  assert.deepEqual(toggleAspect(c, "built").aspects, ["challenges"]);
});

test("\"since the last episode\" is offered once there is one", () => {
  assert.equal(spansFor(false).includes("last"), false);
  assert.deepEqual([spanOf(FIRST, false), spanOf(FIRST, true)], ["yesterday", "last"]);
});

test("why it cannot be made, in the order a person can do something about it", () => {
  const not = (c, projects = P, s = S, linked = true) => whyNot({ ...FIRST, ...c }, projects, s, linked);
  assert.equal(not({}), null);
  assert.equal(not({}, null), null, "not known yet is no refusal");
  assert.match(not({}, P, S, false), /no connection/);
  assert.match(not({}, P, { ...S, job: { state: "running", what: "deeper" } }), /^One at a time: a chapter/);
  assert.match(not({}, P, { ...S, job: { state: "running", what: "episode" } }), /^One at a time: an episode/);
  assert.equal(not({}, P, { ...S, writers: [{ choice: "best", name: "Nobody right now", goes: "It writes elsewhere.", price: null }] }), "It writes elsewhere.");
  assert.match(not({}, []), /^Nothing was finished/);
  assert.match(not({ repos: [] }), /one project/);
  assert.match(not({ aspects: [] }), /one topic/);
  assert.match(not({ note: "x".repeat(NOTE_MAX + 3) }), /3 characters too long/);
});

test("what is sent: every project as null, the shown time, the note without its edges", () => {
  assert.deepEqual(toMake({ ...FIRST, repos: ["a", "b", "gone"], note: " why the tide \n" }, P, false), { ...FIRST, span: "yesterday", repos: null, note: "why the tide" });
  assert.deepEqual(toMake({ ...FIRST, repos: ["b"] }, P, true).repos, ["b"]);
  assert.deepEqual(toMake({ ...FIRST, repos: ["b"] }, null, true).repos, ["b"], "a list that never came does not change the choice");
});

test("kept choices are read back whole or not at all", () => {
  assert.deepEqual(readChoices(JSON.parse(JSON.stringify(FIRST))), FIRST);
  assert.deepEqual(readChoices({ ...FIRST, aspects: ["built", "nonsense"] }).aspects, ["built"]);
  for (const v of [null, "x", {}, { ...FIRST, minutes: 7 }, { ...FIRST, span: "year" }, { ...FIRST, note: 3 }, { ...FIRST, repos: undefined }]) assert.equal(readChoices(v), null);
});

test("a failed episode is said beside \"New episode\", a failed chapter only on its chapter", () => {
  const failed = (what, on) => ({ state: "failed", why: "no", at: 1, what, on });
  const deeper = failed("deeper", { episodeId: "e", key: "k", question: "why?" });
  assert.deepEqual(makeFailure(failed("episode")), { why: "no", at: 1 });
  assert.equal(makeFailure(deeper), null, "also with nothing asked on this phone: what stands beside it makes a paid episode");
  assert.equal(makeFailure({ state: "idle" }), null);
  assert.deepEqual(deeperFailure(deeper, "e", "k"), { why: "no", question: "why?" });
  for (const [job, id, key] of [[deeper, "e", "other"], [deeper, "other", "k"], [failed("episode"), "e", "k"], [{ state: "idle" }, "e", "k"]]) assert.equal(deeperFailure(job, id, key), null);
});

test("the draft may go only when the desktop's last choices are the ones sent", () => {
  const c = { span: "week", repos: ["a"], aspects: ["built"], minutes: 5, voices: "one", writer: "best", note: "n" };
  assert.ok(sameChoices(c, { note: "n", writer: "best", voices: "one", minutes: 5, aspects: ["built"], repos: ["a"], span: "week" }));
  for (const other of [{ note: "" }, { repos: null }, { span: "last" }, { aspects: [] }]) assert.ok(!sameChoices(c, { ...c, ...other }));
});

test("an episode made just now says so on its card until the next one is made, and not once it is removed", () => {
  const e = (id, madeAt) => ({ id, madeAt }), st = (job, ...episodes) => ({ ...S, job, episodes });
  const making = { state: "running", what: "episode", since: 10 }, idle = { state: "idle" };
  assert.equal(madeNow(null, st(making, e("old", 5)), st(idle, e("new", 12), e("old", 5))), "new");
  assert.equal(madeNow(null, st(making, e("old", 5)), st(idle, e("old", 5))), null, "it only got its sound, or the job came to nothing");
  assert.equal(madeNow("new", st(idle, e("new", 12)), st(idle, e("new", 12))), "new");
  assert.equal(madeNow("new", st(idle, e("new", 12), e("old", 5)), st(idle, e("old", 5))), null, "removed");
  assert.equal(madeNow("new", st(idle, e("new", 12)), st(making, e("new", 12))), null, "the next one is being made");
});

test("a running question is said on its chapter only while that is unfolded, else at the top", () => {
  const job = { state: "running", what: "deeper" }, asked = { on: "e#k", id: "e" };
  assert.equal(onChapter(job, asked, "e#k", "e"), true);
  for (const [j, a, open, id] of [[job, asked, null, "e"], [job, null, "e#k", "e"], [job, asked, "e#k", "other"], [{ ...job, what: "episode" }, asked, "e#k", "e"], [{ state: "idle" }, asked, "e#k", "e"]]) assert.equal(onChapter(j, a, open, id), false);
});

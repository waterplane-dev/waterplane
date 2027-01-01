// The start page's list of words (`shared/routewords.ts`, R-prompts-011): what a line may say, and what words then mean.
import test from "node:test";
import assert from "node:assert/strict";
import { ROUTE_WORDS_DEFAULT, addRouteWords, parseRouteWords, routeByWords, routeWord, unknownRouteRepos } from "../dist/index.js";

const world = {
  repos: [
    { id: "wp", names: ["waterplane", "seaplane"] }, { id: "game", names: ["waterplane-game"] }, { id: "pic", names: ["PictureApp"] },
    { id: "o1", names: ["ontology"] }, { id: "o2", names: ["ontology"] },
  ],
  sessions: [{ id: "s1", title: "Garmin SDK version check", repoId: "pic" }, { id: "s2", title: "Tests", repoId: "pic" }],
};
const NOW = Date.UTC(2026, 11, 28, 18, 0);
const read = (text, list = ROUTE_WORDS_DEFAULT, now = NOW) => routeByWords(text, parseRouteWords(list), world, { now, tz: "Etc/UTC" });

test("R-prompts-011: the built-in list is usable whole, and plain words start now in no repo", () => {
  assert.deepEqual(parseRouteWords(ROUTE_WORDS_DEFAULT).bad, []);
  assert.deepEqual(read("make the title larger"), { do: "run", repoIds: [], sure: false, when: "now" });
});

test("R-prompts-011: a repo's own name counts, as typed or dictated, by either name; the longer name wins", () => {
  for (const t of ["Waterplane: larger font", "in the seaplane repo", "waterplane is slow"]) assert.deepEqual([read(t).repoIds, read(t).sure], [["wp"], true], t);
  for (const t of ["the picture app crashes", "picture-app crashes", "PictureApp crashes"]) assert.deepEqual(read(t).repoIds, ["pic"], t);
  assert.deepEqual(read("waterplane game: more levels").repoIds, ["game"]);
  assert.equal(read("waterplanes are nice").sure, false, "inside another word");
});

test("R-prompts-011: words that fit two repos pick neither and offer both", () => {
  const r = read("waterplane and the picture app");
  assert.deepEqual([r.sure, r.repoIds.toSorted()], [false, ["pic", "wp"]]);
  assert.deepEqual(read("ontology editor").repoIds, ["o1", "o2"]);
  assert.equal(read("ontology editor").sure, false);
});

test("R-prompts-011: the person's words: whole, any case, a hyphen for a blank, an open end, a regex; a name beats them", () => {
  const list = "waterplane: vault, live desktop\nPictureApp: galler*, /\\balbum \\d+\\b/";
  assert.deepEqual(read("The VAULT card", list).repoIds, ["wp"]);
  assert.deepEqual(read("live-desktop is black", list).repoIds, ["wp"]);
  assert.equal(read("vaulted ceiling", list).sure, false);
  assert.deepEqual(read("both galleries", list).repoIds, ["pic"]);
  assert.deepEqual(read("open album 12", list).repoIds, ["pic"]);
  const both = read("picture app: a vault", list);
  assert.deepEqual([both.sure, both.repoIds[0]], [true, "pic"]);
});

test("R-prompts-011: an open session named in the words brings its repo; a one-word title never does", () => {
  const r = read("tell the garmin sdk version check to go on");
  assert.deepEqual([r.sessionId, r.repoIds, r.sure], ["s1", ["pic"], true]);
  assert.equal(read("run the tests").sessionId, undefined);
});

test("R-prompts-011: later, in English and German, with or without an hour", () => {
  const at = (t, now) => { const r = read(t, undefined, now); return [r.when, r.at]; };
  assert.deepEqual(at("tonight run the tests"), ["at", "2026-12-28T20:00"]);
  assert.deepEqual(at("run the tests tonight", Date.UTC(2026, 11, 28, 21)), ["at", "2026-12-29T20:00"], "that hour is over today");
  assert.deepEqual(at("tonight at 9 run the tests"), ["at", "2026-12-28T21:00"]);
  assert.deepEqual(at("tomorrow at 7:30 run the tests"), ["at", "2026-12-29T07:30"]);
  assert.deepEqual(at("Morgen früh um 6 Uhr die Tests"), ["at", "2026-12-29T06:00"]);
  assert.deepEqual(at("heute Abend die Tests"), ["at", "2026-12-28T20:00"]);
  assert.deepEqual(at("every morning at 8 check the logs"), ["repeat", "2026-12-29T08:00"]);
  assert.equal(at("do it when it’s free")[0], "free", "a phone's own apostrophe");
  assert.equal(at("add this to the backlog: a dark theme")[0], "backlog");
  assert.equal(at("before the weekly reset, sweep the repo")[0], "reset");
});

test("R-prompts-011: text about a later or a model is not an order", () => {
  for (const t of ["the chip says tomorrow although it is today", "my words went to the backlog and did not start", "the button at 3 is broken", "almost every day I see this error"]) assert.equal(read(t).when, "now", t);
  assert.equal(read("check this with fable before you build").model, undefined);
  assert.equal(read("start this with fable").model, "fable");
});

test("R-prompts-011: a build and a screen", () => {
  assert.equal(read("build the app").do, "build");
  assert.deepEqual([read("how much of my week is left").do, read("how much of my week is left").screen], ["open", "usage"]);
});

test("R-prompts-011: a line that cannot be used is named with its reason, and the rest works", () => {
  const { rules, bad } = parseRouteWords("# a comment\nno colon here\n@later: soon\n@open kitchen: food\nwp: ok, /(/, /(a+)+b/, /x*/, !!\n: x");
  assert.deepEqual(rules.map((r) => [r.target, r.words.map((w) => w.text)]), [["wp", ["ok"]]]);
  assert.deepEqual(bad.map((b) => b.line), [2, 3, 4, 5, 5, 5, 5, 6]);
  assert.ok(bad.every((b) => b.why));
  assert.equal(typeof routeWord("/a,b/"), "object");
  assert.deepEqual(parseRouteWords("wp: /a{1,2}c/, d").rules[0].words.map((w) => w.text), ["/a{1,2}c/", "d"], "a comma inside a regex");
});

test("a line for a repo that is not here is named", () => {
  assert.deepEqual(unknownRouteRepos(parseRouteWords("Picture App: x\nold-shop: y\n@free: z"), world.repos), ["old-shop"]);
});

test("added words go behind a repo's own, every other line stays as written", () => {
  const was = "# mine\nwaterplane: vault,\n\n@free: idle\n";
  const now = addRouteWords(was, [{ target: "Waterplane", words: ["tabs"] }, { target: "PictureApp", words: ["album", "frame*"] }, { target: "x", words: [] }]);
  assert.equal(now, "# mine\nwaterplane: vault, tabs\nPictureApp: album, frame*\n\n@free: idle\n");
  assert.match(addRouteWords(ROUTE_WORDS_DEFAULT, [{ target: "a", words: ["b"] }]), /invoice\*\na: b\n\n# When it runs/, "on top, over the lines for time");
  assert.equal(addRouteWords("", [{ target: "a", words: ["b"] }]), "a: b\n");
  assert.equal(addRouteWords("a:", [{ target: "a", words: ["b"] }]), "a: b\n");
});

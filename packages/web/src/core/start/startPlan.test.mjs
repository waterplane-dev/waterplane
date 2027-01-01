/**
 * What one tap on the start page's button does and every sentence around it (`startPlan.ts`): the words and the tap
 * read one plan.
 *
 *     node --test packages/web/src/core/start/startPlan.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { NO_CHOICES, atWhen, settle } = await import("./startLogic.ts");
const { WHICH_REPO, filedWords, noRepoWords, otherWays, ownInput, planLabel, planMeaning, planOf, sessionName, shownNext, startChips, startNote, startOffer, startedWords } = await import("./startPlan.ts");
const { PARK_REFUSED } = await import("./startSend.ts");

const repo = (id) => ({ id, repo: id, repoName: id, worktreePath: `/dev/${id}`, branch: "main", isPrimary: true });
const facts = (over = {}) => ({ repos: [repo("a"), repo("b")], sessions: [{ id: "s1", title: "sdk check", cwd: "/dev/a", running: true }],
  launch: { model: "opus", effort: "medium" }, models: ["opus"], text: "make it blue", files: 0, builds: () => null, noRepos: "none", ...over });
const ch = (over = {}) => ({ ...NO_CHOICES, repos: { v: ["a"], by: "words" }, ...over });
const names = { repoName: (d) => d.split("/").pop(), sessionTitle: () => "sdk check", buildName: () => "Android app", repoById: (id) => id };
const label = (c, f = facts(), offline = false) => planLabel(planOf(c, f), names, { offline });
const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(9, 0, 0, 0);

test("R-tabs-024 the button names what the tap does", () => {
  assert.match(label(ch()), /in a$|in a\b/);
  assert.match(label(ch({ session: { v: "s1", by: "words" } })), /sdk check/);
  assert.match(label(ch({ when: { v: atWhen(at.getTime()), by: "words" } })), /^Save for /);
  assert.equal(label(ch({ when: { v: { kind: "backlog" }, by: "words" } })), "Add to a's backlog");
  assert.equal(label(ch({ act: { v: "open", by: "words" }, screen: "schedules" })), "Open what starts by itself");
  assert.equal(label(ch({ act: { v: "open", by: "words" }, screen: "gallery" })).endsWith(" of a"), true);
  assert.equal(label(ch({ act: { v: "build", by: "words" } }), facts({ builds: () => [{ id: "apk" }] })), "Run Android app", "the send sheet's own word for a build button");
});

test("R-tabs-024 a tap on what is missing opens that choice instead of doing nothing", () => {
  assert.deepEqual(planOf(NO_CHOICES, facts()), { do: "pick", what: "repo" });
  assert.deepEqual(planOf(ch(), facts({ text: "  " })), { do: "pick", what: "words" });
  assert.deepEqual(planOf(ch({ when: { v: { kind: "time" }, by: "words" } }), facts()), { do: "pick", what: "when" });
  assert.equal(label(NO_CHOICES), "Pick the repo");
});

test("R-tabs-024 with no repo on this phone nothing is asked for, and an empty desktop is claimed only once it was heard", () => {
  assert.match(noRepoWords("unread", false), /^The list of repos comes once the desktop is reached\. Your words stay in the box\.$/);
  assert.match(noRepoWords("unread", true), /^Waiting for the desktop's list/);
  assert.match(noRepoWords("empty", false), /^No repos on this desktop yet/);
  assert.match(noRepoWords("rows", true), /hidden on this phone/);
  const f = facts({ repos: [], sessions: [], noRepos: noRepoWords("unread", false) }), p = planOf(NO_CHOICES, f);
  assert.deepEqual(p, { do: "wait", why: f.noRepos });
  assert.equal(label(NO_CHOICES, f, true), "No repo to pick yet");
  for (const offline of [true, false]) assert.deepEqual(startNote(NO_CHOICES, p, { offline, status: { kind: "answered" } }), { tone: "plain", text: f.noRepos, repos: false });
  assert.deepEqual(startChips(NO_CHOICES, p, f), []);
});

test("a build with a form, several builds or a later start open the build screen; a repeat opens the send sheet on its first time", () => {
  const b = ch({ act: { v: "build", by: "words" } });
  assert.equal(planOf(b, facts({ builds: () => [{ id: "x", params: [{}] }] })).do, "builds");
  assert.equal(planOf(b, facts({ builds: () => [{ id: "x" }, { id: "y" }] })).do, "builds");
  assert.equal(planOf(b, facts()).do, "builds", "never listed");
  assert.equal(planOf({ ...b, when: { v: { kind: "idle" }, by: "words" } }, facts({ builds: () => [{ id: "x" }] })).do, "builds");
  const r = planOf(ch({ when: { v: { kind: "repeat" }, by: "words" } }), facts());
  assert.equal(r.do, "sheet");
  assert.equal(r.intent.when.kind, "at", "never opened on now");
});

test("R-tabs-026 a picture alone is enough, and goes into one repo", () => {
  assert.equal(planOf(ch(), facts({ text: "", files: 1 })).do, "send");
  const two = planOf(ch({ repos: { v: ["a", "b"], by: "words" } }), facts({ files: 1 }));
  assert.equal(two.do, "pick");
  assert.match(two.why, /one repo/);
  assert.equal(planOf(ch({ repos: { v: ["a", "b"], by: "words" } }), facts()).intent.target.kind, "repos");
});

test("the send goes out as the send sheet's own intent, its model already chosen", () => {
  const p = planOf(ch({ launch: { v: { model: "sonnet" }, by: "you" } }), facts());
  assert.deepEqual(p.intent, { prompts: ["make it blue"], target: { kind: "repo", cwd: "/dev/a", launch: { model: "sonnet" } }, when: { kind: "now" }, sequential: false, launchChosen: true });
});

const note = (c, o) => startNote(c, planOf(c, facts()), { offline: false, typing: false, ...o });
test("R-tabs-025 one sentence for every state: unsure, still typing, offline", () => {
  assert.deepEqual(note(NO_CHOICES), { tone: "ask", text: WHICH_REPO, repos: true });
  assert.equal(note(NO_CHOICES, { typing: true }), null, "nothing is asked while words are still coming");
  assert.equal(note(ch()), null, "the chips say it");
  assert.match(note(ch({ repos: { v: ["a"], by: "default" } }), { offline: true }).text, /used last/);
  assert.equal(note(ch({ repos: { v: ["a"], by: "you" } }), { offline: true }), null);
  assert.equal(note(NO_CHOICES, { offline: true }).repos, true);
});

test("chips: one per answer that means something", () => {
  const kinds = (c, f = facts()) => startChips(c, planOf(c, f), f).map((x) => x.kind);
  assert.deepEqual(kinds(ch()), ["repo", "session", "when", "model"]);
  assert.deepEqual(kinds(ch({ session: { v: "s1", by: "words" } })), ["repo", "session", "when"], "a session has its own model");
  assert.deepEqual(kinds(ch({ when: { v: { kind: "backlog" }, by: "words" } })), ["repo", "when"]);
  assert.deepEqual(kinds(ch({ act: { v: "open", by: "words" }, screen: "usage" })), ["act"]);
  assert.deepEqual(kinds({ ...NO_CHOICES, when: { v: { kind: "idle" }, by: "words" } }), ["when"], "a time that was understood shows before the repo is known");
  assert.deepEqual(kinds(NO_CHOICES), []);
});

test("a session goes by its tab name, as in the list below; a folder's own title only until it has one", () => {
  const f = facts({ sessions: [{ id: "s1", title: "a \u00b7 main", tabTitle: "Red edge", cwd: "/dev/a", running: true }, { id: "s2", title: "a \u00b7 main", cwd: "/dev/a", running: true }] });
  const chip = (id) => { const c = ch({ session: { v: id, by: "words" } }); return startChips(c, planOf(c, f), f).find((x) => x.kind === "session").label; };
  assert.equal(chip("s1"), "Red edge");
  assert.equal(chip("s2"), "a");
  assert.equal(sessionName(f.sessions[0], f.repos), "Red edge");
  assert.equal(sessionName({ id: "s3", title: "a \u00b7 main", cwd: "/dev/a/docs", running: true }, f.repos), "a", "in a folder of the repo too");
});

test("several repos are all named, on the chip and on the backlog receipt", () => {
  const c = ch({ repos: { v: ["a", "b"], by: "words" } });
  const chip = startChips(c, planOf(c, facts()), facts()).find((x) => x.kind === "repo");
  assert.deepEqual([chip.label, chip.wrap], ["a and b", true]);
  assert.match(filedWords(["a", "b", "c"], false), /backlog of a, b and c\. Nothing started\.$/);
});

test("R-tabs-024 a tap is held back after any change of the button that the person did not make, and after none they did", () => {
  const see = (was, c, now, f = facts(), text = "make it blue", standIn) => shownNext(was, planMeaning(planOf(settle(c, f, standIn), f)), ownInput(text, c), now);
  const first = see(null, NO_CHOICES, 10);
  assert.equal(first.at, 0, "the first look is no change");
  // A suggestion lands.
  const filled = see(first, ch(), 20);
  assert.equal(filled.at, 20);
  assert.equal(see(filled, ch(), 30).at, 20, "drawn again, nothing new on it");
  // The link drops, and the repo used last stands in for the one that was still open.
  assert.equal(see(first, NO_CHOICES, 40, facts(), "make it blue", "b").at, 40);
  // The session they chose closes: the same tap would open a new one.
  const mine = ch({ session: { v: "s1", by: "you" } }), into = see(filled, mine, 50);
  assert.equal(into.at, 0, "their own tap");
  assert.equal(see(into, mine, 60, facts({ sessions: [] })).at, 60);
  // Their own words or time: the button follows the finger.
  assert.equal(see(filled, NO_CHOICES, 70, facts(), "make it blue and").at, 0);
  assert.equal(see(filled, ch({ when: { v: { kind: "idle" }, by: "you" } }), 80).at, 0);
});

test("receipts say what happened, offline what will", () => {
  assert.equal(startedWords("a", false), "Started in a.");
  assert.match(startedWords("a", true), /^Waits to be sent/);
  assert.match(filedWords(["a"], false), /backlog of a\. Nothing started\.$/);
  assert.match(PARK_REFUSED, /nothing was started/);
});

test("R-tabs-024 the other ways: now, when it is free and the backlog, without the one on the button", () => {
  const ways = (c, f = facts()) => otherWays(c, f).map((w) => w.when.kind);
  assert.deepEqual(ways(ch()), ["idle", "backlog"]);
  assert.deepEqual(ways(ch({ when: { v: atWhen(at.getTime()), by: "words" } })), ["now", "idle", "backlog"]);
  assert.deepEqual(ways(NO_CHOICES), [], "with no repo there is nothing a line could do at once");
});

test("R-tabs-028 Add & start names what the button would, and pins what it named", () => {
  const offer = (c, f = facts()) => startOffer(c, f, (p) => planLabel(p, names, { offline: false }));
  const o = offer(ch());
  assert.match(o.label, /^start in a$/);
  assert.deepEqual([o.choices.repos, o.choices.when.by], [{ v: ["a"], by: "you" }, "you"], "a later suggestion could move it");
  assert.equal(o.free.choices.when.v.kind, "idle");
  assert.equal(planMeaning(planOf(o.free.choices, facts({ files: 1 }))), o.free.meaning);
  // A picture alone is enough, and a screen or a build the words named takes none.
  assert.match(offer(ch({ act: { v: "open", by: "words" }, screen: "schedules" }), facts({ text: "" })).label, /^start in a$/);
  assert.equal(offer(NO_CHOICES).label, "pick the repo");
  assert.equal(offer(ch({ when: { v: { kind: "backlog" }, by: "you" } })).label, "put it in the backlog");
  assert.equal(offer(ch({ when: { v: { kind: "backlog" }, by: "you" } })).free, null);
  assert.equal(offer(ch({ when: { v: { kind: "repeat" }, by: "words" } })), null);
  assert.equal(offer(NO_CHOICES, facts({ repos: [] })), null);
});

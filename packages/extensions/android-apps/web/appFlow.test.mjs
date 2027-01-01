/** `appFlow.ts` and `appWords.ts`: what is under way, what comes next, and every sentence about it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { apkOf, buildPlan, busyOf, minePkgs, nextMove, SHELL_GRACE_MS, usualMs, whoseFile } from "./appFlow.ts";
import { askCard, askedYes, asksWords, cutWords, failWords, pageHead, rowLine, rowValue, rowVerb, switchWords } from "./appWords.ts";

const T = Date.now() - 2 * 3_600_000;
const rec = (over = {}) => ({ item: { id: "r1", repoId: "a", repoName: "a", name: "a-2.apk", relPath: "a-2.apk", size: 60e6, mtime: T }, state: "done", received: 60e6, updatedAt: T, ...over });
/** The phone has said whose file it is. */
const READ = { pkg: "app.a" };
const row = (over = {}) => ({ key: "app.a", pkg: "app.a", label: "Habla Ya", repo: "a", state: "ok", installed: true, auto: false, version: "0.1.87", installedAt: T, ...over });
const next = (over = {}) => ({ name: "a-2.apk", at: T, version: "0.1.88", ...over });
const run = (over = {}) => ({ runId: "x", repoDir: "/r/a", buildId: "apk", name: "Release APK", cmd: "", cwd: "", status: "done", exitCode: 0, startedAt: T, finishedAt: T + 120_000, ...over });

test("an update waits for its file, then installs once; the phone's own install is given time first", () => {
  const w = { recId: "r1", at: T };
  assert.equal(nextMove(w, rec({ state: "downloading" }), false, T + 1000), "wait");
  assert.equal(nextMove({ ...w, doneAt: T + 1000 }, rec(READ), false, T + 1000), "install");
  assert.equal(nextMove({ ...w, doneAt: T + 1000 }, rec(READ), true, T + 2000), "wait");
  assert.equal(nextMove({ ...w, doneAt: T + 1000 }, rec(READ), true, T + 1001 + SHELL_GRACE_MS), "install");
  assert.equal(nextMove({ ...w, sentAt: T + 1000 }, rec(), false, T + 5000), "wait", "never handed over twice");
  assert.equal(nextMove({ ...w, sentAt: T + 1000 }, rec({ install: "installing" }), false, T + 5000), "over");
  assert.equal(nextMove({ ...w, sentAt: T + 1000 }, rec(), false, T + 90_000), "silent", "an installer that says nothing is said, never dropped");
  assert.equal(nextMove(w, undefined, false, T + 20_000), "gone");
  assert.equal(nextMove({ ...w, error: "no" }, rec({ install: "installed", installedAt: T + 5000 }), false, T + 6000), "over", "a late answer beats the sentence");
  assert.equal(nextMove({ ...w, error: "no" }, rec({ install: "installing" }), false, T + 6000), "over", "and so does an install that begins after all");
});

test("trying again after a failure is a new install: the old outcome does not end it", () => {
  const failed = rec({ ...READ, install: "failed", installedAt: T - 60_000 });
  assert.equal(nextMove({ recId: "r1", at: T, doneAt: T }, failed, false, T + 10), "install");
  assert.equal(nextMove({ recId: "r1", at: T, doneAt: T, sentAt: T + 10 }, { ...failed, installedAt: T + 5000 }, false, T + 6000), "over");
});

test("what is under way is said in one place: building, downloading, installing, and Android's question (R-apk-040)", () => {
  const base = { row: row(), runs: [], online: true, now: T + 60_000 };
  const build = { repoId: "a", repoDir: "/r/a", repoName: "a", buildId: "apk", buildName: "Release APK", at: T, runId: "y" };
  const runs = [run({ runId: "y", status: "running", finishedAt: undefined }), run()];
  const b = busyOf({ ...base, build, runs });
  assert.match(b.title, /^Building on the desktop/);
  assert.equal(b.detail, "Usually about 2 min. You can leave this page. It then waits here for your tap.");
  assert.match(busyOf({ ...base, row: row({ auto: true }), build, runs }).detail, /It installs by itself at the end\.$/);
  assert.equal(b.pct, 50);
  assert.match(busyOf({ ...base, build: { ...build, runId: undefined }, online: false }).title, /^Waiting for the desktop/);
  const want = { recId: "r1", at: T };
  assert.deepEqual(busyOf({ ...base, want, rec: rec({ state: "downloading", received: 30e6 }) }), { title: "Downloading…", detail: "30 of 60 MB. Nothing is arriving right now. It goes on by itself.", pct: 50, stoppable: true }, "a minute without a byte is said");
  assert.equal(busyOf({ ...base, want, rec: rec({ state: "downloading", received: 30e6, lastProgressAt: base.now - 2000 }) }).detail, "30 of 60 MB");
  assert.match(busyOf({ ...base, want: { ...want, at: base.now - 2000 }, rec: rec({ state: "queued", attempts: 2, received: 0, lastProgressAt: base.now }) }).detail, /^Nothing is arriving/, "each try starts the clock anew, the count does not");
  assert.equal(busyOf({ ...base, want, rec: rec({ state: "downloading", attempts: 2, rate: 5e6, received: 30e6, lastProgressAt: base.now }) }).detail, "30 of 60 MB", "a try that works after two that did not");
  assert.equal(busyOf({ ...base, want: { ...want, at: base.now - 2000 }, rec: rec({ state: "downloading", received: 0 }) }).detail, undefined, "a tap a moment ago is given time");
  assert.equal(busyOf({ ...base, want: { ...want, sentAt: T }, rec: rec() }).title, "Installing…");
  assert.equal(busyOf({ ...base, rec: rec({ install: "asked" }) }).stuck, "ask-again");
  assert.equal(busyOf({ ...base, want, rec: rec({ state: "failed", error: "no answer" }) }).stuck, "retry");
  assert.equal(busyOf(base), null);
  assert.equal(busyOf({ ...base, build: { ...build, error: "The build failed." } }), null, "an ended build is not under way");
});

test("usual time is the middle of the last good runs, and nobody's guess where there is none", () => {
  const took = (ms, i) => run({ runId: `r${i}`, finishedAt: T + ms });
  assert.equal(usualMs([60_000, 600_000, 90_000].map(took), "/r/a", "apk"), 90_000);
  assert.equal(usualMs([run({ status: "failed" })], "/r/a", "apk"), null);
});

test("one button builds with one tap; several are asked about once; one that asks something opens its form (R-apk-040)", () => {
  const facts = (builds) => ({ repoDir: "/r/a", builds });
  const a = { id: "apk", name: "Release APK", apk: true };
  const lab = { id: "lab", name: "Lab APK", apk: true };
  const plan = (builds, remembered, runs = [], fams = new Map()) => buildPlan({ facts: facts(builds), pkg: "app.a", repo: "a" }, remembered, runs, fams);
  assert.equal(plan([a, { id: "t", name: "Tests", apk: false }]).kind, "run");
  assert.equal(plan([{ ...a, asks: true }]).kind, "form");
  assert.equal(plan([a, lab]).kind, "pick");
  assert.equal(plan([a, lab], "lab").id, "lab");
  assert.equal(plan([a, lab], "gone").kind, "pick");
  const made = run({ buildId: "lab", artifacts: [{ repoId: "a", name: "a-lab-release.apk", relPath: "x", size: 1 }] });
  assert.equal(plan([a, lab], undefined, [made], new Map([["a\na-lab-release.apk", "app.a"]])).kind, "run");
  assert.equal(plan([{ id: "t", name: "Tests", apk: false }]).kind, "none");
});

test("a run that made two apps hands over the right one", () => {
  const r = run({ artifacts: [{ repoId: "a", name: "park-lab-release.apk", relPath: ".claude/outbox/park-lab-release.apk", size: 1 }, { repoId: "a", name: "park-driver-release.apk", relPath: ".claude/outbox/park-driver-release.apk", size: 1 }] });
  assert.equal(apkOf(r, ["app.driver"], ["app.lab"], new Map([["a\npark-driver-release.apk", "app.driver"]]), "a").name, "park-driver-release.apk");
  assert.equal(apkOf(run({ artifacts: [{ repoId: "a", name: "notes.zip", relPath: "x", size: 1 }] }), ["app.a"], [], new Map(), "a"), "none");
});

test("building one app never hands over its neighbour (R-apk-040)", () => {
  const lab = { repoId: "a", name: "park-lab-release.apk", relPath: ".claude/outbox/park-lab-release.apk", size: 1 };
  const driver = { repoId: "a", name: "park-driver-release.apk", relPath: ".claude/outbox/park-driver-release.apk", size: 1 };
  const labKnown = new Map([["a\npark-lab-release.apk", "app.lab"]]);
  assert.equal(apkOf(run({ artifacts: [lab] }), ["app.driver"], ["app.lab"], labKnown, "a"), "other", "the only file is known to be another app");
  assert.equal(apkOf(run({ artifacts: [lab] }), ["app.newid"], [], labKnown, "a").name, lab.name, "an app that got a new id: its file is fetched and read, never a dead end");
  assert.equal(apkOf(run({ artifacts: [lab, driver] }), ["app.driver"], ["app.lab"], labKnown, "a").name, driver.name, "of two, the one nobody has read");
  // A first build of a repo may carry the suffix its gradle file names; an installed app is only itself.
  const facts = { variants: ["app.a.debug"] };
  assert.deepEqual(minePkgs({ pkg: "app.a", installed: false, facts }), ["app.a", "app.a.debug"]);
  assert.deepEqual(minePkgs({ pkg: "app.a", installed: true, facts }), ["app.a"]);
});

test("a file nobody could read is not installed at the end of a build; one that is another app is told apart", () => {
  const built = { repoId: "a", repoDir: "/r/a", repoName: "a", buildId: "apk", buildName: "Release APK", at: T };
  const w = { recId: "r1", at: T, doneAt: T, built };
  assert.equal(nextMove(w, rec(), false, T + 1000), "wait", "the phone is still reading it");
  assert.equal(nextMove(w, rec(), false, T + SHELL_GRACE_MS + 1), "over", "never installed unread");
  assert.equal(nextMove(w, rec({ pkg: "app.a" }), false, T + 1000), "install");
  const tapped = { recId: "r1", at: T, doneAt: T };
  assert.equal(nextMove(tapped, rec(), false, T + 1000), "wait", "a tapped file is not put on unread either");
  assert.equal(nextMove(tapped, rec(), false, T + SHELL_GRACE_MS + 1), "unnamed");
  assert.equal(nextMove(tapped, rec({ pkg: "app.a" }), false, T + 1000), "install");
  assert.equal(whoseFile(rec({ pkg: "app.b" }), row()), "other");
  assert.equal(whoseFile(rec({ pkg: "app.a" }), row()), "same");
  assert.equal(whoseFile(rec(), row()), "unread");
});

test("a row is one sentence and one button, or one line (R-apk-037)", () => {
  const up = row({ state: "update", next: next() });
  assert.equal(rowLine(up), "0.1.88 is ready · you have 0.1.87");
  assert.deepEqual(rowVerb(up), { verb: "update", label: "Update" });
  assert.equal(rowLine(row()), null);
  assert.equal(rowValue(row()), "updates by tap · 0.1.87");
  assert.equal(rowValue(row({ byPlayStore: true })), "0.1.87", "the Play Store's own updates are not a tap");
  assert.equal(rowValue(row({ auto: true })), "0.1.87");
  assert.match(rowLine(row({ state: "update", next: next({ version: "0.1.87" }) })), /^New build from .+ · you have 0\.1\.87$/, "two builds with one version are told apart by their time");
});

test("a failure is one sentence with one way on, and no button where the same tap must fail again", () => {
  const space = row({ state: "failed", next: next(), error: "Failed to allocate 10000000 because only 0 allocatable" });
  assert.equal(rowLine(space), "Not enough space. Free space until Settings shows about 510 MB free, then try again.");
  assert.equal(rowVerb(space).label, "Try again");
  assert.match(pageHead(space).detail, /You still have 0\.1\.87/);
  const key = row({ state: "failed", next: next(), error: "INSTALL_FAILED_UPDATE_INCOMPATIBLE" });
  assert.equal(rowVerb(key), null);
  assert.match(rowLine(key), /another key\. Open it/, "the list says it short; the page says what to do");
  assert.equal(pageHead(key).verb.label, "I uninstalled it, install", "the page is where the person comes back to after uninstalling");
  assert.match(failWords("Session was weird").text, /^The phone said: Session was weird\.$/);
  assert.equal(rowLine(row({ state: "failed", next: next(), error: "x".repeat(900) })), "Did not install. Open it to see what the phone said.");
});

test("the page's headline says how the app stands (R-apk-038)", () => {
  assert.equal(pageHead(row({ state: "update", next: next() })).title, "0.1.88 is ready");
  assert.match(pageHead(row({ state: "update", next: next() })).detail, /^You have 0\.1\.87, installed /);
  assert.equal(pageHead(row()).title, "0.1.87 is installed");
  assert.equal(pageHead(row({ state: "none", installed: false, version: undefined })).title, "No build yet");
  assert.match(pageHead(row({ state: "unsure", version: undefined, installedAt: undefined, next: next() })).detail, /no record of the version/);
  assert.match(asksWords(row({ asks: "owner" })).text, /uninstall it once/);
  assert.match(asksWords(row({ byPlayStore: true, asks: "owner" })).text, /Google Play/);
  assert.equal(asksWords(row()), null);
});

test("the one-time question counts right for one and for many", () => {
  assert.equal(askCard(["Habla"]).yes, "Yes");
  assert.equal(askCard(["a", "b"]).lead, "2 of your apps wait for a tap on every update.");
  assert.equal(askCard(["Habla", "Paint"]).names, "Habla, Paint", "which ones is said, not only how many");
  assert.equal(askedYes(["Habla"], 0), "Habla now updates by itself.");
  assert.match(askedYes(["Habla"], 1), /The update that waited starts now\.$/);
  assert.match(askedYes(["a", "b", "c"], 1), /^3 apps now update by themselves\. .* 1 update that waited starts now\.$/);
  assert.deepEqual([switchWords(false), switchWords(true, true)].map((w) => w.split(":")[0]), ["Off", "Not now"]);
  assert.equal(cutWords({ kind: "waiting" }, 1, 9), "1 of 9 apps needs you");
  assert.equal(cutWords({ kind: "repo", repo: "park" }, 2, 9), "2 of 9 apps, the ones from park");
});

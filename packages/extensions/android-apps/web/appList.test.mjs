/** `appList.ts`: which apps there are, which state each is in, and the groups the list and the launcher's count share. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { appList, askable, attemptsHere, grouped, groupOf, needsYou, ofRepo, ofRow, otherPhones, phoneStop, rowAt, versionLines } from "./appList.ts";
import { firstInstalls } from "./firstInstall.ts";

const H = 3_600_000;
const NOW = 1_800_000_000_000;
const PHONE = { supported: true, canInstall: true, silent: true };
const SELF = "dev.waterplane.app.dev";
const ours = { installer: SELF, updateOwner: SELF };

const apk = (rel, at) => ({ rel: `.claude/outbox/${rel}`, mtime: at, size: 61e6 });
const repo = (name, pkg, over = {}) => {
  const apks = over.newestApks ?? (over.newestApk ? [over.newestApk] : []);
  return { repoId: name, repoName: name, repoDir: `/r/${name}`, module: "app/build.gradle", key: "desktop", apks: apks.length, builds: [{ id: "apk", name: "Release APK", apk: true }],
    autoPull: { enabled: true, builds: true, maxBytes: 0, newestMatches: true, apps: true }, ...(pkg ? { pkg } : {}), ...over, newestApks: apks, newestApk: apks[0] };
};
const entry = (over) => ({ key: `me:${over.pullId ?? over.file}:${over.at}`, deviceId: "me", pullId: over.pullId ?? over.file, outcome: "installed", reportedAt: over.at, ...over });
const rec = (name, pkg, over = {}) => ({
  item: { id: over.id ?? name, repoId: over.repo ?? "paint", repoName: over.repo ?? "paint", name, relPath: `.claude/outbox/${name}`, size: 61e6, mtime: over.mtime ?? NOW - H },
  state: "done", received: 61e6, updatedAt: NOW - H, ...(pkg ? { pkg } : {}), ...over.rec,
});
const list = (over) => appList({ facts: [], records: [], log: [], me: "me", allow: [], caps: PHONE, sources: null, phoneOn: true, now: NOW, ...over });
const one = (rows, pkg) => rows.find((r) => r.pkg === pkg);

test("a repo that builds two apps shows two, each with its own newest build (R-apk-036)", () => {
  const apks = [apk("parkbeep-lab-release-0.1.34.apk", NOW - H), apk("parkbeep-driver-release-0.1.30.apk", NOW - 5 * H)];
  const log = [
    entry({ pkg: "dev.parkbeep.lab", file: "parkbeep-lab-release-0.1.33.apk", repo: "parkbeep", version: "0.1.33", at: NOW - 30 * H }),
    entry({ pkg: "dev.parkbeep", file: "parkbeep-driver-release-0.1.30.apk", repo: "parkbeep", version: "0.1.30", at: NOW - 4 * H }),
  ];
  const rows = list({ facts: [repo("parkbeep", "dev.parkbeep.lab", { newestApks: apks }), repo("parkbeep", "dev.parkbeep", { newestApks: apks })], log });
  assert.equal(rows.length, 2);
  assert.equal(one(rows, "dev.parkbeep.lab").state, "update");
  assert.equal(one(rows, "dev.parkbeep.lab").next.name, "parkbeep-lab-release-0.1.34.apk");
  assert.equal(one(rows, "dev.parkbeep").state, "ok");
});

test("two apps whose files nobody has read yet are two rows, and nothing is said twice", () => {
  const apks = [apk("parkbeep-lab-release-0.1.34.apk", NOW - H), apk("parkbeep-driver-release-0.1.30.apk", NOW - 5 * H)];
  const rows = list({ facts: [repo("parkbeep", "dev.parkbeep.lab", { newestApks: apks }), repo("parkbeep", "dev.parkbeep", { newestApks: apks })] });
  assert.deepEqual(rows.map((r) => [r.state, r.pkg]), [["new", undefined], ["new", undefined]]);
  assert.notEqual(rows[0].label, rows[1].label);
});

test("a page stays on its app while the app gets its real name: no build, one unread, installed with a suffix (R-apk-038)", () => {
  const facts = (over) => [repo("paint", "app.paint", { variants: ["app.paint.debug"], ...over })];
  const none = list({ facts: facts({}) });
  assert.equal(none[0].key, "app.paint");
  const built = facts({ newestApk: apk("paint-debug.apk", NOW - H) });
  const unread = list({ facts: built });
  assert.notEqual(unread[0].key, none[0].key);
  assert.equal(rowAt(unread, none[0].key), unread[0], "the first key still finds it");
  const known = list({ facts: built, records: [rec("paint-debug.apk", "app.paint.debug", { rec: { install: "installed", installedAt: NOW - H / 2 } })] });
  assert.equal(known.length, 1);
  assert.equal(known[0].pkg, "app.paint.debug");
  for (const k of [none[0].key, unread[0].key]) assert.equal(rowAt(known, k), known[0], k);
  assert.equal(ofRow(new Map([[none[0].key, "tapped"]]), known[0]), "tapped", "what was under way goes along");
  assert.equal(rowAt(known, "app.else"), undefined);
});

test("a newer file nobody has read is never dropped behind 'this is the newest build'", () => {
  const log = [entry({ pkg: "app.paint", file: "paint-release-1.0.apk", repo: "paint", version: "1.0", at: NOW - 24 * H })];
  const suffix = { variants: ["app.paint.debug"] }; // so the file may be either of two packages
  const one1 = list({ facts: [repo("paint", "app.paint", { ...suffix, newestApk: apk("other-name-2.0.apk", NOW - H) })], log });
  assert.equal(one1.length, 1);
  assert.deepEqual([one1[0].state, one1[0].unread, one1[0].next.name], ["unsure", true, "other-name-2.0.apk"]);
  // Two apps here could be meant: neither is offered it, neither claims to be the newest.
  const apks = [apk("mystery.apk", NOW - H)];
  const two = list({ facts: [repo("paint", "app.paint", { newestApks: apks }), repo("paint", "app.kids", { newestApks: apks })],
    log: [...log, entry({ pkg: "app.kids", file: "kids-1.0.apk", repo: "paint", version: "1.0", at: NOW - 24 * H })] });
  assert.deepEqual(two.map((r) => [r.state, r.unread, r.next]), [["ok", true, undefined], ["ok", true, undefined]]);
  // An older one says nothing about the app that is here.
  const old = list({ facts: [repo("paint", "app.paint", { ...suffix, newestApk: apk("other-name-0.9.apk", NOW - 48 * H) })], log });
  assert.equal(old[0].unread, undefined);
});

test("installed, and a newer build on the desktop: it needs you; the build you have: it does not (R-apk-037)", () => {
  const log = [entry({ pkg: "de.hoh.habla", file: "habla-release-0.1.87.apk", repo: "habla", version: "0.1.87", at: NOW - 24 * H })];
  const newer = list({ facts: [repo("habla", "de.hoh.habla", { newestApk: apk("habla-release-0.1.88.apk", NOW - H) })], log });
  assert.equal(newer[0].state, "update");
  assert.equal(newer[0].version, "0.1.87");
  assert.equal(groupOf(newer[0]), "needs");
  const same = list({ facts: [repo("habla", "de.hoh.habla", { newestApk: apk("habla-release-0.1.87.apk", NOW - 25 * H) })], log });
  assert.equal(same[0].state, "ok");
  assert.equal(needsYou(same).length, 0);
});

test("nothing is warned about in advance: a rule that is off, a missing key or an unknown version is no problem (R-apk-037)", () => {
  const f = repo("paint", "de.hoh.paint", { key: "missing", autoPull: { enabled: false, builds: false, maxBytes: 0, apps: false }, newestApk: apk("paint-debug.apk", NOW - H) });
  const rows = list({ facts: [f], sources: { self: SELF, byPkg: { "de.hoh.paint": ours } } });
  assert.equal(rows[0].state, "unsure", "on the phone, and nobody recorded which build");
  assert.equal(needsYou(rows).length, 0);
});

test("a failure is a problem only while it is the last word on the newest build", () => {
  const f = repo("hb", "de.hoh.hb", { newestApk: apk("hb-debug-137.apk", NOW - 3 * H) });
  const ok = entry({ pkg: "de.hoh.hb", file: "hb-debug-104.apk", repo: "hb", version: "0.1.104", at: NOW - 90 * H });
  const bad = (error, at = NOW - 2 * H) => entry({ pkg: "de.hoh.hb", file: "hb-debug-137.apk", repo: "hb", version: "0.1.137", outcome: "failed", error, at });
  const state = (...log) => list({ facts: [f], log })[0].state;
  assert.equal(state(bad("Failed to allocate 5 because only 0 allocatable"), ok), "failed");
  assert.equal(state(bad("INSTALL_FAILED_ABORTED: User rejected permissions"), ok), "update", "a closed question is a build that still waits");
  assert.equal(state(bad("INSTALL_FAILED_VERSION_DOWNGRADE: version code 3 is older than current 4"), ok), "ok", "an older build is no update");
  assert.equal(state(entry({ pkg: "de.hoh.hb", file: "hb-debug-137.apk", repo: "hb", version: "0.1.137", at: NOW - H }), bad("no space"), ok), "ok");
});

test("an uninstall ends a signing conflict: the build is simply ready", () => {
  const f = repo("hb", "de.hoh.hb", { newestApk: apk("hb-debug-137.apk", NOW - 3 * H) });
  const log = [entry({ pkg: "de.hoh.hb", file: "hb-debug-137.apk", repo: "hb", outcome: "failed", error: "INSTALL_FAILED_UPDATE_INCOMPATIBLE", at: NOW - H })];
  assert.equal(list({ facts: [f], log, sources: { self: SELF, byPkg: { "de.hoh.hb": ours } } })[0].state, "unsure");
  assert.equal(list({ facts: [f], log, sources: { self: SELF, byPkg: {} } })[0].state, "new");
});

test("the phone's own word beats the log: gone is gone, and a version installed elsewhere is the version", () => {
  const f = repo("habla", "de.hoh.habla", { newestApk: apk("habla-release-0.1.87.apk", NOW - 25 * H) });
  const log = [entry({ pkg: "de.hoh.habla", file: "habla-release-0.1.87.apk", repo: "habla", version: "0.1.87", at: NOW - 24 * H })];
  assert.equal(list({ facts: [f], log, sources: { self: SELF, byPkg: {} } })[0].state, "new");
  const other = list({ facts: [f], log, sources: { self: SELF, byPkg: { "de.hoh.habla": { ...ours, version: "0.1.90", code: 90 } } } })[0];
  assert.equal(other.version, "0.1.90");
});

test("updates by itself holds only where the phone allows it AND the repo's apps are fetched", () => {
  const log = [entry({ pkg: "de.hoh.paint", file: "paint.apk", repo: "paint", at: NOW - H })];
  const auto = (allow, autoPull) => list({ facts: [repo("paint", "de.hoh.paint", { autoPull })], log, allow })[0].auto;
  const files = { enabled: true, builds: true, maxBytes: 0, newestMatches: true };
  assert.equal(auto(["de.hoh.paint"], { ...files, apps: true }), true);
  assert.equal(auto(["de.hoh.paint"], files), true, "an older desktop has only the file rule");
  assert.equal(auto(["de.hoh.paint"], { ...files, enabled: false, apps: false }), false);
  assert.equal(auto([], { ...files, apps: true }), false);
});

test("an update that is on its way by itself does not ask for you; stopped, it does", () => {
  const f = repo("paint", "de.hoh.paint", { newestApk: apk("paint-2.apk", NOW - H) });
  const log = [entry({ pkg: "de.hoh.paint", file: "paint-1.apk", repo: "paint", version: "1", at: NOW - 9 * H })];
  const state = (r, over = {}) => list({ facts: [f], log, allow: ["de.hoh.paint"], records: r ? [r] : [], ...over })[0].state;
  assert.equal(state(rec("paint-2.apk", undefined, { rec: { state: "downloading" } })), "coming");
  assert.equal(state(rec("paint-2.apk", undefined, { rec: { state: "failed" } })), "update");
  assert.equal(state(undefined), "update");
  assert.equal(state(rec("paint-2.apk", "de.hoh.paint", { rec: { updatedAt: NOW - 5000 } })), "coming", "just arrived: the phone is about to install it");
  assert.equal(state(rec("paint-2.apk", "de.hoh.paint")), "update", "it has lain here for an hour: nothing will start it");
  assert.equal(state(rec("paint-2.apk", undefined, { rec: { state: "queued" } }), { phoneOn: false }), "update");
});

test("the count, the rows under a heading and the launcher's cut are one function", () => {
  const facts = ["a", "b", "c"].map((n) => repo(n, `app.${n}`, { newestApk: apk(`${n}-2.apk`, NOW - H) }));
  const log = ["a", "b"].map((n) => entry({ pkg: `app.${n}`, file: `${n}-1.apk`, repo: n, version: "1", at: NOW - 9 * H }));
  const rows = list({ facts, log });
  const g = grouped(rows);
  assert.deepEqual(g.map((x) => [x.group, x.n]), [["needs", 2], ["absent", 1]]);
  assert.deepEqual(g[0].rows, needsYou(rows));
  assert.deepEqual(ofRepo(rows, "b").map((r) => r.pkg), ["app.b"]);
});

test("a tapped row stays where it was until the list is left, and stops being counted (R-ui-149)", () => {
  const before = list({ facts: [repo("a", "app.a", { newestApk: apk("a-2.apk", NOW - H) })], log: [entry({ pkg: "app.a", file: "a-1.apk", repo: "a", at: NOW - 9 * H })] });
  const held = new Map(before.map((r) => [r.key, groupOf(r)]));
  const after = before.map((r) => ({ ...r, state: "ok" }));
  assert.deepEqual(grouped(after, held).map((g) => [g.group, g.rows.length, g.n]), [["needs", 1, 0]]);
  assert.deepEqual(grouped(after).map((g) => g.group), ["ok"]);
});

test("the one-time question covers installed apps that wait for a tap, and never one that was answered for (R-apk-039)", () => {
  const facts = ["a", "b"].map((n) => repo(n, `app.${n}`));
  const log = ["a", "b"].map((n) => entry({ pkg: `app.${n}`, file: `${n}.apk`, repo: n, at: NOW - H }));
  const rows = list({ facts, log, allow: ["app.b"] });
  assert.deepEqual(askable(rows, []).map((r) => r.pkg), ["app.a"]);
  assert.deepEqual(askable(rows, ["app.a"]), []);
  const foreign = list({ facts, log, sources: { self: SELF, byPkg: { "app.a": { installer: "com.android.shell" } } } });
  assert.deepEqual(askable(foreign, []), [], "an app that asks anyway is not asked about");
});

test("installing is the yes only for an app that was never installed anywhere before (R-apk-039)", () => {
  const on = (pkg, at) => ({ install: "installed", installedAt: at, pkg, item: {} });
  const seeded = firstInstalls([on("app.old", NOW - H)], [entry({ pkg: "app.log", at: NOW - 9 * H })], null);
  assert.deepEqual(seeded.first, [], "the first run changes nothing");
  assert.deepEqual(seeded.seen.sort(), ["app.log", "app.old"]);
  const next = firstInstalls([on("app.old", NOW), on("app.new", NOW)], [entry({ pkg: "app.new", at: NOW })], seeded.seen);
  assert.deepEqual(next.first, ["app.new"], "its own line in the log is not an earlier install");
  const elsewhere = firstInstalls([on("app.two", NOW)], [entry({ pkg: "app.two", deviceId: "other", at: NOW - 9 * H })], []);
  assert.deepEqual(elsewhere.first, [], "another phone had it: its switch was decided there");
  assert.deepEqual(firstInstalls([{ ...on("app.asks", NOW), pkgAsks: true }], [], []).first, []);
});

test("one reason at most why this phone installs nothing, and only while an app is stopped by it", () => {
  const rows = list({ facts: [repo("a", "app.a", { newestApk: apk("a.apk", NOW - H) })] });
  assert.equal(phoneStop(rows, { caps: PHONE, phoneOn: true }), null);
  assert.equal(phoneStop(rows, { caps: { ...PHONE, canInstall: false }, phoneOn: true }), "access");
  assert.equal(phoneStop(rows, { caps: { ...PHONE, plainRoute: true }, phoneOn: true }), "route");
  assert.equal(phoneStop(rows, { caps: PHONE, phoneOn: false }), null, "no app here updates by itself, so nothing is stopped");
  assert.equal(phoneStop(list({ facts: [repo("b", "app.b")] }), { caps: { ...PHONE, canInstall: false }, phoneOn: true }), null);
});

test("versions: newest first, a repeated failure is one line, a closed question none; other phones by their last (R-apk-038)", () => {
  const e = (version, at, over = {}) => entry({ pkg: "app.a", file: `a-${version}.apk`, repo: "a", version, at, ...over });
  const log = [e("3", NOW - H, { outcome: "failed", error: "x" }), e("3", NOW - 2 * H, { outcome: "failed", error: "x" }), e("3", NOW - 3 * H, { outcome: "failed", error: "INSTALL_FAILED_ABORTED" }), e("2", NOW - 5 * H, { auto: true }),
    e("1", NOW - 9 * H, { deviceId: "p8", deviceName: "Pixel 8" }), e("0", NOW - 99 * H, { deviceId: "p8-old", deviceName: "Pixel 8" })];
  const row = list({ log })[0];
  assert.deepEqual(versionLines(row, attemptsHere(log, [], "me")).map((v) => [v.version, v.ok, v.times]), [["3", false, 2], ["2", true, 1]]);
  assert.deepEqual(otherPhones("app.a", log, "me", NOW).map((o) => [o.name, o.version]), [["Pixel 8", "1"]]);
});

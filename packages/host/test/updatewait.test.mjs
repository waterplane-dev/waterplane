/**
 * Waiting before a new version (`updates/wait.ts`, R-updates-020), from the ledger to the install: what is
 * too fresh is not offered and not installed by a plain tap, "now" takes exactly what was shown, and nothing
 * the publisher can write (a date, other files under a known version, a rewritten branch) and nothing the
 * network can do to this desktop's clock shortens the wait. The checkout half runs against real git repos and
 * the release half against real signed archives; only GitHub's date, npm and the build are stand-ins.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, readlinkSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { BRAND, PLUGIN_API_VERSION, updatesDue } from "@waterplane/shared";
import { generateKeys, loadPrivateKey, pubkeyLine, signBytes } from "../../../scripts/release/sign-lib.mjs";

const scratch = mkdtempSync(join(tmpdir(), "wp-wait-"));
after(() => rmSync(scratch, { recursive: true, force: true }));
// Assigned, never `??=` (see updatesroll.test.mjs): the updater snapshots the state dir it resolves.
process.env[`${BRAND.envPrefix}ROOT`] = scratch;
process.env[`${BRAND.envPrefix}STATE_DIR`] = join(scratch, "state");
const { STATE_DIR } = await import("../dist/env.js");
assert.ok(STATE_DIR.startsWith(scratch), `refusing to run against a real state dir: ${STATE_DIR}`);
mkdirSync(STATE_DIR, { recursive: true });

const { DAY_MS, UpdateWait, WAIT_FILE, noteSeen, readWait, waitCut } = await import("../dist/updates/wait.js");
const { UpdatesChecker } = await import("../dist/updates/checker.js");
const { UpdateApplier } = await import("../dist/updates/apply.js");
const { remoteLatest } = await import("../dist/updates/remote.js");
const { checkoutAhead, checkoutBehind, checkoutUpdate, npmDigest, npmUpdate } = await import("../dist/updates/selfother.js");
const { releaseDigest, update, updateWaited, versionSource } = await import("../dist/cli/selfupdate.js");
const { releaseKey } = await import("../dist/cli/releasesig.js");
const { neverRestored } = await import("../dist/cli/statesnap.js").then((m) => ({ neverRestored: m.NEVER_RESTORE }));

let n = 0;
const tmp = () => { const d = join(scratch, `t${n++}`); mkdirSync(d, { recursive: true }); return d; };
const T0 = Date.parse("2026-12-01T09:00:00Z");
const HOUR = 3_600_000;

// ── a desktop with a clock ────────────────────────────────────────────

/**
 * The real checker and applier over one install. `pub` is what the publisher shows today: `latest`, `files`
 * (version → digest; absent = not published), `commits` (a checkout's branch, oldest first).
 */
function desktop(kind, { days = 7, stateDir = tmp(), pub = {}, plugins = [], catalog = async () => [], remoteLatest } = {}) {
  // `t` is GitHub's date and, unless a test sets `own`, this desktop's clock too. `heard` = GitHub answered in this process before; `mute` = it does not now.
  const clock = { t: T0, own: null, heard: true, mute: false }, ran = [], asked = [], restarts = [], sent = [];
  const mode = { tarball: { kind: "tarball", dataDir: "/x", version: "1.0.0", root: "/x/versions/1.0.0" }, npm: { kind: "npm", root: "/r" }, checkout: { kind: "checkout", root: "/c" }, unknown: { kind: "unknown", root: "/u" } }[kind];
  const at = { commit: pub.commits?.[0] };
  const idx = (c) => (pub.commits ?? []).indexOf(c);
  const self = {
    mode: () => mode, current: () => "1.0.0", latest: async () => pub.latest ?? "1.0.0", notes: async () => "what is new", installed: () => [],
    behind: async () => { if (pub.offline) throw new Error("offline"); return { behind: pub.commits.length - 1 - idx(at.commit), upstream: "origin/main", commit: pub.commits.at(-1) }; },
    ahead: async (_root, ids) => new Map(ids.flatMap((c) => (idx(c) > idx(at.commit) ? [[c, idx(c) - idx(at.commit)]] : []))),
    digest: async (v) => { asked.push(v); if (pub.offline || pub.unread === v) throw new Error("offline"); return pub.files?.[v] ?? null; },
  };
  const checker = new UpdatesChecker({ stateDir, installed: () => plugins, autoCheck: () => true, onChange: (s) => sent.push(s), fetchCatalog: catalog, remoteLatest, self, now: () => clock.own ?? clock.t,
    date: { now: () => (clock.heard ? clock.t : null), ask: async () => { clock.asks = (clock.asks ?? 0) + 1; if (clock.mute) return null; clock.heard = true; return clock.t; } } });
  const ok = (message) => ({ ok: true, changed: true, message });
  const a = new UpdateApplier({
    pluginsDir: tmp(), plugins: { entries: [], byId: () => null, loadOne: async () => null }, checker, restart: (r) => restarts.push(r), supervised: () => true,
    selfApply: async (what, _say, _src, opts) => { ran.push([what, opts.want]); return { code: 0, version: opts.want?.version ?? pub.latest }; },
    other: { root: () => mode.root, npm: async (_r, v, _run, d) => { ran.push(["npm", v, d]); return ok("npm"); }, checkout: async (_r, to) => { ran.push(["git", to]); at.commit = to ?? pub.commits.at(-1); return ok("git"); } },
  });
  if (days) checker.setWait(days);
  return {
    checker, a, clock, ran, asked, restarts, sent, stateDir,
    /** A check on day `d` after T0 (fractions allowed), past the floor. */
    look: async (d) => { clock.t = T0 + d * DAY_MS; await checker.check({ timer: true }); return checker.status(); },
    on: (d) => { clock.t = T0 + d * DAY_MS; return checker.status(); },
  };
}
const settle = () => new Promise((r) => setTimeout(r, 5));
const c = (ch) => ch.repeat(40);

for (const kind of ["tarball", "npm"]) {
  test(`${kind}: a version waits 7 days from the first look, is not due, and a plain tap refuses in words with nothing run`, async () => {
    const w = desktop(kind, { pub: { latest: "1.1.0", files: { "1.1.0": "aa" } } });
    await settle();
    const st = await w.look(0.5);
    assert.deepEqual(st.wait, { days: 7 });
    assert.equal(st.self.latest, undefined, "an older phone sees no newer version either");
    assert.deepEqual(st.self.waiting, { id: "1.1.0", latest: "1.1.0", seenAt: T0, readyAt: T0 + 7 * DAY_MS });
    assert.equal(st.self.command, undefined, "no hand command that would go around the wait");
    assert.equal(st.self.notes, "what is new");
    assert.deepEqual(updatesDue(st), []);
    const r = await w.a.apply({ kind: "self" });
    assert.equal(r.ok, false);
    assert.match(r.message, /waits 7 days before it takes a new version\. It first saw 1\.1\.0 on 2026-12-01, so that is offered from 2026-12-08\./);
    assert.deepEqual([w.ran, w.restarts], [[], []]);

    const day7 = w.on(7);
    assert.equal(day7.self.latest, "1.1.0"); assert.equal(day7.self.waiting, undefined);
    assert.equal(updatesDue(day7).length, 1);
    if (kind === "npm") assert.equal(day7.self.command, `npm i -g ${BRAND.slug}@1.1.0`);
    assert.equal((await w.a.apply({ kind: "self" })).ok, true);
    assert.deepEqual(w.ran, kind === "npm" ? [["npm", "1.1.0", "aa"]] : [["update", { version: "1.1.0", digest: "aa" }]], "held to the files that waited");
  });

  test(`${kind}: the newest that has waited is offered while a newer one waits; "now" takes exactly the one shown`, async () => {
    const pub = { latest: "1.1.0", files: { "1.1.0": "aa" } };
    const w = desktop(kind, { pub });
    await settle();
    Object.assign(pub, { latest: "1.2.0", files: { "1.1.0": "aa", "1.2.0": "bb" } });
    await w.look(4);
    const st = await w.look(8);
    assert.equal(st.self.latest, "1.1.0");
    assert.equal(st.self.notes, undefined, "the notes are 1.2.0's, and the row offers 1.1.0");
    assert.deepEqual(st.self.waiting, { id: "1.2.0", latest: "1.2.0", seenAt: T0 + 4 * DAY_MS, readyAt: T0 + 11 * DAY_MS });
    // Out since the person looked: "now" is still the one they were shown.
    Object.assign(pub, { latest: "1.3.0", files: { ...pub.files, "1.3.0": "cc" } });
    await w.look(8.1);
    await w.a.apply({ kind: "self", early: "1.2.0" });
    await w.a.apply({ kind: "self" });
    assert.deepEqual(w.ran.map((x) => (kind === "npm" ? x[1] : x[1].version)), ["1.2.0", "1.1.0"]);
    assert.equal(w.restarts.length, 2);
  });

  test(`${kind}: other files under a known version start again; a version that was taken back is forgotten; a look that fails changes nothing`, async () => {
    const pub = { latest: "1.1.0", files: { "1.1.0": "aa" } };
    const w = desktop(kind, { pub });
    await settle();
    pub.files["1.1.0"] = "evil";
    assert.equal((await w.look(6)).self.waiting.seenAt, T0 + 6 * DAY_MS, "replaced on day 6: seven more days");
    assert.equal(w.on(8).self.latest, undefined);
    pub.offline = true;
    assert.equal((await w.look(12)).self.waiting.seenAt, T0 + 6 * DAY_MS);
    pub.offline = false;
    assert.equal((await w.look(14)).self.latest, "1.1.0");
    pub.latest = "1.0.0"; // the publisher made the older one "latest" again; the files of 1.1.0 are still up
    assert.equal((await w.look(15)).self.latest, undefined, "taken back while it was on offer");
    pub.latest = "1.2.0"; pub.files = { "1.2.0": "bb" };
    await w.look(16);
    pub.latest = "1.3.0"; pub.files = { "1.3.0": "cc" };
    assert.equal((await w.look(24)).self.latest, undefined, "1.2.0 waited its days, but its files are gone");
    pub.latest = "1.0.0"; pub.files = {};
    const gone = await w.look(25);
    assert.equal(gone.self.waiting, undefined);
    assert.equal(updatesDue(gone).length, 0);
    assert.match((await w.a.apply({ kind: "self" })).message, /found nothing newer, so there is nothing to install/, "never whatever is newest when it runs");
    assert.deepEqual(w.ran, []);
  });

  test(`${kind}: one that was taken back is not offered either while the files of what is newest now cannot be read`, async () => {
    const pub = { latest: "1.2.0", files: { "1.1.0": "aa", "1.2.0": "bb" } };
    const w = desktop(kind, { pub });
    await settle();
    assert.equal((await w.look(8)).self.latest, "1.2.0");
    Object.assign(pub, { latest: "1.1.0", unread: "1.1.0" });
    const st = await w.look(9);
    assert.match(st.error, /Could not count the days/);
    assert.equal(st.self.latest, undefined, "1.2.0 has waited, but it is not published as the newest any more");
    assert.equal(st.self.waiting.latest, "1.1.0");
    assert.equal((await w.a.apply({ kind: "self" })).ok, false);
    assert.deepEqual(w.ran, []);
    delete pub.unread; await w.look(10);
    pub.latest = "1.2.0";
    assert.equal((await w.look(11)).self.waiting.seenAt, T0 + 11 * DAY_MS, "back again: somebody had a reason to take it back, so its days start again");
  });

  test(`${kind}: a version that is no plain version number is never counted, so it never reaches a command`, async () => {
    const odd = "1.1.0 "; // compares as newer, and is not what npm or a file name may be given
    const w = desktop(kind, { pub: { latest: odd, files: { [odd]: "aa" } } });
    await settle();
    const st = await w.look(8);
    assert.equal(st.self.latest, undefined);
    assert.equal(st.self.command, undefined);
    assert.equal(updatesDue(st).length, 0);
    assert.match(st.error, /"1\.1\.0 " is not a version number/);
  });
}

test("announced, but its files are not there yet: said in a sentence, not counted, and never due", async () => {
  const pub = { latest: "1.1.0", files: {} };
  const w = desktop("npm", { pub });
  await settle();
  const st = await w.look(1);
  assert.match(st.error, /Could not count the days of the newest waterplane: 1\.1\.0 is announced, but its files are not there yet\./);
  assert.deepEqual(st.self.waiting, { id: "1.1.0", latest: "1.1.0" });
  assert.match((await w.a.apply({ kind: "self" })).message, /has not started to count for 1\.1\.0/);
  pub.files["1.1.0"] = "aa";
  assert.equal((await w.look(2)).self.waiting.seenAt, T0 + 2 * DAY_MS, "the days start when npm has it, not when GitHub said so");
});

test("switch off = as before: nothing is counted or asked for, the newest is offered, and 'wait' says 0 days", async () => {
  const w = desktop("tarball", { days: 0, pub: { latest: "1.1.0", files: { "1.1.0": "aa" } } });
  const st = await w.look(0);
  assert.deepEqual(st.wait, { days: 0 });
  assert.equal(st.self.latest, "1.1.0"); assert.equal(st.self.waiting, undefined);
  assert.deepEqual(w.asked, []);
  assert.equal(existsSync(join(w.stateDir, WAIT_FILE)), false);
  await w.a.apply({ kind: "self" });
  assert.deepEqual(w.ran, [["update", undefined]]);
});

test("switching on looks once at once, past the 10-minute floor, only when something newer was never seen; off again offers it", async () => {
  const w = desktop("tarball", { days: 0, pub: { latest: "1.1.0", files: { "1.1.0": "aa" } } });
  await w.look(0);
  w.clock.t += 60_000;
  w.checker.setWait(7); await settle();
  assert.equal(w.checker.status().self.waiting.seenAt, T0 + 60_000);
  const looks = w.asked.length;
  w.checker.setWait(0); await settle();
  assert.equal(w.checker.status().self.latest, "1.1.0", "off = offered at once");
  w.checker.setWait(7); await settle();
  assert.equal(w.asked.length, looks, "known already: no second look");
  assert.equal(w.checker.status().self.waiting.seenAt, T0 + 60_000, "and its days go on");
  assert.equal(w.sent.at(-1).wait.days, 7, "every flip is broadcast");
});

test("the switch and the days survive a restart; a roll back never brings an older switch; a damaged file waits", async () => {
  const pub = { latest: "1.1.0", files: { "1.1.0": "aa" } };
  const w = desktop("tarball", { pub });
  await settle();
  const again = desktop("tarball", { days: 0, stateDir: w.stateDir, pub });
  assert.equal(again.on(3).wait.days, 7);
  assert.equal(again.on(3).self.waiting.seenAt, T0);
  assert.equal(neverRestored.has(WAIT_FILE), true);
  rmSync(join(w.stateDir, "updates.json"));
  assert.equal(desktop("tarball", { days: 0, stateDir: w.stateDir, pub }).on(8).self.latest, undefined, "what is newest today is not known, so nothing is offered before the next look");
  for (const bad of ["{", "[]", '{"days":"7"}', '{"days":0,"self":[{"id":1}],"plugins":{}}']) {
    const dir = tmp();
    writeFileSync(join(dir, WAIT_FILE), bad);
    assert.equal(readWait(dir).days, 7, `a shell reads ${bad} as waiting`);
    assert.equal(new UpdateWait(dir).days, 7, bad);
    assert.equal(new UpdateWait(dir).days, 7, "and so does the boot after that one");
  }
  assert.equal(readWait(tmp()).days, 0, "no file = nobody switched it on");
});

test("the days are GitHub's, not this desktop's: a clock that somebody on its network moved, or that starts in the past, changes nothing", async () => {
  const pub = { latest: "1.1.0", files: { "1.1.0": "aa" } };
  const w = desktop("tarball", { pub });
  await settle();
  w.clock.own = T0 + 30 * DAY_MS; // put a month ahead
  assert.equal(w.checker.status().self.latest, undefined);
  assert.equal((await w.a.apply({ kind: "self" })).ok, false);
  await w.checker.check({ timer: true });
  assert.equal(w.checker.status().self.waiting.seenAt, T0, "and a check then dates nothing by it either");
  w.clock.own = T0 - 300 * DAY_MS; // no clock battery: a year behind
  Object.assign(pub, { latest: "1.2.0", files: { ...pub.files, "1.2.0": "bb" } });
  await w.look(3);
  w.clock.own = null;
  assert.equal(w.on(4).self.waiting.seenAt, T0 + 3 * DAY_MS, "not three hundred days ago");
  assert.deepEqual(w.ran, []);

  const row = { repo: "o/demo", url: "https://github.com/o/demo.git", name: "Demo", description: "", maturity: "unrated", latest: { kind: "tag", ref: "v1.1.0", commit: c("1") }, problems: [], id: "demo" };
  const p = desktop("tarball", { catalog: async () => [row], plugins: [{ id: "demo", version: "1.0.0", source: "manager", ref: "v1.0.0", commit: c("0"), dir: "/p/demo", url: row.url, api: PLUGIN_API_VERSION }] });
  await settle();
  p.clock.own = T0 + 30 * DAY_MS;
  assert.match(p.checker.pluginTake("Demo", p.checker.status().catalog[0]), /waits 7 days/);
});

test("GitHub not heard: nothing is counted and nothing is taken by a plain tap; after a restart the row still says what had waited, and the tap asks first", async () => {
  const pub = { latest: "1.1.0", files: { "1.1.0": "aa" } };
  const w = desktop("tarball", { pub });
  await settle();
  const again = desktop("tarball", { days: 0, stateDir: w.stateDir, pub });
  again.clock.t = T0 + 8 * DAY_MS; again.clock.heard = false;
  assert.equal(again.checker.status().self.latest, "1.1.0", "shown by this desktop's own clock until then");
  const hand = desktop("npm", { days: 0, stateDir: w.stateDir, pub });
  hand.clock.t = T0 + 8 * DAY_MS; hand.clock.heard = false;
  assert.deepEqual([hand.checker.status().self.latest, hand.checker.status().self.command], ["1.1.0", undefined], "but no command to paste: a tap is held to GitHub's date, a command to nothing");
  hand.clock.heard = true;
  assert.match(hand.checker.status().self.command, /@1\.1\.0$/);
  again.clock.mute = true;
  const no = await again.a.apply({ kind: "self" });
  assert.equal(no.ok, false); assert.match(no.message, /^GitHub did not answer, and its date is what the days are counted by\. Nothing was installed\.$/);
  again.clock.mute = false; again.clock.t = T0 + 2 * DAY_MS; again.clock.own = T0 + 8 * DAY_MS; // its own clock was wrong all along
  assert.match((await again.a.apply({ kind: "self" })).message, /waits 7 days/);
  assert.deepEqual(again.ran, []);
  assert.equal((await again.a.apply({ kind: "self", early: "1.1.0" })).ok, true, "taking one early needs no date");

  const mute = desktop("tarball", { days: 0, pub });
  Object.assign(mute.clock, { heard: false, mute: true });
  mute.checker.setWait(7); await settle();
  const st = mute.checker.status();
  assert.match(st.error, /Could not count the days a new version waits: GitHub did not answer, and its date is what the days are counted by\./);
  assert.deepEqual(st.self.waiting, { id: "1.1.0", latest: "1.1.0" });

  // Heard on day 0 and blocked since, and the machine slept: the date carried on from then says day 3 on day 6, so nothing new is dated by it.
  const later = { latest: "1.0.0" }, slept = desktop("tarball", { pub: later });
  await settle();
  Object.assign(later, { latest: "1.1.0", files: { "1.1.0": "aa" } });
  slept.clock.mute = true;
  assert.deepEqual((await slept.look(3)).self.waiting, { id: "1.1.0", latest: "1.1.0" }, "seen, and not dated day 3");
  slept.clock.mute = false;
  assert.equal((await slept.look(10)).self.waiting.seenAt, T0 + 10 * DAY_MS);
});

test("a check that breaks half way does not end all later ones", async () => {
  let broken = false;
  const plugin = { id: "demo", version: "1.0.0", ref: "v1.0.0", commit: c("0"), dir: "/p/demo", api: PLUGIN_API_VERSION, get source() { if (broken) throw new Error("broken"); return "manager"; } };
  const w = desktop("tarball", { pub: { latest: "1.1.0", files: { "1.1.0": "aa" } }, plugins: [plugin] });
  await settle();
  broken = true;
  await assert.rejects(w.look(1), /broken/);
  broken = false;
  assert.equal((await w.look(2)).checkedAt, T0 + 2 * DAY_MS, "it ran again, instead of answering that one is still running");
});

test("GitHub's date: asked for each time, read off whatever it answers, never off where it is sent on to, and carried on by a steady clock; a desktop that does not wait never asks", async () => {
  let at = Date.parse("2026-12-09T10:00:00Z"), status = 200; const asked = [];
  const srv = createServer((req, res) => { asked.push(req.url); res.writeHead(status, { date: new Date(at).toUTCString(), ...(status === 302 ? { location: "/elsewhere" } : {}) }); res.end("{}"); });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const knob = `${BRAND.envPrefix}GITHUB_API`, real = Date.now;
  try {
    process.env[knob] = "http://127.0.0.1:1";
    const gh = await import("../dist/updates/github.js");
    assert.deepEqual([await gh.askGithubNow(), gh.githubNow()], [null, null], "nobody answers: no date, never this desktop's");
    process.env[knob] = `http://127.0.0.1:${srv.address().port}`;
    status = 403; // refused, and dated
    assert.equal(await gh.askGithubNow(), at);
    Date.now = () => real() + 30 * DAY_MS; // this desktop's clock is moved
    assert.ok(gh.githubNow() >= at && gh.githubNow() < at + 5_000, `${gh.githubNow() - at} ms on`);
    at += DAY_MS;
    assert.equal(await gh.askGithubNow(), at, "asked again, not carried on");
    status = 302; at += 9 * DAY_MS;
    assert.equal(await gh.askGithubNow(), null);
    assert.ok(gh.githubNow() < at - 8 * DAY_MS, "and a redirect's date is not kept");
    assert.deepEqual([...new Set(asked)], ["/rate_limit"]);
    process.env[knob] = "http://127.0.0.1:1";
    assert.equal(await gh.askGithubNow(), null, "no answer now is no date now, whatever was heard before");
  } finally { Date.now = real; delete process.env[knob]; srv.closeAllConnections(); srv.close(); }
  const off = desktop("tarball", { days: 0, pub: { latest: "1.1.0" } });
  await off.look(0); await off.a.apply({ kind: "self" });
  assert.equal(off.clock.asks, undefined);
});

test("an install the updater does not know keeps its own sentence, with nothing to take now", async () => {
  const w = desktop("unknown", { pub: { latest: "1.1.0" } });
  await settle();
  const st = await w.look(1);
  assert.equal(st.self.waiting, undefined); assert.ok(st.self.why); assert.equal(st.error, undefined);
});

// ── a checkout ────────────────────────────────────────────────────────

test("checkout: commits are offered 7 days after they were first seen, up to exactly the one that has waited; 'now' takes the head shown", async () => {
  const pub = { commits: [c("a"), c("b")] };
  const w = desktop("checkout", { pub });
  await settle();
  pub.commits.push(c("c")); await w.look(3);
  pub.commits.push(c("d"), c("e")); await w.look(6);
  const wait = w.on(6).self;
  assert.equal(wait.behind, 0); assert.equal(wait.command, undefined);
  assert.deepEqual(wait.waiting, { id: c("e"), latest: "4 new commits on origin/main", seenAt: T0 + 6 * DAY_MS, readyAt: T0 + 13 * DAY_MS, nextAt: T0 + 7 * DAY_MS });
  assert.deepEqual(updatesDue(w.on(6)), []);
  const st = w.on(10.5);
  assert.equal(st.self.behind, 2); assert.equal(st.self.waiting.latest, "2 newer commits on origin/main", "beyond the 2 on offer");
  assert.equal(st.self.command, `git fetch && git merge --ff-only ${c("c")} && npm ci && npm run restart`);
  assert.deepEqual(updatesDue(st).map((d) => d.latest), ["2 new commits on origin/main"]);
  await w.a.apply({ kind: "self" });
  assert.deepEqual(w.ran, [["git", c("c")]]);
  const after1 = w.on(10.6).self;
  assert.equal(after1.behind, 0, "counted again from where the checkout is now");
  assert.equal(after1.waiting.latest, "2 new commits on origin/main");
  await w.a.apply({ kind: "self", early: c("e") });
  assert.deepEqual(w.ran.at(-1), ["git", c("e")]);
  assert.equal(w.on(10.7).self.waiting, undefined);
});

test("looking every ten minutes keeps nothing from ageing and does not fill the file", () => {
  let seen = [];
  const step = 10 * 60_000, total = 14 * DAY_MS;
  for (let t = 0; t <= total; t += step) seen = noteSeen(seen, `c${t}`, T0 + t);
  assert.ok(seen.length < 80, `${seen.length} sightings`);
  assert.deepEqual(noteSeen([{ id: "a", at: T0 }], "a", T0 + DAY_MS), [{ id: "a", at: T0 }], "a branch that did not move is one sighting, dated once");
  const counted = seen.map((s, i) => ({ ...s, ahead: i + 1 }));
  const { offer } = waitCut(counted, 7, T0 + total, { forward: () => true, beyond: (a, b) => a.ahead > b.ahead });
  const age = (T0 + total - offer.at) / DAY_MS;
  assert.ok(age >= 7 && age < 7.6, `the offer is ${age} days old`);
});

test("a clock that was set back since does not count as waited", () => {
  const s = [{ id: "1.1.0", at: T0 }];
  const steps = { forward: () => true, beyond: () => false };
  assert.equal(waitCut(s, 7, T0 - 30 * DAY_MS, steps).offer, null);
  assert.equal(waitCut(s, 7, T0 + 7 * DAY_MS - 1, steps).offer, null);
  assert.equal(waitCut(s, 7, T0 + 7 * DAY_MS, steps).offer.id, "1.1.0");
});

const G = { ...process.env, GIT_CONFIG_GLOBAL: "/dev/null", GIT_CONFIG_SYSTEM: "/dev/null", GIT_AUTHOR_NAME: "t", GIT_AUTHOR_EMAIL: "t@t", GIT_COMMITTER_NAME: "t", GIT_COMMITTER_EMAIL: "t@t" };
const sh = (cwd, ...a) => execFileSync("git", a, { cwd, env: G, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
// realGit refuses the file protocol (right in production); the local bare remote needs it here.
const git = async (args, cwd) => { try { return execFileSync("git", args, { cwd, env: G, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }); } catch (e) { throw new Error(String(e.stderr || e.message).trim().split("\n").pop()); } };
const noRun = async () => "";

/** A bare upstream, a `pub` clone that pushes, and the checkout under test. `commit` returns the new head after the push. */
function repos() {
  const base = tmp(), bare = join(base, "up.git"), pub = join(base, "pub"), co = join(base, "co");
  sh(base, "init", "-q", "--bare", "-b", "main", bare);
  mkdirSync(pub); sh(pub, "init", "-q", "-b", "main"); sh(pub, "remote", "add", "origin", bare);
  const commit = (f) => { writeFileSync(join(pub, f), f); sh(pub, "add", f); sh(pub, "commit", "-q", "-m", f); sh(pub, "push", "-q", "-f", "origin", "main"); return sh(pub, "rev-parse", "HEAD"); };
  const first = commit("a");
  sh(base, "clone", "-q", bare, co);
  const revert = (sha, ...opts) => { sh(pub, ...opts, "revert", "--no-edit", sha); sh(pub, "push", "-q", "origin", "main"); return sh(pub, "rev-parse", "HEAD"); };
  return { pub, co, first, commit, revert, head: () => sh(co, "rev-parse", "HEAD") };
}

test("checkout, real git: it goes to exactly the commit asked for, with newer ones left where they are", async () => {
  const r = repos();
  const b = r.commit("b"), d = r.commit("d"), e = r.commit("e");
  assert.deepEqual(await checkoutBehind(r.co, git), { behind: 3, upstream: "origin/main", commit: e });
  assert.deepEqual([...await checkoutAhead(r.co, [r.first, b, d, e, c("f")], git)], [[b, 1], [d, 2], [e, 3]], "not what is here already, nor what git does not know");
  const res = await checkoutUpdate(r.co, git, noRun, false, d);
  assert.equal(res.ok, true, res.message); assert.match(res.message, /^pulled 2 commits from origin\/main/);
  assert.equal(r.head(), d);
  assert.deepEqual(await checkoutUpdate(r.co, git, noRun, false, b), { ok: true, changed: false, message: `already at ${b.slice(0, 9)} or past it` });
  assert.equal(r.head(), d, "never backwards");
  for (const bad of ["--upload-pack=x", "main", d.slice(0, 12)]) assert.match((await checkoutUpdate(r.co, git, noRun, false, bad)).message, /not a commit this checkout can go to.*Nothing was changed\.$/, bad);
});

test("checkout, real git: a commit that is not on the branch any more is neither offered nor taken", async () => {
  const r = repos();
  const bad = r.commit("bad");
  await checkoutBehind(r.co, git);
  assert.equal((await checkoutAhead(r.co, [bad], git)).get(bad), 1);
  sh(r.pub, "reset", "-q", "--hard", r.first);
  const good = r.commit("good");
  await checkoutBehind(r.co, git);
  assert.deepEqual([...await checkoutAhead(r.co, [bad, good], git)], [[good, 1]]);
  const res = await checkoutUpdate(r.co, git, noRun, false, bad);
  assert.equal(res.ok, false); assert.match(res.message, /is not on origin\/main any more.*Nothing was changed\.$/);
  assert.equal(r.head(), r.first);
});

for (const [how, opts] of [["in full", []], ["shortened (revert.reference)", ["-c", "revert.reference=true"]]]) {
  test(`checkout, real git: a commit that a newer one reverts, named ${how}, is skipped: the wait must not hand out what somebody pulled`, async () => {
    const r = repos();
    const fine = r.commit("fine"), bad = r.commit("bad"), more = r.commit("more"), undone = r.revert(bad, ...opts);
    await checkoutBehind(r.co, git);
    assert.deepEqual([...await checkoutAhead(r.co, [fine, bad, more, undone], git)], [[fine, 1], [undone, 4]]);
    const res = await checkoutUpdate(r.co, git, noRun, false, more);
    assert.equal(res.ok, false); assert.match(res.message, /takes back something that .* brings\. Check for updates and look again\. Nothing was changed\.$/);
    assert.equal(r.head(), r.first);
    assert.equal((await checkoutUpdate(r.co, git, noRun, false, undone)).ok, true);
  });
}

test("checkout: a branch that cannot be read keeps what was seen and says so", async () => {
  const pub = { commits: [c("a"), c("b")] };
  const w = desktop("checkout", { pub });
  await settle();
  pub.offline = true;
  const st = await w.look(8);
  assert.match(st.error, /Could not count the days of the newest waterplane: the branch this checkout follows could not be read\./);
  pub.offline = false;
  assert.equal((await w.look(8.1)).self.behind, 1, "first seen 8 days ago, not today");
});

test("a checkout pulled by hand and restarted is counted again at boot, from where it is now", async () => {
  const pub = { commits: [c("a"), c("b"), c("c")] };
  const w = desktop("checkout", { pub });
  await settle();
  assert.equal(w.checker.status().self.waiting.latest, "2 new commits on origin/main");
  const again = desktop("checkout", { days: 0, stateDir: w.stateDir, pub: { commits: [c("c")] } });
  again.checker.start(); await settle(); again.checker.stop();
  assert.equal(again.checker.status().self.behind, 0);
  assert.equal(again.checker.status().self.waiting, undefined, "nothing is waiting any more");
});

test("a check still reading while the checkout moves counts again from where it is then", async () => {
  const pub = { commits: [c("a"), c("b"), c("c")] };
  const plugins = [{ id: "other", version: "1.0.0", source: "manager", ref: "v1.0.0", commit: c("0"), dir: "/p/other", url: "https://example.org/o/other.git", api: PLUGIN_API_VERSION }];
  let hold = false, letGo;
  // Read after the branch was, so the check holds a count from before the move.
  const w = desktop("checkout", { pub, plugins, remoteLatest: async () => { if (hold) await new Promise((r) => { letGo = r; }); return { kind: "tag", ref: "v1.0.0", commit: c("0") }; } });
  await settle();
  hold = true;
  const look = w.look(1); await settle();
  assert.equal(typeof letGo, "function", "the check is waiting for the plugin's answer");
  await w.a.apply({ kind: "self", early: c("c") });
  assert.deepEqual(w.ran, [["git", c("c")]]);
  letGo(); await look;
  const st = w.checker.status();
  assert.deepEqual([st.self.behind, st.self.waiting], [0, undefined], "not the 2 it was behind when the check began");
});

// ── a release, signed and unpacked for real ───────────────────────────

const keys = generateKeys(), other = generateKeys();
const policy = { kind: "verify", key: releaseKey(pubkeyLine(keys.publicPem)) };
const sha = (b) => createHash("sha256").update(b).digest("hex");

/** Put `version` into the folder `dir` as a publisher would, and make it the newest (`release.json`). `body` tells two archives of one version apart. */
function publish(dir, version, { body = "one", key = keys } = {}) {
  const priv = loadPrivateKey(key.privatePem);
  const top = join(tmp(), `${BRAND.slug}-${version}`);
  mkdirSync(join(top, "bin"), { recursive: true });
  writeFileSync(join(top, "release.json"), JSON.stringify({ name: BRAND.slug, version }));
  writeFileSync(join(top, "bin", `${BRAND.slug}.mjs`), body);
  const file = `${BRAND.slug}-${version}.tar.gz`;
  execFileSync("tar", ["-czf", join(dir, file), "-C", join(top, ".."), `${BRAND.slug}-${version}`]);
  const sum = Buffer.from(`${sha(readFileSync(join(dir, file)))}  ${file}\n`), rel = Buffer.from(JSON.stringify({ name: BRAND.slug, version }));
  for (const [name, bytes] of [[`${file}.sha256`, sum], ["release.json", rel]]) { writeFileSync(join(dir, name), bytes); writeFileSync(join(dir, `${name}.sig`), signBytes(priv, bytes) + "\n"); }
  return sha(readFileSync(join(dir, file)));
}
function installed() {
  const dataDir = tmp();
  mkdirSync(join(dataDir, "versions", "1.0.0"), { recursive: true });
  writeFileSync(join(dataDir, "versions", "1.0.0", "release.json"), JSON.stringify({ name: BRAND.slug, version: "1.0.0" }));
  symlinkSync(join("versions", "1.0.0"), join(dataDir, "current"));
  return { mode: { kind: "tarball", dataDir, version: "1.0.0", root: join(dataDir, "versions", "1.0.0") }, cur: () => readlinkSync(join(dataDir, "current")).split("/").pop(), versions: () => readdirSync(join(dataDir, "versions")).filter((v) => !v.startsWith(".")).sort() };
}
async function said(fn) {
  const { log, error } = console, lines = [];
  console.log = console.error = (m) => lines.push(String(m));
  try { return { code: await fn(), text: lines.join("\n") }; } finally { console.log = log; console.error = error; }
}

test("release: one named version comes from its own address, and is installed by the checksum that waited", async () => {
  assert.equal(versionSource("https://github.com/o/r/releases/latest/download/", "1.1.0"), "https://github.com/o/r/releases/download/v1.1.0/");
  assert.equal(versionSource("/mnt/mirror", "1.1.0"), "/mnt/mirror");
  const src = tmp(), i = installed();
  const digest = publish(src, "1.1.0");
  publish(src, "1.2.0");
  assert.equal(await releaseDigest(src, "1.1.0", policy), digest);
  assert.equal(await releaseDigest(src, "1.4.0", policy), null, "not published");
  const r = await said(() => update(i.mode, src, true, policy, { version: "1.1.0", digest }));
  assert.equal(r.code, 0, r.text);
  assert.equal(i.cur(), "1.1.0", "not 1.2.0, the newest");
});

test("release: on GitHub the version that waited is fetched from its own release, never from `latest`", async () => {
  const dirs = { "/o/r/releases/latest/download/": tmp(), "/o/r/releases/download/v1.1.0/": tmp() }, asked = [];
  const digest = publish(dirs["/o/r/releases/download/v1.1.0/"], "1.1.0");
  publish(dirs["/o/r/releases/latest/download/"], "1.2.0");
  const srv = createServer((req, res) => {
    asked.push(req.url);
    const at = Object.keys(dirs).find((d) => req.url.startsWith(d)), file = at && join(dirs[at], req.url.slice(at.length));
    if (!file || !existsSync(file)) { res.writeHead(404); res.end(); return; }
    res.end(readFileSync(file));
  });
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  try {
    const src = `http://127.0.0.1:${srv.address().port}/o/r/releases/latest/download/`, i = installed();
    assert.equal(await releaseDigest(src, "1.1.0", policy), digest);
    assert.equal(await releaseDigest(src, "1.3.0", policy), null, "a 404 is an answer: not published");
    const r = await said(() => update(i.mode, src, true, policy, { version: "1.1.0", digest }));
    assert.equal(r.code, 0, r.text); assert.equal(i.cur(), "1.1.0");
    assert.deepEqual(asked.filter((u) => u.includes("/latest/")), []);
    assert.ok(asked.includes(`/o/r/releases/download/v1.1.0/${BRAND.slug}-1.1.0.tar.gz`));
  } finally { srv.closeAllConnections(); srv.close(); }
  await assert.rejects(releaseDigest("http://127.0.0.1:1/", "1.1.0", policy), "a source that does not answer is no verdict");
});

test("release: replaced, taken back or signed by somebody else is refused and nothing is switched", async () => {
  const src = tmp(), i = installed();
  const digest = publish(src, "1.1.0");
  publish(src, "1.1.0", { body: "two" });
  const swapped = await said(() => update(i.mode, src, true, policy, { version: "1.1.0", digest }));
  assert.equal(swapped.code, 1); assert.match(swapped.text, /The files of 1\.1\.0 were replaced since this desktop first saw it/);
  const gone = await said(() => update(i.mode, src, true, policy, { version: "1.3.0", digest }));
  assert.equal(gone.code, 1); assert.match(gone.text, /1\.3\.0 is not published any more/);
  publish(src, "1.1.0", { key: other });
  await assert.rejects(releaseDigest(src, "1.1.0", policy), /signature/);
  const forged = await said(() => update(i.mode, src, true, policy, { version: "1.1.0" }));
  assert.equal(forged.code, 1); assert.match(forged.text, /signature/);
  assert.equal(i.cur(), "1.0.0"); assert.deepEqual(i.versions(), ["1.0.0"]);
});

test("release: a folder an earlier update left is not taken for the version that waited: its files can be others", async () => {
  const src = tmp(), i = installed(), body = () => readFileSync(join(i.mode.dataDir, "versions", "1.1.0", "bin", `${BRAND.slug}.mjs`), "utf8");
  publish(src, "1.1.0", { body: "one" });
  assert.equal((await said(() => update(i.mode, src, true, policy))).code, 0, "taken at once");
  rmSync(join(i.mode.dataDir, "current")); symlinkSync(join("versions", "1.0.0"), join(i.mode.dataDir, "current")); // rolled back
  const digest = publish(src, "1.1.0", { body: "two" }); // replaced, and these are the files that then waited
  const r = await said(() => update(i.mode, src, true, policy, { version: "1.1.0", digest }));
  assert.equal(r.code, 0, r.text);
  assert.deepEqual([i.cur(), body()], ["1.1.0", "two"]);
  assert.doesNotMatch(r.text, /reusing/);
});

test("in a shell, `update` keeps to the wait: refused with the day and the way around, the one that has waited, or today's behaviour when off", async () => {
  const ledger = (o) => writeFileSync(join(STATE_DIR, WAIT_FILE), JSON.stringify({ days: 7, self: [], plugins: {}, ...o }));
  const src = tmp(), i = installed();
  const d1 = publish(src, "1.1.0"), d2 = publish(src, "1.2.0");
  const now = T0 + 100 * DAY_MS, date = async () => now; // GitHub's, a long way from this machine's
  ledger({ self: [{ id: "1.2.0", at: now - 2 * DAY_MS, digest: d2 }] });
  const no = await said(() => updateWaited(i.mode, src, true, policy, date));
  assert.equal(no.code, 1); assert.match(no.text, /waits 7 days.*first saw 1\.2\.0 on \d{4}-\d\d-\d\d.*update --now` takes it today\./s);
  assert.equal(i.cur(), "1.0.0");
  ledger({ self: [{ id: "1.1.0", at: now - 8 * DAY_MS, digest: d1 }, { id: "1.2.0", at: now - 2 * DAY_MS, digest: d2 }] });
  const mute = await said(() => updateWaited(i.mode, src, true, policy, async () => null));
  assert.equal(mute.code, 1); assert.match(mute.text, /GitHub did not answer.*update --now` takes it today\./s); assert.equal(i.cur(), "1.0.0");
  assert.equal((await said(() => updateWaited(i.mode, src, true, policy, date))).code, 0);
  assert.equal(i.cur(), "1.1.0");
  // 1.3.0 waited, and was taken back since: 1.2.0 is the newest again.
  ledger({ self: [{ id: "1.3.0", at: now - 30 * DAY_MS, digest: "x" }, { id: "1.2.0", at: now - 2 * DAY_MS, digest: d2 }] });
  const back = await said(() => updateWaited(i.mode, src, true, policy, date));
  assert.equal(back.code, 1); assert.match(back.text, /first saw 1\.2\.0/); assert.equal(i.cur(), "1.1.0");
  rmSync(join(STATE_DIR, WAIT_FILE));
  assert.equal((await said(() => updateWaited(i.mode, src, true, policy))).code, 0);
  assert.equal(i.cur(), "1.2.0");
});

test("npm: a version is asked for by name; missing is not an error, and other files than the ones that waited are not installed", async () => {
  const log = [];
  const npm = (integrity) => async (_cmd, args) => { log.push(args.join(" ")); return args[0] === "view" ? `${integrity}\n` : ""; };
  assert.equal(await npmDigest("1.1.0", npm("sha512-aa")), "sha512-aa");
  assert.equal(log[0], `view ${BRAND.slug}@1.1.0 dist.integrity`);
  // The last lines npm 11 prints for a version that is not there.
  assert.equal(await npmDigest("9.9.9", async () => { throw new Error("npm error 404 Note that you can also install from a npm error 404 tarball, folder, http url, or git url. npm error A complete log of this run can be found in: x"); }), null);
  await assert.rejects(npmDigest("1.1.0", async () => { throw new Error("npm error network ENOTFOUND"); }), /could not say anything about 1\.1\.0.*ENOTFOUND/);
  log.length = 0;
  const no = await npmUpdate("/r/lib/node_modules/x", "1.1.0", npm("sha512-other"), "sha512-aa");
  assert.equal(no.ok, false); assert.match(no.message, /other files under 1\.1\.0 than when this desktop first saw it/);
  assert.equal(log.some((l) => l.startsWith("install")), false);
  assert.equal((await npmUpdate("/r/lib/node_modules/x", "1.1.0", npm("sha512-aa"), "sha512-aa")).ok, true);
});

// ── plugins ───────────────────────────────────────────────────────────

test("plugin: a newer one waits, keyed by the commit its tag stands at; 'now' is held to the one shown; a repo that could not be read keeps its days", async () => {
  const row = (ref, commit) => ({ repo: "o/demo", url: "https://github.com/o/demo.git", name: "Demo", description: "", maturity: "unrated", latest: ref ? { kind: "tag", ref, commit } : null, problems: [], id: "demo" });
  const plugins = [{ id: "demo", version: "1.0.0", source: "manager", ref: "v1.0.0", commit: c("0"), dir: "/p/demo", url: "https://github.com/o/demo.git", api: PLUGIN_API_VERSION }];
  let raw = [row("v1.1.0", c("1"))];
  const w = desktop("tarball", { plugins, catalog: async () => raw });
  await settle();
  const e = () => w.checker.status().catalog[0];
  assert.deepEqual(e().waiting, { id: `v1.1.0@${c("1")}`, latest: "v1.1.0", seenAt: T0, readyAt: T0 + 7 * DAY_MS });
  assert.equal(updatesDue(w.checker.status()).length, 0);
  assert.match(w.checker.pluginTake("Demo", e()), /waits 7 days.*v1\.1\.0/);
  assert.equal(w.checker.pluginTake("Demo", e(), `v1.1.0@${c("1")}`), null);
  assert.match(w.checker.pluginTake("Demo", e(), `v1.1.0@${c("2")}`), /not the one you were shown any more/);
  assert.match(w.checker.pluginTake("Demo", undefined), /waits 7 days/, "not in the list = not known, so not taken either");
  raw = [row(null)]; await w.look(2);
  raw = [row("v1.1.0", c("1"))];
  assert.equal((await w.look(3)).catalog[0].waiting.seenAt, T0, "unread on day 2 is not a new version on day 3");
  raw = [row("v1.1.0", c("2"))];
  assert.equal((await w.look(6)).catalog[0].waiting.seenAt, T0 + 6 * DAY_MS, "a moved tag starts again");
  assert.equal(updatesDue(w.on(13)).length, 1);
  w.checker.setWait(0);
  assert.equal(w.checker.pluginTake("Demo", e()), null);
});

test("plugin: one whose commit is not known is not taken by a plain tap either, whatever its row says", async () => {
  const row = (latest) => ({ repo: "o/demo", url: "https://github.com/o/demo.git", name: "Demo", description: "", maturity: "unrated", latest, problems: [], id: "demo" });
  // A plugin added by hand long ago: no record of what stands there, so nothing says it is newer.
  const plugins = [{ id: "demo", version: "1.0.0", source: "manager", dir: "/p/demo", url: "https://github.com/o/demo.git", api: PLUGIN_API_VERSION }];
  let raw = [row({ kind: "branch", ref: "main", commit: c("1") })];
  const w = desktop("tarball", { plugins, catalog: async () => raw });
  await settle();
  const e = () => w.checker.status().catalog[0];
  assert.match(w.checker.pluginTake("Demo", e()), /waits 7 days/, "no mark on the row, and still not taken");
  await w.look(8);
  assert.equal(w.checker.pluginTake("Demo", e()), null, "it has waited");
  raw = [row({ kind: "tag", ref: "v2.0.0" })]; await w.look(9);
  assert.match(w.checker.pluginTake("Demo", e()), /waits 7 days.*has not started to count/, "newest reading without a commit");
});

test("plugin by address: the extra look at where a tag stands is made only while this desktop waits", async () => {
  const url = "https://example.org/o/other.git", pins = [];
  const plugins = [{ id: "other", version: "1.0.0", source: "manager", ref: "v1.0.0", commit: c("0"), dir: "/p/other", url, api: PLUGIN_API_VERSION }];
  const w = desktop("tarball", { days: 0, plugins, remoteLatest: async (_u, pin) => { pins.push(pin); return { kind: "tag", ref: "v1.1.0", ...(pin ? { commit: c("1") } : {}) }; } });
  await w.look(0);
  w.checker.setWait(7); await settle();
  assert.deepEqual(pins, [false, true]);
  assert.equal(w.checker.status().catalog.find((r) => r.installed?.id === "other").waiting.id, `v1.1.0@${c("1")}`);

  const said2 = (long) => { const calls = []; return [calls, async (args) => { calls.push(args.join(" ")); return args.includes("--refs") ? `${c("a")}\trefs/tags/v1.1.0\n` : `${c("a")}\trefs/tags/v1.1.0\n${long}\trefs/tags/v1.1.0^{}\n`; }]; };
  const [plain, git1] = said2(c("b"));
  assert.deepEqual(await remoteLatest(url, false, git1), { kind: "tag", ref: "v1.1.0" });
  assert.equal(plain.length, 1);
  const [pinned, git2] = said2(c("b"));
  assert.deepEqual(await remoteLatest(url, true, git2), { kind: "tag", ref: "v1.1.0", commit: c("b") }, "the commit, not the annotated tag's own object");
  assert.equal(pinned.length, 2);
  const long = "f".repeat(64); // a repo that names its commits by SHA-256
  assert.deepEqual(await remoteLatest(url, true, async (args) => (args.includes("--symref") ? `ref: refs/heads/main\tHEAD\n${long}\tHEAD\n` : "")), { kind: "branch", ref: "main", commit: long });
});

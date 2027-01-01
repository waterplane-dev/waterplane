/**
 * `appRun.ts`, `appSwitch.ts` and `facts.ts` as they really run — the timers, the stores and the link — against a
 * stand-in for `@waterplane/sdk`. Each case here once ended in a build that ran for ever, the wrong app on a phone,
 * or a switch that undid another.
 */
import { after, beforeEach, mock, test } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

const SDK = "data:text/javascript," + encodeURIComponent(`
export function createStore(v){const s=new Set();return{get:()=>v,set(n){n=typeof n==="function"?n(v):n;if(Object.is(n,v))return;v=n;for(const f of [...s])f()},subscribe(f){s.add(f);return()=>{s.delete(f)}}}}
export const T={conn:"open",connSubs:new Set(),fireSubs:new Set(),records:createStore([]),runs:createStore([]),allow:createStore([])};
export const core=()=>({conn:{status:T.conn},queue:{verbs:{removeQueued:(id)=>{T.dropped.push(id);return true}}}});
export const stopFetch=(id)=>{T.records.set(T.records.get().map((r)=>r.item.id===id?{...r,state:"paused"}:r))};
export const deviceId=()=>"me";
export const fetchBuild=(f)=>{T.fetched.push(f.name);const id="loc:"+f.name;T.records.set([{item:{id,...f},state:"queued",received:0,updatedAt:Date.now(),local:true},...T.records.get()]);return id};
export const fireFateNow=(a)=>T.fates.get(a)??null;
export const phoneDownloads={on:()=>true};
export const repoBuilds={runs:()=>T.runs.get(),watch:(f)=>T.runs.subscribe(f),ask:(d)=>{T.asks.push(d)},run:()=>T.ack};
export const shellInstall={supported:()=>true,status:async()=>({caps:{supported:true,canInstall:true,silent:true}}),allowed:()=>T.allow.get(),sources:async()=>T.sources,install:async(id)=>{T.installs.push(id)},setCleanAfterInstall:async()=>{}};
export const watchConnStatus=(f)=>{T.connSubs.add(f);return()=>T.connSubs.delete(f)};
export const watchFires=(f)=>{T.fireSubs.add(f);return()=>T.fireSubs.delete(f)};
export const watchPullRecords=(f)=>{f(T.records.get());return T.records.subscribe(()=>f(T.records.get()))};
export const setInstallAllow=(p)=>{T.allow.set(p)};
export const setRepoApps=(d,on)=>T.repoApps(d,on);
export const extStorage=()=>({read:(k,d)=>T.mem.has(k)?JSON.parse(T.mem.get(k)):d,write:(k,v)=>{T.mem.set(k,JSON.stringify(v))}});
export const featureSheetId=(a,b)=>a+":"+b;
export const pluginClient=()=>({read:async()=>({ok:true,result:{apps:await T.readiness()}})});
`);
registerHooks({ resolve: (spec, ctx, next) => (spec === "@waterplane/sdk" ? { url: SDK, shortCircuit: true } : next(spec, ctx)) });
globalThis.document ??= { visibilityState: "visible", addEventListener() {}, removeEventListener() {} };

mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_800_000_000_000 });
const { T } = await import("@waterplane/sdk");
const R = await import("./appRun.ts");
const { switchOff, decidedApps } = await import("./appSwitch.ts");
const { facts, setLog } = await import("./state.ts");
const { readFacts } = await import("./facts.ts");
const { sources } = await import("./installedNow.ts");
const { busyOf } = await import("./appFlow.ts");
const { rowAt } = await import("./appList.ts");

const MIN = 60_000, H = 60 * MIN;
const own = { installer: "wp", updateOwner: "wp" };
const apk = (rel, at) => ({ rel: `.claude/outbox/${rel}`, mtime: at, size: 5 });
const APK = { id: "apk", name: "Release APK", apk: true };
const repo = (name, pkg, { apks = [], apps = true, ...over } = {}) => ({ repoId: name, repoName: name, repoDir: `/r/${name}`, module: "app", key: "desktop", pkg,
  apks: apks.length, newestApks: apks, newestApk: apks[0], builds: [APK], autoPull: { enabled: false, builds: true, maxBytes: 0, newestMatches: true, apps }, ...over });
const installed = (pkg, file, r) => ({ key: `me:${file}`, deviceId: "me", pullId: file, outcome: "installed", pkg, file, repo: r, version: "1", at: Date.now() - 8 * H, reportedAt: Date.now() - 8 * H });
const made = (runId, repoName, buildId, files, over = {}) => ({ runId, repoDir: `/r/${repoName}`, buildId, name: "Release APK", status: "done", startedAt: Date.now(), finishedAt: Date.now(),
  artifacts: files.map((name) => ({ name, relPath: `.claude/outbox/${name}`, repoId: repoName, size: 5, mtime: Date.now() })), ...over });
/** Let promises settle, then let `ms` of the page's own clock pass, a second at a time. */
const settle = async () => { for (let i = 0; i < 20; i++) await Promise.resolve(); };
const pass = async (ms) => { await settle(); for (let t = 0; t < ms; t += 1000) { mock.timers.tick(Math.min(1000, ms - t)); await settle(); } };
const link = (s) => { T.conn = s; for (const f of T.connSubs) f(s); };
const acked = (runId) => { T.fates.set("ack", { kind: "acked", runId }); for (const f of T.fireSubs) f(); };
const row = (key) => rowAt(R.rowsNow(), key);

let stop = null;
async function start({ fs, log = [], allow = [], phone = {} }) {
  T.readiness = () => fs;
  T.allow.set(allow);
  T.sources = { self: "wp", byPkg: phone };
  setLog({ entries: log, devices: [], total: log.length });
  facts.set({ apps: fs, at: Date.now() });
  stop = R.startAppRuns();
  await settle();
}
beforeEach(() => {
  stop?.(); stop = null;
  Object.assign(T, { conn: "open", asks: [], fetched: [], installs: [], dropped: [], fates: new Map(), mem: new Map([["seenInstalled", "[]"]]), ack: "ack", repoApps: async () => "saved" });
  T.records.set([]); T.runs.set([]); sources.set(null); R.wants.set(new Map()); R.builds.set(new Map());
});
after(() => { stop?.(); mock.timers.reset(); });

const paint = () => ({ fs: [repo("paint", "com.x", { apks: [apk("paint-1.apk", Date.now() - 9 * H)] })], log: [installed("com.x", "paint-1.apk", "paint")], allow: ["com.x"], phone: { "com.x": own } });

test("a build that ended while the phone was away is asked for again, and one nobody remembers ends (R-apk-040)", async () => {
  await start(paint());
  R.buildApp(row("com.x"), APK);
  acked("run1");
  T.runs.set([made("run1", "paint", "apk", [], { status: "running", finishedAt: undefined })]);
  link("closed");
  T.asks.length = 0;
  link("open");
  assert.deepEqual(T.asks, ["/r/paint"], "its end was said to nobody, so the desktop is asked");
  T.runs.set([]); // the desktop restarted: its list names no such run
  await pass(50_000);
  assert.equal(R.builds.get().get("com.x").error, undefined);
  await pass(20_000);
  assert.match(R.builds.get().get("com.x").error, /does not remember/);
  assert.equal(busyOf({ row: row("com.x"), build: R.builds.get().get("com.x"), runs: [], online: true, now: Date.now() }), null);
  // Much later a second build: its run is not in the list for a moment, which is no reason to give it up.
  R.dropBuild(row("com.x"));
  await pass(5 * MIN);
  R.buildApp(row("com.x"), APK);
  acked("run2");
  await pass(3000);
  assert.equal(R.builds.get().get("com.x").error, undefined);
});

test("building one app never installs its neighbour, and the wrong button is not remembered (R-apk-040)", async () => {
  const old = Date.now() - 9 * H;
  const apks = [apk("driver-1.apk", old), apk("lab-1.apk", old)];
  const builds = [{ ...APK, id: "lab" }, { ...APK, id: "drv", name: "Driver APK" }];
  await start({ fs: ["dev.lab", "dev.driver"].map((p) => repo("park", p, { apks, builds })), allow: ["dev.lab"],
    log: [installed("dev.lab", "lab-1.apk", "park"), installed("dev.driver", "driver-1.apk", "park")], phone: { "dev.lab": own, "dev.driver": own } });
  R.buildApp(row("dev.lab"), builds[1]);
  acked("run1");
  T.runs.set([made("run1", "park", "drv", ["driver-2.apk"])]);
  await pass(20_000);
  assert.deepEqual([T.fetched, T.installs], [[], []]);
  assert.match(R.builds.get().get("dev.lab").error, /"Driver APK" made another app/);
  assert.equal(R.usedButton(row("dev.lab")), undefined);
  // A name nobody knows: fetched, read, and only then judged.
  R.buildApp(row("dev.lab"), builds[1]);
  acked("run2");
  T.runs.set([made("run2", "park", "drv", ["mystery-2.apk"])]);
  await settle();
  assert.deepEqual(T.fetched, ["mystery-2.apk"]);
  T.records.set(T.records.get().map((r) => ({ ...r, state: "done", received: 5, pkg: "dev.driver", pkgLabel: "Driver" })));
  await pass(20_000);
  assert.deepEqual(T.installs, []);
  assert.match(R.builds.get().get("dev.lab").error, /another app \(Driver\)/);
});

test("the right build of an app that updates by itself is installed once (R-apk-040)", async () => {
  await start(paint());
  R.buildApp(row("com.x"), APK);
  acked("run1");
  T.runs.set([made("run1", "paint", "apk", ["paint-2.apk"])]);
  await settle();
  T.records.set(T.records.get().map((r) => ({ ...r, state: "done", received: 5, pkg: "com.x", pkgVersion: "2" })));
  await pass(20_000);
  assert.deepEqual(T.installs, ["loc:paint-2.apk"]);
});

test("a build tapped offline is not called off when the app is opened again later", async () => {
  T.mem.set("builds", JSON.stringify([["com.x", { repoId: "paint", repoDir: "/r/paint", repoName: "paint", buildId: "apk", buildName: "Release APK", pkg: "com.x", at: Date.now() - 10 * MIN, ackId: "gone" }]]));
  T.conn = "connecting";
  await start(paint());
  await pass(10_000);
  link("open");
  await pass(10_000);
  assert.equal(R.builds.get().get("com.x").error, undefined, "the desktop gets five minutes from the moment it can hear of it");
  T.runs.set([made("run9", "paint", "apk", ["paint-2.apk"])]);
  await pass(2000);
  assert.deepEqual(T.fetched, ["paint-2.apk"]);
});

test("switching one app on does not undo a switch turned meanwhile (R-apk-039)", async () => {
  await start({ fs: [repo("a", "com.a", { apps: false }), repo("b", "com.b")], log: [installed("com.a", "a-1.apk", "a"), installed("com.b", "b-1.apk", "b")], allow: ["com.b"], phone: { "com.a": own, "com.b": own } });
  let answer;
  T.repoApps = (_dir, on) => (on ? new Promise((r) => { answer = r; }) : Promise.resolve("saved"));
  const p = R.turnOn([row("com.a")]);
  switchOff(row("com.b"), R.rowsNow());
  answer("saved");
  assert.equal(await p, true);
  assert.deepEqual(T.allow.get(), ["com.a"]);
});

test("a switch the desktop refused stays off and says so to its caller", async () => {
  await start({ ...paint(), fs: [repo("paint", "com.x", { apps: false })], allow: [] });
  T.repoApps = async () => "unsent";
  assert.equal(await R.turnOn([row("com.x")]), false);
  assert.deepEqual(T.allow.get(), []);
  assert.deepEqual(decidedApps(), []);
});

const firstInstall = () => T.records.set([{ item: { id: "r", repoId: "paint", repoName: "paint", name: "p.apk", relPath: "o/p.apk", size: 1, mtime: Date.now() }, state: "done", received: 1,
  updatedAt: Date.now(), pkg: "com.x", pkgVersion: "1", install: "installed", installedAt: Date.now() }]);

test("installing is the yes, also when the desktop was away at that moment (R-apk-039)", async () => {
  await start({ fs: [repo("paint", "com.x", { apps: false })], phone: { "com.x": own } });
  T.conn = "closed";
  T.repoApps = async () => "unsent";
  firstInstall();
  await pass(3000);
  assert.deepEqual(T.allow.get(), []);
  T.repoApps = async () => "saved";
  link("open");
  await pass(3000);
  assert.deepEqual(T.allow.get(), ["com.x"]);
  assert.equal(JSON.parse(T.mem.get("seenInstalled")).includes("com.x"), true);
});

test("installing is the yes, also when the desktop names the repo only later (R-apk-039)", async () => {
  await start({ fs: [], phone: { "com.x": own } });
  const opened = [];
  T.repoApps = async (dir) => { opened.push(dir); return "saved"; };
  firstInstall();
  await pass(3000);
  facts.set({ apps: [repo("paint", "com.x", { apps: false })], at: Date.now() + 1 });
  await pass(3000);
  assert.deepEqual(opened, ["/r/paint"], "the repo's rule was opened with the switch");
  assert.deepEqual(T.allow.get(), ["com.x"]);
});

test("a read that began before a change is read again, so the switch does not show the old answer", async () => {
  await start({ ...paint(), fs: [repo("paint", "com.x", { apps: false })], allow: [] });
  let apps = false, reads = 0;
  const waiting = [];
  T.readiness = () => { reads++; const now = [repo("paint", "com.x", { apps })]; return new Promise((r) => waiting.push(() => r(now))); };
  T.repoApps = async () => { apps = true; return "saved"; };
  const first = readFacts(); // the screen opened: its read is out
  await settle();
  await R.turnOn([row("com.x")]);
  assert.equal(row("com.x").auto, true, "said at once");
  waiting.shift()(); await settle();
  assert.equal(row("com.x").auto, true, "the answer from before the change is not shown");
  waiting.shift()(); await first;
  assert.deepEqual([reads, row("com.x").auto], [2, true]);
});

test("an install the phone says nothing about ends in a sentence, and a late answer takes it back (R-apk-038)", async () => {
  await start(paint());
  R.putOn("com.x", { name: "paint-2.apk", at: Date.now(), repoId: "paint", relPath: ".claude/outbox/paint-2.apk", size: 5 });
  T.records.set(T.records.get().map((r) => ({ ...r, state: "done", received: 5, pkg: "com.x", pkgVersion: "2" })));
  await pass(75_000);
  assert.deepEqual(T.installs, ["loc:paint-2.apk"]);
  assert.match(R.wants.get().get("com.x").error, /did not say how the install went/);
  T.records.set(T.records.get().map((r) => ({ ...r, install: "installed", installedAt: Date.now() })));
  await settle();
  assert.equal(R.wants.get().size, 0);
});

test("a download can be stopped, and one that was removed says so (R-apk-038)", async () => {
  await start(paint());
  const file = { name: "paint-2.apk", at: Date.now(), repoId: "paint", relPath: ".claude/outbox/paint-2.apk", size: 5 };
  R.putOn("com.x", file);
  T.records.set(T.records.get().map((r) => ({ ...r, state: "downloading" })));
  R.stopUpdate(row("com.x"), "loc:paint-2.apk");
  assert.deepEqual([R.wants.get().size, T.records.get()[0].state], [0, "paused"]);
  await pass(20_000);
  assert.deepEqual(T.installs, []);
  T.records.set([]);
  R.putOn("com.x", file);
  T.records.set([]);
  await pass(15_000);
  assert.match(R.wants.get().get("com.x").error, /was removed before it was done/);
});

test("a build the desktop refuses is said on the app, once, and leaves no stuck send behind (R-apk-040)", async () => {
  await start(paint());
  R.buildApp(row("com.x"), APK);
  T.fates.set("ack", { kind: "refused", reason: "that repo is not here any more." });
  for (const f of T.fireSubs) f();
  assert.equal(R.builds.get().get("com.x").error, "The desktop did not start the build: that repo is not here any more.");
  await settle();
  assert.deepEqual(T.dropped, ["ack"]);
  await pass(5000);
  assert.deepEqual(T.dropped, ["ack"]);
});

test("a tapped file is put on only once the phone has said whose it is, and another app's never (R-apk-038)", async () => {
  await start(paint());
  const tap = (name) => R.putOn("com.x", { name, at: Date.now(), repoId: "paint", relPath: `.claude/outbox/${name}`, size: 5 });
  const patch = (over) => T.records.set(T.records.get().map((r, i) => (i ? r : { ...r, ...over })));
  // As the phone really tells it: the end of the download first, the app in a second message.
  tap("paint-2.apk");
  patch({ state: "done", received: 5 });
  await pass(2000);
  assert.deepEqual(T.installs, []);
  patch({ pkg: "com.x", pkgVersion: "2" });
  await settle();
  assert.deepEqual(T.installs, ["loc:paint-2.apk"]);
  patch({ install: "installed", installedAt: Date.now() });
  await settle();

  tap("driver.apk");
  patch({ state: "done", received: 5 });
  await pass(2000);
  patch({ pkg: "com.driver", pkgLabel: "Driver" });
  await pass(3000);
  assert.deepEqual(T.installs, ["loc:paint-2.apk"], "the other app was not put on");
  assert.equal(row("com.x").state, "ok");
  T.records.set([...T.records.get()]); // the queue is read again every 15 s
  await settle();
  assert.match(R.wants.get().get("com.x").error, /another app: Driver/, "and the sentence outlives that");
  await pass(11 * MIN);
  T.records.set([...T.records.get()]);
  assert.equal(R.wants.get().size, 0);

  tap("odd.apk");
  patch({ state: "done", received: 5 });
  await pass(12_000);
  assert.deepEqual(T.installs, ["loc:paint-2.apk"]);
  assert.match(R.wants.get().get("com.x").error, /could not tell which app/);
});

test("an app no repo builds gets its switch too, and its rule should a repo name it later (R-apk-039)", async () => {
  await start({ fs: [], phone: { "com.x": own } });
  firstInstall();
  await pass(3000);
  assert.deepEqual(T.allow.get(), ["com.x"]);
  const opened = [];
  T.repoApps = async (dir) => { opened.push(dir); return "saved"; };
  facts.set({ apps: [repo("paint", "com.x", { apps: false })], at: Date.now() });
  await pass(3000);
  assert.deepEqual([opened, T.allow.get()], [["/r/paint"], ["com.x"]]);
});

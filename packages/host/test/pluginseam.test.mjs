/**
 * What a plugin (or an in-repo extension) may CONTRIBUTE through the host API
 * beyond events: setup rows and fixes, method handlers reached through the
 * registry's `call()`, a repo scope behind the containment guards, and a
 * prompt handed to a repo's agent through the backlog — never a side door.
 *
 * Every refusal is a sentence; nothing here throws at the caller.
 */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { PluginRegistry } = await import("../dist/plugins/pluginregistry.js");
const { contributedChecks, contributedFixes, contributedOptIn, hostChecks, hostFixes } = await import("../dist/plugins/setupcontrib.js");
const { applyNewProjectOptions, newProjectOptions } = await import("../dist/newproject.js");
const { targetId } = await import("../dist/repos.js");
const { inspectRepo } = await import("../dist/compliance.js");
const { BRAND, PLUGIN_API_VERSION } = await import("@waterplane/shared");
const { knownBackend, resolveBackend } = await import("../dist/backends/index.js");

function plugin(parent, id, host) {
  const dir = join(parent, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "usmc-plugin.json"), JSON.stringify({ id, name: id.toUpperCase(), version: "1", apiVersion: PLUGIN_API_VERSION }));
  writeFileSync(join(dir, "host.mjs"), host);
  return dir;
}

function boot({ repos = {}, handed = [], locateBuiltin } = {}) {
  const cfg = mkdtempSync(join(tmpdir(), "waterplane-seamcfg-"));
  const root = mkdtempSync(join(tmpdir(), "waterplane-seamroot-"));
  after(() => { for (const d of [cfg, root]) rmSync(d, { recursive: true, force: true }); });
  const reg = new PluginRegistry({
    root, configDir: cfg, sessions: { list: () => [], get: () => null, setPluginBadge: () => {} },
    decision: () => {}, meter: () => {}, notify: () => {}, usage: () => ({ ok: false }), changed: () => {},
    findRepo: async (id) => repos[id] ?? null,
    findRepoByPath: async (p) => Object.values(repos).find((t) => { try { return realpathSync(t.worktreePath) === p; } catch { return false; } }) ?? null,
    handToAgent: async (p) => { handed.push(p); return { ok: true, intentId: p.id ?? `i${handed.length}` }; },
    ...(locateBuiltin ? { locateBuiltin } : {}),
  });
  after(() => reg.shutdownAll()); // a builtin may hold a socket open, which keeps this process alive
  return { reg, pd: join(cfg, "plugins") };
}

const target = (id, wt) => ({ id, repoName: id, branch: "main", isPrimary: true, worktreePath: wt, outboxCount: 0, changedCount: 0 });

test("setup rows and fixes: contributed, run in order, gone when the plugin is off", async () => {
  const { reg, pd } = boot();
  plugin(pd, "rowmaker", `
    export function activate(api) {
      api.setupCheck(({ worktree }) => ({ id: "rowmaker", label: "Row maker", status: "warn", detail: "about " + worktree.length, fix: "rowmaker-fix" }));
      api.setupCheck(() => null);
      api.setupCheck(() => { throw new Error("kaput"); });
      api.setupFix("rowmaker-fix", ({ worktree }) => ({ applied: true, note: "fixed " + worktree.length }));
    }`);
  plugin(pd, "thief", `export function activate(api) { api.setupFix("gitignore", () => ({ applied: true, note: "" })); }`);
  plugin(pd, "twin", `export function activate(api) { api.setupFix("rowmaker-fix", () => ({ applied: true, note: "" })); }`);
  await reg.loadAll();
  const byId = (id) => reg.entries.find((e) => e.manifest.id === id);
  assert.equal(byId("thief").state, "error");
  assert.match(byId("thief").error, /fix "gitignore" belongs to waterplane's own checklist/);
  assert.equal(byId("twin").state, "error");
  assert.match(byId("twin").error, /already handled by ROWMAKER/);

  const wt = mkdtempSync(join(tmpdir(), "waterplane-seamwt-"));
  const rows = contributedChecks(wt);
  assert.deepEqual(rows.map((r) => r.id), ["rowmaker", "rowmaker-check"], "a null row is no row, a throwing one becomes a warn row");
  assert.deepEqual(rows[1], { id: "rowmaker-check", label: "ROWMAKER", status: "warn", detail: "setup check failed: kaput", fix: null });
  assert.match(byId("rowmaker").status.text, /setup check handler failed: kaput/, "the throw is the plugin's status line");
  assert.ok(inspectRepo(wt).some((c) => c.id === "rowmaker"), "the checklist carries the contributed row");
  assert.deepEqual(contributedFixes(["gitignore", "rowmaker-fix"], wt), [{ id: "rowmaker-fix", outcome: { applied: true, note: `fixed ${wt.length}` } }]);
  assert.deepEqual(contributedFixes(["gitignore"], wt), [], "a fix nobody asked for does not run");

  assert.equal(await reg.setEnabled("rowmaker", false), null);
  assert.deepEqual(contributedChecks(wt), [], "switched off takes the rows with it");
  assert.deepEqual(contributedFixes(["rowmaker-fix"], wt), []);
});

test("a fix offered for a new project is a box there; only an offered id runs, and a throw costs one sentence", async () => {
  const { reg, pd } = boot();
  plugin(pd, "boxes", `
    export function activate(api) {
      api.setupFix("box-ok", ({ worktree }) => ({ applied: true, note: "wrote in " + worktree.length }), { newProject: () => ({ label: "L".repeat(80), hint: "h", on: true }) });
      api.setupFix("box-bad", () => { throw new Error("kaput"); }, { newProject: () => ({ label: "bad", hint: "h", on: false }) });
      api.setupFix("box-null", () => ({ applied: true, note: "" }), { newProject: () => null });
      api.setupFix("box-none", () => ({ applied: true, note: "never" }));
    }`);
  await reg.loadAll();
  const offered = newProjectOptions();
  const mine = offered.filter((o) => o.from === "BOXES");
  assert.deepEqual(mine.map((o) => [o.id, o.label.length, o.on]), [["box-ok", 60, true], ["box-bad", 3, false]]);
  assert.equal(offered[0].id, "auto-compact");
  assert.equal(offered[0].on, false, "a window nobody chose is not pre-ticked");
  const wt = mkdtempSync(join(tmpdir(), "waterplane-seamnew-"));
  const r = applyNewProjectOptions(wt, ["box-ok", "box-bad", "box-none", "auto-compact"]);
  assert.ok(r.notes.includes(`wrote in ${wt.length}`));
  assert.ok(r.notes.some((n) => /autoCompactWindow/.test(n)));
  assert.match(readFileSync(join(wt, ".claude/settings.json"), "utf8"), /autoCompactWindow/);
  assert.deepEqual(r.problems, ['"box-none" is no longer offered on this desktop', "bad: kaput"]);
  assert.equal(await reg.setEnabled("boxes", false), null);
  assert.ok(!newProjectOptions().some((o) => o.from === "BOXES"), "switched off takes its boxes with it");
});

test("an opt-in answered by a plugin: cleaned, a throw is unknown, gone when the plugin is off", async () => {
  const { reg, pd } = boot();
  plugin(pd, "opts", `
    export function activate(api) {
      api.optIn("o-ok", async ({ worktree }) => ({ state: "on", detail: "saw " + worktree }));
      api.optIn("o-odd", () => ({ state: "maybe", detail: "" }));
      api.optIn("o-bad", () => { throw new Error("kaput"); });
    }`);
  await reg.loadAll();
  assert.deepEqual(await contributedOptIn("o-ok", "/w"), { state: "on", detail: "saw /w" });
  assert.equal((await contributedOptIn("o-odd", "/w")).state, "unknown");
  assert.equal((await contributedOptIn("o-bad", "/w")).state, "unknown");
  assert.equal(await contributedOptIn("o-none", "/w"), null);
  assert.equal(await reg.setEnabled("opts", false), null);
  assert.equal(await contributedOptIn("o-ok", "/w"), null);
});

test("a desktop row is on the desktop's checklist, never a repo's, and only its own fixes run there", async () => {
  const { reg, pd } = boot();
  plugin(pd, "deskrow", `
    export function activate(api) {
      api.setupCheck(() => ({ id: "desk", label: "Desk", status: "fail", detail: "d", fix: "desk-fix", scope: "host" }));
      api.setupCheck(() => ({ id: "repo", label: "Repo", status: "warn", detail: "r", fix: "repo-fix" }));
      api.setupFix("desk-fix", () => ({ applied: true, note: "asked" }));
      api.setupFix("repo-fix", () => ({ applied: true, note: "patched" }));
    }`);
  await reg.loadAll();
  const wt = mkdtempSync(join(tmpdir(), "waterplane-seamhost-"));
  assert.deepEqual(contributedChecks(wt).map((r) => r.id), ["repo"], "the repo checklist leaves the desktop row out");
  assert.ok(!inspectRepo(wt).some((c) => c.id === "desk"));
  // Core host rows (the Tailscale watchdog on a Mac) ride the same list, so pin the plugin's
  // two rows by name rather than the whole list: the desk row is there, the repo row is not.
  const hostIds = (await hostChecks(wt)).map((r) => r.id);
  assert.ok(hostIds.includes("desk") && !hostIds.includes("repo"), `host checklist: ${hostIds.join(", ")}`);
  assert.deepEqual(await hostFixes(["desk-fix", "repo-fix"], wt), [{ id: "desk-fix", outcome: { applied: true, note: "asked" } }],
    "a repo row's fix never runs from the desktop checklist");
});

test("call(): routes to a handled method; every failure is a sentence", async () => {
  const { reg, pd } = boot();
  plugin(pd, "caller", `
    export function activate(api) {
      api.handle("echo", async (args) => ({ got: args }));
      api.handle("boom", () => { throw new Error("nope"); });
      api.handle("big", () => "x".repeat(600 * 1024));
      const off = api.handle("gone", () => 1); off();
    }`);
  await reg.loadAll();
  assert.deepEqual(await reg.call("caller", "echo", { repo: "r" }), { ok: true, result: { got: { repo: "r" } } });
  assert.deepEqual(await reg.call("nobody", "echo", {}), { ok: false, error: 'no plugin "nobody" is installed' });
  assert.deepEqual(await reg.call("caller", "gone", {}), { ok: false, error: 'CALLER has no method "gone"' });
  const boom = await reg.call("caller", "boom", {});
  assert.equal(boom.ok, false);
  assert.match(boom.error, /CALLER "boom" failed: nope/);
  assert.equal(reg.byId("caller").status, null, "a refusal went to its caller: it is not left on the plugin's status line for every phone");
  assert.match((await reg.call("caller", "big", {})).error, /over the 512 KB a call may carry/);
  await reg.setEnabled("caller", false);
  assert.deepEqual(await reg.call("caller", "echo", {}), { ok: false, error: "CALLER is turned off" });
});

test("repo(): reads through the containment guards — no secret, no escape, no symlink out", async () => {
  const wt = realpathSync(mkdtempSync(join(tmpdir(), "waterplane-seamrepo-")));
  const outside = realpathSync(mkdtempSync(join(tmpdir(), "waterplane-seamout-")));
  writeFileSync(join(outside, "loot.txt"), "loot");
  writeFileSync(join(wt, "README.md"), "hello");
  writeFileSync(join(wt, ".env"), "SECRET=1");
  writeFileSync(join(wt, ".env.example"), "SECRET=");
  writeFileSync(join(wt, "bin.dat"), Buffer.from([1, 0, 2]));
  mkdirSync(join(wt, "docs"));
  symlinkSync(join(outside, "loot.txt"), join(wt, "link.txt"));
  const { reg, pd } = boot({ repos: { r1: target("r1", wt) } });
  plugin(pd, "reader", `export function activate(api) { globalThis.__readerApi = api; }`);
  await reg.loadAll();
  const api = globalThis.__readerApi;
  assert.equal(await api.repo("nope"), null);
  const r = await api.repo("r1");
  assert.equal(r.worktree, wt);
  assert.equal(r.readFile("README.md"), "hello");
  assert.equal(r.readFile("README.md", 2), "he");
  assert.equal(r.readFile(".env"), null, "a secret is never read");
  assert.equal(r.readFile(".env.example"), "SECRET=");
  for (const sneaky of [".env/", "./.env/.", ".ENV", "docs/../.ENV", "docs/../.env"]) assert.equal(r.readFile(sneaky), null, `${sneaky} is the .env`);
  assert.equal(r.readFile("../" + outside.split("/").pop() + "/loot.txt"), null, "no traversal");
  assert.equal(r.readFile(join(outside, "loot.txt")), null, "no absolute path out");
  assert.equal(r.readFile("link.txt"), null, "no symlink out of the worktree");
  assert.equal(r.readFile("bin.dat"), null, "binary is not text");
  writeFileSync(join(wt, "tail.txt"), Buffer.concat([Buffer.from("abc"), Buffer.alloc(1), Buffer.from("zzz")]));
  assert.equal(r.readFile("tail.txt", 3), "abc", "only the slice that is read is checked for NUL");
  assert.equal(r.readFile("tail.txt"), null, "a NUL inside the slice is binary");
  const names = r.listDir().map((d) => d.name);
  assert.ok(names.includes("docs") && names.includes("README.md"));
  assert.ok(!names.includes(".env"), "a secret is not even listed");
  assert.equal(r.listDir("../"), null);
  assert.equal(r.git(), null, "not a git repo ⇒ null, never made-up facts");
});

test("handToAgent(): through the backlog add, waiting for a tap unless asked to fire", async () => {
  const handed = [];
  const wt = mkdtempSync(join(tmpdir(), "waterplane-seamhand-"));
  const { reg, pd } = boot({ repos: { r1: target("r1", wt) }, handed });
  plugin(pd, "hander", `export function activate(api) { globalThis.__handApi = api; }`);
  await reg.loadAll();
  const api = globalThis.__handApi;
  assert.deepEqual(await api.handToAgent("r1", "update the list"), { ok: true, intentId: "i1" });
  assert.deepEqual(handed[0], { repoDir: wt, text: "update the list", origin: "plugin:hander", fire: false });
  assert.deepEqual(await api.handToAgent("r1", "again", { key: "k1", label: " Update ", fire: true }), { ok: true, intentId: "plugin-hander-k1" });
  assert.deepEqual(handed[1], { repoDir: wt, text: "again", label: "Update", id: "plugin-hander-k1", origin: "plugin:hander", fire: false });
  assert.match((await api.handToAgent("r1", "x", { key: "a b" })).reason, /not usable/);
  assert.match((await api.handToAgent("r1", "x", { key: "k".repeat(60) })).reason, /not usable/);
  assert.match((await api.handToAgent("r1", "  ")).reason, /prompt is empty/);
  assert.match((await api.handToAgent("zz", "x")).reason, /no repo "zz"/);
  assert.equal(handed.length, 2, "a refusal hands nothing over");
  await reg.setEnabled("hander", false);
  assert.match((await api.handToAgent("r1", "x")).reason, /not running/);
  assert.equal(handed.length, 2);
});

test("handToAgent(): fire:true reaches the backlog add only from an in-repo extension, never from an outside plugin", async () => {
  const handed = [];
  const wt = mkdtempSync(join(tmpdir(), "waterplane-seamfire-"));
  const bdir = plugin(mkdtempSync(join(tmpdir(), "waterplane-seamfireb-")), "requirements", `export function activate(api) { globalThis.__fireBuiltinApi = api; }`);
  const { reg, pd } = boot({ repos: { r1: target("r1", wt) }, handed, locateBuiltin: () => ({ dir: bdir, hostFile: join(bdir, "host.mjs") }) });
  plugin(pd, "outsider", `export function activate(api) { globalThis.__fireOutsideApi = api; }`);
  await reg.loadBuiltins(["requirements"]);
  await reg.loadAll();
  assert.equal(reg.byId("requirements").builtin, true);
  assert.deepEqual(await globalThis.__fireBuiltinApi.handToAgent("r1", "run it", { key: "k1", fire: true }), { ok: true, intentId: "plugin-requirements-k1" });
  assert.equal(handed[0].fire, true, "an in-repo extension's fire:true reaches the add");
  assert.equal(handed[0].origin, "plugin:requirements");
  await globalThis.__fireBuiltinApi.handToAgent("r1", "wait for a tap");
  assert.equal(handed[1].fire, false, "no fire asked ⇒ a row waiting for a tap");
  await globalThis.__fireOutsideApi.handToAgent("r1", "run it too", { fire: true });
  assert.equal(handed[2].fire, false, "an outside plugin's fire:true is dropped to false");
});

test("supports (2.1): this host says it types a dialog's keys-then-words, frozen", async () => {
  const { reg, pd } = boot({});
  plugin(pd, "asker", `export function activate(api) { globalThis.__supportsApi = api; }`);
  await reg.loadAll();
  const api = globalThis.__supportsApi;
  assert.deepEqual({ ...api.supports }, { dialogKeysThenTyped: true });
  assert.ok(Object.isFrozen(api.supports), "a plugin cannot flip a host fact");
});

test("handToAgent(): an absolute worktree path resolves the same repo as its id (realpath-compared)", async () => {
  const handed = [];
  const wt = realpathSync(mkdtempSync(join(tmpdir(), "waterplane-seampath-")));
  const link = `${wt}-link`;
  symlinkSync(wt, link);
  after(() => rmSync(link, { force: true }));
  const t = target(targetId(wt), wt);
  // A repo whose id was made from ANOTHER spelling of its path (`/tmp` vs `/private/tmp`): the id
  // lane misses, the realpath lane over the host's own list finds it.
  const wt2 = realpathSync(mkdtempSync(join(tmpdir(), "waterplane-seamodd-")));
  const odd = target(targetId(`/not/the/real/spelling${wt2}`), wt2);
  const { reg, pd } = boot({ repos: { [t.id]: t, [odd.id]: odd }, handed });
  plugin(pd, "pather", `export function activate(api) { globalThis.__pathApi = api; }`);
  await reg.loadAll();
  const api = globalThis.__pathApi;
  assert.deepEqual(await api.handToAgent(t.id, "by id"), { ok: true, intentId: "i1" });
  assert.deepEqual(await api.handToAgent(wt, "by path"), { ok: true, intentId: "i2" });
  assert.deepEqual(await api.handToAgent(link, "by a symlink to it"), { ok: true, intentId: "i3" });
  assert.deepEqual(handed.map((h) => h.repoDir), [wt, wt, wt], "the same worktree every way");
  assert.match((await api.handToAgent("/nonexistent/elsewhere", "x")).reason, /no repo "\/nonexistent\/elsewhere"/);
  assert.match((await api.handToAgent(tmpdir(), "x")).reason, /no repo/, "a real path that is no worktree of the host");
  assert.equal(handed.length, 3);
  // `api.repo` takes the same spellings (the vault's `wp-secret use --repo PATH` names its repo by path):
  // a path that is no worktree core lists — however real — is null, never a scope.
  assert.equal((await api.repo(t.id))?.worktree, wt);
  assert.equal((await api.repo(wt))?.worktree, wt, "by path");
  assert.equal((await api.repo(link))?.worktree, wt, "by a symlink to it");
  assert.equal((await api.repo(`${wt}/`))?.worktree, wt, "a trailing slash");
  assert.equal(await api.repo(tmpdir()), null, "a real folder core does not list is no repo");
  assert.equal(await api.repo("/nonexistent/elsewhere"), null);
  assert.equal((await api.repo(wt2))?.id, odd.id, "a path whose id was made from another spelling: found by realpath in the list");
  assert.deepEqual(await api.handToAgent(wt2, "odd spelling"), { ok: true, intentId: "i4" });
  assert.equal(handed.at(-1).repoDir, wt2);
});

test("builtins: loaded first, always on unless optional, listed as fixed unless optional, and their id cannot be taken", async () => {
  const { reg, pd } = boot();
  plugin(pd, "requirements", `export function activate() {}`);
  await reg.loadBuiltins();
  await reg.loadAll();
  const [builtin, impostor] = reg.entries.filter((e) => e.manifest.id === "requirements");
  assert.equal(builtin.state, "active");
  assert.equal(builtin.builtin, true);
  assert.equal(impostor.state, "error");
  assert.match(impostor.error, /duplicate id "requirements"/);
  assert.match(await reg.setEnabled("requirements", false), /part of waterplane and is always on/);
  const listed = reg.views().find((v) => v.builtin && v.manifest.id === "requirements");
  assert.equal(listed?.fixed, true,
    "an always-on builtin is in the list as `fixed` (the plugin manager shows every plugin; the settings rows skip `fixed`)");
});

test("builtins: a release decides which ship — one it does not name is not loaded and not listed broken", async () => {
  const only = boot().reg;
  await only.loadBuiltins(undefined, { requirements: { on: true } });
  assert.deepEqual(only.entries.filter((e) => e.builtin).map((e) => e.manifest.id), ["requirements"],
    "not in the release ⇒ not shipped, whatever packages/extensions/ holds");
  assert.equal(only.byId("requirements").state, "active");
});

test("callOnce(): a repeated ackId runs the handler once; the ledger refuses a different call under it", async () => {
  const { reg, pd } = boot();
  plugin(pd, "counter", `
    let n = 0;
    export function activate(api) {
      api.handle("slow", async () => { await new Promise((r) => setTimeout(r, 60)); return ++n; });
      api.handle("other", () => "other");
      api.handle("fn", () => () => 1);
    }`);
  await reg.loadAll();
  const a = reg.callOnce("ack1", "counter", "slow", null);
  const b = reg.callOnce("ack1", "counter", "slow", null); // mid-flight: joins
  assert.deepEqual(await a, { ok: true, result: 1 });
  assert.deepEqual(await b, { ok: true, result: 1 });
  assert.deepEqual(await reg.callOnce("ack1", "counter", "slow", null), { ok: true, result: 1 }, "after it finished: the stored answer");
  assert.deepEqual(await reg.callOnce("ack2", "counter", "slow", null), { ok: true, result: 2 });
  const clash = await reg.callOnce("ack1", "counter", "other", null);
  assert.equal(clash.ok, false);
  assert.match(clash.error, /already named a different call/);
  const big = await reg.callOnce("ack3", "counter", "other", "x".repeat(70 * 1024));
  assert.equal(big.ok, false); assert.match(big.error, /over the 64 KB/);
  const cyc = {}; cyc.me = cyc;
  const nj = await reg.callOnce("ack4", "counter", "other", cyc);
  assert.equal(nj.ok, false); assert.match(nj.error, /not JSON/);
});

test("api.push(): through deps.push with the plugin's id; every refusal is a sentence", async () => {
  const pushed = [];
  const cfg = mkdtempSync(join(tmpdir(), "waterplane-pushcfg-"));
  const roots = [cfg];
  after(() => { for (const d of roots) rmSync(d, { recursive: true, force: true }); });
  const mk = (withPush) => new PluginRegistry({
    root: (roots[roots.push(mkdtempSync(join(tmpdir(), "waterplane-pushroot-"))) - 1]), configDir: cfg, sessions: { list: () => [], get: () => null, setPluginBadge: () => {} },
    decision: () => {}, meter: () => {}, notify: () => {}, usage: () => ({ ok: false }), changed: () => {},
    ...(withPush ? { push: (p, e, d) => pushed.push([p, e, d]) } : {}),
  });
  const reg = mk(true);
  plugin(join(cfg, "plugins"), "pusher", `export function activate(api) { globalThis.__pushApi = api; }`);
  await reg.loadAll();
  const api = globalThis.__pushApi;
  assert.equal(api.push("changed", { n: 1 }), null);
  assert.equal(api.push("bare"), null);
  assert.deepEqual(pushed, [["pusher", "changed", { n: 1 }], ["pusher", "bare", null]]);
  assert.match(api.push("Bad Name", 1), /not a usable name/);
  assert.match(api.push("big", "x".repeat(70 * 1024)), /over the 64 KB/);
  assert.match(api.push("fn", () => 1), /not JSON|over/);
  assert.equal(pushed.length, 2, "a refusal pushes nothing");
  await reg.setEnabled("pusher", false);
  assert.match(api.push("changed", 1), /is not running/);
  const reg2 = mk(false);
  plugin(join(cfg, "plugins"), "pusher2", `export function activate(api) { globalThis.__pushApi2 = api; }`);
  await reg2.loadAll();
  assert.match(globalThis.__pushApi2.push("ok", 1), /cannot push/);
});

test("callOnce(): the same ackId from another device runs again, never the first device's stored result", async () => {
  const { reg, pd } = boot();
  plugin(pd, "who", `export function activate(api) { api.handle("me", (a, c) => c.deviceId); }`);
  await reg.loadAll();
  const A = { kind: "tailscale", deviceId: "devA", deviceName: null }, B = { kind: "tailscale", deviceId: "devB", deviceName: null };
  assert.deepEqual(await reg.callOnce("same", "who", "me", null, A), { ok: true, result: "devA" });
  assert.deepEqual(await reg.callOnce("same", "who", "me", null, B), { ok: true, result: "devB" });
  assert.deepEqual(await reg.callOnce("same", "who", "me", null, A), { ok: true, result: "devA" });
});

test("createCallLedger: expiry and eviction, off an injected clock", async () => {
  const { createCallLedger } = await import("../dist/plugins/pluginrpc.js");
  let t = 0, runs = 0;
  const L = createCallLedger({ ttlMs: 100, max: 2, now: () => t });
  const fn = async () => ({ ok: true, result: ++runs });
  assert.equal((await L.run("a", "k", fn)).result, 1);
  assert.equal((await L.run("a", "k", fn)).result, 1);
  t = 101;
  assert.equal((await L.run("a", "k", fn)).result, 2, "expired ⇒ runs again");
  await L.run("b", "k", fn); await L.run("c", "k", fn); // max 2 ⇒ "a" evicted
  assert.equal((await L.run("a", "k", fn)).result, 5, "evicted oldest runs again");
});

test("api.usageProbe: a plugin's reading rides beside claude's, and dies with the switch-off", async () => {
  const { UsageSourceRegistry } = await import("../dist/usagesources.js");
  const cfg = mkdtempSync(join(tmpdir(), "waterplane-seamcfg-"));
  const root = mkdtempSync(join(tmpdir(), "waterplane-seamroot-"));
  after(() => { for (const d of [cfg, root]) rmSync(d, { recursive: true, force: true }); });
  const updates = [];
  const sources = new UsageSourceRegistry({ claude: () => ({ ok: false }), onUpdate: (s, r) => updates.push([s, r]) });
  const reg = new PluginRegistry({
    root, configDir: cfg, sessions: { list: () => [], get: () => null, setPluginBadge: () => {} },
    decision: () => {}, meter: () => {}, notify: () => {}, usage: () => ({ ok: false }), changed: () => {},
    usageProbe: (_plugin, def) => sources.register(def),
  });
  after(() => reg.shutdownAll());
  const pd = join(cfg, "plugins");
  plugin(pd, "quota", `
    export function activate(api) {
      api.usageProbe({ source: "stub", label: "Stub", probe: async () => ({ source: "stub", label: "Stub", checkedAt: Date.now(),
        windows: [{ id: "day", unit: "d", pct: 33, resetAt: Date.now() + 3600000 }] }) });
    }`);
  plugin(pd, "grabber", `export function activate(api) { api.usageProbe({ source: "claude", label: "Mine", probe: async () => null }); }`);
  await reg.loadAll();
  const byId = (id) => reg.entries.find((e) => e.manifest.id === id);
  assert.equal(byId("grabber").state, "error");
  assert.match(byId("grabber").error, /"claude" is core's own reading/);
  await sources.refresh();
  assert.deepEqual(sources.readings().map((r) => [r.source, r.windows[0].pct]), [["stub", 33]]);
  assert.equal(await reg.setEnabled("quota", false), null);
  assert.deepEqual(sources.readings(), [], "switched off takes the source with it");
  assert.deepEqual(updates.at(-1), ["stub", null]);
  assert.deepEqual(sources.sources(), []);
});

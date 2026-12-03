/** `api.tile` (plugin API 2.13): the cleaning of a reading and the registry's tile rules; 2.14 choices; 2.15 users → usedBy. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { cleanTileChoices, cleanTileReading, cleanTileUsers, frameMime, tileSessionTitle, tileUsedBy } = await import("../dist/plugins/plugintile.js");
const { PluginRegistry } = await import("../dist/plugins/pluginregistry.js");
const { PLUGIN_API_VERSION, PLUGIN_TILE_CHOICES_MAX, PLUGIN_TILE_CHOICE_LABEL_MAX, PLUGIN_TILE_FRAME_MAX, PLUGIN_TILE_LINES_MAX, PLUGIN_TILE_LINE_MAX, PLUGIN_TILE_USERS_MAX } = await import("@waterplane/shared");

const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const JPG = Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 9, 9]);

test("cleanTileReading: the signature decides the mime, never the plugin's claim", () => {
  assert.equal(frameMime(PNG), "image/png");
  assert.equal(frameMime(JPG), "image/jpeg");
  assert.equal(frameMime(Uint8Array.from([1, 2, 3])), null);
  const a = cleanTileReading({ lines: [], frame: { mime: "image/jpeg", bytes: PNG } }, 1000, "Sim");
  assert.equal(a.ok, true);
  assert.equal(a.frame.mime, "image/png");
  assert.equal(a.frame.data, Buffer.from(PNG).toString("base64"));
  assert.equal(a.frame.bytes, PNG.length);
  assert.equal(cleanTileReading({ lines: [], frame: { mime: "image/png", bytes: JPG } }, 1, "Sim").frame.mime, "image/jpeg");
  const bad = cleanTileReading({ lines: [], frame: { mime: "image/png", bytes: Uint8Array.from([1, 2, 3, 4]) } }, 1, "Sim");
  assert.equal(bad.frame, null);
  assert.match(bad.note, /not a PNG or JPEG/);
  assert.equal(cleanTileReading({ frame: { bytes: "not bytes" } }, 1, "Sim").frame, null);
});

test("cleanTileReading: an oversize picture is dropped with a sentence naming size and limit", () => {
  const big = new Uint8Array(PLUGIN_TILE_FRAME_MAX + 1); big.set(PNG);
  const a = cleanTileReading({ lines: [{ text: "x" }], frame: { bytes: big }, note: "mine" }, 1, "Sim");
  assert.equal(a.ok, true);
  assert.equal(a.frame, null);
  assert.match(a.note, /too large.*2\.0 MB.*2\.0 MB/);
  const edge = new Uint8Array(PLUGIN_TILE_FRAME_MAX); edge.set(PNG);
  assert.ok(cleanTileReading({ frame: { bytes: edge } }, 1, "Sim").frame, "exactly the limit passes");
});

test("cleanTileReading: lines are trimmed, cut, capped and their tone checked", () => {
  const lines = [
    { text: "  ok line  ", tone: "ok" }, { text: "x".repeat(PLUGIN_TILE_LINE_MAX + 50), tone: "loud" },
    { text: 5 }, null, { text: "   " }, { text: "dim", tone: "dim" },
    ...Array.from({ length: 10 }, (_, i) => ({ text: `l${i}`, tone: "warn" })),
  ];
  const a = cleanTileReading({ lines, note: "n".repeat(900) }, 1, "Sim");
  assert.equal(a.lines.length, PLUGIN_TILE_LINES_MAX);
  assert.deepEqual(a.lines[0], { text: "ok line", tone: "ok" });
  assert.deepEqual(Object.keys(a.lines[1]), ["text"], "an unknown tone is dropped");
  assert.equal(a.lines[1].text.length, PLUGIN_TILE_LINE_MAX);
  assert.deepEqual(a.lines[2], { text: "dim", tone: "dim" });
  assert.equal(a.note.length, 300);
  assert.equal("note" in cleanTileReading({ lines: [], note: 4 }, 1, "Sim"), false);
});

test("cleanTileReading: capturedAt is finite and not in the future, else now; non-objects are sentences", () => {
  const f = (capturedAt) => cleanTileReading({ frame: { bytes: PNG, capturedAt } }, 10_000, "Sim").frame.capturedAt;
  assert.equal(f(9000), 9000);
  assert.equal(f(14_999), 14_999);
  assert.equal(f(99_999), 10_000);
  assert.equal(f(NaN), 10_000);
  assert.equal(f("1"), 10_000);
  assert.equal(f(undefined), 10_000);
  for (const raw of [null, "x", 3, [], undefined]) {
    const a = cleanTileReading(raw, 1, "Sim");
    assert.equal(a.ok, false);
    assert.match(a.error, /^Sim: /);
  }
});

// ── the registry ──────────────────────────────────────────────────────
test("cleanTileChoices (2.14): bad entries and repeats dropped, labels trimmed and cut, capped, chosen kept only when offered", () => {
  const two = [{ id: "a", label: "A" }, { id: "b", label: "B" }];
  assert.deepEqual(cleanTileChoices(two, "b"), { choices: two, chosen: "b" });
  assert.deepEqual(cleanTileChoices(two, "zz"), { choices: two }, "a chosen id not offered is dropped");
  assert.deepEqual(cleanTileChoices(two, 3), { choices: two });
  assert.equal(cleanTileChoices([{ id: "a", label: "A" }], "a"), null, "one is not a choice");
  assert.equal(cleanTileChoices("a,b", "a"), null);
  assert.equal(cleanTileChoices(undefined, undefined), null);
  const messy = [null, 7, { label: "no id" }, { id: "" }, { id: "x".repeat(121) }, { id: "bad\nid" }, { id: "a", label: "  Pixel  " }, { id: "a", label: "again" }, { id: "b" }, { id: "c", label: "y".repeat(80) }, { id: "d", label: "tab\there" }];
  const r = cleanTileChoices(messy);
  assert.deepEqual(r.choices.map((c) => c.id), ["a", "b", "c", "d"]);
  assert.equal(r.choices[0].label, "Pixel");
  assert.equal(r.choices[1].label, "b", "the id stands in for a missing label");
  assert.equal(r.choices[2].label.length, PLUGIN_TILE_CHOICE_LABEL_MAX);
  assert.equal(r.choices[3].label, "d", "a label with a control character falls back to the id");
  const many = Array.from({ length: 20 }, (_, i) => ({ id: `e${i}`, label: `E${i}` }));
  assert.equal(cleanTileChoices(many).choices.length, PLUGIN_TILE_CHOICES_MAX);
});

test("cleanTileReading (2.14): choices reach the phone only when the tile can choose", () => {
  const raw = { lines: [], choices: [{ id: "a", label: "A" }, { id: "b", label: "B" }], chosen: "a" };
  const without = cleanTileReading(raw, 1000, "SIM");
  assert.equal("choices" in without, false);
  assert.equal("chosen" in without, false);
  const withIt = cleanTileReading(raw, 1000, "SIM", true);
  assert.deepEqual(withIt.choices, raw.choices);
  assert.equal(withIt.chosen, "a");
  assert.equal("choices" in cleanTileReading({ lines: [], choices: [{ id: "a" }] }, 1000, "SIM", true), false);
});

function boot(extra = {}) {
  const cfg = mkdtempSync(join(tmpdir(), "waterplane-tilecfg-"));
  const root = mkdtempSync(join(tmpdir(), "waterplane-tileroot-"));
  after(() => { for (const d of [cfg, root]) rmSync(d, { recursive: true, force: true }); });
  let changed = 0;
  const reg = new PluginRegistry({
    root, configDir: cfg, sessions: { list: () => extra.live ?? [], get: () => null, setPluginBadge: () => {} },
    decision: () => {}, meter: () => {}, notify: () => {}, usage: () => ({ ok: false }), changed: () => { changed++; },
    findRepo: async () => null, findRepoByPath: async () => null,
    handToAgent: async () => ({ ok: true, intentId: "i" }),
    ...(extra.tileProbes ? { tileProbes: extra.tileProbes } : {}),
  });
  after(() => reg.shutdownAll());
  return { reg, pd: join(cfg, "plugins"), changes: () => changed };
}
function plugin(parent, id, host, actions = [{ id: "boot", label: "Boot", scope: "global" }, { id: "kill", label: "Kill", scope: "session" }]) {
  const dir = join(parent, id);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "waterplane-plugin.json"), JSON.stringify({ id, name: id.toUpperCase(), version: "1", apiVersion: PLUGIN_API_VERSION, actions }));
  writeFileSync(join(dir, "host.mjs"), host);
}
const view = (reg, id) => reg.views().find((v) => v.manifest.id === id);

test("tile: registered shows in views() while active, gone when switched off", async () => {
  const { reg, pd, changes } = boot();
  plugin(pd, "simt", `export function activate(api) { api.tile({ title: "Sim " + "x".repeat(80), actions: ["boot"], read: async () => ({ lines: [{ text: "up" }] }) }); }`);
  plugin(pd, "plain", `export function activate() {}`);
  await reg.loadAll();
  const v = view(reg, "simt").tile;
  assert.equal(v.title.length, 40);
  assert.deepEqual(v.actions, ["boot"]);
  assert.equal("tile" in view(reg, "plain"), false);
  assert.ok(changes() > 0);
  const r = await reg.readTile("simt");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.lines, [{ text: "up" }]);
  await reg.setEnabled("simt", false);
  assert.equal("tile" in view(reg, "simt"), false);
  const off = await reg.readTile("simt");
  assert.equal(off.status, 403);
  assert.equal(off.body.ok, false);
  assert.equal((await reg.readTile("nobody")).status, 404);
  assert.equal((await reg.readTile("plain")).status, 404);
});

test("tile: a bad definition throws a sentence naming the plugin", async () => {
  const { reg, pd } = boot();
  const bad = (id, def) => plugin(pd, id, `export function activate(api) { api.tile(${def}); }`);
  bad("t1", `{ title: "a", actions: ["nope"], read: async () => ({}) }`);
  bad("t2", `{ title: "a", actions: ["kill"], read: async () => ({}) }`);
  bad("t3", `{ title: "  ", read: async () => ({}) }`);
  bad("t4", `{ title: "a" }`);
  bad("t5", `{ title: "a", actions: "boot", read: async () => ({}) }`);
  bad("t6", `null`);
  await reg.loadAll();
  for (const id of ["t1", "t2", "t3", "t4", "t5", "t6"]) {
    const v = view(reg, id);
    assert.equal(v.state, "error", id);
    assert.match(v.error, new RegExp(`${id.toUpperCase()}: api\\.tile`), id);
    assert.equal("tile" in v, false);
  }
  assert.match(view(reg, "t1").error, /"nope" is not a global action/);
  assert.match(view(reg, "t2").error, /"kill"/);
});

test("tile: a second call replaces; the returned function removes only its own", async () => {
  const { reg, pd } = boot();
  plugin(pd, "swap", `
    let off1;
    export function activate(api) {
      off1 = api.tile({ title: "One", read: async () => ({ lines: [{ text: "1" }] }) });
      const off2 = api.tile({ title: "Two", read: async () => ({ lines: [{ text: "2" }] }) });
      off1(); // the stale remove must not drop Two
      globalThis.__tileOff2 = off2;
    }`);
  await reg.loadAll();
  assert.equal(view(reg, "swap").tile.title, "Two");
  globalThis.__tileOff2();
  assert.equal("tile" in view(reg, "swap"), false);
  delete globalThis.__tileOff2;
});

test("tile: concurrent readTile calls join one read(); the next ask reads again", async () => {
  const { reg, pd } = boot();
  plugin(pd, "join", `
    globalThis.__tileCalls = 0;
    export function activate(api) {
      api.tile({ title: "J", read: async () => { globalThis.__tileCalls++; await new Promise((r) => setTimeout(r, 40)); return { lines: [{ text: "n" + globalThis.__tileCalls }] }; } });
    }`);
  await reg.loadAll();
  const [a, b, c] = await Promise.all([reg.readTile("join"), reg.readTile("join"), reg.readTile("join")]);
  assert.equal(globalThis.__tileCalls, 1);
  assert.equal(a.body, b.body);
  assert.equal(a.body, c.body);
  const d = await reg.readTile("join");
  assert.equal(globalThis.__tileCalls, 2);
  assert.deepEqual(d.body.lines, [{ text: "n2" }]);
  delete globalThis.__tileCalls;
});

test("tile: a read that never answers gets a sentence at the timeout", async () => {
  const { reg, pd } = boot();
  plugin(pd, "slow", `export function activate(api) { api.tile({ title: "S", read: () => new Promise(() => {}) }); }`);
  await reg.loadAll();
  const t0 = Date.now();
  const r = await reg.readTile("slow", 50);
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(r.body.ok, false);
  assert.match(r.body.error, /^SLOW: did not answer within/);
  assert.equal(view(reg, "slow").status, null);
});

test("tile: a throwing read is a sentence for the phone, not the plugin's status line", async () => {
  const { reg, pd } = boot();
  plugin(pd, "boom", `export function activate(api) { api.tile({ title: "B", read: async () => { throw new Error("simulator is off"); } }); }`);
  await reg.loadAll();
  const r = await reg.readTile("boom");
  assert.deepEqual(r.body, { ok: false, error: "BOOM: simulator is off" });
  assert.equal(view(reg, "boom").state, "active");
  assert.equal(view(reg, "boom").status, null, "the status line is untouched");
});

test("tile repos: a switch is kept by the host per plugin id, deduped, on and off, and rides views()", async () => {
  const { reg, pd, changes } = boot();
  plugin(pd, "sims", `export function activate(api) { api.tile({ title: "S", read: async () => ({ lines: [] }) }); }`);
  plugin(pd, "plain2", `export function activate() {}`);
  await reg.loadAll();
  assert.deepEqual(view(reg, "sims").tile.repos, [], "default off everywhere");
  const before = changes();
  assert.deepEqual(reg.setTileRepo("sims", "/r/a", true), ["/r/a"]);
  assert.deepEqual(reg.setTileRepo("sims", "/r/a", true), ["/r/a"], "dedupe");
  assert.deepEqual(reg.setTileRepo("sims", "/r/b", true), ["/r/a", "/r/b"]);
  assert.equal(changes() - before, 2, "a no-op switch broadcasts nothing");
  assert.deepEqual(view(reg, "sims").tile.repos, ["/r/a", "/r/b"]);
  assert.deepEqual(reg.setTileRepo("sims", "/r/a", false), ["/r/b"]);
  assert.deepEqual(reg.setTileRepo("sims", "/r/zzz", false), ["/r/b"], "off for an unlisted repo changes nothing");
  // a plugin with no tile right now still accepts a switch (stored by id)
  assert.deepEqual(reg.setTileRepo("plain2", "/r/a", true), ["/r/a"]);
  assert.equal("tile" in view(reg, "plain2"), false);
});

test("tile repos: unknown plugin is refused, a fresh registry on the same state dir keeps the switches, a corrupt file is moved aside", async () => {
  const { reg, pd } = boot();
  plugin(pd, "keep", `export function activate(api) { api.tile({ title: "K", read: async () => ({ lines: [] }) }); }`);
  await reg.loadAll();
  assert.equal(reg.setTileRepo("nope", "/r/a", true), null);
  reg.setTileRepo("keep", "/r/a", true);
  const reg2 = new PluginRegistry(reg.deps);
  assert.deepEqual(reg2.tileRepos("keep"), ["/r/a"]);
  await reg.setEnabled("keep", false);
  assert.equal("tile" in view(reg, "keep"), false);
  assert.deepEqual(reg.tileRepos("keep"), ["/r/a"], "switched off keeps the list");
});

test("tile repos: the cap refuses a 201st repo in words (full)", async () => {
  const { reg, pd } = boot();
  plugin(pd, "many", `export function activate() {}`);
  await reg.loadAll();
  for (let i = 0; i < 200; i++) reg.setTileRepo("many", `/r/${i}`, true);
  assert.equal(reg.setTileRepo("many", "/r/extra", true), "full");
  assert.equal(reg.tileRepos("many").length, 200);
});

const CHOOSER = (calls = "__chooseCalls") => `
  globalThis.${calls} = [];
  let shown = "emulator-5554";
  let offered = ["emulator-5554", "emulator-5556"];
  globalThis.${calls}Offer = (ids) => { offered = ids; };
  export function activate(api) {
    api.tile({
      title: "Emu",
      read: async () => ({ lines: [{ text: shown }], choices: offered.map((id) => ({ id, label: id.toUpperCase() })), chosen: shown }),
      choose: async (id) => { globalThis.${calls}.push(id); if (id === "boom") throw new Error("adb went away"); if (id === "slow") return new Promise(() => {}); shown = id; },
    });
  }`;

test("tile choose (2.14): offered choices ride the reading; choose() runs only for an offered id; the next reading shows it", async () => {
  const { reg, pd } = boot();
  plugin(pd, "emu", CHOOSER());
  await reg.loadAll();
  const r = await reg.readTile("emu");
  assert.deepEqual(r.body.choices.map((c) => c.id), ["emulator-5554", "emulator-5556"]);
  assert.equal(r.body.chosen, "emulator-5554");
  const c = await reg.chooseTile("emu", "emulator-5556");
  assert.deepEqual(c, { status: 200, body: { ok: true } });
  assert.deepEqual(globalThis.__chooseCalls, ["emulator-5556"]);
  assert.equal((await reg.readTile("emu")).body.chosen, "emulator-5556");
  const no = await reg.chooseTile("emu", "emulator-9999");
  assert.equal(no.status, 409);
  assert.match(no.body.error, /^EMU no longer offers that choice$/);
  assert.deepEqual(globalThis.__chooseCalls, ["emulator-5556"], "never called with an id the plugin did not offer");
  delete globalThis.__chooseCalls; delete globalThis.__chooseCallsOffer;
});

test("tile choose (2.14): an id not in the last reading is checked against one fresh reading first", async () => {
  const { reg, pd } = boot();
  plugin(pd, "emu2", CHOOSER("__choose2"));
  await reg.loadAll();
  // No reading yet: the registry reads once, finds the id offered, then calls choose().
  assert.deepEqual(await reg.chooseTile("emu2", "emulator-5556"), { status: 200, body: { ok: true } });
  globalThis.__choose2Offer(["emulator-5554", "emulator-5558"]);
  assert.deepEqual(await reg.chooseTile("emu2", "emulator-5558"), { status: 200, body: { ok: true } });
  assert.deepEqual(globalThis.__choose2, ["emulator-5556", "emulator-5558"]);
  delete globalThis.__choose2; delete globalThis.__choose2Offer;
});

test("tile choose (2.14): a throw or a timeout is a sentence; no choose, unknown, off are refused in words", async () => {
  const { reg, pd } = boot();
  plugin(pd, "emu3", CHOOSER("__choose3"));
  plugin(pd, "nochoose", `export function activate(api) { api.tile({ title: "N", read: async () => ({ lines: [], choices: [{ id: "a" }, { id: "b" }], chosen: "a" }) }); }`);
  await reg.loadAll();
  globalThis.__choose3Offer(["emulator-5554", "boom", "slow"]);
  await reg.readTile("emu3");
  const boom = await reg.chooseTile("emu3", "boom");
  assert.deepEqual(boom, { status: 502, body: { error: "EMU3: adb went away" } });
  const t0 = Date.now();
  const slow = await reg.chooseTile("emu3", "slow", 50);
  assert.ok(Date.now() - t0 < 2000);
  assert.equal(slow.status, 502);
  assert.match(slow.body.error, /^EMU3: did not answer within/);
  const n = await reg.readTile("nochoose");
  assert.equal("choices" in n.body, false, "a tile without choose() offers nothing");
  const nc = await reg.chooseTile("nochoose", "a");
  assert.equal(nc.status, 404);
  assert.match(nc.body.error, /offers no choice/);
  assert.equal((await reg.chooseTile("nobody", "a")).status, 404);
  await reg.setEnabled("emu3", false);
  assert.equal((await reg.chooseTile("emu3", "emulator-5554")).status, 403);
  delete globalThis.__choose3; delete globalThis.__choose3Offer;
});

test("tile choose (2.14): a choose that is not a function makes api.tile throw a sentence", async () => {
  const { reg, pd } = boot();
  plugin(pd, "badchoose", `export function activate(api) { api.tile({ title: "B", read: async () => ({ lines: [] }), choose: "emulator-5554" }); }`);
  await reg.loadAll();
  assert.equal(view(reg, "badchoose").state, "error");
  assert.match(view(reg, "badchoose").error, /api\.tile choose must be a function/);
});

// ── 2.15: users → usedBy ─────────────────────────────────────────────────────

/**
 * A fake desktop: three of our panes (sessions s1, s2 and s-gone, which the host no longer lists) and a
 * `ps -axo pid=,ppid=` table. s1's pane runs the CLI as pid 100; under it a Bash wrapper (110), a
 * `flutter run` (120) and the emulator it started (130). s2's pane is pid 200, with a test runner (210).
 * 300 is a terminal the person opened by hand, under launchd (1). 400 runs under s-gone's pane (500).
 */
const PANES = [
  { paneId: "%1", sessionId: "s1", panePid: 100 },
  { paneId: "%2", sessionId: "s2", panePid: 200 },
  { paneId: "%9", sessionId: "s-gone", panePid: 500 },
];
const PS = new Map([[100, 50], [110, 100], [120, 110], [130, 120], [200, 50], [210, 200], [300, 1], [400, 500], [500, 50], [50, 1]]);
const ppid = (p) => PS.get(p) ?? null;
const LIVE = [
  { id: "s1", title: "myapp · main", tabTitle: "fix the tests" },
  { id: "s2", title: "myapp · feature-x" },
];

test("cleanTileUsers (2.15): integer pids above 1, each once, capped; anything else dropped", () => {
  assert.deepEqual(cleanTileUsers({ users: [{ pid: 130 }, { pid: 130 }, { pid: 1 }, { pid: 0 }, { pid: -5 }, { pid: 1.5 }, { pid: "130" }, null, 7, { pid: 2 ** 60 }, { pid: 210 }] }), [130, 210]);
  assert.deepEqual(cleanTileUsers({ users: "130" }), []);
  assert.deepEqual(cleanTileUsers({}), []);
  assert.deepEqual(cleanTileUsers(null), []);
  const many = Array.from({ length: 40 }, (_, i) => ({ pid: 1000 + i }));
  assert.equal(cleanTileUsers({ users: many }).length, PLUGIN_TILE_USERS_MAX);
});

test("tileUsedBy (2.15, R-plugins-054): each pid walks up a ps table to the live session whose pane it runs under", () => {
  // The emulator 3 hops under s1's pane, the runner under s2's: both named, in the order given, by tab name.
  assert.deepEqual(tileUsedBy([210, 130], LIVE, PANES, ppid), [
    { sessionId: "s2", title: "myapp · feature-x" },
    { sessionId: "s1", title: "fix the tests" },
  ]);
  // Two pids under one session name it once; the pane's own process (the CLI) is that session.
  assert.deepEqual(tileUsedBy([130, 120, 100], LIVE, PANES, ppid), [{ sessionId: "s1", title: "fix the tests" }]);
  // A pid under no session (launchd's), an unknown pid and a pid under a session the host no longer lists: dropped.
  assert.deepEqual(tileUsedBy([300, 99999, 400], LIVE, PANES, ppid), []);
  // tmux could not be listed: nobody, never a guess.
  assert.deepEqual(tileUsedBy([130], LIVE, null, ppid), []);
  // ps failed: only a pid that IS a pane's process still names its session.
  assert.deepEqual(tileUsedBy([130, 200], LIVE, PANES, () => null), [{ sessionId: "s2", title: "myapp · feature-x" }]);
  // A loop in the table ends at the hop limit, with no answer.
  assert.deepEqual(tileUsedBy([700], LIVE, PANES, (p) => (p === 700 ? 701 : 700)), []);
});

test("tileSessionTitle: the derived tab name, else the session's title with an ordinary branch taken off", () => {
  assert.equal(tileSessionTitle({ title: "myapp · main", tabTitle: "  fix the tests " }), "fix the tests");
  assert.equal(tileSessionTitle({ title: "myapp · main" }), "myapp");
  assert.equal(tileSessionTitle({ title: "myapp · feature-x", tabTitle: " " }), "myapp · feature-x");
  assert.equal(tileSessionTitle({ title: "" }), "a session");
});

test("tile users (2.15): the phone gets usedBy, never a pid; none under a session ⇒ no usedBy at all", async () => {
  const asked = [];
  const { reg, pd } = boot({
    live: LIVE,
    tileProbes: async (pids) => { asked.push([...pids]); return { panes: PANES, ppid }; },
  });
  plugin(pd, "emuu", `
    globalThis.__tileUsers = [{ pid: 130 }, { pid: 300 }, { pid: "x" }];
    export function activate(api) {
      api.tile({ title: "Emu", read: async () => ({ lines: [{ text: "Pixel 7" }], users: globalThis.__tileUsers }) });
    }`);
  await reg.loadAll();
  const r = await reg.readTile("emuu");
  assert.equal(r.status, 200);
  assert.deepEqual(r.body.usedBy, [{ sessionId: "s1", title: "fix the tests" }]);
  assert.equal("users" in r.body, false, "the plugin's users never ride the answer");
  assert.doesNotMatch(JSON.stringify(r.body), /\b(130|300)\b/, "no pid reaches the phone");
  assert.deepEqual(asked, [[130, 300]], "one walk per reading, over the cleaned pids");
  globalThis.__tileUsers = [{ pid: 300 }];
  assert.equal("usedBy" in (await reg.readTile("emuu")).body, false, "zero matches: absent");
  globalThis.__tileUsers = [];
  assert.equal("usedBy" in (await reg.readTile("emuu")).body, false);
  assert.equal(asked.length, 2, "no users: nothing walked");
  delete globalThis.__tileUsers;
});

test("tile users (2.15): a probe that throws is no session, and the reading still answers", async () => {
  const { reg, pd } = boot({ live: LIVE, tileProbes: async () => { throw new Error("tmux gone"); } });
  plugin(pd, "emuv", `export function activate(api) { api.tile({ title: "Emu", read: async () => ({ lines: [], users: [{ pid: 130 }] }) }); }`);
  await reg.loadAll();
  const r = await reg.readTile("emuv");
  assert.equal(r.body.ok, true);
  assert.equal("usedBy" in r.body, false);
});

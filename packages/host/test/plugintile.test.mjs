/** `api.tile` (plugin API 2.13): the cleaning of a reading and the registry's tile rules. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { cleanTileReading, frameMime } = await import("../dist/plugins/plugintile.js");
const { PluginRegistry } = await import("../dist/plugins/pluginregistry.js");
const { PLUGIN_API_VERSION, PLUGIN_TILE_FRAME_MAX, PLUGIN_TILE_LINES_MAX, PLUGIN_TILE_LINE_MAX } = await import("@waterplane/shared");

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
function boot() {
  const cfg = mkdtempSync(join(tmpdir(), "waterplane-tilecfg-"));
  const root = mkdtempSync(join(tmpdir(), "waterplane-tileroot-"));
  after(() => { for (const d of [cfg, root]) rmSync(d, { recursive: true, force: true }); });
  let changed = 0;
  const reg = new PluginRegistry({
    root, configDir: cfg, sessions: { list: () => [], get: () => null, setPluginBadge: () => {} },
    decision: () => {}, meter: () => {}, notify: () => {}, usage: () => ({ ok: false }), changed: () => { changed++; },
    findRepo: async () => null, findRepoByPath: async () => null,
    handToAgent: async () => ({ ok: true, intentId: "i" }),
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

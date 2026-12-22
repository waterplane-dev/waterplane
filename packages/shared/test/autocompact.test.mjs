/**
 * Which autoCompactWindow a spawned session sees, and what the checklist may
 * SAY about it: env > repo local > repo > user > unset, a value it cannot read
 * is stated as unreadable (never guessed into a number), and the one write
 * keeps every other key.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  parseAutoCompactWindow,
  resolveAutoCompact,
  autoCompactVerdict,
  cleanAutoCompactDefault,
  AUTO_COMPACT_CHOICES,
  withAutoCompactWindow,
  formatTokenWindow,
} from "../dist/autocompact.js";

const L = (path, obj) => ({ path, text: obj === undefined ? null : typeof obj === "string" ? obj : JSON.stringify(obj) });
const none = { local: L("l"), project: L("p"), user: L("u") };

test("parses the CLI's spellings", () => {
  assert.deepEqual(parseAutoCompactWindow("400k"), { kind: "size", tokens: 400_000 });
  assert.deepEqual(parseAutoCompactWindow("400K"), { kind: "size", tokens: 400_000 });
  assert.deepEqual(parseAutoCompactWindow("1M"), { kind: "size", tokens: 1_000_000 });
  assert.deepEqual(parseAutoCompactWindow("1.5m"), { kind: "size", tokens: 1_500_000 });
  assert.deepEqual(parseAutoCompactWindow("250000"), { kind: "size", tokens: 250_000 });
  assert.deepEqual(parseAutoCompactWindow(300000), { kind: "size", tokens: 300_000 });
  assert.deepEqual(parseAutoCompactWindow("auto"), { kind: "auto" });
  assert.deepEqual(parseAutoCompactWindow(" AUTO "), { kind: "auto" });
});

test("garbage is unparseable, carrying what was there — never a number", () => {
  for (const g of ["lots", "400kb", "", "0", "-5k", "1G"]) {
    const v = parseAutoCompactWindow(g);
    assert.equal(v.kind, "unparseable", g);
    assert.equal(v.raw, g);
  }
  assert.equal(parseAutoCompactWindow(true).kind, "unparseable");
  assert.equal(parseAutoCompactWindow({ a: 1 }).kind, "unparseable");
});

test("precedence: env > local > project > user > unset", () => {
  const all = { env: "200k", local: L("l", { autoCompactWindow: 300000 }), project: L("p", { autoCompactWindow: 400000 }), user: L("u", { autoCompactWindow: 1000000 }) };
  assert.equal(resolveAutoCompact(all).source, "env");
  assert.equal(resolveAutoCompact({ ...all, env: undefined }).source, "local");
  assert.equal(resolveAutoCompact({ ...all, env: "  ", local: L("l", { other: 1 }) }).source, "project");
  const u = resolveAutoCompact({ ...none, user: L("u", { autoCompactWindow: 1000000 }) });
  assert.equal(u.source, "user");
  assert.deepEqual(u.value, { kind: "size", tokens: 1_000_000 });
  const n = resolveAutoCompact(none);
  assert.equal(n.source, "unset");
  assert.deepEqual(n.value, { kind: "auto" });
});

test("an unreadable settings file is named and decides nothing", () => {
  const r = resolveAutoCompact({ ...none, local: L("l", "{ nope"), user: L("u", { autoCompactWindow: 400000 }) });
  assert.equal(r.source, "user");
  assert.deepEqual(r.unreadable, ["l"]);
  assert.match(autoCompactVerdict(r).detail, /Not valid JSON.*l\./);
});

test("verdict: pass at ≤500k, warn for auto/unset/above/unparseable, never fail", () => {
  const v = (x) => autoCompactVerdict(resolveAutoCompact({ ...none, project: L("p", { autoCompactWindow: typeof x === "string" && /^\d+k$/.test(x) ? parseInt(x) * 1000 : x }) }));
  assert.equal(v("400k").status, "pass");
  assert.equal(v("500k").status, "pass");
  assert.equal(v("600k").status, "warn");
  assert.equal(v("auto").status, "warn");
  assert.match(v("auto").detail, /Haiku 5\.5 all grow to their full 1M/);
  const text = autoCompactVerdict(resolveAutoCompact({ ...none, project: L("p", { autoCompactWindow: "400k" }) }));
  assert.match(text.detail, /ignores "400k"/, "text in a settings file is skipped by the CLI (measured on 2.1.353)");
  assert.equal(text.status, "warn");
  assert.equal(resolveAutoCompact({ ...none, project: L("p", { autoCompactWindow: 99999 }) }).source, "unset", "under 100k is skipped too");
  const g = v("lots");
  assert.equal(g.status, "warn");
  assert.match(g.detail, /ignores "lots"/);
  const un = autoCompactVerdict(resolveAutoCompact(none));
  assert.equal(un.status, "warn");
  assert.match(un.detail, /unset.*auto/);
  assert.match(v("400k").detail, /this repo's \.claude\/settings\.json/);
});

const MS = (o) => ({ modelSettings: Object.fromEntries(Object.entries(o).map(([m, w]) => [m, { autoCompactWindow: w }])) });

test("R-token-stats-012: a per-model window beats its own file's value, and a repo's value beats the user file's per-model one", () => {
  const model = "claude-opus-5-5[1m]";
  const user = L("u", { autoCompactWindow: 700000, ...MS({ "claude-opus-5-5": 250_000 }) });
  assert.deepEqual(resolveAutoCompact({ ...none, user, model }).value, { kind: "size", tokens: 250_000 });
  assert.deepEqual(resolveAutoCompact({ ...none, user, model: "claude-sonnet-5-5" }).value, { kind: "size", tokens: 700_000 });
  const r = resolveAutoCompact({ ...none, user, project: L("p", { autoCompactWindow: 300000 }), model });
  assert.deepEqual([r.source, r.value], ["project", { kind: "size", tokens: 300_000 }]);
  assert.equal(resolveAutoCompact({ ...none, env: "200k", user, model }).source, "env");
});

test("with no model asked, per-model windows are listed, and only while no higher file overrides them", () => {
  const user = L("u", MS({ "claude-opus-5-5": 400_000 }));
  const r = resolveAutoCompact({ ...none, user });
  assert.deepEqual([r.source, r.value.kind, r.perModel.map((m) => m.model)], ["user", "auto", ["claude-opus-5-5"]]);
  const v = autoCompactVerdict(r);
  assert.equal(v.status, "pass");
  assert.match(v.detail, /per model: claude-opus-5-5 400k \(your user settings.*Every other model uses auto/);
  assert.equal(resolveAutoCompact({ ...none, user, project: L("p", { autoCompactWindow: 300000 }) }).perModel, undefined);
  assert.equal(resolveAutoCompact({ ...none, user, env: "300k" }).perModel, undefined);
  assert.equal(autoCompactVerdict(resolveAutoCompact({ ...none, user: L("u", MS({ a: 900000 })) })).status, "warn");
  assert.equal(autoCompactVerdict(resolveAutoCompact({ ...none, user: L("u", MS({ a: "auto" })) })).status, "warn", "auto per model is no size");
});

test("a per-model window that is too large is named with ITS file, and an auto model is listed", () => {
  const local = L("l", MS({ "claude-opus-5-5": 900000 }));
  const v = autoCompactVerdict(resolveAutoCompact({ ...none, local, user: L("u", { autoCompactWindow: 300000 }) }));
  assert.deepEqual([v.status, v.source, v.perModel], ["warn", "local", true]);
  assert.match(v.detail, /900k \(this repo's \.claude\/settings\.local\.json\).*Every other model: 300k/);
  const mixed = autoCompactVerdict(resolveAutoCompact({ ...none, user: L("u", { autoCompactWindow: 300000, ...MS({ a: 400000, b: "auto" }) }) }));
  assert.match(mixed.detail, /ignores b's "auto"/);
});

test("a chosen default raises the pass line and is range-checked", () => {
  const r = resolveAutoCompact({ ...none, project: L("p", { autoCompactWindow: 700000 }) });
  assert.equal(autoCompactVerdict(r).status, "warn");
  assert.equal(autoCompactVerdict(r, "700k").status, "pass");
  assert.equal(autoCompactVerdict(r, "300k").status, "warn", "a smaller choice never lowers the 500k line");
  assert.deepEqual(cleanAutoCompactDefault("300k"), { ok: true, value: "300k" });
  assert.deepEqual(cleanAutoCompactDefault(250000), { ok: true, value: "250k" });
  assert.equal(cleanAutoCompactDefault("5k").ok, false);
  assert.equal(cleanAutoCompactDefault("1M").ok, false);
  assert.equal(cleanAutoCompactDefault("auto").ok, false);
  for (const c of AUTO_COMPACT_CHOICES) assert.equal(cleanAutoCompactDefault(c).ok, true, c);
});

test("the write keeps every other key and the 2-space + newline form", () => {
  const before = JSON.stringify({ permissions: { allow: ["Bash(ls)"] }, model: "opus" }, null, 2) + "\n";
  const r = withAutoCompactWindow(before, "400k");
  assert.equal(r.ok, true);
  assert.deepEqual(JSON.parse(r.text), { permissions: { allow: ["Bash(ls)"] }, model: "opus", autoCompactWindow: 400000 }, "a number: the CLI ignores text here");
  assert.ok(r.text.endsWith("}\n"));
  assert.match(r.text, /\n  "model": "opus",\n/);
  // An existing key keeps its place.
  const again = withAutoCompactWindow(JSON.stringify({ autoCompactWindow: "auto", z: 1 }), "400k");
  assert.deepEqual(Object.keys(JSON.parse(again.text)), ["autoCompactWindow", "z"]);
  // No file yet.
  assert.equal(withAutoCompactWindow(null, "400k").text, '{\n  "autoCompactWindow": 400000\n}\n');
  // A file that is not a JSON object is refused, never overwritten.
  assert.equal(withAutoCompactWindow("{ broken", "400k").ok, false);
  assert.equal(withAutoCompactWindow("[1]", "400k").ok, false);
});

test("formats windows the way they are written", () => {
  assert.equal(formatTokenWindow(400_000), "400k");
  assert.equal(formatTokenWindow(1_000_000), "1M");
  assert.equal(formatTokenWindow(1_500_000), "1.5M");
});

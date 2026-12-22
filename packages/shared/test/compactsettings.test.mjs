/**
 * The auto-compact settings sheet's rules: a write that keeps every other key and beats the same
 * file's per-model values, idle compaction resolved local > project > user with unset meaning on,
 * the /context probe read or left null, and the alarms that say a setting did not take.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  withCompactEdit, resolveIdleCompaction, compactValuesOf, parseContextProbe, compactAlarms, IDLE_COMPACTION_PROOF,
} from "../dist/index.js";

const L = (text) => ({ path: "/x", text });

test("a window write keeps other keys and overwrites the same file's per-model windows", () => {
  const src = JSON.stringify({ theme: "dark", modelSettings: { "claude-opus-5-5": { effortLevel: "medium", autoCompactWindow: 400000 }, "claude-fable-5-1": { effortLevel: "high" } } });
  const r = withCompactEdit(src, { window: "300k" });
  assert.equal(r.ok, true);
  const o = JSON.parse(r.text);
  assert.equal(o.theme, "dark");
  assert.equal(o.autoCompactWindow, 300000, "a number: text is ignored by the CLI");
  assert.equal(o.modelSettings["claude-opus-5-5"].autoCompactWindow, 300000);
  assert.equal(o.modelSettings["claude-opus-5-5"].effortLevel, "medium");
  assert.equal("autoCompactWindow" in o.modelSettings["claude-fable-5-1"], false, "a model without its own window gets none");
  assert.equal(r.changed, true);
});

test("null removes the key everywhere in the file, so the scope inherits", () => {
  const r = withCompactEdit(JSON.stringify({ autoCompactWindow: "400k", idleCompaction: false, modelSettings: { m: { autoCompactWindow: 1 } } }), { window: null, idle: null });
  const o = JSON.parse(r.text);
  assert.equal("autoCompactWindow" in o, false);
  assert.equal("idleCompaction" in o, false);
  assert.deepEqual(o.modelSettings.m, {});
});

test("refuses a file that is not an object and a window that is not offered", () => {
  assert.equal(withCompactEdit("[1]", { window: "300k" }).ok, false);
  assert.equal(withCompactEdit("{oops", { idle: false }).ok, false);
  assert.equal(withCompactEdit(null, { window: "350k" }).ok, false);
  const fresh = withCompactEdit(null, { idle: false });
  assert.deepEqual(JSON.parse(fresh.text), { idleCompaction: false });
  assert.equal(withCompactEdit('{"idleCompaction": false}', { idle: false }).changed, false);
});

test("idle compaction: local beats project beats user; unset is on; a non-boolean is unknown", () => {
  assert.deepEqual(resolveIdleCompaction({ local: L(null), project: L(null), user: L(null) }), { on: true, source: "unset" });
  assert.equal(resolveIdleCompaction({ local: L(null), project: L('{"idleCompaction":false}'), user: L('{"idleCompaction":true}') }).on, false);
  assert.equal(resolveIdleCompaction({ local: L('{"idleCompaction":true}'), project: L('{"idleCompaction":false}'), user: L(null) }).source, "local");
  assert.equal(resolveIdleCompaction({ local: L(null), project: L(null), user: L('{"idleCompaction":"no"}') }).on, null);
});

test("a scope's own values, per-model ones listed", () => {
  const v = compactValuesOf(JSON.stringify({ modelSettings: { "claude-opus-5-5": { autoCompactWindow: 400000 } } }));
  assert.equal(v.window, null);
  assert.deepEqual(v.perModel, [{ model: "claude-opus-5-5", raw: "400000" }]);
  assert.equal(compactValuesOf("nope").unreadable, true);
});

test("the probe's markdown: model and window, null where unreadable", () => {
  const t = "## Context Usage\n\n**Model:** claude-opus-5-5  \n**Tokens:** 20k / 400k (5%)\n";
  assert.deepEqual(parseContextProbe(t), { model: "claude-opus-5-5", windowTok: 400000 });
  assert.equal(parseContextProbe("**Tokens:** 20.9k / 1m (2%)").windowTok, 1000000);
  assert.deepEqual(parseContextProbe("something else"), { model: null, windowTok: null });
});

test("alarms: probe mismatch, overrun and idle-after-off only for conversations begun after the change", () => {
  const base = { expectedTok: 400000, probe: { model: "m", windowTok: 400000 }, windowSince: 1000, idleOff: true, idleSince: 1000, events: [] };
  assert.deepEqual(compactAlarms(base), []);
  assert.equal(compactAlarms({ ...base, probe: { model: "m", windowTok: 1000000 } })[0].kind, "probe-mismatch");
  assert.equal(compactAlarms({ ...base, probe: { model: null, windowTok: null } })[0].kind, "probe-failed");
  assert.equal(compactAlarms({ ...base, probeError: "timed out" })[0].kind, "probe-failed");
  assert.equal(compactAlarms({ ...base, expectedTok: null, probe: { model: "m", windowTok: 1000000 } }).length, 0, "auto is never compared");
  const ev = (o) => ({ at: 5000, cause: "full", preTokens: 380000, startAt: 2000, expectedTok: 400000, ...o });
  assert.equal(compactAlarms({ ...base, events: [ev({})] }).length, 0, "under the window is the normal case");
  const over = compactAlarms({ ...base, events: [ev({ preTokens: 520000 }), ev({ preTokens: 600000, startAt: 500 })] });
  assert.equal(over.length, 1);
  assert.equal(over[0].kind, "window-overrun");
  assert.equal(over[0].count, 1, "a conversation begun before the change is not judged");
  const idle = compactAlarms({ ...base, events: [ev({ cause: "idle", preTokens: 250000 })] });
  assert.equal(idle[0].kind, "idle-after-off");
  assert.equal(compactAlarms({ ...base, idleOff: false, events: [ev({ cause: "idle" })] }).length, 0);
  assert.equal(compactAlarms({ ...base, env: "300k" })[0].kind, "env-wins");
});

test("the idle switch is offered only with a proof", () => {
  if (IDLE_COMPACTION_PROOF) assert.match(IDLE_COMPACTION_PROOF.verifiedOn, /^\d+\.\d+\.\d+$/);
});

test("a text window the CLI skips is an alarm that names the file", () => {
  const a = compactAlarms({ expectedTok: null, probe: null, windowSince: null, idleOff: false, idleSince: null, events: [], ignored: [{ where: "/r/.claude/settings.json", raw: "400k" }] });
  assert.equal(a[0].kind, "ignored-value");
  assert.match(a[0].text, /"400k" in \/r\/\.claude\/settings\.json is ignored/);
});

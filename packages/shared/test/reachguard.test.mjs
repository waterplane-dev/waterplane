/**
 * The reach guard's outage log as both ends read it: the lenient parse, the
 * one outage the phone names after a reconnect, and its words.
 *
 *     node --test packages/shared/test/reachguard.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { guardUnloaded, parseOutageLine, parseOutageLog, reachCauseWords, reachSpanWords, reconnectNoteText, reconnectOutage } from "../dist/index.js";

const o = (id, start, end, cause, action = null) => ({ id, start, end, cause, readings: {}, action });

test("a line it cannot use is dropped; an unknown cause reads unknown", () => {
  assert.equal(parseOutageLine("not json"), null);
  assert.equal(parseOutageLine(JSON.stringify({ id: "x", start: 5, end: 4, cause: "memory" })), null, "ends before it starts");
  assert.equal(parseOutageLine(JSON.stringify({ id: "x", start: 1, end: 2, cause: "gremlins" })).cause, "unknown");
});

test("the log comes back newest first, capped", () => {
  const text = [o("a", 1, 2, "internet"), o("b", 3, 9, "memory"), o("c", 4, 5, "tailscale")].map((x) => JSON.stringify(x)).join("\n");
  assert.deepEqual(parseOutageLog(text).map((x) => x.id), ["b", "c", "a"]);
  assert.deepEqual(parseOutageLog(text, 1).map((x) => x.id), ["b"]);
});

test("R-connection-046 after a reconnect: the newest outage that ended since the phone lost the desktop, once", () => {
  const list = [o("m", 10_000_000, 12_000_000, "memory"), o("old", 1_000, 2_000, "internet")];
  assert.equal(reconnectOutage(list, 11_000_000, null)?.id, "m");
  assert.equal(reconnectOutage(list, 11_000_000, "m"), null, "named once");
  assert.equal(reconnectOutage(list, 20_000_000, null), null, "it ended before this drop");
});

test("a sleep is never named after a reconnect", () => {
  assert.equal(reconnectOutage([o("s", 100_000, 200_000, "sleep")], 100_000, null), null);
});

test("the note is one sentence: the span and the cause", () => {
  const t = reconnectNoteText(o("m", 0, 41 * 60_000, "memory", "unloaded qwen3:32b"));
  assert.equal(t, "The desktop was out of reach for 41 min: memory ran out (details on This desktop).");
  assert.equal(reachSpanWords(125 * 60_000), "2 h 5 min");
  assert.equal(reachCauseWords("unresponsive"), "the desktop stopped responding");
});

test("R-local-models-010 the guard's unloading of a local model is named from its own words, for half a day", () => {
  const H = 3_600_000, now = 100 * H;
  const o = (start, action) => ({ id: String(start), start, end: start + 60_000, cause: "memory", readings: {}, action });
  const real = "unloaded qwen3-vl:30b-a3b-instruct; LM Studio unload ok; stopped llama-server (llama.cpp, pid 75504, 43.4 GB)";
  assert.deepEqual(guardUnloaded({ ongoing: null, outages: [o(now - H, null), o(now - 2 * H, real), o(now - 3 * H, "unloaded other")] }, now), { names: "qwen3-vl:30b-a3b-instruct", at: now - 2 * H });
  assert.equal(guardUnloaded({ ongoing: null, outages: [o(now - 13 * H, real)] }, now), null, "old news");
  assert.equal(guardUnloaded({ ongoing: null, outages: [o(now - H, "LM Studio unload ok"), o(now - H, null)] }, now), null, "nothing named, nothing said");
  assert.equal(guardUnloaded({ ongoing: null, outages: [o(now - H, "unloaded nothing (could not stop a:1)")] }, now), null, "a stop that failed took nothing");
  assert.equal(guardUnloaded({ ongoing: { start: now - 5, cause: "memory", action: "unloaded a:1" }, outages: [o(now - H, real)] }, now).names, "a:1");
});

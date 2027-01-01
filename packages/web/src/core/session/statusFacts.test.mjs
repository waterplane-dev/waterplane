// What the session header's status line says, and what it leaves to the reader's strip.
import test from "node:test";
import assert from "node:assert/strict";
import "../../../../../scripts/lib-tsload.mjs";

const { ctxTokOf, readerFacts, shellsInStrip } = await import("./statusFacts.ts");

const sh = { pid: 1, command: "npm test", startedAt: Date.now() - 240_000, workers: 1, cpuMovedAt: Date.now() };
const idle = { id: "a", running: true, hooked: true, turnActive: false, idle: true, shells: true, shellList: [sh] };

test("R-toolbar-017: the context chip's number is the CLI's gauge, else the curve's last reading, else nothing", () => {
  assert.equal(ctxTokOf({ contextUsedTok: 90_000, contextSpark: { pts: [10, 20] } }), 90_000);
  assert.equal(ctxTokOf({ contextSpark: { pts: [10_000, 168_400] } }), 168_400);
  assert.equal(ctxTokOf({ contextSpark: { pts: [] } }), null);
  assert.equal(ctxTokOf({}), null);
});

test("R-toolbar-017: the header's shells chip goes only while the reader's strip is the shells' own line", () => {
  assert.equal(shellsInStrip(idle, true), true);
  assert.equal(shellsInStrip(idle, false), false, "the terminal view has no strip");
  assert.equal(shellsInStrip({ ...idle, turnActive: true, idle: false }, true), false, "a running turn is the strip's line");
  assert.equal(shellsInStrip({ ...idle, prompt: { kind: "menu", options: [] } }, true), false, "a question is the strip's line");
  assert.equal(shellsInStrip({ ...idle, shells: false, shellList: [] }, true), false, "no shell, nothing named");
});

test("a session without hooks is read as busy by its silence guess", () => {
  assert.equal(readerFacts({ id: "a", running: true, turnActive: true }).exact, false);
  assert.equal(readerFacts(idle).busy, false);
});

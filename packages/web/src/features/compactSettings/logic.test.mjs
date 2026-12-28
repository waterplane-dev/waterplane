/**
 * The auto-compact sheet's words (`features/compactSettings/logic.ts`).
 *
 *     node --test packages/web/src/features/compactSettings/logic.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { NONE, chipOf, idleLine, proofLine, strayValue } from "./logic.ts";

test("a stored number lights its chip; text and odd sizes light none", () => {
  assert.equal(chipOf(null), NONE);
  assert.equal(chipOf("400000"), "400k");
  assert.equal(chipOf("400k"), null, "the CLI ignores text in a settings file");
  assert.equal(chipOf("250000"), null);
});

test("what no chip shows is said, per-model values named", () => {
  assert.match(strayValue("400k", []), /text "400k", which Claude Code ignores/);
  assert.match(strayValue(null, [{ model: "claude-opus-5-5", raw: "400000" }]), /claude-opus-5-5: 400k.*every one of these/);
  assert.equal(strayValue("300000", []), null);
});

const doc = (o) => ({ cliVersion: "2.1.353", probe: { model: "claude-opus-5-5", windowTok: 400000, at: 1 }, idle: { on: true, source: "unset" }, ...o });

test("the proof line quotes the CLI, or says why it could not be asked", () => {
  assert.match(proofLine(doc({})), /Claude Code 2\.1\.353 reports a 400k window here for claude-opus-5-5/);
  assert.match(proofLine(doc({ probe: { error: "timed out", at: 1 } })), /could not be asked.*timed out/);
  assert.match(proofLine(doc({ probe: { model: null, windowTok: null, at: 1 } })), /not in a shape/);
});

test("idle compaction as it stands, with what the logs saw", () => {
  assert.equal(idleLine(doc({})), "Idle compaction is on (Claude Code's default).");
  assert.match(idleLine(doc({ idle: { on: false, source: "project", where: "/r/.claude/settings.json" }, seen: { since: 1, full: 1, idle: 2 } })),
    /off \(\/r\/\.claude\/settings\.json\)\. Since the last settings change this repo saw 2 idle and 1 window-full compaction\./);
});

test("a failed first read still draws \"check again\"", () => {
  const src = readFileSync(new URL("./CompactSettingsSheet.tsx", import.meta.url), "utf8");
  assert.match(src, /\{\(doc \|\| error\) && \(\s*<Button onClick=\{\(\) => read\(true\)\}>/);
});

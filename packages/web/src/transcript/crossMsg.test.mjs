/**
 * A peer session's message inside a prompt is cut out as its own part with the
 * sender named; anything malformed stays plain text, never a guessed sender.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { splitCrossMsgs } from "./crossMsg.ts";

const MSG = `<cross-session-message from="uds:/tmp/cc-socks/86698.sock" from-name="Boulder Lite memory crash" from-mode="prompting">
Not pushed yet. 2 commits on lite-mem-fix.
</cross-session-message>`;

test("a whole-prompt message becomes one card part", () => {
  assert.deepEqual(splitCrossMsgs(MSG), [{
    kind: "msg", fromName: "Boulder Lite memory crash", from: "uds:/tmp/cc-socks/86698.sock",
    mode: "prompting", pid: "86698", body: "Not pushed yet. 2 commits on lite-mem-fix.",
  }]);
});

test("text around messages is kept in order", () => {
  const parts = splitCrossMsgs(`before\n${MSG}\nbetween\n${MSG}`);
  assert.deepEqual(parts.map((p) => p.kind), ["text", "msg", "text", "msg"]);
  assert.equal(parts[0].text, "before");
  assert.equal(parts[2].text, "between");
});

test("no sender name falls back to the process id", () => {
  const p = splitCrossMsgs(`<cross-session-message from="uds:/tmp/cc-socks/42.sock">hi</cross-session-message>`);
  assert.equal(p[0].fromName, "session 42");
  assert.equal(p[0].mode, undefined);
});

test("an unclosed or senderless tag stays plain text", () => {
  const open = `<cross-session-message from-name="x">never closed`;
  assert.deepEqual(splitCrossMsgs(open), [{ kind: "text", text: open }]);
  const anon = `<cross-session-message>hi</cross-session-message>`;
  assert.deepEqual(splitCrossMsgs(anon), [{ kind: "text", text: anon }]);
  assert.deepEqual(splitCrossMsgs("plain words"), [{ kind: "text", text: "plain words" }]);
});

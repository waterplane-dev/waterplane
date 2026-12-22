/**
 * `approvalLineEntries` (the approval-card line seam): hidden extensions give no line, order then
 * registry order, a throwing hook or attestation reads as null and is told once to the reporter.
 *
 *     node --test packages/web/src/sdk/approvalLines.test.mjs
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { approvalLineEntries } from "./approvalLines.ts";

const line = (text) => () => ({ text, tone: "quiet" });

test("hidden extensions are left out; order, then registry order", () => {
  const features = [
    { id: "a", approvalLines: [{ id: "one", order: 5, useLine: line("a1") }, { id: "two", useLine: line("a2") }] },
    { id: "b", approvalLines: [{ id: "one", useLine: line("b1") }] },
    { id: "c", approvalLines: [{ id: "one", useLine: line("c1") }] },
  ];
  const got = approvalLineEntries(features, new Set(["c"]), () => assert.fail("no failure expected"));
  assert.deepEqual(got.map((e) => e.key), ["a:two", "b:one", "a:one"]);
  assert.equal(got[0].useLine().text, "a2");
  assert.equal(got[0].attestation(), null, "no attestation declared reads as null");
});

test("a throw drops the line and is reported, never thrown into the card", () => {
  const said = [];
  const boom = () => { throw new Error("x"); };
  const [e] = approvalLineEntries([{ id: "a", approvalLines: [{ id: "l", useLine: boom, attestation: boom }] }], new Set(), (f, what) => said.push(`${f}/${what}`));
  assert.equal(e.useLine(), null);
  assert.equal(e.attestation(), null);
  assert.deepEqual(said, ["a/approval line l", "a/approval line l"]);
});

test("attestation passes the contributor's string through untouched", () => {
  const s = '{"payload":"x"}\n';
  const [e] = approvalLineEntries([{ id: "a", approvalLines: [{ id: "l", useLine: () => null, attestation: () => s }] }], new Set(), () => {});
  assert.equal(e.attestation(), s);
});

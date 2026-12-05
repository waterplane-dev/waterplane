/** node --test packages/web/src/webapi/apnsAnswer.test.mjs */
import test from "node:test";
import assert from "node:assert/strict";
import { apnsAnswer } from "./apnsAnswer.ts";

test("a refusal body is no registration", () => {
  assert.throws(() => apnsAnswer({ error: "not found" }), /did not accept/);
  assert.throws(() => apnsAnswer({ ok: false, error: "bad token" }), /did not accept/);
  assert.throws(() => apnsAnswer(null), /did not accept/);
});

test("ok:true says whether this desktop will send", () => {
  assert.deepEqual(apnsAnswer({ ok: true, sending: true }), { sending: true });
  assert.deepEqual(apnsAnswer({ ok: true, sending: false, why: "no APNs key" }), { sending: false, why: "no APNs key" });
  assert.deepEqual(apnsAnswer({ ok: true }), { sending: true });
});

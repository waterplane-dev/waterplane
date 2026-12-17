/**
 * A refusal the host SAYS (a 4xx `{ error }` body) is an answer; a dead host's page is not.
 * Run: node --test packages/web/src/webapi/webapiAnswer.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readAnswerOrRefusal } from "./webapiAnswer.ts";

test("a refusal's own words are the answer; a body without them is not", async () => {
  const refused = new Response(JSON.stringify({ error: "close the session first" }), { status: 400 });
  assert.deepEqual(await readAnswerOrRefusal(refused, 50), { error: "close the session first" });
  assert.equal(await readAnswerOrRefusal(new Response("<html>bad gateway</html>", { status: 502 }), 50), null);
  assert.equal(await readAnswerOrRefusal(new Response("{}", { status: 500 }), 50), null);
  assert.deepEqual(await readAnswerOrRefusal(new Response('{"confirm":"t"}', { status: 200 }), 50), { confirm: "t" });
});

test("a route the host lacks (404) is said in words; a worded refusal and a success pass; a dead host throws", async () => {
  const { answerOrMissing } = await import("./webapiAnswer.ts");
  const res = (status, body) => new Response(JSON.stringify(body), { status });
  assert.equal((await answerOrMissing(res(404, { error: "not found" }), "/u", "older desktop")).error, "older desktop");
  assert.equal((await answerOrMissing(res(400, { error: "name taken" }), "/u", "older desktop")).error, "name taken");
  assert.deepEqual(await answerOrMissing(res(200, { path: "/x" }), "/u", "older desktop"), { path: "/x" });
  await assert.rejects(answerOrMissing(new Response("<html>", { status: 502 }), "/u", "older desktop"));
});

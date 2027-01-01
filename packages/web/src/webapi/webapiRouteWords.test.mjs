// `api.routeWords` never throws: whatever the desktop does, the row gets words or a sentence (R-prompts-011).
import "../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { routeWordsApi } = await import("./webapiRouteWords.ts");
const add = [{ target: "r1", words: ["invoice*"] }];
const reply = (body, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function asked(t, answer) {
  const seen = [];
  t.mock.method(globalThis, "fetch", async (url, init) => { seen.push({ url: String(url), init }); return typeof answer === "function" ? answer(init) : answer; });
  const out = await routeWordsApi.routeWords("r1: shop");
  t.mock.restoreAll();
  return { out, seen };
}

test("R-prompts-011: words come through, and the list goes in the body of one POST", async (t) => {
  const { out, seen } = await asked(t, reply({ ok: true, add }));
  assert.deepEqual(out, { ok: true, add });
  assert.equal(seen.length, 1);
  assert.match(seen[0].url, /\/api\/routewords$/);
  assert.equal(seen[0].init.method, "POST");
  assert.deepEqual(JSON.parse(seen[0].init.body), { text: "r1: shop" });
});

test("R-prompts-011: a refusal keeps the desktop's sentence; an older, broken or unreachable one gets one here", async (t) => {
  assert.deepEqual((await asked(t, reply({ ok: false, why: "There is no repo on this desktop yet." }))).out, { ok: false, why: "There is no repo on this desktop yet." });
  for (const [answer, why] of [
    [reply({ error: "not found" }, 404), /older host/], [reply({ error: "x" }, 500), /no words/], [reply({ ok: true }), /no words/],
    [reply("<html>"), /could not be asked/], [() => { throw new TypeError("network"); }, /could not be asked/],
  ]) {
    const { out } = await asked(t, answer);
    assert.equal(out.ok, false); assert.match(out.why, why);
  }
});

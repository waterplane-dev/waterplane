/** ownspend.ts: the one cut behind the "AI calls by feature" card (R-usage-033). */
import test from "node:test";
import assert from "node:assert/strict";
import { ownFeatureLabel, ownSpendCut } from "../dist/index.js";

const H = 3_600_000, T = Math.floor(Date.UTC(2027, 0, 1, 12) / H) * H;
const row = (t, f, usd, more = {}) => ({ t, f, m: "m", calls: 2, inTok: 1, outTok: 2, cacheRead: 3, cacheWrite: 4, usd, ...more });

test("R-usage-033: features are summed over the span only, dearest first", () => {
  const rows = [row(T - 5 * H, "tabname", 9), row(T, "tabname", 1), row(T + H, "tabname", 1), row(T, "assess", 3), row(T + 2 * H, "assess", 50)];
  const cut = ownSpendCut(rows, { from: T, to: T + 2 * H });
  assert.deepEqual(cut.features.map((f) => [f.key, f.usd, f.calls, f.tokens, f.perCall]), [["assess", 3, 2, 10, 1.5], ["tabname", 2, 4, 20, 0.5]]);
  assert.equal(cut.usd, 5);
  assert.equal(ownSpendCut(rows, null).usd, 64);
});

test("R-usage-033: a call with no price is counted and never makes the others cheaper", () => {
  const [f] = ownSpendCut([row(T, "x", 1, { unpriced: 1 })], null).features;
  assert.equal(f.unpriced, 1);
  assert.equal(f.perCall, 1);
  assert.equal(ownSpendCut([row(T, "x", 0, { unpriced: 2 })], null).features[0].perCall, null);
});

test("an unknown plugin is named by its id", () => {
  assert.equal(ownFeatureLabel("plugin:read-aloud"), "Read aloud");
  assert.equal(ownFeatureLabel("tabname"), "Tab names");
});

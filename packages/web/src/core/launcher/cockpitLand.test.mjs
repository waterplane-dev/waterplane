/**
 * Where a session asked for from the start page stands in Cockpit (`cockpitLand.ts`).
 *
 *     node --test packages/web/src/core/launcher/cockpitLand.test.mjs
 */
import "../../../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const { landing } = await import("./cockpitLand.ts");

test("R-tabs-029 the session stands under the docked header, or alone where both do not fit", () => {
  assert.deepEqual(landing({ list: 660, head: 320, row: 220 }), { docked: true, under: 320 });
  assert.deepEqual(landing({ list: 523, head: 663, row: 220 }), { docked: false, under: 0 }, "a header taller than the list");
  assert.deepEqual(landing({ list: 523, head: 400, row: 220 }), { docked: false, under: 0 }, "the row would be half off the screen");
});

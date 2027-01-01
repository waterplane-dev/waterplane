/** The prompt pad's screen is gone (R-queue-030). An old bookmark or a restored route that names it must not open a blank sheet. */
import test from "node:test";
import assert from "node:assert/strict";
import { PERSISTED_OVERLAYS, parseHash, routeToHash } from "./routing.ts";

test("an old link to the pad screen lands on the start page", () => {
  assert.equal(PERSISTED_OVERLAYS.has("pad"), false, "never restored from a URL");
  globalThis.location = { hash: "#o=pad" };
  assert.equal(parseHash().overlay, null);
  assert.equal(routeToHash(null, "pad"), "", "nor written into one");
});

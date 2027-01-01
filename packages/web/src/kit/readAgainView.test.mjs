import assert from "node:assert/strict";
import { test } from "node:test";
import { READ_AGAIN, readAgainView } from "./readAgainView.ts";
import { onLinkRetry, retryLink } from "../link/linkRetry.ts";

test("R-ui-151: a read that is out shows the spinner and no second button", () => {
  assert.deepEqual(readAgainView({ online: true, inflight: true, tapped: false }), { spin: true, words: null, verb: null });
});
test("nothing out: the refresh", () => {
  assert.deepEqual(readAgainView({ online: true, inflight: false, tapped: false }), { spin: false, words: null, verb: READ_AGAIN });
});
test("link down: it says it is connecting, and the tap that dials now shows on the line itself", () => {
  assert.deepEqual(readAgainView({ online: false, inflight: false, tapped: false }), { spin: true, words: "connecting…", verb: READ_AGAIN });
  assert.deepEqual(readAgainView({ online: false, inflight: true, tapped: true }), { spin: true, words: "trying now…", verb: null });
});
test("retryLink reaches the one socket, and is nothing before there is one", () => {
  retryLink();
  let n = 0;
  onLinkRetry(() => { n++; });
  retryLink();
  assert.equal(n, 1);
});

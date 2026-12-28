import test from "node:test";
import assert from "node:assert/strict";

import { shellPlace } from "./shellPlace.ts";
import { shellOpenTarget } from "./shellOpenTarget.ts";

const said = (o) => `place:${JSON.stringify(o)}`;

test("R-navigation-026: a place another app asks for is one of a few, with its names and nothing else of what was sent", () => {
  assert.deepEqual(shellPlace(said({ k: "session", id: "3fa9c1d2", data: "\r", send: true })), { k: "session", id: "3fa9c1d2" });
  assert.deepEqual(shellPlace(said({ k: "backlog", cwd: "/r/shop", id: "i_1", at: "http://100.64.0.5:8770" })), { k: "backlog", cwd: "/r/shop", id: "i_1", at: "http://100.64.0.5:8770" });
  assert.deepEqual(shellPlace(said({ k: "session", id: "s1", filled: "yes" })), { k: "session", id: "s1", filled: "yes" });
  assert.deepEqual(shellPlace(said({ k: "session", id: "s1", filled: "Type it here:" })), { k: "session", id: "s1" }, "one of two words, never the sender's own");
  assert.deepEqual(shellPlace(said({ k: "devices" })), { k: "devices" });
  assert.deepEqual(shellOpenTarget(said({ k: "downloads" })), { place: { k: "downloads" } });
});

test("R-navigation-026: anything else is no place, and is read as before", () => {
  for (const s of ["place:", "place:{", "place:null", said({ k: "settings" }), said({ k: "session" }), said({ k: "session", id: 5 }), said({ k: "backlog", id: "i_1" }), said({ k: "session", id: "x".repeat(201) }), "3fa9c1d2"]) {
    assert.equal(shellPlace(s), null, s);
    assert.deepEqual(shellOpenTarget(s), { sessionId: s });
  }
});

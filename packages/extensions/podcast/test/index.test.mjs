// The extension as the daemon loads it: every method of the contract is there, and off means off.
import test from "node:test";
import assert from "node:assert/strict";
import { join } from "node:path";
import { fakeApi, load, PHONE, scratch } from "./lib.mjs";

test("switched on it answers the fourteen methods; switched off it answers none, and on again it starts clean", async (t) => {
  const { activate, deactivate, shutdown } = await load("host/index"), handlers = new Map();
  t.after(deactivate);
  const api = fakeApi(join(scratch(t), "podcast"), { handle: (m, fn) => { handlers.set(m, fn); return () => handlers.delete(m); } });
  for (let i = 0; i < 2; i++) {
    activate(api);
    assert.deepEqual([...handlers.keys()].sort(), ["ask", "cancel", "clip", "daily", "deeper", "episode", "fromHere", "make", "projects", "ready", "remove", "sound", "speak", "status"]);
    assert.deepEqual((await handlers.get("status")({}, PHONE)).job, { state: "idle" });
    deactivate(); assert.equal(handlers.size, 0);
  }
  shutdown(); assert.deepEqual(api.asked, []); assert.deepEqual(api.workAsked, []);
});

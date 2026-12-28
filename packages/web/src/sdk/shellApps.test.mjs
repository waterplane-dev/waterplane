import test from "node:test";
import assert from "node:assert/strict";
import { openApp } from "./shellApps.ts";

test("R-apk-034: an app is opened by its name; where the shell cannot, or the app is not there, the caller is told", async () => {
  assert.equal(await openApp("com.example.notes", "notes://1"), "cannot", "a browser, an older app");
  const asked = [];
  let answer = { opened: true };
  globalThis.Capacitor = { Plugins: { ShellApps: { open: async (o) => { asked.push(o); if (!answer) throw new Error("no"); return answer; } } } };
  assert.equal(await openApp("com.example.notes", "notes://1"), "opened");
  assert.deepEqual(asked, [{ package: "com.example.notes", url: "notes://1" }]);
  answer = { opened: false }; assert.equal(await openApp("com.example.notes", "notes://1"), "missing");
  answer = { opened: false, other: true }; assert.equal(await openApp("com.example.notes", "notes://1"), "other", "the name is there, with another signature");
  answer = null; assert.equal(await openApp("com.example.notes", "notes://1"), "missing");
});

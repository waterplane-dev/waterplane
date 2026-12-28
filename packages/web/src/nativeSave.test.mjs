// The app's share menu for a saved file (R-vault-315): asked of the shell by name and byte count, and only of a shell that has it.
import "../../../scripts/lib-tsload.mjs";
import test from "node:test";
import assert from "node:assert/strict";

const asked = [];
const shell = (extra) => { globalThis.Capacitor = { isNativePlatform: () => true, Plugins: { ShellSave: { begin() {}, find() {}, ...extra } } }; };
globalThis.window ??= globalThis;
const { nativeShareSupported, shareFromDownloads } = await import("./nativeSave.ts");

test("an app from before it could share is not offered it, and says so when asked", async () => {
  shell({});
  assert.equal(nativeShareSupported(), false);
  await assert.rejects(shareFromDownloads("a.wpvault", 9), /cannot share/);
});

test("the shell gets a name and a size, never a path; a file that is not there is gone, not shared", async () => {
  shell({ share: async (o) => { asked.push(o); return { present: true, opened: true }; } });
  assert.equal(nativeShareSupported(), true);
  assert.equal(await shareFromDownloads("a.wpvault", 9), "opened");
  assert.deepEqual(asked, [{ name: "a.wpvault", size: 9 }]);
  shell({ share: async () => ({ present: false, opened: false }) });
  assert.equal(await shareFromDownloads("a.wpvault", 9), "gone");
});

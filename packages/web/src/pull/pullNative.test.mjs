// What the shell read from an APK reaches the page's record: its version number, and that every install of it asks.
globalThis.Capacitor = { isNativePlatform: () => true, getPlatform: () => "android", Plugins: { ShellPull: { enqueue: async () => ({}), list: async () => ({ items: [], running: true }) } } };
await import("../../../../scripts/lib-tsload.mjs");
const { test } = await import("node:test");
const { default: assert } = await import("node:assert/strict");
const { pullSyncNative } = await import("./pullNative.ts");
const { tapOnlyRow } = await import("@waterplane/shared");

const sync = async (row) => {
  const m = {
    records: { a: { item: { id: "a", name: "app.apk", size: 1 }, state: "queued", received: 0, attempts: 0, updatedAt: 0 } },
    list() { return Object.values(this.records); }, patch(id, p) { Object.assign(this.records[id], p); }, adoptNative: () => undefined,
    persist() {}, emit() {}, pump() {}, autoSaveDone() {}, verifySaved: async () => {}, active: null, nativeRates: new Map(),
  };
  await pullSyncNative.call(m, { items: [{ id: "a", state: "done", received: 1, size: 1, nextAt: 0, updatedAt: 1, path: "/x/a.apk", pkg: "some.app", pkgLabel: "Some", pkgVersion: "2", ...row }], running: true });
  return m.records.a;
};

test("an app that asks every time has no switch, whatever file it came as", async () => {
  const asks = await sync({ pkgCode: 1_798_000_000, pkgAsks: true });
  assert.deepEqual([asks.pkgCode, tapOnlyRow(asks)], [1_798_000_000, true]);
  const old = await sync({}); // a shell older than both fields
  assert.deepEqual([old.pkgCode, old.pkgAsks, tapOnlyRow(old)], [undefined, undefined, false]);
});

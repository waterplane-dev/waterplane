/** The two lists of saved desktops an extension can read (`hostName.ts`), over the app's own saved rows. */
import { test } from "node:test";
import assert from "node:assert/strict";

const mem = new Map();
globalThis.localStorage = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => void mem.set(k, String(v)), removeItem: (k) => void mem.delete(k), key: (i) => [...mem.keys()][i] ?? null, get length() { return mem.size; } };
globalThis.location ??= { protocol: "https:", host: "x", hostname: "x", origin: "https://x", pathname: "/", search: "", hash: "" };
const hosts = await import("../hosts.ts");
const { LS } = await import("../storage.ts");
const { activeHostBase, otherDesktopAt, savedDesktops, savedEntries } = await import("./hostName.ts");

test("two entries that say one `hostId`, and one TLS pin, are one desktop for a list and two for what must not be lost", () => {
  const kv = hosts.browserKV(), a = hosts.addHost(kv, { name: "Studio", base: "https://studio.tail.ts.net" }).host, b = hosts.addHost(kv, { name: "Laptop", base: "https://laptop.tail.ts.net" }).host;
  for (const { id } of [a, b]) assert.equal(hosts.setHostPins(kv, id, { hostId: "desk1hostid00001", tls: { port: 8771, spki: "a1".repeat(32) } }).ok, true);
  for (const { id } of [a, b]) {
    mem.set(LS.hostActive, id);
    assert.deepEqual(savedDesktops(), [{ id: a.id, name: "Studio", active: true }]);
    assert.deepEqual(savedEntries(), [{ id: a.id, name: "Studio", active: id === a.id }, { id: b.id, name: "Laptop", active: id === b.id }]);
  }
});

test("an address is compared with the saved desktops: another one's is named, this one's and an unknown one are nobody's", () => {
  const kv = hosts.browserKV(), [a, b] = hosts.listHosts();
  mem.set(LS.hostActive, a.id);
  assert.equal(activeHostBase(), "https://studio.tail.ts.net");
  assert.equal(otherDesktopAt("https://LAPTOP.tail.ts.net/"), "Laptop");
  for (const at of ["https://studio.tail.ts.net", "https://nobody.ts.net", "", undefined, "::"]) assert.equal(otherDesktopAt(at), null, String(at));
  assert.ok(kv && b);
});

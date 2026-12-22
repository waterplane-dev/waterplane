import { test } from "node:test";
import assert from "node:assert/strict";
import "../../../scripts/lib-tsload.mjs";

const opened = [];
const store = new Map();
globalThis.localStorage ??= { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => void store.set(k, String(v)), removeItem: (k) => void store.delete(k) };
globalThis.location ??= { href: "http://127.0.0.1/", origin: "http://127.0.0.1", search: "", hash: "", protocol: "http:", host: "127.0.0.1" };
globalThis.window ??= globalThis;
// What a browser really answers under `noopener`: null, tab open or not.
window.open = (...a) => { opened.push(a); return null; };
const nav = (userActivation) => Object.defineProperty(globalThis, "navigator", { value: { userAgent: "", userActivation }, configurable: true });
nav(undefined);
const { openExternal } = await import("./openExternal.ts");

test("a tapped link counts as opened, though the browser answers null", () => {
  nav({ isActive: true });
  assert.equal(openExternal("https://example.com/"), true);
  assert.deepEqual(opened.at(-1), ["https://example.com/", "_blank", "noopener,noreferrer"]);
});

test("with no tap behind it the browser blocks it, and the caller is told", () => {
  nav({ isActive: false });
  assert.equal(openExternal("https://example.com/"), false);
});

test("a browser that cannot say is believed", () => {
  nav(undefined);
  assert.equal(openExternal("https://example.com/"), true);
});

test("only web links are handed over", () => {
  const n = opened.length;
  for (const bad of ["javascript:alert(1)", "intent://x", "file:///etc/passwd", ""]) assert.equal(openExternal(bad), false, bad);
  assert.equal(opened.length, n);
});

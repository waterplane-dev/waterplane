/** The phone's model off the user agent: a browser's, the app's own WebView's, and what tells none. */
import test from "node:test";
import assert from "node:assert/strict";
import { deviceModel } from "./deviceInfo.ts";

const of = (inside) => {
  const was = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  Object.defineProperty(globalThis, "navigator", { configurable: true, value: { userAgent: `Mozilla/5.0 (${inside}) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.0.0 Mobile Safari/537.36` } });
  try { return deviceModel(); } finally { if (was) Object.defineProperty(globalThis, "navigator", was); else delete globalThis.navigator; }
};

test("the model in a browser and in the app's WebView is the same one", () => {
  assert.equal(of("Linux; Android 14; Pixel 8"), "Pixel 8");
  assert.equal(of("Linux; Android 14; Pixel 8 Build/UQ1A.240205.002"), "Pixel 8");
  assert.equal(of("Linux; Android 14; Pixel 8 Build/UQ1A.240205.002; wv"), "Pixel 8");
  assert.equal(of("Linux; Android 16; Pixel 8 Pro; wv"), "Pixel 8 Pro");
});
test("a user agent that keeps the model to itself gives none, never a guess", () => {
  for (const x of ["Linux; Android 10; K", "Linux; Android 10; K; wv", "iPhone; CPU iPhone OS 18_1 like Mac OS X", "Macintosh; Intel Mac OS X 10_15_7", "Linux; Android 14; wv"]) assert.equal(of(x), "", x);
});

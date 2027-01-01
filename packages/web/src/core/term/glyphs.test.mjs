import test from "node:test";
import assert from "node:assert/strict";
import { drawable, onAndroid } from "./glyphs.ts";

test("on Android the signs its fonts lack are swapped one for one, elsewhere nothing changes", () => {
  const row = "  ⏵⏵ auto mode on · ⏺ main · ⏸ plan mode on";
  const out = drawable(row, true);
  assert.equal(out, "  ►► auto mode on · ● main · ‖ plan mode on");
  assert.equal(out.length, row.length, "no cell moves");
  assert.equal(drawable(row, false), row);
});

test("the phone is told by its user agent", () => {
  assert.equal(onAndroid("Mozilla/5.0 (Linux; Android 16; Pixel 8 Pro)"), true);
  assert.equal(onAndroid("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)"), false);
});

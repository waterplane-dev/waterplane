// R-images-030: what a file says about its own times.
import test from "node:test";
import assert from "node:assert/strict";
import { fileTimesText } from "./dateFmt.ts";

const made = new Date(2025, 2, 3, 9, 7).getTime();
const later = new Date(2025, 2, 4, 15, 6).getTime();

test("created, and changed only once it was really written again (R-images-030)", () => {
  assert.match(fileTimesText({ ctime: made, mtime: later }), /^created .*09:07 · changed .*15:06$/);
  assert.match(fileTimesText({ ctime: made, mtime: made + 5_000 }), /^created [^·]*09:07$/);
  // A copy keeps an older modified time: "changed before it was created" is not said.
  assert.match(fileTimesText({ ctime: later, mtime: made }), /^created [^·]*15:06$/);
});

test("no creation time never claims one, and nothing known says nothing (R-images-030)", () => {
  assert.match(fileTimesText({ mtime: later }), /^changed .*15:06$/);
  assert.equal(fileTimesText({}), "");
});

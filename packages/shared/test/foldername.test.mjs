/** The folder-name rule shared by the host's topic/promote code and the phone. */
import test from "node:test";
import assert from "node:assert/strict";
import { FOLDER_NAME_MAX, folderNameRefusal } from "../dist/index.js";

test("a plain name passes, in any script", () => {
  for (const ok of ["notes", "Q3 plan", "日本語", "a-b_c.d", "x".repeat(FOLDER_NAME_MAX)]) assert.equal(folderNameRefusal(ok), null, ok);
});

test("a path, a dot name, a stream name or an empty name is refused, with the noun named", () => {
  for (const bad of ["a/b", "a\\b", "..", ".", "x/../y", "a:b", "a\0b", "/etc"]) {
    assert.match(folderNameRefusal(bad, "topic"), /A topic is a folder name, not a path/, JSON.stringify(bad));
    assert.match(folderNameRefusal(bad), /A repo name is a folder name, not a path/, JSON.stringify(bad));
  }
  assert.match(folderNameRefusal(".hidden", "topic"), /cannot start with a dot/);
  assert.match(folderNameRefusal("  "), /needs a name/);
  assert.match(folderNameRefusal("x".repeat(FOLDER_NAME_MAX + 1)), /too long/);
});

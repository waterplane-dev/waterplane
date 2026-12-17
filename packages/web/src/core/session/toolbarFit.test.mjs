import test from "node:test";
import assert from "node:assert/strict";
import { toolbarItemFitsTarget } from "./toolbarFit.ts";

test("a workspace session is not offered Changes or Build", () => {
  for (const id of ["diff", "build"]) assert.equal(toolbarItemFitsTarget(id, { kind: "workspace" }), false, id);
});
test("a workspace keeps the general lines, and a repo keeps every line", () => {
  for (const id of ["files", "model", "browse", "star"]) assert.equal(toolbarItemFitsTarget(id, { kind: "workspace" }), true, id);
  for (const id of ["diff", "build"]) assert.equal(toolbarItemFitsTarget(id, {}), true, id);
  assert.equal(toolbarItemFitsTarget("diff", null), true);
});

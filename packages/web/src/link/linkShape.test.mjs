import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dir = dirname(fileURLToPath(import.meta.url));
const files = readdirSync(dir).filter((f) => /\.tsx?$/.test(f));

test("link/ keeps no `export let` (a live binding is read through a function)", () => {
  for (const f of files) {
    assert.doesNotMatch(readFileSync(join(dir, f), "utf8"), /^export\s+let\s/m, f);
  }
});

test("link/ keeps no module-level Set of listener callbacks (one createView does that)", () => {
  for (const f of files) {
    const src = readFileSync(join(dir, f), "utf8");
    assert.doesNotMatch(src, /^(?:export\s+)?const\s+\w*(?:listeners|subs|subscribers)\w*\s*=\s*new Set/im, f);
    assert.doesNotMatch(src, /^(?:export\s+)?const\s+\w+\s*=\s*new Set<\s*(?:\(|Listener)/m, f);
  }
});

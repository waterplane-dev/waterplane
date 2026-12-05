/**
 * Every `react-hooks/exhaustive-deps` disable says WHY, on the directive's own line
 * (`// eslint-disable-line react-hooks/exhaustive-deps -- reason`). A bare one hides
 * a stale-closure bug from the next reader. Scans packages/web/src and
 * packages/extensions/<id>/web as text.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;

function* walk(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "dist") yield* walk(p); }
    else if (/\.(ts|tsx)$/.test(e.name)) yield p;
  }
}

/** Lines whose exhaustive-deps disable carries no `-- reason` text. */
export function reasonless(src) {
  const bad = [];
  src.split("\n").forEach((line, i) => {
    const m = line.match(/eslint-disable(?:-next-line|-line)?[^\n]*react-hooks\/exhaustive-deps(.*)$/);
    if (m && !/--\s*\S/.test(m[1])) bad.push(i + 1);
  });
  return bad;
}

test("every exhaustive-deps disable carries a reason", () => {
  const roots = [join(ROOT, "packages/web/src")];
  const ext = join(ROOT, "packages/extensions");
  if (existsSync(ext)) for (const e of readdirSync(ext)) if (existsSync(join(ext, e, "web"))) roots.push(join(ext, e, "web"));
  const found = [];
  for (const r of roots) for (const f of walk(r)) for (const n of reasonless(readFileSync(f, "utf8"))) found.push(`${relative(ROOT, f)}:${n}`);
  assert.deepEqual(found, [], "add ` -- <why>` after the rule name on the same line");
});

test("the detector sees a bare disable and accepts a reasoned one", () => {
  assert.deepEqual(reasonless("a // eslint-disable-line react-hooks/exhaustive-deps"), [1]);
  assert.deepEqual(reasonless("x\n// eslint-disable-next-line react-hooks/exhaustive-deps --  "), [2]);
  assert.deepEqual(reasonless("// eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount"), []);
});

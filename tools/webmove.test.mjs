/**
 * `tools/webmove.mjs`, on a fixture tree and no git: specifier rewriting in both
 * directions, the refusals, and the test-moves-with-module rule. The tool moves
 * real modules in later packages, so what it gets wrong costs a half-moved tree.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { locationReads, mergeIndexImports, planMoves, rewriteSource, rewritePathStrings } from "./webmove.mjs";

const ROOT = "/r";
const SRC = "/r/packages/web/src";

/** A fixture tree: path -> text. */
function tree(files) {
  const paths = Object.keys(files);
  return {
    files: paths,
    read: (p) => files[p],
    exists: (p) => p in files,
  };
}
const S = "packages/web/src/";
const base = {
  [S + "Alpha.tsx"]: 'import { fmt } from "./format";\nimport { Button } from "./kit/Button";\nimport { Row } from "./kit/Row";\nimport type { T } from "./kit/Row";\nimport("./Beta.ts");\nimport "./side.css";\nexport const A = new URL("./Alpha.css", import.meta.url);\n',
  [S + "Alpha.test.mjs"]: 'import { A } from "./Alpha.ts";\n',
  [S + "Beta.ts"]: "export const b = 1;\n",
  [S + "Beta.test.mjs"]: 'import { b } from "./Beta.ts";\nimport { A } from "./Alpha.ts";\n',
  [S + "format.ts"]: "export const fmt = 1;\n",
  [S + "kit/Button.tsx"]: "export const Button = 1;\n",
  [S + "kit/Row.tsx"]: "export const Row = 1;\n",
  [S + "App.tsx"]: 'import { A } from "./Alpha";\nexport { b } from "./Beta.js";\n',
  [S + "core/queue/use.ts"]: 'import { A } from "../../Alpha";\n',
  "tools/x.test.mjs": 'const t = readFileSync(new URL("../packages/web/src/Alpha.tsx", import.meta.url));\nconst n = "Alpha.tsx";\n',
  "docs/notes/a.md": "see packages/web/src/Alpha.tsx and web/src/Alpha.test.mjs and web/src/AlphaX.tsx\n",
  "tools/webshape.test.mjs": "const MAX_FLAT_MODULES = 10;\n",
};

test("rewrite: outbound specifiers of a moved file, both extension styles, dynamic import, new URL", () => {
  const r = rewriteSource({
    text: base[S + "Alpha.tsx"], oldFile: SRC + "/Alpha.tsx", newFile: SRC + "/core/queue/Alpha.tsx",
    moveMap: new Map([[SRC + "/Beta", SRC + "/core/queue/Beta"]]), srcAbs: SRC,
  });
  assert.match(r.text, /from "\.\.\/\.\.\/format"/);
  assert.match(r.text, /import\("\.\/Beta\.ts"\)/);
  assert.match(r.text, /import "\.\.\/\.\.\/side\.css"/);
  assert.match(r.text, /new URL\("\.\.\/\.\.\/Alpha\.css", import\.meta\.url\)/);
  assert.match(r.text, /from "\.\.\/\.\.\/kit\/Button"/, "core destinations keep deep kit imports");
});

test("rewrite: inbound specifier keeps its extension style", () => {
  const moveMap = new Map([[SRC + "/Beta", SRC + "/core/queue/Beta"]]);
  const r = rewriteSource({ text: base[S + "App.tsx"], oldFile: SRC + "/App.tsx", newFile: SRC + "/App.tsx", moveMap, srcAbs: SRC });
  assert.match(r.text, /from "\.\/core\/queue\/Beta\.js"/);
  assert.match(r.text, /from "\.\/Alpha"/, "an untouched specifier is not normalised");
  const up = rewriteSource({ text: 'import { x } from "../../Beta";\n', oldFile: SRC + "/core/queue/use.ts", newFile: SRC + "/core/queue/use.ts", moveMap, srcAbs: SRC });
  assert.equal(up.text, 'import { x } from "./Beta";\n');
});

test("rewrite: a feature destination turns deep kit imports into one index import", () => {
  const r = rewriteSource({
    text: base[S + "Alpha.tsx"], oldFile: SRC + "/Alpha.tsx", newFile: SRC + "/features/a/Alpha.tsx",
    moveMap: new Map(), srcAbs: SRC, toIndex: true,
  });
  assert.match(r.text, /import \{ Button, Row \} from "\.\.\/\.\.\/kit";/);
  assert.match(r.text, /import type \{ T \} from "\.\.\/\.\.\/kit";/);
  assert.doesNotMatch(r.text, /kit\/Button/);
  assert.equal(mergeIndexImports("import { a } from \"k\";\nimport { b } from \"k\";\n", new Set(["k"])), 'import { a, b } from "k";\n');
});

test("path strings: files and bare names, not a longer name or a stayed test", () => {
  const names = { files: new Set(["Alpha.tsx"]), bares: new Set(["Alpha"]) };
  const out = rewritePathStrings(base["docs/notes/a.md"], names, "core/queue");
  assert.match(out, /packages\/web\/src\/core\/queue\/Alpha\.tsx/);
  assert.match(out, /web\/src\/Alpha\.test\.mjs/, "a test that stays keeps its path");
  assert.match(out, /web\/src\/AlphaX\.tsx/);
});

test("path strings: a same-named directory and sibling files keep their path", () => {
  const names = { files: new Set(["Alpha.tsx"]), bares: new Set(["Alpha"]) };
  const text = "web/src/Alpha/x.ts web/src/Alpha.module.css web/src/Alpha-extra.ts web/src/Alpha.css web/src/Alpha, web/src/Alpha.tsx";
  const out = rewritePathStrings(text, names, "core/queue");
  assert.equal(out, "web/src/Alpha/x.ts web/src/Alpha.module.css web/src/Alpha-extra.ts web/src/Alpha.css web/src/core/queue/Alpha, web/src/core/queue/Alpha.tsx");
});

const plan = (over = {}) => {
  const t = tree(over.files ?? base);
  return planMoves({ root: ROOT, dest: "packages/web/src/core/queue", modules: ["Alpha.tsx"], porcelain: [], ...t, ...over.opts });
};

test("plan: the module and its test move, every importer is rewritten, ratchet drops", () => {
  const p = plan();
  assert.deepEqual(p.refusals, []);
  assert.deepEqual(p.moves.map((m) => m.to), [S + "core/queue/Alpha.tsx", S + "core/queue/Alpha.test.mjs"]);
  assert.match(p.edits.get(S + "App.tsx").text, /from "\.\/core\/queue\/Alpha"/);
  assert.match(p.edits.get(S + "core/queue/use.ts").text, /from "\.\/Alpha"/);
  assert.match(p.edits.get(S + "core/queue/Alpha.test.mjs").text, /\.\/Alpha\.ts/);
  assert.equal(p.newMax, 9);
  assert.match(p.edits.get("docs/notes/a.md").text, /src\/core\/queue\/Alpha\.tsx and web\/src\/core\/queue\/Alpha\.test\.mjs and web\/src\/AlphaX/);
  assert.equal(p.reports.length, 1, "the quoted bare basename is reported, not rewritten");
  assert.match(p.reports[0], /tools\/x\.test\.mjs:2/);
  assert.match(p.edits.get("tools/x.test.mjs").text, /src\/core\/queue\/Alpha\.tsx/);
});

test("plan: build config keyed on a bare basename is reported, a vscode shim names the test", () => {
  const files = { ...base, "packages/vscode/esbuild.mjs": 'const w = path.join(webSrc, "Alpha.tsx");\n' };
  const p = plan({ files });
  const r = p.reports.find((x) => x.startsWith("packages/vscode/esbuild.mjs:1"));
  assert.ok(r, p.reports.join("\n"));
  assert.match(r, /test:vscode/);
});

test("plan: a module whose bare name is a directory that stays gets a note", () => {
  const p = plan({ files: { ...base, [S + "Alpha/x.ts"]: "export {};\n" } });
  assert.ok(p.notes.some((n) => /Alpha\/ is a directory that stays/.test(n)), p.notes.join("|"));
});

test("plan: a test that imports a module staying flat stays, and its import is rewritten", () => {
  const p = plan({ opts: { modules: ["Beta.ts"] } });
  assert.deepEqual(p.moves.map((m) => m.to), [S + "core/queue/Beta.ts"]);
  const stays = p.notes.find((n) => /Beta\.test\.mjs stays/.test(n));
  assert.ok(stays, p.notes.join("\n"));
  assert.match(p.edits.get(S + "Beta.test.mjs").text, /from "\.\/core\/queue\/Beta\.ts"/);
});

test("plan: a dirty, staged or untracked file it would touch refuses", () => {
  for (const line of [" M packages/web/src/App.tsx", "M  packages/web/src/core/queue/use.ts", "?? docs/notes/a.md", "MM tools/webshape.test.mjs"]) {
    const p = plan({ opts: { porcelain: [line] } });
    assert.ok(p.refusals.some((r) => r.startsWith(line.slice(3))), line + " -> " + p.refusals.join("|"));
  }
  const inFolder = plan({ files: { ...base, [S + "widgets/Draft.tsx"]: 'import { A } from "../Alpha";\n' }, opts: { porcelain: ["?? packages/web/src/widgets/"] } });
  assert.ok(inFolder.refusals.some((r) => r.startsWith(S + "widgets/Draft.tsx")), "a file inside a wholly untracked folder is held too: " + inFolder.refusals.join("|"));
  assert.deepEqual(plan({ opts: { porcelain: [" M packages/web/src/format.ts"] } }).refusals, [], "a file it does not touch is none of its business");
});

test("plan: existing destination, never-fork and FEATURE_DENY modules refuse", () => {
  const exists = plan({ files: { ...base, [S + "core/queue/Alpha.tsx"]: "x" } });
  assert.ok(exists.refusals.some((r) => /destination exists/.test(r)));
  const deny = plan({ files: { ...base, [S + "ws.ts"]: "", [S + "download.ts"]: "" }, opts: { modules: ["ws.ts", "download.ts"] } });
  assert.ok(deny.refusals.some((r) => /ws\.ts.*FEATURE_DENY/.test(r)));
  assert.ok(deny.refusals.some((r) => /download\.ts.*never-fork/.test(r)));
  assert.ok(plan({ opts: { modules: ["Nope.ts"] } }).refusals.some((r) => /not a flat module/.test(r)));
});

test("plan: featureBoundary refuses a feature destination whose importers may not reach it", () => {
  const p = plan({ opts: { dest: "packages/web/src/features/a" } });
  assert.ok(p.refusals.some((r) => /features\/a/.test(r)), p.refusals.join("\n"));
  const bad = plan({ files: { ...base, [S + "features/other/index.ts"]: 'import { A } from "../../Alpha";\n' } });
  assert.ok(bad.refusals.some((r) => /core\/ is App's side/.test(r)), bad.refusals.join("\n"));
});

test("rewrite: a query or hash suffix is kept and the module behind it is still found", () => {
  const moveMap = new Map([[SRC + "/Beta", SRC + "/core/queue/Beta"]]);
  const inbound = rewriteSource({ text: 'await import("./Beta.ts?reload");\nimport("./Beta?x#y");\n', oldFile: SRC + "/App.test.mjs", newFile: SRC + "/App.test.mjs", moveMap, srcAbs: SRC });
  assert.equal(inbound.text, 'await import("./core/queue/Beta.ts?reload");\nimport("./core/queue/Beta?x#y");\n');
  const moved = rewriteSource({ text: 'await import("./format.ts?fresh");\n', oldFile: SRC + "/Beta.test.mjs", newFile: SRC + "/core/queue/Beta.test.mjs", moveMap, srcAbs: SRC });
  assert.equal(moved.text, 'await import("../../format.ts?fresh");\n');
  const stay = plan({ files: { ...base, [S + "Alpha.test.mjs"]: 'await import("./Alpha.ts?reload");\nawait import("./Beta.ts?o");\n' } });
  assert.ok(stay.notes.some((n) => /Alpha\.test\.mjs stays flat \(it imports Beta\)/.test(n)), "a ?-suffixed import of a module that stays keeps the test flat");
  const p = plan({ files: { ...base, [S + "Alpha.test.mjs"]: 'await import("./Alpha.ts?reload");\n' } });
  assert.ok(p.moves.some((m) => m.to.endsWith("core/queue/Alpha.test.mjs")), "the companion test scan sees the ?-suffixed import: " + p.notes.join("|"));
  assert.match(p.edits.get(S + "core/queue/Alpha.test.mjs").text, /import\("\.\/Alpha\.ts\?reload"\)/);
});

test("plan: a moved file that locates files from its own folder is reported", () => {
  const files = { ...base, [S + "Alpha.test.mjs"]: 'import { A } from "./Alpha.ts";\nconst here = dirname(fileURLToPath(import.meta.url));\nconst h = readFileSync(join(here, "..", "index.html"));\nconst u = new URL("./x.css", import.meta.url);\n' };
  const p = plan({ files });
  const r = p.reports.filter((x) => x.startsWith(S + "core/queue/Alpha.test.mjs:"));
  assert.deepEqual(r.map((x) => /:(\d+):/.exec(x)[1]), ["2", "3"], r.join("\n"));
  assert.deepEqual(locationReads('new URL("./x", import.meta.url)\n'), [], "a literal new URL is rewritten, not reported");
});

test("rewrite: only a named static import in a non-test file collapses to the kit index", () => {
  const text = 'import { Row } from "./kit/Row";\nconst L = lazy(() => import("./kit/Button"));\nimport "./kit/Row";\nimport Def from "./kit/Row";\nexport * from "./kit/Row";\n';
  const r = rewriteSource({ text, oldFile: SRC + "/Alpha.tsx", newFile: SRC + "/features/a/Alpha.tsx", moveMap: new Map(), srcAbs: SRC, toIndex: true });
  assert.match(r.text, /import \{ Row \} from "\.\.\/\.\.\/kit";/);
  assert.match(r.text, /import\("\.\.\/\.\.\/kit\/Button"\)/);
  assert.match(r.text, /import "\.\.\/\.\.\/kit\/Row";/);
  assert.match(r.text, /import Def from "\.\.\/\.\.\/kit\/Row"/);
  assert.match(r.text, /export \* from "\.\.\/\.\.\/kit\/Row"/);
  assert.equal(r.notes.length, 4, r.notes.join("\n"));
  const t = rewriteSource({ text: 'import { chips } from "./kit/chips.ts";\nawait import("./kit/chips.ts");\n', oldFile: SRC + "/Alpha.test.mjs", newFile: SRC + "/features/a/Alpha.test.mjs", moveMap: new Map(), srcAbs: SRC, toIndex: true });
  assert.equal(t.text, 'import { chips } from "../../kit/chips.ts";\nawait import("../../kit/chips.ts");\n', "a node test keeps the deep file it can load");
});

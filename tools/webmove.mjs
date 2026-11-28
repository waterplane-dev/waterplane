#!/usr/bin/env node
/**
 * webmove: move flat `packages/web/src/*.ts(x)` modules into a folder and
 * rewrite everything that points at them.
 *
 *   node tools/webmove.mjs <dest> <module…> [--dry]
 *
 * `<dest>` is a path under `packages/web/src` (`packages/web/src/features/history`,
 * `packages/web/src/core/queue`); a module is a flat file name (`HistorySheet.tsx`).
 * Spec and reasons: docs/analysis/web-flat-modules-plan.md, "The codemod".
 *
 *  1. Refuses first, touching nothing: a file it would touch that is modified, staged or
 *     untracked in `git status --porcelain`; a destination that exists; a module on the
 *     never-fork list or in FEATURE_DENY; any `featureBoundary` reason for the new edges.
 *  2. `git mv`s each module. A flat `X.test.*` moves with `X` when every flat module it
 *     imports moves too; otherwise it stays and its import is rewritten.
 *  3. Rewrites relative specifiers (`from`, `export … from`, `import()`, side-effect
 *     imports, `new URL("./X", import.meta.url)`), inbound and the moved file's own outbound,
 *     keeping each file's extension style. For a `features/<x>` destination a deep
 *     `kit/<X>` or `sdk/<x>` import becomes the index, merged into one statement.
 *  4. Rewrites `packages/web/src/<X>` / `web/src/<X>` path strings (code, JSON, Markdown).
 *     Quoted bare basenames (`"X.tsx"`) are REPORTED, never rewritten.
 *  5. Appends `{ "<file>": "<dest under src>" }` to `tools/webmove.manifest.json` (an
 *     OBJECT, `{}` while nothing has moved; `webshape.test.mjs` reads it), lowers
 *     MAX_FLAT_MODULES, prints the explicit paths to stage and commit.
 *
 * `--dry` prints the plan and the refusals and changes nothing. The planner is pure
 * (`planMoves`, `rewriteSource`) so the test drives it on a fixture tree without git.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { posix } from "node:path";
import { fileURLToPath } from "node:url";
import { FEATURE_DENY, featureBoundary } from "./eslint/boundaries.js";

export const SRC_REL = "packages/web/src";
export const NEVER_FORK = ["download", "PromptComposer", "deliver", "render"];
const CODE_EXT = /\.(tsx?|jsx?|mjs|cjs|mts|cts)$/;
const SPEC_FILE_EXT = /\.(tsx?|jsx?|mjs|cjs|mts|cts)$/;
const TEXT_EXT = /\.(tsx?|jsx?|mjs|cjs|mts|cts|json|md|sh|ya?ml|html|css)$/;
const SPEC_ROOTS = [/^packages\/web\//, /^packages\/extensions\/[^/]+\/web\//, /^packages\/vscode\//, /^tools\//, /^scripts\//];
/** Never rewritten: build output, transport plumbing, this tool, and RECORDS of how the tree was
 *  (`tools/repohealth/fixture.json` is a replayed snapshot of history, paths as they were). */
const SKIP_PATH = /(^|\/)(node_modules|dist|\.git)\/|^\.claude\/(outbox|inbox)\/|^docs\/analysis\/web-flat-modules-plan\.md$|^tools\/repohealth\/fixture\.json$|^tools\/webmove\.(manifest\.json|test\.mjs|mjs)$/;
const MANIFEST = "tools/webmove.manifest.json";
const SHAPE_TEST = "tools/webshape.test.mjs";

const bare = (p) => p.replace(CODE_EXT, "");
const extOf = (p) => CODE_EXT.exec(p)?.[0] ?? "";
const isTestFile = (p) => /\.test\.(mjs|tsx?|js)$/.test(p);

/** `a b` and `R  a`, `?? a -> b` porcelain lines to the set of paths they name. */
export function dirtyPaths(porcelain) {
  const out = new Set();
  for (const line of porcelain) {
    if (!line.trim()) continue;
    const rest = line.slice(3);
    for (const part of rest.split(" -> ")) out.add(part.replace(/^"|"$/g, ""));
  }
  return out;
}

// One regex per import form; group 1 = text before the quote, 2 = quote, 3 = specifier.
const FORMS = [
  { re: /((?:\bimport|\bexport)\b[^;'"`]*?\bfrom\s*)(["'])([^"'\n]+)\2/g, statement: true },
  { re: /(\bimport\s*\(\s*)(["'])([^"'\n]+)\2/g },
  { re: /(\bimport\s+)(["'])([^"'\n]+)\2/g },
  { re: /(\bnew URL\(\s*)(["'])(\.{1,2}\/[^"'\n]+)\2(?=\s*,\s*import\.meta\.url)/g },
];

function typeOnlyStatement(stmt) {
  if (/^\s*(import|export)\s+type\b/.test(stmt)) return true;
  const open = stmt.indexOf("{");
  const close = stmt.indexOf("}", open + 1);
  if (open < 0 || close < 0) return false;
  const names = stmt.slice(open + 1, close).split(",").map((s) => s.trim()).filter(Boolean);
  return names.length > 0 && names.every((n) => /^type\s/.test(n));
}

/**
 * Rewrite every relative specifier of one file.
 * @param {object} o
 * @param {string} o.text
 * @param {string} o.oldFile  absolute path before the move
 * @param {string} o.newFile  absolute path after the move (same when it stays)
 * @param {Map<string,string>} o.moveMap absolute bare path (no extension) -> new absolute bare path
 * @param {string} o.srcAbs   absolute packages/web/src
 * @param {boolean} [o.toIndex] a feature destination: deep kit/ and sdk/ imports become the index
 * @returns {{text:string, changes:{from:string,to:string}[], edges:{spec:string,toRel:string|null,typeOnly:boolean}[], notes:string[]}}
 */
export function rewriteSource({ text, oldFile, newFile, moveMap, srcAbs, toIndex = false }) {
  const oldDir = posix.dirname(oldFile);
  const newDir = posix.dirname(newFile);
  const changes = [];
  const edges = [];
  const notes = [];
  const indexSpecs = new Set();
  const kitIdx = posix.join(srcAbs, "kit");
  const sdkIdx = posix.join(srcAbs, "sdk");
  let out = text;
  for (const { re, statement } of FORMS) {
    out = out.replace(re, (whole, pre, q, spec) => {
      if (!spec.startsWith(".")) return whole;
      // `./X.ts?reload` (a cache-buster) and `./X.ts#h`: the module is the part before `?`/`#`, the suffix is kept as written.
      const sm = /^([^?#]*)([?#][\s\S]*)?$/.exec(spec);
      const specPath = sm[1];
      const suffix = sm[2] ?? "";
      const ext = extOf(specPath);
      const targetBare = bare(posix.normalize(posix.join(oldDir, specPath)));
      let newBare = moveMap.get(targetBare) ?? targetBare;
      let indexed = false;
      const unmoved = oldFile === newFile && newBare === targetBare;
      if (toIndex) {
        for (const idx of [kitIdx, sdkIdx]) {
          if (newBare.startsWith(idx + "/") && newBare !== idx + "/index") {
            // The index re-exports named bindings only, and extensionless `.tsx` files a node test cannot load:
            // collapse a named static import in a non-test file; keep the deep path (rewritten) for every other form.
            const named = statement && /^\s*(import|export)\s+(type\s+)?\{/.test(whole.replace(/\s+/g, " ").trimStart());
            if (!named || isTestFile(newFile)) {
              if (!isTestFile(newFile)) notes.push(`${spec} is not a named static import: kept as a deep ${posix.basename(idx)}/ import, not the index; check by hand`);
              continue;
            }
            newBare = idx;
            indexed = true;
          }
        }
      }
      if (unmoved && !(toIndex && (newBare.startsWith(kitIdx + "/") || newBare.startsWith(sdkIdx + "/")))) {
        const toRelU = posix.relative(srcAbs, newBare);
        edges.push({ spec: specPath, toRel: toRelU.startsWith("..") ? null : toRelU.replace(/\/index$/, ""), typeOnly: statement ? typeOnlyStatement(whole) : false });
        return whole;
      }
      let rel = posix.relative(newDir, newBare);
      if (!rel.startsWith(".")) rel = "./" + rel;
      const nextPath = indexed && ext ? `${rel}/index${ext}` : rel + (indexed ? "" : ext);
      const next = nextPath + suffix;
      const typeOnly = statement ? typeOnlyStatement(whole) : false;
      const toRelRaw = posix.relative(srcAbs, newBare);
      edges.push({ spec: specPath, toRel: toRelRaw.startsWith("..") ? null : toRelRaw.replace(/\/index$/, ""), typeOnly });
      if (indexed) indexSpecs.add(nextPath);
      if (next === spec) return whole;
      changes.push({ from: spec, to: next });
      return `${pre}${q}${next}${q}`;
    });
  }
  if (indexSpecs.size) out = mergeIndexImports(out, indexSpecs);
  return { text: out, changes, edges, notes };
}

/** Merge several `import { a } from "<idx>"` / `import type { b } from "<idx>"` into one each. */
export function mergeIndexImports(text, specs) {
  for (const spec of specs) {
    for (const kind of ["", "type "]) {
      const esc = spec.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
      const re = new RegExp(`^import ${kind}\\{([^}]*)\\} from (["'])${esc}\\2;?[ \\t]*\\n`, "gm");
      const found = [...text.matchAll(re)];
      if (found.length < 2) continue;
      const names = [];
      for (const m of found) for (const n of m[1].split(",").map((s) => s.trim()).filter(Boolean)) if (!names.includes(n)) names.push(n);
      const q = found[0][2];
      const merged = `import ${kind}{ ${names.join(", ")} } from ${q}${spec}${q};\n`;
      let i = 0;
      text = text.replace(re, () => (i++ === 0 ? merged : ""));
    }
  }
  return text;
}

/** `packages/web/src/X` and `web/src/X` strings for the moved files. */
export function rewritePathStrings(text, names, destRel) {
  const files = [...names.files].sort((a, b) => b.length - a.length).map(esc);
  const bares = [...names.bares].map(esc);
  // A bare name is the module only when nothing continues it: not `Foo/…` (a directory that stays),
  // `Foo-x`, `Foo.css`, `Foo.module.css` or `Foo.test.*` (siblings that stay). The moved files themselves are in `files`.
  const alt = [...files, ...bares.map((b) => `${b}(?![\\w/-]|\\.\\w)`)].join("|");
  if (!alt) return text;
  const re = new RegExp(`(?<![\\w./-])((?:packages/)?web/src/)(${alt})(?![\\w])`, "g");
  return text.replace(re, (_, pre, name) => `${pre}${destRel}/${name}`);
}
function esc(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }

/**
 * Lines of a file that locate other files from the file's own folder: `import.meta.url` / `.dirname` / `__dirname`,
 * and the uses of a name assigned from one (`const here = dirname(fileURLToPath(import.meta.url))`).
 * A `new URL("./x", import.meta.url)` literal is not listed: `rewriteSource` re-relativises it.
 * @returns {{line:number, why:string}[]}
 */
export function locationReads(text) {
  const lines = text.split("\n");
  const handled = /new URL\(\s*["'`]\.{1,2}\/[^"'`\n]+["'`]\s*,\s*import\.meta\.url/g;
  const root = /import\.meta\.(url|dirname|filename)|\b__dirname\b|\b__filename\b/;
  const out = [];
  const names = new Set();
  lines.forEach((raw, i) => {
    const l = raw.replace(handled, "");
    if (!root.test(l)) return;
    out.push({ line: i + 1, why: "locates files from its own folder" });
    const m = /\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=/.exec(l);
    if (m) names.add(m[1]);
  });
  const seen = new Set(out.map((o) => o.line));
  for (const n of names) {
    const use = new RegExp(`\\b${esc(n)}\\b`);
    lines.forEach((l, i) => {
      if (seen.has(i + 1) || !use.test(l) || !/\b(join|resolve|readFileSync|readdirSync|existsSync|statSync|pathToFileURL|URL)\b/.test(l)) return;
      seen.add(i + 1);
      out.push({ line: i + 1, why: `reads a path from \`${n}\`, its own folder` });
    });
  }
  return out.sort((a, b) => a.line - b.line);
}

/**
 * Plan one move. Pure: reads through `read`, never writes.
 * @returns {{refusals:string[], moves:{from:string,to:string}[], edits:Map<string,{oldRel:string,text:string,changes:object[]}>, reports:string[], notes:string[], manifestAdd:Record<string,string>, flatCount:number, newMax:number|null}}
 */
export function planMoves({ root, dest, modules, files, read, exists, porcelain = [], moveTests = true }) {
  const refusals = [];
  const reports = [];
  const notes = [];
  const srcAbs = posix.join(root, SRC_REL);
  const destRel = dest.replace(/\\/g, "/").replace(/^\.\//, "").replace(/\/$/, "");
  const destSrc = destRel.startsWith(SRC_REL + "/") ? destRel.slice(SRC_REL.length + 1) : null;
  if (!destSrc) {
    return { refusals: [`destination ${dest} is not under ${SRC_REL}/<folder>`], moves: [], edits: new Map(), reports, notes, manifestAdd: {}, flatCount: 0, newMax: null };
  }
  const flatFiles = files.filter((f) => posix.dirname(f) === SRC_REL);
  const flatMods = new Set(flatFiles.filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f)).map((f) => posix.basename(f)));
  const flatBares = new Set([...flatMods].map(bare));
  const moving = [];
  for (const m of modules) {
    const name = posix.basename(m);
    if (!flatMods.has(name)) { refusals.push(`${name}: not a flat module in ${SRC_REL}`); continue; }
    const b = bare(name);
    if (NEVER_FORK.includes(b)) refusals.push(`${name}: on the never-fork list (${NEVER_FORK.join(", ")})`);
    if (Object.hasOwn(FEATURE_DENY, b)) refusals.push(`${name}: in FEATURE_DENY — a feature may not import it by value`);
    moving.push(name);
  }
  // Tests that travel with their module.
  const moveSet = new Set(moving.map(bare));
  const tests = [];
  if (moveTests) {
    for (const name of moving) {
      const b = bare(name);
      for (const t of flatFiles.map((f) => posix.basename(f)).filter((n) => new RegExp(`^${esc(b)}\\.test\\.(mjs|tsx?|js)$`).test(n))) {
        const text = read(posix.join(SRC_REL, t));
        const imported = new Set();
        for (const { re } of FORMS) for (const m of text.matchAll(re)) {
          const spec = m[3];
          if (!spec.startsWith("./")) continue;
          const rest = spec.slice(2), cut = rest.search(/[?#]/);
          const tb = bare(cut < 0 ? rest : rest.slice(0, cut));
          if (flatBares.has(tb)) imported.add(tb);
        }
        if ([...imported].every((x) => moveSet.has(x))) tests.push(t);
        else notes.push(`${t} stays flat (it imports ${[...imported].filter((x) => !moveSet.has(x)).join(", ")}); its imports are rewritten`);
      }
    }
  }
  for (const name of moving) {
    const b = bare(name);
    if (files.some((f) => f.startsWith(`${SRC_REL}/${b}/`))) notes.push(`${name}: ${SRC_REL}/${b}/ is a directory that stays; only the file's own paths are rewritten, not ${SRC_REL}/${b}/…`);
  }
  const movedNames = [...moving, ...tests];
  const moves = movedNames.map((n) => ({ from: posix.join(SRC_REL, n), to: posix.join(destRel, n) }));
  for (const m of moves) if (exists(m.to)) refusals.push(`${m.to}: destination exists`);
  const moveMap = new Map(moves.map((m) => [bare(posix.join(root, m.from)), bare(posix.join(root, m.to))]));
  const toIndex = destSrc.startsWith("features/");
  const names = { files: new Set(movedNames), bares: new Set(moving.map(bare)) };
  const newRelOf = (rel) => moves.find((m) => m.from === rel)?.to ?? rel;

  const edits = new Map();
  const edgeProblems = [];
  const dirty = dirtyPaths(porcelain);
  // `git status` without -uall collapses a wholly untracked folder to one `dir/` line: that holds every file under it.
  const isDirty = (p) => dirty.has(p) || [...dirty].some((d) => d.endsWith("/") && p.startsWith(d));
  for (const rel of files) {
    if (SKIP_PATH.test(rel) || !TEXT_EXT.test(rel)) continue;
    const isMoved = moves.some((m) => m.from === rel);
    const doSpecs = SPEC_FILE_EXT.test(rel) && SPEC_ROOTS.some((r) => r.test(rel));
    const doPaths = true;
    if (!doSpecs && !doPaths) continue;
    let text = read(rel);
    const orig = text;
    const newRel = newRelOf(rel);
    let changes = [];
    if (doSpecs && (isMoved || /\bfrom\b|import|new URL/.test(text))) {
      const r = rewriteSource({ text, oldFile: posix.join(root, rel), newFile: posix.join(root, newRel), moveMap, srcAbs, toIndex: toIndex && isMoved });
      text = r.text;
      changes = r.changes;
      for (const n of r.notes) notes.push(`${newRel}: ${n}`);
      // Boundary: web/src files only; every outbound edge of a moved file, every inbound edge to a moved file.
      if (newRel.startsWith(SRC_REL + "/")) {
        const fromRel = newRel.slice(SRC_REL.length + 1);
        const oldDir = posix.dirname(posix.join(root, rel));
        for (const e of r.edges) {
          if (!e.toRel) continue;
          const target = bare(posix.normalize(posix.join(oldDir, e.spec)));
          const hitsMoved = moveMap.has(target);
          if (!isMoved && !hitsMoved) continue;
          const why = featureBoundary(fromRel, e.toRel, e.typeOnly);
          if (why) edgeProblems.push(`${newRel} -> ${e.toRel}: ${why}`);
        }
      }
    }
    // A moved file that finds files from its own location (`dirname(fileURLToPath(import.meta.url))`, `__dirname`)
    // lands one or two levels deeper: the specifier rewrite cannot see those joins, so say where they are.
    if (isMoved) for (const r of locationReads(text)) reports.push(`${newRel}:${r.line}: ${r.why} (this file moves; a path built from its own folder points somewhere else now, read it)`);
    if (doPaths) text = rewritePathStrings(text, names, destSrc);
    if (text !== orig || isMoved) edits.set(newRel, { oldRel: rel, text, changes, changed: text !== orig });
    // Quoted bare basenames: report only.
    // Build config keys files by `path.join(webSrc, "X.ts")`, which the path-string rewrite cannot see:
    // packages/vscode (esbuild shims) and any bundler config, whatever its folder.
    if (/^(tools|scripts)\//.test(rel) || /\.test\.(mjs|tsx?)$/.test(rel) || /\/e2e\//.test(rel) || /^packages\/vscode\//.test(rel) || /(^|\/)(esbuild|vite|rollup|webpack)[^/]*\.(mjs|cjs|js|ts)$/.test(rel) || /\.config\.(mjs|cjs|js|ts)$/.test(rel)) {
      const quoted = new RegExp(`["'\`](${[...names.files].map(esc).join("|")})["'\`]`, "g");
      if (names.files.size) {
        text.split("\n").forEach((line, i) => {
          for (const m of line.matchAll(quoted)) reports.push(`${newRel}:${i + 1}: quoted basename ${m[0]} (read it: is it joined to the src root?${/^packages\/vscode\//.test(rel) ? " a shim key here breaks silently: run npm run test:vscode" : ""})`);
        });
      }
    }
  }
  refusals.push(...edgeProblems);
  // Touched files: dirty ones refuse.
  const touched = new Set();
  for (const m of moves) { touched.add(m.from); touched.add(m.to); }
  for (const [newRel, e] of edits) if (e.changed) { touched.add(e.oldRel); touched.add(newRel); }
  // Own bookkeeping files.
  const flatCount = flatMods.size;
  let newMax = null;
  if (moving.length && exists(SHAPE_TEST)) {
    const m = /const MAX_FLAT_MODULES = (\d+);/.exec(read(SHAPE_TEST));
    if (m) {
      newMax = Number(m[1]) - moving.length;
      touched.add(SHAPE_TEST);
      touched.add(MANIFEST);
    }
  }
  for (const p of touched) if (isDirty(p)) refusals.push(`${p}: modified, staged or untracked in git status — another session holds it`);
  const manifestAdd = Object.fromEntries(movedNames.map((n) => [n, destSrc]));
  return { refusals, moves, edits, reports, notes, manifestAdd, flatCount, newMax, touched: [...touched] };
}

/** Text the bookkeeping files should have after the move. */
export function bookkeeping({ read, exists, manifestAdd, newMax }) {
  const out = new Map();
  const cur = exists(MANIFEST) ? JSON.parse(read(MANIFEST) || "{}") : {};
  const next = { ...(Array.isArray(cur) ? {} : cur), ...manifestAdd };
  out.set(MANIFEST, JSON.stringify(next, null, 2) + "\n");
  if (newMax !== null) {
    out.set(SHAPE_TEST, (edited) => edited.replace(/const MAX_FLAT_MODULES = \d+;/, `const MAX_FLAT_MODULES = ${newMax};`)
      .replace(/(the ratchet\. )\d+( on \d{4}-\d{2}-\d{2})/, `$1${newMax}$2`));
  }
  return out;
}

// ── CLI ────────────────────────────────────────────────────────────────────────

function main(argv) {
  const dry = argv.includes("--dry");
  const args = argv.filter((a) => a !== "--dry");
  if (args.length < 2) {
    console.error("usage: node tools/webmove.mjs <dest under packages/web/src> <module…> [--dry]");
    return 2;
  }
  const root = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
  const [dest, ...modules] = args;
  const git = (...a) => execFileSync("git", a, { cwd: root, encoding: "utf8", maxBuffer: 1 << 28 });
  const files = git("ls-files", "-co", "--exclude-standard").split("\n").filter((f) => f && existsSync(join(root, f)) && statSync(join(root, f)).size < 3_000_000);
  const porcelain = git("status", "--porcelain", "-uall").split("\n");
  const cache = new Map();
  const read = (rel) => { if (!cache.has(rel)) cache.set(rel, readFileSync(join(root, rel), "utf8")); return cache.get(rel); };
  const plan = planMoves({ root, dest, modules, files, read, exists: (rel) => existsSync(join(root, rel)), porcelain });
  const print = (title, lines) => { if (lines.length) console.log(`\n${title} (${lines.length})\n` + lines.map((l) => "  " + l).join("\n")); };
  print("MOVES", plan.moves.map((m) => `${m.from} -> ${m.to}`));
  const changed = [...plan.edits].filter(([, e]) => e.changed);
  console.log(`\nREWRITES: ${changed.length} files`);
  for (const [newRel, e] of changed) {
    console.log(`  ${newRel}${e.oldRel !== newRel ? ` (was ${e.oldRel})` : ""}`);
    for (const c of e.changes) console.log(`      ${c.from}  ->  ${c.to}`);
    if (!e.changes.length) console.log("      (path strings)");
  }
  print("NOTES", plan.notes);
  print("REPORT (quoted basenames, read by hand)", plan.reports);
  if (plan.newMax !== null) console.log(`\nMAX_FLAT_MODULES -> ${plan.newMax}`);
  if (plan.refusals.length) {
    print("REFUSED", plan.refusals);
    return 1;
  }
  if (dry) { console.log("\n--dry: nothing changed."); return 0; }
  for (const m of plan.moves) {
    mkdirSync(dirname(join(root, m.to)), { recursive: true });
    git("mv", m.from, m.to);
  }
  for (const [newRel, e] of plan.edits) if (e.changed) writeFileSync(join(root, newRel), e.text);
  const bk = bookkeeping({ read, exists: (rel) => existsSync(join(root, rel)), manifestAdd: plan.manifestAdd, newMax: plan.newMax });
  const extra = [];
  for (const [rel, v] of bk) {
    const text = typeof v === "function" ? v(plan.edits.get(rel)?.text ?? read(rel)) : v;
    writeFileSync(join(root, rel), text);
    extra.push(rel);
  }
  const stage = [...new Set([...plan.moves.flatMap((m) => [m.from, m.to]), ...changed.flatMap(([n, e]) => [n, e.oldRel]), ...extra])].sort();
  console.log("\nStage and commit by explicit path:\n  git add " + stage.join(" ") + "\n  git commit --only " + stage.join(" ") + ' -m "…"');
  return 0;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) process.exit(main(process.argv.slice(2)));

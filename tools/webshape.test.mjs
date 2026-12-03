/**
 * The web client's SHAPE: `App.tsx` only shrinks, and every feature folder is
 * the self-contained thing the registry says it is.
 *
 * ── Why this is a test and not a sentence ───────────────────────────────────
 *
 * `claudemd.test.mjs`'s argument, one file over. `App.tsx` reached 17k lines
 * because each edit added a few, every one worth writing and none the one that
 * made it too big — and every feature in it meant every change conflicted with
 * every other. The move into `features/` only pays while it is one-way, so the
 * line count is a RATCHET: it may go down, and the number here goes down with
 * it; it may not go up. The rest pins what makes a folder a feature — a
 * manifest named for it, a README saying what it is, one registry entry, and
 * sheet ids the route stack already knows.
 *
 * And it pins what makes a MOVE real rather than a copy: once a feature
 * handles a frame or owns a sheet, App no longer does (a `case` left behind
 * runs both, in an order nobody chose); `bindCore` runs before App's early
 * return and no hook runs after it; every file in a feature folder has one of
 * the prescribed names, so opening any feature is opening the same shape.
 *
 * All of it is read as TEXT: no build, no import, no DOM. Reasoning and the
 * step-by-step for adding a feature: docs/notes/web-architecture.md.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { warnLongFiles } from "./longfiles.mjs";
import { codeLineCount } from "./codelines.mjs";
import ts from "typescript";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "packages", "web", "src");
const FEATURES = join(SRC, "features");

// Early warning (never fails): web files past 800 lines, under whatever cap applies.
warnLongFiles("web", SRC);

/**
 * The most lines `App.tsx` may have. **Lower it when you move code out**, in
 * the same commit — that is the ratchet. Raising it is a decision about the
 * file every change conflicts in, not a way to make the check pass: the new
 * code belongs in a feature folder.
 */
const MAX_APP_LINES = 391; // -4 (design round 4): the sheet leave effect left App — the route layer dispatches onLeave itself

/** A feature file is a slice, never a new App. eslint's `max-lines` number,
 *  counted its way: comments are free (`codeLineCount`). The per-file ratchets
 *  further down count every line, notes included. */
const MAX_FEATURE_FILE_LINES = 900;

/** A core module is one of the things there must be ONE of — never the next
 *  App either. Same number as a feature file. */
const MAX_CORE_FILE_LINES = 900;

/** The folders `core/` may have: one per thing there is one of. A module that
 *  is none of these is a single file at `core/`'s top, or a feature. */
const CORE_DIRS = ["conn", "route", "term", "queue", "launch", "compose", "send", "sessions", "launcher", "session", "settings", "layout"];

/**
 * The most `.ts`/`.tsx` source modules (tests not counted) `packages/web/src`
 * may hold at its top level, outside any folder. **Lower it when you move
 * modules into a folder**, in the same commit — the ratchet. 356 on 2026-11-27
 * (architecture review 2026-11-19): a new module goes in `core/<dir>`, a
 * `features/<name>/` or the layer its subject has, never the flat root.
 * Raising it is a decision, never a fix.
 */
const MAX_FLAT_MODULES = 356;

/** A README shorter than this cannot say what the feature is, what it owns
 *  and what it reads from the core. */
const MIN_README_CHARS = 300;

const lines = (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

function featureDirs() {
  if (!existsSync(FEATURES)) return [];
  return readdirSync(FEATURES, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
}

function featureFiles() {
  if (!existsSync(FEATURES)) return [];
  return readdirSync(FEATURES, { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => ({ rel: f, text: readFileSync(join(FEATURES, f), "utf8") }));
}

test("App.tsx does not grow", () => {
  const n = lines(readFileSync(join(SRC, "App.tsx"), "utf8"));
  assert.ok(
    n <= MAX_APP_LINES,
    `App.tsx is ${n} lines, over the ${MAX_APP_LINES} ratchet by ${n - MAX_APP_LINES}.\n` +
    `New behaviour belongs in packages/web/src/features/<name>/, reached through the SDK —\n` +
    `see docs/notes/web-architecture.md, "Adding a feature". Raise MAX_APP_LINES in\n` +
    `tools/webshape.test.mjs only as a decision, never to make this pass.`,
  );
  if (n < MAX_APP_LINES - 50) {
    // Not a failure: a reminder that the ratchet only holds if it follows.
    console.log(`# App.tsx is ${n} lines — lower MAX_APP_LINES in tools/webshape.test.mjs to lock that in`);
  }
});

test("every feature folder has a manifest named for it and a README", () => {
  const bad = [];
  for (const d of featureDirs()) {
    const index = join(FEATURES, d, "index.ts");
    if (!existsSync(index)) { bad.push(`${d}: no index.ts`); continue; }
    const src = readFileSync(index, "utf8");
    if (!/export const manifest\b/.test(src)) bad.push(`${d}: index.ts does not \`export const manifest\``);
    const id = /export const manifest\b[\s\S]*?\bid:\s*"([^"]+)"/.exec(src)?.[1];
    if (id !== d) bad.push(`${d}: manifest id is ${id ? `"${id}"` : "not a literal"}, must be "${d}"`);
    const readme = join(FEATURES, d, "README.md");
    const size = existsSync(readme) ? readFileSync(readme, "utf8").trim().length : 0;
    if (size < MIN_README_CHARS) bad.push(`${d}: README.md is ${size} chars, needs ${MIN_README_CHARS}+ (what it is, what it owns, what it reads from core)`);
  }
  assert.deepEqual(bad, [], `A feature folder is the unit a contributor opens first; these are incomplete.`);
});

test("the registry lists every feature exactly once, and nothing else", () => {
  const reg = readFileSync(join(FEATURES, "registry.ts"), "utf8");
  const imported = [...reg.matchAll(/from\s+"\.\/([^/"]+)(?:\/index(?:\.ts)?)?"/g)].map((m) => m[1]);
  const dirs = featureDirs();
  const problems = [];
  for (const d of dirs) {
    const n = imported.filter((x) => x === d).length;
    if (n !== 1) problems.push(`${d}: imported ${n} times by registry.ts`);
  }
  for (const x of imported) if (!dirs.includes(x)) problems.push(`registry.ts imports ./${x}, which is not a feature folder`);
  assert.deepEqual(
    problems, [],
    `features/registry.ts must import each features/<name>/index.ts once, as\n` +
    `  import { manifest as <name> } from "./<name>";\n` +
    `and list it in FEATURES. An unlisted feature's sheets, handlers and boot never run.`,
  );
});

test("every feature sheet is an Overlay the route stack knows, persisted as the route says", () => {
  const routing = readFileSync(join(SRC, "routing.ts"), "utf8");
  const union = /export type Overlay\s*=([^;]+);/.exec(routing)?.[1] ?? "";
  const overlays = new Set([...union.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  const persistedSrc = /export const PERSISTED_OVERLAYS[^[]*\[([^\]]*)\]/.exec(routing)?.[1] ?? "";
  const persisted = new Set([...persistedSrc.matchAll(/"([^"]+)"/g)].map((m) => m[1]));
  assert.ok(overlays.size > 10 && persisted.size > 0, "could not read Overlay / PERSISTED_OVERLAYS out of routing.ts — did they move?");
  const bad = [];
  for (const f of featureFiles()) {
    const decls = [...f.text.matchAll(/\bpersisted:/g)].length;
    const defs = [...f.text.matchAll(/\bid:\s*"([^"]+)"\s*,\s*persisted:\s*(true|false)\b/g)];
    if (defs.length !== decls) bad.push(`${f.rel}: write a SheetDef as \`{ id: "<overlay>", persisted: true|false, … }\`, literally, so this can read it`);
    for (const [, id, p] of defs) {
      if (!overlays.has(id)) bad.push(`${f.rel}: sheet "${id}" is not in routing.ts's Overlay union`);
      else if ((p === "true") !== persisted.has(id)) bad.push(`${f.rel}: sheet "${id}" says persisted: ${p}, PERSISTED_OVERLAYS says ${persisted.has(id)}`);
    }
  }
  assert.deepEqual(bad, [], `Back, the hash and a reload all key on routing.ts — a sheet id it does not know is a screen Back cannot leave.`);
});

test(`no feature file is over ${MAX_FEATURE_FILE_LINES} lines`, () => {
  const fat = featureFiles().map((f) => ({ rel: f.rel, n: codeLineCount(f.text, f.rel) })).filter((f) => f.n > MAX_FEATURE_FILE_LINES);
  assert.deepEqual(
    fat.map((f) => `${f.rel}: ${f.n}`), [],
    `A feature file that big is the next App.tsx. Split it inside its folder.`,
  );
});

const CORE = join(SRC, "core");

test(`no core file is over ${MAX_CORE_FILE_LINES} lines`, () => {
  const files = existsSync(CORE) ? readdirSync(CORE, { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)) : [];
  const fat = files.map((f) => ({ rel: f, n: codeLineCount(readFileSync(join(CORE, f), "utf8"), f) })).filter((f) => f.n > MAX_CORE_FILE_LINES);
  assert.deepEqual(
    fat.map((f) => `core/${f.rel}: ${f.n}`), [],
    `A core file that big is App.tsx moved one folder down. Split it inside its core/<dir>.`,
  );
});

/**
 * The biggest hooks, held where they stand (every line counted, notes too).
 * Architecture review 2026-11-19: each sat just under the 900 cap with timers,
 * deadlines and persistence in one closure. Their pure halves (reducers, state
 * machines) move to a sibling `.ts` with a `node --test` beside it. **Lower a
 * number in the commit that moves code out** — the ratchet. Raising one is a
 * decision, never a fix: cut by subject (skill `refactoring`).
 */
const HOOK_LINES = {
  "core/compose/useCompose.ts": 934,
  "core/queue/useQueue.ts": 801,
  "outbox.ts": 774,
  "core/session/TermArea.tsx": 871,
  "core/queue/send.ts": 704,
  "core/launch/useLaunch.ts": 763,
  "core/send/useSend.tsx": 564,
};

test("the biggest hooks do not grow (HOOK_LINES)", () => {
  const over = Object.entries(HOOK_LINES)
    .map(([rel, max]) => ({ rel, max, n: lines(readFileSync(join(SRC, rel), "utf8")) }))
    .filter((f) => f.n > f.max);
  assert.deepEqual(
    over.map((f) => `${f.rel}: ${f.n} > ${f.max}`), [],
    `Over its ratchet: move a pure half out (a reducer, a state machine) — never trim notes.`,
  );
});

test(`packages/web/src holds at most ${MAX_FLAT_MODULES} flat modules`, () => {
  const flat = readdirSync(SRC, { withFileTypes: true })
    .filter((e) => e.isFile() && /\.(ts|tsx)$/.test(e.name) && !/\.test\./.test(e.name)).length;
  assert.ok(
    flat <= MAX_FLAT_MODULES,
    `packages/web/src has ${flat} top-level modules, over the ${MAX_FLAT_MODULES} ratchet by ${flat - MAX_FLAT_MODULES}.\n` +
    `A new module goes in a folder: core/<dir> if there is one of it, features/<name>/ if one\n` +
    `feature owns it (docs/notes/web-architecture.md). Raise MAX_FLAT_MODULES in\n` +
    `tools/webshape.test.mjs only as a decision.`,
  );
  if (flat < MAX_FLAT_MODULES) console.log(`# web/src has ${flat} flat modules — lower MAX_FLAT_MODULES in tools/webshape.test.mjs to ${flat}`);
});

test("a moved module lives in one place (tools/webmove.manifest.json)", () => {
  const manifest = JSON.parse(readFileSync(join(ROOT, "tools", "webmove.manifest.json"), "utf8"));
  const where = new Map();
  const walk = (d, rel) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "dist") walk(join(d, e.name), rel ? `${rel}/${e.name}` : e.name); continue; }
      if (Object.hasOwn(manifest, e.name)) where.set(e.name, [...(where.get(e.name) ?? []), rel]);
    }
  };
  walk(SRC, "");
  const bad = [];
  for (const [name, dest] of Object.entries(manifest)) {
    const at = where.get(name) ?? [];
    if (at.length !== 1 || at[0] !== dest) bad.push(`${name}: manifest says ${dest}, found at ${at.map((a) => a || "the flat root").join(" and ") || "nowhere"}`);
  }
  assert.deepEqual(
    bad, [],
    `A module tools/webmove.mjs moved must exist exactly once, in the folder the manifest names.\n` +
    `Another session recreated the old flat path, or a copy was left behind: delete the stray file\n` +
    `and edit the one in its new folder.`,
  );
});

test("every core/<dir> is one of the core modules", () => {
  const dirs = existsSync(CORE) ? readdirSync(CORE, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : [];
  assert.deepEqual(
    dirs.filter((d) => !CORE_DIRS.includes(d)).sort(), [],
    `core/ holds the things there must be ONE of (${CORE_DIRS.join(", ")}). A screen a feature can\n` +
    `own alone is a features/<name>/ folder; a new core module is a decision — add it to CORE_DIRS\n` +
    `in tools/webshape.test.mjs and the core modules table in docs/notes/web-architecture.md.`,
  );
});

// ── Reading a manifest as text ───────────────────────────────────────────────

/** `src` with comments, strings and template literals blanked to spaces (same
 *  length, so indices still line up) — braces inside them must not count. */
function blank(src) {
  let out = "";
  let i = 0;
  while (i < src.length) {
    const c = src[i], d = src[i + 1];
    if (c === "/" && d === "/") { const j = src.indexOf("\n", i); const e = j < 0 ? src.length : j; out += " ".repeat(e - i); i = e; continue; }
    if (c === "/" && d === "*") { const j = src.indexOf("*/", i + 2); const e = j < 0 ? src.length : j + 2; out += src.slice(i, e).replace(/[^\n]/g, " "); i = e; continue; }
    if (c === '"' || c === "'" || c === "`") {
      let j = i + 1;
      while (j < src.length && src[j] !== c) j += src[j] === "\\" ? 2 : 1;
      // Keep the quotes so a `"key":` is still recognisable; blank the inside.
      out += c + src.slice(i + 1, j).replace(/[^\n]/g, " ") + c; i = j + 1; continue;
    }
    out += c; i++;
  }
  return out;
}

/** The `[start, end)` span of the bracketed value after `prop:` (the first
 *  one), where the opener is `open`; null when `prop:` is absent or its value
 *  does not start with that bracket. */
function valueSpan(bl, prop, open) {
  const m = new RegExp(`\\b${prop}\\s*:\\s*`).exec(bl);
  if (!m) return null;
  const at = m.index + m[0].length;
  if (bl[at] !== open) return { at, literal: false };
  let depth = 0;
  for (let i = at; i < bl.length; i++) {
    if ("([{".includes(bl[i])) depth++;
    else if (")]}".includes(bl[i]) && --depth === 0) return { at, start: at + 1, end: i, literal: true };
  }
  return null;
}

/** Split `bl.slice(start, end)` at its depth-0 commas. */
function topLevel(bl, start, end) {
  const parts = [];
  let depth = 0, from = start;
  for (let i = start; i < end; i++) {
    if ("([{".includes(bl[i])) depth++;
    else if (")]}".includes(bl[i])) depth--;
    else if (bl[i] === "," && depth === 0) { parts.push([from, i]); from = i + 1; }
  }
  parts.push([from, end]);
  // Start each part at its first CODE character, past a leading comment.
  return parts.filter(([a, b]) => bl.slice(a, b).trim()).map(([a, b]) => [a + bl.slice(a, b).search(/\S/), b]);
}

/** Each feature's `index.ts`: the frame types its `messages` handles and its
 *  sheets, as the ORIGINAL text of each array element. */
function manifests() {
  return featureDirs().filter((d) => existsSync(join(FEATURES, d, "index.ts"))).map((d) => {
    const src = readFileSync(join(FEATURES, d, "index.ts"), "utf8");
    const bl = blank(src);
    const msgs = valueSpan(bl, "messages", "{");
    const messages = msgs?.literal
      ? topLevel(bl, msgs.start, msgs.end).map(([a, b]) => /^\s*(?:"([^"]*)"|([A-Za-z_$][\w$]*))\s*[:(]/.exec(src.slice(a, b))).filter(Boolean).map((m) => m[1] ?? m[2])
      : [];
    const sh = valueSpan(bl, "sheets", "[");
    const sheets = sh === null ? null : sh.literal ? topLevel(bl, sh.start, sh.end).map(([a, b]) => src.slice(a, b).trim()) : "non-literal";
    return { name: d, src, messages, sheets };
  });
}

/** App.tsx's `function App()` body, blanked: from its signature to the file's
 *  first column-0 `}` after it. */
function appBody() {
  const src = readFileSync(join(SRC, "App.tsx"), "utf8");
  const bl = blank(src);
  const start = /^export function App\(\)/m.exec(bl)?.index;
  assert.ok(start !== undefined, "could not find `export function App()` in App.tsx — did it move?");
  const close = /^\}/m.exec(bl.slice(start));
  const end = close ? start + close.index : bl.length;
  return { src, bl, start, end };
}

// ── What a move must take with it ─────────────────────────────────────────────

test("App.tsx has no `case` for a frame a feature's `messages` handles (welcome excepted)", () => {
  // App's frame switch lives in `core/conn/useHostFrames.ts` (docs/notes/app-architecture.md);
  // App's own body is read too, so a case put back there is still seen.
  const { bl, src } = appBody();
  const router = readFileSync(join(SRC, "core", "conn", "useHostFrames.ts"), "utf8");
  // `bl` blanks string contents, so read the case labels off the source at the
  // positions the blanked text says are code.
  const labels = (b, s) => [...b.matchAll(/\bcase\s+"/g)].map((m) => /^"([^"]*)"/.exec(s.slice(m.index + m[0].length - 1))?.[1]);
  const cases = new Set([...labels(bl, src), ...labels(blank(router), router)]);
  assert.ok(cases.has("session.list"), "could not read the frame switch's cases — did it move?");
  const bad = [];
  for (const f of manifests()) {
    for (const t of f.messages) {
      // Every feature may re-sync on a reconnect; App keeps its own welcome.
      if (t === "welcome") continue;
      if (cases.has(t)) bad.push(`"${t}": handled by features/${f.name} AND by a \`case "${t}":\` in App.tsx`);
    }
  }
  assert.deepEqual(
    bad, [],
    `Moving a frame into a feature is DELETING its case in App's switch. Left behind,\n` +
    `both run on every frame — App first, then the feature — and a fix to one is a\n` +
    `fix to half. Delete the App case (docs/notes/web-architecture.md, "Adding a feature").`,
  );
});

test("App's overlayViews has no entry for a sheet a feature owns", () => {
  // App's table lives in `core/route/overlayViews.tsx` (docs/notes/app-architecture.md).
  const src = readFileSync(join(SRC, "core", "route", "overlayViews.tsx"), "utf8");
  const bl = blank(src);
  const at = /\bconst overlayViews\b.*?=\s*(?=\{)/.exec(bl);
  assert.ok(at, "could not find `const overlayViews` in core/route/overlayViews.tsx — did it move?");
  const open = at.index + at[0].length;
  assert.equal(bl[open], "{", "overlayViews is not an object literal");
  let depth = 0, close = -1;
  for (let i = open; i < bl.length; i++) {
    if ("([{".includes(bl[i])) depth++;
    else if (")]}".includes(bl[i]) && --depth === 0) { close = i; break; }
  }
  const keys = new Set(topLevel(bl, open + 1, close)
    .map(([a, b]) => /^\s*(?:"([^"]*)"|([A-Za-z_$][\w$]*))\s*:/.exec(src.slice(a, b)))
    .filter(Boolean).map((m) => m[1] ?? m[2]));
  const bad = [];
  for (const f of manifests()) {
    if (!Array.isArray(f.sheets)) continue;
    for (const el of f.sheets) {
      const id = /\bid:\s*"([^"]+)"/.exec(el)?.[1];
      if (id && keys.has(id)) bad.push(`"${id}": owned by features/${f.name} AND listed in App's overlayViews`);
    }
  }
  assert.deepEqual(
    bad, [],
    `\`...featureSheets()\` comes first in overlayViews, so an App entry with the same\n` +
    `id silently WINS and the feature's sheet never renders. Delete App's entry.`,
  );
});

test("bindCore runs before App's authGate return, and no hook runs after it", () => {
  const { bl, start, end } = appBody();
  const body = bl.slice(start, end);
  const bind = body.indexOf("bindCore(");
  const gate = /\bif\s*\(\s*authGate\s*\)\s*return\b/.exec(body);
  assert.ok(gate, "could not find `if (authGate) return` in App() — did the gate move?");
  assert.ok(bind >= 0 && bind < gate.index,
    `bindCore( must be called in App() BEFORE \`if (authGate) return\`: a feature that\n` +
    `renders while the gate is up (AuthGate itself) calls core(), and an unbound core throws.`);
  const after = body.slice(gate.index);
  const hooks = [...after.matchAll(/(?<![\w$.])use[A-Z][\w$]*\(/g)].map((m) => {
    const line = bl.slice(0, start + gate.index + m.index).split("\n").length;
    return `App.tsx:${line}: ${m[0]}`;
  });
  assert.deepEqual(
    hooks, [],
    `A hook after App's early \`authGate\` return runs on some renders and not others —\n` +
    `React's rules of hooks, broken in the way that only shows when the gate flips.\n` +
    `Move it above the return (and above bindCore's comment block).`,
  );
});

test("every feature SheetDef is an object literal with a literal id and persisted", () => {
  const bad = [];
  for (const f of manifests()) {
    if (f.sheets === null) continue;
    if (f.sheets === "non-literal") { bad.push(`${f.name}/index.ts: \`sheets:\` is not an array literal`); continue; }
    f.sheets.forEach((el, i) => {
      const lit = el.startsWith("{") && /\bid:\s*"[^"]+"/.test(el) && /\bpersisted:\s*(true|false)\b/.test(el);
      if (!lit) bad.push(`${f.name}/index.ts: sheets[${i}] is \`${el.split("\n")[0].slice(0, 60)}…\``);
    });
  }
  assert.deepEqual(
    bad, [],
    `Write each SheetDef inline as \`{ id: "<overlay>", persisted: true|false, render, … }\`.\n` +
    `A sheet built by a helper, spread from a constant or mapped from a list is one this\n` +
    `test cannot read — so its id is never checked against routing.ts's Overlay union\n` +
    `and PERSISTED_OVERLAYS, and Back/reload can strand it.`,
  );
});

// ── One shape per feature folder ──────────────────────────────────────────────

/**
 * The names a file in `features/<x>/` may have. The point is that opening ANY
 * feature is opening the same shape: the manifest, the stores, the actions,
 * the pure logic and its test, the sheet, the README — nothing to learn twice.
 */
const FEATURE_FILE_NAMES = [
  /^index\.ts$/,          // manifest + public API only, no logic
  /^store\.ts$/,          // createStore stores only, and their read hooks
  /^actions\.ts$/,        // functions that write stores / send frames
  /^[a-z][A-Za-z0-9]*Actions\.ts$/, // a slice of actions.ts, re-exported by it (actions.ts stays the import point)
  /^logic\.ts$/,          // pure
  /^[a-z][A-Za-z0-9]*Logic\.ts$/, // a pure slice beside logic.ts (managerLogic.ts), own <name>Logic.test.mjs
  /^README\.md$/,
  /^[A-Z][A-Za-z0-9]*Sheet\.tsx$/, // the sheet component
  /^[A-Z][A-Za-z0-9]*\.tsx$/,      // any other component
  /^[A-Za-z0-9]+\.test\.mjs$/,     // logic.test.mjs, and any other pure test
];

/**
 * Modules moved INTO a feature folder by `tools/webmove.mjs` keep the name they had
 * (a rename changes a file's identity), so a name the list above refuses is accepted
 * when it is listed here under its feature. The prescribed names still bind every new file.
 * `{ "<feature>": ["connTestWords.ts", …] }`; each move package adds its entries.
 */
const FEATURE_MOVED_IN = {
  setupCheck: ["setupCheckWords.ts"],
  hosts: ["pairShare.ts"],
  activity: ["activityDismiss.ts", "activityDone.ts"],
  schedule: ["clockDirectory.tsx", "useClearOnNewSchedule.ts"],
  images: ["collage.ts", "fileRemarks.ts", "filesDir.ts"],
  tools: ["connTestWords.ts", "storageAudit.ts", "storagePlan.ts", "sysStat.ts"],
};

test("every file in a feature folder has a prescribed name", () => {
  const bad = [];
  for (const d of featureDirs()) {
    for (const e of readdirSync(join(FEATURES, d), { withFileTypes: true })) {
      if (e.isDirectory()) { bad.push(`${d}/${e.name}/: no subfolders — a feature is one flat folder`); continue; }
      if (!FEATURE_FILE_NAMES.some((re) => re.test(e.name)) && !(FEATURE_MOVED_IN[d] ?? []).includes(e.name)) bad.push(`${d}/${e.name}`);
    }
  }
  assert.deepEqual(
    bad, [],
    `A feature folder holds: index.ts (manifest + public API), store.ts (stores),\n` +
    `actions.ts (writes stores / sends frames; <name>Actions.ts slices re-exported by it), logic.ts (pure) + logic.test.mjs,\n` +
    `<Name>Sheet.tsx, other <Name>.tsx components, README.md. Rename the file to\n` +
    `the role it plays (docs/notes/web-architecture.md, "The feature layout").`,
  );
});

// ── In-repo extensions (packages/extensions/<id>/web) ────────────────────────
//
// The same contract as a feature folder, one import each in registry.ts (the EXTENSIONS block). What
// differs: the folder is named for the plugin, so a sheet id is `feature:<id>/<name>` (the Overlay
// union takes that template, `routing.ts`'s `featureSheetId`) and is NEVER persisted.

const EXT = join(ROOT, "packages", "extensions");
const extWebDirs = () => (existsSync(EXT)
  ? readdirSync(EXT, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(join(EXT, e.name, "web", "index.ts"))).map((e) => e.name).sort()
  : []);

test("every extension web half exports a manifest named for its folder, found by the registry's glob, colliding with no feature", () => {
  const reg = readFileSync(join(FEATURES, "registry.ts"), "utf8");
  const bad = [];
  for (const d of extWebDirs()) {
    const src = readFileSync(join(EXT, d, "web", "index.ts"), "utf8");
    if (!/export const manifest\b/.test(src)) bad.push(`${d}: web/index.ts does not \`export const manifest\``);
    const id = /export const manifest\b[\s\S]*?\bid:\s*"([^"]+)"/.exec(src)?.[1];
    if (id !== d) bad.push(`${d}: manifest id is ${id ? `"${id}"` : "not a literal"}, must be "${d}"`);
    // Globbed, not imported one by one: the glob must be there, once, and nothing may ALSO import
    // the extension by name (twice in the list, and an edit the private ones cannot have).
    const n = [...reg.matchAll(new RegExp(`from\\s+"[./]*extensions/${d}/web/index(?:\\.ts)?"`, "g"))].length;
    if (n !== 0) bad.push(`${d}: imported by name in registry.ts — extensions are globbed, never listed`);
    if (featureDirs().includes(d)) bad.push(`${d}: also a folder under features/ — one id, one owner`);
  }
  const globs = [...reg.matchAll(/import\.meta\.glob<[^>]*>\("\.\.\/\.\.\/\.\.\/extensions\/\*\/web\/index\.ts", \{ eager: true \}\)/g)].length;
  if (globs !== 1) bad.push(`registry.ts must glob every extension web half once, eagerly (found ${globs})`);
  if (!/\.\.\.EXTENSIONS,\s*\];/.test(reg)) bad.push("registry.ts must spread the globbed EXTENSIONS last in FEATURES");
  assert.deepEqual(bad, [], `An extension's web half is found by features/registry.ts's EXTENSIONS glob:\n  import.meta.glob<{ manifest: FeatureManifest }>("../../../extensions/*/web/index.ts", { eager: true })`);
});

/**
 * The ONE exception to "an extension's sheets are feature:<id>/<name>": an extension may adopt a core
 * Overlay id that already has doors, deep links (`#o=<id>`) and usage counters — listed here by literal,
 * and then `persisted` must equal membership in PERSISTED_OVERLAYS. (token-stats: `tokens`.)
 */
const ADOPTED_CORE_SHEETS = { "token-stats": ["tokens"] };

test("an extension's sheets are feature:<id>/<name> and never persisted, except the adopted core ids", () => {
  const routingSrc = readFileSync(join(SRC, "routing.ts"), "utf8");
  const persistedIds = [...(/export const PERSISTED_OVERLAYS[^[]*\[([^\]]*)\]/.exec(routingSrc)?.[1] ?? "").matchAll(/"([^"]+)"/g)].map((m) => m[1]);
  const bad = [];
  for (const d of extWebDirs()) {
    const files = readdirSync(join(EXT, d, "web"), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f));
    for (const f of files) {
      const text = readFileSync(join(EXT, d, "web", f), "utf8");
      const decls = [...text.matchAll(/\bpersisted:\s*(?:true|false)\b/g)].length;
      const defs = [...text.matchAll(/\bid:\s*(?:"([^"]+)"|featureSheetId\("([^"]+)",\s*"([^"]+)"\))\s*,\s*persisted:\s*(true|false)\b/g)];
      if (defs.length !== decls) bad.push(`${d}/web/${f}: write a SheetDef as \`{ id: featureSheetId("${d}", "<name>"), persisted: false, … }\`, literally`);
      for (const [, lit, feat, sheet, p] of defs) {
        const id = lit ?? `feature:${feat}/${sheet}`;
        if (lit && (ADOPTED_CORE_SHEETS[d] ?? []).includes(lit)) {
          if (String(persistedIds.includes(lit)) !== p) bad.push(`${d}/web/${f}: adopted core sheet "${lit}" says persisted: ${p}, PERSISTED_OVERLAYS says ${persistedIds.includes(lit)}`);
          continue;
        }
        if (!new RegExp(`^feature:${d}/[a-z][a-z0-9-]{0,39}$`).test(id)) bad.push(`${d}/web/${f}: sheet "${id}" is not feature:${d}/<name>`);
        if (p !== "false") bad.push(`${d}/web/${f}: sheet "${id}" says persisted: ${p} — a feature: sheet is never persisted`);
      }
    }
  }
  assert.deepEqual(bad, []);
});

test("the Overlay union takes feature:<id>/<sheet> and PERSISTED_OVERLAYS never does", () => {
  const routing = readFileSync(join(SRC, "routing.ts"), "utf8");
  assert.match(routing, /export type Overlay\s*=[^;]*\|\s*FeatureSheetId;/);
  assert.match(routing, /export type FeatureSheetId = `feature:\$\{string\}\/\$\{string\}`;/);
  const persistedSrc = /export const PERSISTED_OVERLAYS[^[]*\[([^\]]*)\]/.exec(routing)?.[1] ?? "";
  assert.ok(!/feature:/.test(persistedSrc));
});

// ── The token statistics screen's move (docs/notes/token-stats-architecture.md) ─────────────────

/** An extension web file is held to the same cap as a feature file. */
const MAX_EXT_FILE_LINES = 900;

const extWebFiles = () => extWebDirs().flatMap((d) =>
  readdirSync(join(EXT, d, "web"), { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f))
    .map((f) => ({ rel: `${d}/web/${f}`, name: f.split("/").pop(), text: readFileSync(join(EXT, d, "web", f), "utf8") })));

test(`no extension web file is over ${MAX_EXT_FILE_LINES} lines`, () => {
  const fat = extWebFiles().map((f) => ({ rel: f.rel, n: codeLineCount(f.text, f.rel) })).filter((f) => f.n > MAX_EXT_FILE_LINES);
  assert.deepEqual(fat.map((f) => `${f.rel}: ${f.n}`), [], `An extension file that big is the next App.tsx. Split it inside its web/ folder.`);
});

test("each sheet id is declared once across features and extensions", () => {
  // createSheetTable's Map lets the LAST declaration win silently, so a duplicate is a sheet that
  // quietly renders somebody else's screen.
  const seen = new Map();
  const add = (id, where) => seen.set(id, [...(seen.get(id) ?? []), where]);
  const re = /\bid:\s*(?:"([^"]+)"|featureSheetId\("([^"]+)",\s*"([^"]+)"\))\s*,\s*persisted:\s*(?:true|false)\b/g;
  for (const f of featureFiles()) for (const m of f.text.matchAll(re)) add(m[1] ?? `feature:${m[2]}/${m[3]}`, `features/${f.rel}`);
  for (const f of extWebFiles()) for (const m of f.text.matchAll(re)) add(m[1] ?? `feature:${m[2]}/${m[3]}`, `extensions/${f.rel}`);
  assert.ok(seen.size > 10, "found almost no SheetDefs — did the literal shape change?");
  const dup = [...seen].filter(([, w]) => w.length > 1).map(([id, w]) => `${id}: ${w.join(", ")}`);
  assert.deepEqual(dup, []);
});

// ── The backlog sheet's split (docs/notes/backlog-architecture.md) ───────────
//
// `Backlog.tsx` and `backlogFilter.ts` are flat modules (the backlog FEATURE
// wraps them), so they are not under the feature caps above. Each is cut into
// a folder of its own beside it; the facade keeps its path, so no importer
// changes. The facades are RATCHETS (lower the number in the commit that moves
// code out), and every file in the two folders is LISTED here exactly once with
// its own cap — a new file is a line in this table, not a file nobody counts.

/** The most lines each facade may have. Lower it when you move code out. */
const BACKLOG_FACADES = {
  "Backlog.tsx": 72,
  "backlogFilter.ts": 60, // +proposals.ts (2026-11-10: the launcher's proposals strip, a subject of its own)
};

/** Every file in the split folders, by path under `packages/web/src`, and its
 *  cap. None may exceed 900 (`MAX_FEATURE_FILE_LINES`); aim ≤ 500. */
const BACKLOG_SPLIT_FILES = {
  "backlog/BacklogBody.tsx": 60,
  "backlog/BacklogSortBar.tsx": 45, // newest first / run order / most value / cheapest (`rowSort.ts`)
  "backlog/BacklogFilterBar.tsx": 160, // +one kit FilterChip row per axis, and the archived chip
  "backlog/BacklogList.tsx": 75,
  "backlog/BacklogRow.tsx": 205,
  "backlog/BulkBars.tsx": 230, // +the Bar helper (note, then one link on the chips' edge)
  "backlog/PickBars.tsx": 150, // the re-time/name row, above the list in both orders, + one pick per clock, + the slot check
  "backlog/Notices.tsx": 115, // +the auto-off sentence behind its Explain
  "backlog/RepoBar.tsx": 120,
  "backlog/RowActions.tsx": 185,
  "backlog/RowChips.tsx": 300, // +a set cap is a tap to edit (R-automation-044)
  "backlog/RowEditor.tsx": 115, // +when & where: the row's Send sheet from the edit form, or the save-first sentence
  "backlog/WeekBurnLink.tsx": 45, // the week-end burn from the repo bar: its sentence, its rows as a cut, its sheet
  "backlog/WorthChips.tsx": 50, // the value and cost filter chips
  "backlog/RowBudgetEdit.tsx": 40,
  "backlog/RowFlagChoice.tsx": 25,
  "backlog/RowNotes.tsx": 310, // +the flag-when-done tick under the close choice, +the budget… chip and its editor
  "backlog/backlogLabels.ts": 125,
  "backlog/backlogTypes.ts": 435,
  "backlog/useBacklogCuts.ts": 470,
  "backlog/useBacklogDraft.ts": 30,
  "backlog/useBacklogDrag.ts": 68,
  "backlog/useBacklogEdit.ts": 90,
  "backlog/scopedRepo.ts": 25, // which repo the sheet shows; the items-derived pick is pinned into the cut
  "backlog/useBacklogFilters.ts": 125,
  "backlog/useBacklogSort.ts": 25,
  "backlog/useBacklogUi.ts": 70,
  "backlog/useClearOnNewRow.ts": 40,
  "backlogFilter/rowBuckets.ts": 100,
  "backlogFilter/calledOff.ts": 50,
  "backlogFilter/clockGroups.ts": 200,
  "backlogFilter/cutCounts.ts": 330, // +drawnChips (a chip that cuts nothing is not drawn) and the pools it reads
  "backlogFilter/dropClock.ts": 150,
  "backlogFilter/proposals.ts": 60, // the launcher's proposals strip: one cut for its number and doors
  "backlogFilter/nextFire.ts": 70, // the one `▶ next` predicate, shared with the Automation foot
  "backlogFilter/rowFilter.ts": 130,
  "backlogFilter/rowSort.ts": 60,
  "backlogFilter/rowSearch.ts": 20,
  "backlogFilter/sortDefault.ts": 15,
  "backlogFilter/titleWords.ts": 175,
  "backlogFilter/worthBuckets.ts": 45, // value + cost buckets
  "backlogFilter/retimeMany.ts": 140, // +clockPicks: one clock's movable rows as one tap; +editFormDirty and the edit form's when words
  "backlogFilter/rowWords.ts": 120, // +holderOffer (the serial row's way to the session it waits behind)
  "backlogFilter/runAgain.ts": 355,
  "backlogFilter/scheduleWords.ts": 60,
  "backlogFilter/badgeCut.ts": 45,
};
const BACKLOG_SPLIT_DIRS = ["backlog", "backlogFilter"];

test("the backlog facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(BACKLOG_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower BACKLOG_FACADES["${rel}"] in tools/webshape.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New backlog code belongs in backlog/ or backlogFilter/ — docs/notes/backlog-architecture.md.`);
});

test("every file in backlog/ and backlogFilter/ is listed once, under its cap", () => {
  const onDisk = BACKLOG_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(BACKLOG_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in BACKLOG_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(BACKLOG_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > MAX_FEATURE_FILE_LINES) bad.push(`${rel}: cap ${max} is over ${MAX_FEATURE_FILE_LINES}`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── The send sheet's split (docs/notes/send-architecture.md) ─────────────────
//
// `SendSheet.tsx` and `sendIntent.ts` are flat modules; each keeps its path as
// the facade and is cut into a folder beside it (`send/`, `sendIntent/`).
// Same two tables as the backlog's: the facades are RATCHETS (lower the number
// in the commit that moves code out); every file in the folders is LISTED once
// with its own cap, none over 500.
const SEND_FACADES = {
  "SendSheet.tsx": 70,
  "sendIntent.ts": 40,
};
const SEND_SPLIT_FILES = {
  "send/ComposeSection.tsx": 80,
  "send/FlagWhenDoneRow.tsx": 30,
  "send/LaunchRow.tsx": 60,
  "send/LeadPick.tsx": 60,
  "send/MoreRule.tsx": 110,
  "send/RetimeHint.tsx": 40,
  "send/RuleEditor.tsx": 140,
  "send/SendActions.tsx": 35,
  "send/ToSection.tsx": 247, // +the flag-when-done row (FlagWhenDoneRow) in the repo and sweep arms; +the cap a backend change clears and its sentence (budgetAcrossBackend, C2-2), props one per line; +where a send really starts (sendBackend, review r3-1); +the model row's functional update and the effect that says the clear (review r3-1); +the When/defaults move re-checking the cap by the same rule (withStartAndCap, design round 4); +a cap a start cannot carry is KEPT aside and restored on the way back, with the note-and-apply effect that lands it (capOnStart, review r4-2 M1)
  "send/WhenSection.tsx": 180,
  "send/WindowRule.tsx": 150,
  "send/sendSheetTypes.ts": 79,
  "send/sendTargets.ts": 90,
  "send/useRuleFields.ts": 120, // the at-rule's fields, shared with BuildScheduleForm
  "send/useSendSheet.ts": 300, // was 350: the at-rule fields moved to useRuleFields.ts
  "sendIntent/sendChain.ts": 175,
  "sendIntent/sendDurable.ts": 65,
  "sendIntent/sendClock.ts": 150,
  "sendIntent/sendFlag.ts": 30,
  "sendIntent/sendLabels.ts": 308, // +the flag-when-done clause on the To row; +3 `// closed:` notes (local/total-wire-words)
  "sendIntent/sendLaunch.ts": 50,
  "sendIntent/sendSeedMode.ts": 30,
  "sendIntent/sendLead.ts": 80,
  "sendIntent/sendRetime.ts": 170,
  "sendIntent/sendRule.ts": 115,
  "sendIntent/sendTypes.ts": 282, // +2: SendSeed.askKey (2026-11-22)
};
const SEND_SPLIT_DIRS = ["send", "sendIntent"];

test("the send facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(SEND_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower SEND_FACADES["${rel}"] in tools/webshape.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New send code belongs in send/ or sendIntent/ — docs/notes/send-architecture.md.`);
});

test("every file in send/ and sendIntent/ is listed once, under its cap", () => {
  const onDisk = SEND_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(SEND_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in SEND_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(SEND_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `TranscriptView.tsx` is the facade of the reader; its state hook and region
// components live in `transcript/` (docs/notes/transcript-architecture.md).
// `tv` prefix because basenames are unique across packages (host: `transcript.ts`).
const TV_FACADES = { "TranscriptView.tsx": 100 };
const TV_SPLIT_FILES = {
  "transcript/TvBlocks.tsx": 100,
  "transcript/TvFindBar.tsx": 60,
  "transcript/TvOutline.tsx": 70,
  "transcript/TvTop.tsx": 75,
  "transcript/TvStrips.tsx": 100,
  "transcript/TvTail.tsx": 110,
  "transcript/TvTurn.tsx": 171,
  "transcript/tvLive.ts": 90,
  "transcript/tvParts.tsx": 85,
  "transcript/readThrough.ts": 30,
  "transcript/spentVerb.ts": 30,
  "transcript/tvRows.ts": 80,
  "transcript/tvTypes.ts": 170,
  "transcript/turnWhen.ts": 20,
  "transcript/useTranscriptView.ts": 500,
};

test("the transcript facade does not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(TV_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New reader code belongs in transcript/ — docs/notes/transcript-architecture.md.`);
});

test("every file in transcript/ is listed once, under its cap", () => {
  const onDisk = readdirSync(join(SRC, "transcript"), { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `transcript/${f.split("\\").join("/")}`).sort();
  assert.deepEqual(onDisk, Object.keys(TV_SPLIT_FILES).sort(), `List each new file in TV_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(TV_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── The activity sheet's split (docs/notes/activity-architecture.md) ─────────
//
// `activityRows.ts` and `ActivitySheet.tsx` keep their paths as the facades and
// are cut into `activity/`. Same two tables as the backlog's: the facades are
// RATCHETS (lower the number in the commit that moves code out); every file in
// the folder is LISTED once with its own cap, none over 500.
const ACTIVITY_FACADES = {
  "activityRows.ts": 160,
  "ActivitySheet.tsx": 110,
};
const ACTIVITY_SPLIT_FILES = {
  "activity/ActivityBulkBar.tsx": 55,
  "activity/ActivityGroupCard.tsx": 96, // +6: the two counts are taps (a count is a filter) and say where the copies sit
  "activity/ActivityHead.tsx": 65,
  "activity/ActivityList.tsx": 35,
  "activity/ActivityNotices.tsx": 51, // +5: "back to the earlier list" under a shortlist opened from a shortlist
  // 330 → 334 (2026-10-29, R-connection-024 stalled rows): the `NetStalled` import, its one
  // element and its comment line; the note, retry now and the switch live in `NetStalled.tsx`.
  "activity/ActivityRowCard.tsx": 335, // +1: the date import (dateFmt.ts), the two stamps now follow the person's format
  "activity/activityBucket.ts": 35,
  "activity/activityGroupWords.ts": 35,
  "activity/activityBulk.ts": 125,
  "activity/activityChips.ts": 60,
  "activity/activityFilters.ts": 85,
  "activity/activityIntentRow.ts": 295,
  "activity/activityIntentWords.ts": 230,
  "activity/activityLabels.ts": 95,
  "activity/activityPieces.ts": 145,
  "activity/activityPullRow.ts": 90,
  "activity/activityQueueRow.ts": 328, // +2: a relayed row says why it cannot be rewritten or discarded (`isRelayedLive`); +5: a stuck one is offered "remove from the list" and never told to rewrite (`isRelayedStuck`)
  "activity/activitySelect.ts": 150,
  "activity/activitySheetTypes.ts": 140,
  "activity/activityTriage.ts": 210,
  "activity/activityTypes.ts": 360,
  "activity/useActivityModel.ts": 150, // +5: `focusOn` and the `ActivityFocus` it stacks
};
const ACTIVITY_SPLIT_DIRS = ["activity"];

test("the activity facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(ACTIVITY_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower ACTIVITY_FACADES["${rel}"] in tools/webshape.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New activity code belongs in activity/ — docs/notes/activity-architecture.md.`);
});

test("every file in activity/ is listed once, under its cap", () => {
  const onDisk = ACTIVITY_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(ACTIVITY_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in ACTIVITY_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(ACTIVITY_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `assessRows.ts` (the assessment's pure rules) and `AssessSheet.tsx` are the
// facades of the assessment; their slices and the sheet's hook + regions live in
// `assess/` (docs/notes/assess-architecture.md). `arows`/`asx` prefixes because
// basenames are unique across packages (host and shared have `assess.ts`).
// Lower these in every commit that moves code out.
const ASSESS_FACADES = { "assessRows.ts": 110, "AssessSheet.tsx": 180 };
const ASSESS_SPLIT_FILES = {
  "assess/arowsAccept.ts": 260,
  "assess/arowsAfter.ts": 320,
  "assess/arowsApply.ts": 350,
  "assess/arowsBulk.ts": 210,
  "assess/arowsDisplay.ts": 130,
  "assess/arowsGroups.ts": 295,
  "assess/arowsRun.ts": 190,
  "assess/AsxActions.tsx": 71,
  "assess/AsxAsks.tsx": 95,
  "assess/AsxFooter.tsx": 80,
  "assess/AsxHead.tsx": 45,
  "assess/AsxMergeCard.tsx": 110,
  "assess/AsxNews.tsx": 120,
  "assess/AsxParts.tsx": 115,
  "assess/AsxRowCard.tsx": 155,
  "assess/AsxSlotCards.tsx": 135,
  "assess/AsxStrips.tsx": 110,
  "assess/AsxTail.tsx": 50,
  "assess/AsxTop.tsx": 120,
  "assess/assessPicks.ts": 120,
  "assess/asxConst.ts": 55,
  "assess/asxTypes.ts": 130,
  "assess/useAssessSheet.ts": 400, // + the slot check's splits (ticks, confirm) and conflict/split cards
};

test("the assessment facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(ASSESS_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New assessment code belongs in assess/ — docs/notes/assess-architecture.md.`);
});

test("every file in assess/ is listed once, under its cap", () => {
  const onDisk = readdirSync(join(SRC, "assess"), { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `assess/${f.split("\\").join("/")}`).sort();
  assert.deepEqual(onDisk, Object.keys(ASSESS_SPLIT_FILES).sort(), `List each new file in ASSESS_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(ASSESS_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── App's split (docs/notes/app-architecture.md) ─────────────────────────────

/** Every file App's split created, with its cap — the next App is a file in
 *  this list that grew. None over 500. */
const APP_SPLIT_FILES = {
  "core/conn/useHostFrames.ts": 260,
  "core/route/overlayViews.tsx": 230,
  "core/route/useOutsideOpens.ts": 130,
  "core/session/runToolbar.ts": 120,
  "core/launcher/useLauncherView.ts": 110,
  "core/sessions/useTabStripBridge.ts": 110,
  "core/sessions/useHostState.ts": 80,
  "core/settings/useSettingsAdoption.ts": 70,
  "core/queue/useQueueSignals.ts": 70,
  "core/launcher/useRepoRefresh.ts": 72, // +re-list when a sheet closes onto the launcher
  "core/settings/useInstallOffer.ts": 50,
};

test("every file App's split created exists and is under its cap", () => {
  const bad = [];
  for (const [rel, max] of Object.entries(APP_SPLIT_FILES)) {
    const at = join(SRC, rel);
    if (!existsSync(at)) { bad.push(`${rel}: missing (moved back into App? drop it here and in apppins' MOVED)`); continue; }
    const n = lines(readFileSync(at, "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── pull.ts and link.ts, split (docs/notes/pulllink-architecture.md) ─────────
//
// Both keep their paths as barrels over `pull/` and `link/`. RATCHETS for the
// barrels (lower the number when code moves out); every file in the folders is
// LISTED once with its own cap, none over 500.
const PULLLINK_FACADES = {
  "pull.ts": 50,
  "link.ts": 70,
};
const PULLLINK_SPLIT_FILES = {
  "link/hostRestart.ts": 130, // "the desktop is restarting": the three edges and the strip's words
  "link/linkBus.ts": 50,
  "link/linkDoc.ts": 135,
  "link/linkLog.ts": 190,
  "link/linkMeters.ts": 175,
  "link/linkOps.ts": 85,
  "link/linkPulse.ts": 165,
  "link/linkSeries.ts": 270, // the minute rows: binning, drops, route moves (pure)
  "link/linkSeriesStore.ts": 110, // the same rows on disk
  "link/linkStalls.ts": 180, // the stall record: context, fetch/XHR register, the socket sender
  "link/linkStatus.ts": 80,
  "link/linkStore.ts": 120,
  "link/linkSync.ts": 90,
  "link/linkTraffic.ts": 125,
  "link/linkTypes.ts": 200,
  "link/linkVerdict.ts": 105,
  "link/pulseTrouble.ts": 70, // when the connection strip shows itself in trouble mode
  "link/stallRecorder.ts": 150, // the stall record's pure half
  "pull/pullBgFetch.ts": 240,
  "pull/pullConsts.ts": 100,
  "pull/pullEngine.ts": 170,
  "pull/pullManager.ts": 130,
  "pull/pullMime.ts": 60,
  "pull/pullNative.ts": 255, // +the keep-only-the-Downloads-copy switch, +measured rate
  "pull/pullQueue.ts": 320,
  "pull/pullRange.ts": 220,
  "pull/pullRate.ts": 40,
  "pull/pullSave.ts": 240, // +a dropped app copy: no save, and gone from Downloads is gone
  "pull/pullTypes.ts": 185, // +droppedAt
};
const PULLLINK_SPLIT_DIRS = ["pull", "link"];

test("the pull and link barrels do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(PULLLINK_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower PULLLINK_FACADES["${rel}"] in tools/webshape.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New code belongs in pull/ or link/ — docs/notes/pulllink-architecture.md.`);
});

test("every file in pull/ and link/ is listed once, under its cap", () => {
  const onDisk = PULLLINK_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(PULLLINK_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in PULLLINK_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(PULLLINK_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `contextPlot.ts` and `kit/chart/statsPlot.ts` are the facades of the two chart geometries; their
// slices live in `contextPlot/` and `kit/chart/stats/` (docs/notes/charts-architecture.md), the
// primitives both share in `kit/chart/chart*.ts`. Lower in every commit that moves code out.
const CHART_FACADES = { "contextPlot.ts": 62, "kit/chart/statsPlot.ts": 46 };
const CHART_SPLIT_FILES = {
  "contextPlot/cplotAgentTop.ts": 70,
  "contextPlot/cplotAgents.ts": 180,
  "contextPlot/cplotCompactSet.ts": 45,
  "contextPlot/cplotHold.ts": 60,
  "contextPlot/cplotAxis.ts": 275,
  "contextPlot/cplotModels.ts": 130,
  "contextPlot/cplotPaths.ts": 195,
  "contextPlot/cplotSkills.ts": 135,
  "contextPlot/cplotSpark.ts": 185,
  "contextPlot/cplotSpend.ts": 305,
  "contextPlot/cplotWords.ts": 150,
  "kit/chart/chartFmt.ts": 50,
  "kit/chart/chartPath.ts": 40,
  "kit/chart/chartScale.ts": 95,
  "kit/chart/chartWords.ts": 15,
  "kit/chart/stats/splotBars.ts": 150,
  "kit/chart/stats/splotDay.ts": 180,
  "kit/chart/stats/splotTicks.ts": 35,
  "kit/chart/stats/splotMix.ts": 375,
  "kit/chart/stats/splotUsage.ts": 305,
  "kit/chart/stats/splotWeeks.ts": 215,
};

test("the chart facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(CHART_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New chart code belongs in contextPlot/, kit/chart/stats/ or kit/chart/ — docs/notes/charts-architecture.md.`);
});

test("every chart slice is listed once, under its cap", () => {
  const onDisk = [
    ...readdirSync(join(SRC, "contextPlot")).map((f) => `contextPlot/${f}`),
    ...readdirSync(join(SRC, "kit", "chart", "stats")).map((f) => `kit/chart/stats/${f}`),
    ...readdirSync(join(SRC, "kit", "chart")).filter((f) => /^chart.*\.ts$/.test(f)).map((f) => `kit/chart/${f}`),
  ].filter((f) => /\.(ts|tsx)$/.test(f)).sort();
  assert.deepEqual(onDisk, Object.keys(CHART_SPLIT_FILES).sort(), `List each new file in CHART_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(CHART_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `ImageAnnotator.tsx` is the composer of the annotator: one state hook, four handler factories, the
// regions and the pure geometry / drawing live in `annotator/` (docs/notes/charts-architecture.md).
const ANNOTATOR_FACADES = { "ImageAnnotator.tsx": 40 };
const ANNOTATOR_SPLIT_FILES = {
  "annotator/AnnBars.tsx": 100,
  "annotator/AnnConfig.tsx": 75,
  "annotator/AnnHeadKeys.tsx": 45,
  "annotator/AnnPrompt.tsx": 40,
  "annotator/AnnSendBar.tsx": 56,
  "annotator/AnnStage.tsx": 48,
  "annotator/AnnTextOnly.tsx": 45,
  "annotator/AnnToolbar.tsx": 105,
  "annotator/annAutoRead.ts": 140, // the phone's text-in-marks read (R-images-015)
  "annotator/annDraw.ts": 270,
  "annotator/annEdit.ts": 150,
  "annotator/annGeom.ts": 95,
  "annotator/annClip.ts": 115,
  "annotator/annKnobs.ts": 288,
  "annotator/annLayout.ts": 123,
  "annotator/annMove.ts": 91,
  "annotator/annReadPlan.ts": 87,
  "annotator/annOcr.ts": 70,
  "annotator/annPointer.ts": 280,
  "annotator/annRead.ts": 115,
  "annotator/annSend.ts": 155,
  "annotator/annSendGrid.ts": 20,
  "annotator/annStray.ts": 70, // fingers off the picture still pan (R-images-018)
  "annotator/annTypes.ts": 170,
  "annotator/useAnnotator.ts": 305, // +"text only" (annOcr.ts) state, +the phone's mark reader (annAutoRead.ts)
  "annotator/useAutoPlace.ts": 35,
};

test("the annotator facade does not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(ANNOTATOR_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New annotator code belongs in annotator/ — docs/notes/charts-architecture.md.`);
});

test("every file in annotator/ is listed once, under its cap", () => {
  const onDisk = readdirSync(join(SRC, "annotator"), { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `annotator/${f.split("\\").join("/")}`).sort();
  assert.deepEqual(onDisk, Object.keys(ANNOTATOR_SPLIT_FILES).sort(), `List each new file in ANNOTATOR_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(ANNOTATOR_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── The HTTP client, the gallery and the repo-health words (docs/notes/webclient-architecture.md) ──
//
// `api.ts`, `Gallery.tsx` and `repoHealthWords.ts` stay at their paths as
// facades over `webapi/`, `gallery/` and `repoHealthWords/`. Facades are
// RATCHETS; every file in the three folders is LISTED once with its own cap.

/** The most lines each facade may have. Lower it when you move code out. */
const WEBCLIENT_FACADES = {
  "api.ts": 37,
  "Gallery.tsx": 20,
  "repoHealthWords.ts": 61, // +the aim slice
};

/** Every file in the split folders, by path under `packages/web/src`, and its cap. */
const WEBCLIENT_SPLIT_FILES = {
  "webapi/webapiAskRules.ts": 30,
  "webapi/webapiBg.ts": 30,
  "webapi/webapiBody.ts": 50, // a body read with a stall fuse + progress, and JSON under it
  "webapi/webapiClipboard.ts": 43, // +fallback keeps focus and selection
  "webapi/webapiFetch.ts": 105,
  "webapi/webapiFiles.ts": 153, // +fileBlob, the gallery combine's bytes; +abortXhr, the stall record
  "webapi/webapiGit.ts": 94, // +pull, +log/show/fetch, +blob progress, +explain, +the PR card (lease, merge, auto-merge, close, log), +the explain job's state, +check, +push up to
  "webapi/webapiHost.ts": 180, // +screenshot into the desktop clipboard, +dictate setup start/state (local whisper on a tap), +on-device whole-picture OCR, +plugin README (About fold), +handleAt (done on another desktop's alerts)
  "webapi/webapiNet.ts": 155,
  "webapi/webapiPlugins.ts": 43, // the plugin README, asset, tile and per-repo tile switch routes (moved out of webapiHost.ts); +the tile's choose (2.14)
  "webapi/webapiRepoOps.ts": 151, // +the set-up page's seen mark; earlier: +the Setup check (read, all repos, waive) and the efficiency-rules write (plan P1); earlier: // +skills switch (read, write, recommend); +opt-ins (read, choice, and the row cleaner); +compliance accept (exposure watch); +exposure re-run; +repo-health re-cut; +agent readings; +agent points and markers; +own readings read back (R-metrics-065); +setup block to the outbox (R-metrics-073); +lookup probe view, results, start (R-metrics-074)
  "webapi/webapiRepos.ts": 70, // +plainFolders/initPlainFolder, rescan names a folder with no git; +setRepoDisplayName, the name a repo is shown under
  "webapi/webapiRoot.ts": 20,
  "webapi/webapiSessions.ts": 119, // +screenTail, the offline terminal of a session this phone never attached
  "webapi/webapiStats.ts": 85,
  "webapi/webapiTree.ts": 116, // +bookmark set/remove and the archived reader's two reads; +another backend's conversations list/delete
  "webapi/webapiTypes.ts": 145,
  "gallery/DocIcon.tsx": 30,
  "gallery/GalleryBar.tsx": 105, // where/what moved to GalleryFilters
  "gallery/GalleryFilters.tsx": 65,
  "gallery/GalleryPickBar.tsx": 31, // +the door to the file tree
  "gallery/GalleryGrid.tsx": 105, // +the empty grid under a time cut, with its way out; +the combine pick on a tile
  "gallery/GallerySessionPick.tsx": 65,
  "gallery/GalleryTiles.tsx": 60,
  "gallery/GalleryViewer.tsx": 151,
  "gallery/galleryCuts.ts": 20,
  "gallery/galleryPick.ts": 20,
  "gallery/galleryTypes.ts": 144, // +onBrowse, initialSince
  "gallery/galleryUrls.ts": 25,
  "gallery/useGallery.tsx": 205,
  "gallery/useGalleryListing.ts": 190,
  "gallery/useGalleryOpen.ts": 50,
  "gallery/useGalleryPick.ts": 35,
  "gallery/useGalleryViewer.ts": 110,
  "repoHealthWords/repoHealthWordsAim.ts": 55, // which way is better, per metric (owner, 2026-11-14)
  "repoHealthWords/repoHealthWordsCentral.ts": 70, // a repo's disable/override of a central reading, on its tile
  "repoHealthWords/repoHealthWordsEngine.ts": 115,
  "repoHealthWords/repoHealthWordsFmt.ts": 85, // +middleEllipsis, the longest card's path
  "repoHealthWords/repoHealthWordsOwn.ts": 90,
  "repoHealthWords/repoHealthWordsPlot.ts": 155,
  "repoHealthWords/repoHealthWordsRank.ts": 130, // +KPI_MEANING for the two import-graph tiles
  "repoHealthWords/repoHealthWordsRegion.ts": 195, // +notesSummaryWords, plotAxisModeWords (weeks | commits)
  "repoHealthWords/repoHealthWordsRun.ts": 130, // +outcomeRepeatsReadError, a failed read said once; +the re-cut button's words
  "repoHealthWords/repoHealthWordsScope.ts": 60,
  "repoHealthWords/repoHealthWordsStale.ts": 130, // +seriesStatusWords, the one line over the series charts
};
const WEBCLIENT_SPLIT_DIRS = ["webapi", "gallery", "repoHealthWords"];

test("the web-client facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(WEBCLIENT_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New code belongs in the slice folders — docs/notes/webclient-architecture.md.`);
});

test("every file in webapi/, gallery/ and repoHealthWords/ is listed once, under its cap", () => {
  const onDisk = WEBCLIENT_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  assert.deepEqual(onDisk, Object.keys(WEBCLIENT_SPLIT_FILES).sort(), `List each new file in WEBCLIENT_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(WEBCLIENT_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

/** `.key` buttons still hand-written outside kit/ (kit/Button.tsx is the one). None are left: the
 *  no-space templates, whole-string ternaries and attribute-order sites all moved to <Button> (the
 *  trailing "key " space and the attribute order are DOM-only changes). `ConfirmButton` is its own
 *  component and takes the caller's whole class string, so it is not counted. Lower it, never raise it. */
const MAX_RAW_KEY_BUTTONS = 0;

/** The STRING text of a className initializer (identifiers are never read, so a variable that
 *  happens to be called `key` is not the class). */
function classStrings(node, out = []) {
  if (!node) return out;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) out.push(node.text);
  else if (ts.isTemplateExpression(node)) {
    out.push(node.head.text);
    for (const s of node.templateSpans) { out.push(s.literal.text); classStrings(s.expression, out); }
  } else if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node)) classStrings(node.expression, out);
  else if (ts.isConditionalExpression(node)) { classStrings(node.whenTrue, out); classStrings(node.whenFalse, out); }
  else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.PlusToken) { classStrings(node.left, out); classStrings(node.right, out); }
  return out;
}

function jsxTags(rel, text, tagOf) {
  const sf = ts.createSourceFile(rel, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const found = [];
  const visit = (n) => {
    if ((ts.isJsxOpeningElement(n) || ts.isJsxSelfClosingElement(n)) && tagOf(n.tagName.getText(sf))) {
      const a = n.attributes.properties.find((p) => ts.isJsxAttribute(p) && p.name.getText(sf) === "className");
      found.push({ at: `${rel}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`, strings: a ? classStrings(a.initializer) : [],
        static: !!a && (a.initializer && (ts.isStringLiteral(a.initializer) || (ts.isJsxExpression(a.initializer) && a.initializer.expression && (ts.isStringLiteral(a.initializer.expression) || ts.isNoSubstitutionTemplateLiteral(a.initializer.expression))))) });
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return found;
}

function webTsx() {
  return readdirSync(SRC, { recursive: true }).map((f) => f.split("\\").join("/")).filter((f) => f.endsWith(".tsx"));
}

test(`at most ${MAX_RAW_KEY_BUTTONS} hand-written <button className="key …"> outside kit/ (use kit <Button>)`, () => {
  const raw = [];
  for (const rel of webTsx()) {
    if (rel.startsWith("kit/")) continue;
    for (const b of jsxTags(rel, readFileSync(join(SRC, rel), "utf8"), (t) => t === "button")) {
      if (b.strings.some((s) => /(^|\s)key(\s|$)/.test(s))) raw.push(b.at);
    }
  }
  assert.ok(raw.length <= MAX_RAW_KEY_BUTTONS,
    `${raw.length} raw .key buttons, over the ${MAX_RAW_KEY_BUTTONS} ratchet. Use <Button> from kit/ (variant="primary"|"danger").\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_KEY_BUTTONS) console.log(`# ${raw.length} raw .key buttons — lower MAX_RAW_KEY_BUTTONS in tools/webshape.test.mjs to lock that in`);
});

/** Same ratchet over the in-repo extensions' web code (every packages/extensions/<name>/web, found by
 *  reading the directory — a checkout may hold more or fewer extensions than the public mirror, so the
 *  count can only ever be lower there). What is left: a button that is a `.seg` chip as often as a `.key`
 *  (a kit Button always adds "key"). Lower it, never raise it. */
const MAX_RAW_KEY_BUTTONS_EXT = 1;

function extWebTsx() {
  const dir = join(ROOT, "packages", "extensions");
  const out = [];
  for (const ext of readdirSync(dir)) {
    const web = join(dir, ext, "web");
    if (!existsSync(web)) continue;
    for (const f of readdirSync(web, { recursive: true })) {
      const rel = f.split("\\").join("/");
      if (rel.endsWith(".tsx") && !rel.includes("node_modules")) out.push(join(web, rel));
    }
  }
  return out;
}

test(`at most ${MAX_RAW_KEY_BUTTONS_EXT} hand-written <button className="key …"> in extensions (use kit <Button>)`, () => {
  const raw = [];
  for (const file of extWebTsx()) {
    for (const b of jsxTags(file.slice(ROOT.length), readFileSync(file, "utf8"), (t) => t === "button")) {
      if (b.strings.some((s) => /(^|\s)key(\s|$)/.test(s))) raw.push(b.at);
    }
  }
  assert.ok(raw.length <= MAX_RAW_KEY_BUTTONS_EXT,
    `${raw.length} raw .key buttons in extensions, over the ${MAX_RAW_KEY_BUTTONS_EXT} ratchet. Use <Button> from @waterplane/kit.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_KEY_BUTTONS_EXT) console.log(`# ${raw.length} raw .key buttons in extensions — lower MAX_RAW_KEY_BUTTONS_EXT in tools/webshape.test.mjs to lock that in`);
});

/** Same ratchet over the VS Code webview (packages/vscode/webview): its `.key` buttons use the Button
 *  the kit shim lends (shims/kit.ts). Lower it, never raise it. */
const MAX_RAW_KEY_BUTTONS_VSCODE = 0;

test(`at most ${MAX_RAW_KEY_BUTTONS_VSCODE} hand-written <button className="key …"> in the VS Code webview (use the shim's Button)`, () => {
  const dir = join(ROOT, "packages", "vscode", "webview");
  const raw = [];
  for (const f of readdirSync(dir, { recursive: true })) {
    const rel = f.split("\\").join("/");
    if (!rel.endsWith(".tsx") || rel.includes("node_modules")) continue;
    for (const b of jsxTags(`packages/vscode/webview/${rel}`, readFileSync(join(dir, rel), "utf8"), (t) => t === "button")) {
      if (b.strings.some((s) => /(^|\s)key(\s|$)/.test(s))) raw.push(b.at);
    }
  }
  assert.ok(raw.length <= MAX_RAW_KEY_BUTTONS_VSCODE,
    `${raw.length} raw .key buttons in the VS Code webview, over the ${MAX_RAW_KEY_BUTTONS_VSCODE} ratchet. Use <Button> from @waterplane/kit.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_KEY_BUTTONS_VSCODE) console.log(`# ${raw.length} raw .key buttons in the VS Code webview — lower MAX_RAW_KEY_BUTTONS_VSCODE in tools/webshape.test.mjs to lock that in`);
});

/**
 * The VS Code All sessions view draws the phone's token screen (`TokenStatsBody`), never a copy of
 * it: it once re-derived the body's spans and cuts itself and fell behind the phone
 * (docs/notes/token-stats-architecture.md, "The VS Code panel draws this screen"). So it may import
 * the body and the panel-only lead (`Headline`, `WeekCard`), and none of the cards or derivation
 * modules the body composes.
 */
test("the VS Code All sessions view renders TokenStatsBody, and none of the cards it composes", () => {
  const src = readFileSync(join(ROOT, "packages", "vscode", "webview", "OverviewView.tsx"), "utf8");
  const from = [...src.matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
  assert.ok(from.some((f) => /token-stats\/web\/TokenStatsBody(\.tsx)?$/.test(f)), "OverviewView.tsx must render TokenStatsBody");
  const composed = ["TotalsCard", "OverTimeCard", "TokenInsights", "statsInsights", "span", "usageCut", "weekBands", "LimitWindows", "PeriodCard"];
  const hits = from.filter((f) => composed.some((c) => new RegExp(`token-stats/web/${c}(\\.tsx?)?$`).test(f)));
  assert.deepEqual(hits, [], "OverviewView.tsx re-composes the body's cards — pass a prop to TokenStatsBody instead");
});

/** `row-title` / `row-sub` elements still hand-written outside kit/ (kit/Row.tsx is the one:
 *  `RowTitle`, `RowSub`, and `Row` for the wrapper). What is left (docs/plans/ui-kit-components.md,
 *  P3, F4): a `<button>` that is itself the part (5: RowTitle/RowSub are span/div, and `as="button"`
 *  would be a third button implementation). Lower it, never raise it. */
const MAX_RAW_ROW_PARTS = 5;

test(`at most ${MAX_RAW_ROW_PARTS} hand-written row-title / row-sub elements outside kit/ (use kit RowTitle / RowSub)`, () => {
  const raw = [];
  for (const rel of webTsx()) {
    if (rel.startsWith("kit/")) continue;
    for (const b of jsxTags(rel, readFileSync(join(SRC, rel), "utf8"), (t) => t !== "RowTitle" && t !== "RowSub")) {
      if (b.strings.some((s) => /(^|\s)row-(title|sub)(\s|$)/.test(s))) raw.push(b.at);
    }
  }
  assert.ok(raw.length <= MAX_RAW_ROW_PARTS,
    `${raw.length} raw row-title/row-sub elements, over the ${MAX_RAW_ROW_PARTS} ratchet. Use <RowTitle> / <RowSub> from kit/Row.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_ROW_PARTS) console.log(`# ${raw.length} raw row-title/row-sub elements — lower MAX_RAW_ROW_PARTS in tools/webshape.test.mjs to lock that in`);
});

/** The same over the in-repo extensions' web code (literal class strings, all moved to RowTitle / RowSub
 *  by F4b). Lower it, never raise it. */
const MAX_RAW_ROW_PARTS_EXT = 0;

test(`at most ${MAX_RAW_ROW_PARTS_EXT} hand-written row-title / row-sub elements in extensions (use kit RowTitle / RowSub)`, () => {
  const raw = [];
  for (const [rel, abs] of allWebTsx()) {
    if (!rel.startsWith("extensions/")) continue;
    for (const b of jsxTags(rel, readFileSync(abs, "utf8"), (t) => t !== "RowTitle" && t !== "RowSub")) {
      if (b.strings.some((s) => /(^|\s)row-(title|sub)(\s|$)/.test(s))) raw.push(b.at);
    }
  }
  assert.ok(raw.length <= MAX_RAW_ROW_PARTS_EXT,
    `${raw.length} raw row-title/row-sub elements in extensions, over the ${MAX_RAW_ROW_PARTS_EXT} ratchet. Use <RowTitle> / <RowSub> from @waterplane/kit.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_ROW_PARTS_EXT) console.log(`# ${raw.length} raw row-title/row-sub in extensions — lower MAX_RAW_ROW_PARTS_EXT in tools/webshape.test.mjs to lock that in`);
});

/** Hand-written `set-note` / `set-row` elements outside SettingsKit.tsx, in the phone client and in
 *  the in-repo extensions' web code. Component tags (`<Unavailable className="set-note">`) are not
 *  counted: they pass the class to their own element. What is left is deliberate and each site says
 *  why: the boot screens (main, PassiveScreen: they load before the settings kit), the `<summary>`
 *  of a hand-rolled details, and bare expressions that may be empty (SetNote renders nothing for an
 *  empty one, the raw span drew an empty box). Every `set-row` is
 *  `SetLine` (a catalogued row is SetSwitch/SetChoice/... with an id and counts toward search;
 *  these are controls laid out inside one sheet) except main.tsx's boot one. Lower it, never raise it. */
const MAX_RAW_SET_PARTS = 11;

test(`at most ${MAX_RAW_SET_PARTS} hand-written set-note / set-row elements outside SettingsKit (use SetNote / SetWarn)`, () => {
  const raw = [];
  const files = [];
  for (const rel of webTsx()) if (rel !== "SettingsKit.tsx") files.push([rel, join(SRC, rel)]);
  const EXT = join(ROOT, "packages", "extensions");
  for (const e of readdirSync(EXT)) {
    const web = join(EXT, e, "web");
    if (!existsSync(web)) continue;
    for (const f of readdirSync(web, { recursive: true })) if (String(f).endsWith(".tsx") && !String(f).includes("node_modules")) files.push([`extensions/${e}/web/${f}`, join(web, String(f))]);
  }
  for (const [rel, abs] of files) {
    for (const b of jsxTags(rel, readFileSync(abs, "utf8"), (t) => /^[a-z]/.test(t))) {
      if (b.strings.some((s) => /(^|\s)set-(note|row)(\s|$)/.test(s))) raw.push(b.at);
    }
  }
  assert.ok(raw.length <= MAX_RAW_SET_PARTS,
    `${raw.length} raw set-note/set-row elements, over the ${MAX_RAW_SET_PARTS} ratchet. Use <SetNote> / <SetWarn> from SettingsKit.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_SET_PARTS) console.log(`# ${raw.length} raw set-note/set-row elements -- lower MAX_RAW_SET_PARTS in tools/webshape.test.mjs to lock that in`);
});

/** Every `.tsx` the phone client or an in-repo extension's web code holds, outside kit/ (`[rel, abs]`). */
function allWebTsx() {
  const files = [];
  for (const rel of webTsx()) if (!rel.startsWith("kit/")) files.push([rel, join(SRC, rel)]);
  const EXT = join(ROOT, "packages", "extensions");
  for (const e of readdirSync(EXT)) {
    const web = join(EXT, e, "web");
    if (!existsSync(web)) continue;
    for (const f of readdirSync(web, { recursive: true })) if (String(f).endsWith(".tsx") && !String(f).includes("node_modules")) files.push([`extensions/${e}/web/${f}`, join(web, String(f))]);
  }
  return files;
}

function rawWith(token, kitName) {
  const raw = [];
  const re = new RegExp(`(^|\\s)${token}(\\s|$)`);
  for (const [rel, abs] of allWebTsx()) {
    for (const b of jsxTags(rel, readFileSync(abs, "utf8"), (t) => /^[a-z]/.test(t) && t !== kitName)) {
      if (b.strings.some((s) => re.test(s))) raw.push(b.at);
    }
  }
  return raw;
}

/** `form-hint` elements still hand-written outside kit/ (kit/Hint.tsx is the one). What is left
 *  (17; in the public tree 1): an li or a button carrying the class (Hint is div/span/label/summary), and
 *  whole-string ternaries that switch AWAY from form-hint (c ? "form-hint" : "x-warn"; Hint is always
 *  form-hint). Component tags (<Unavailable className="form-hint">) are not counted. Lower it, never raise it. */
const MAX_RAW_FORM_HINT = 17;

test(`at most ${MAX_RAW_FORM_HINT} hand-written form-hint elements outside kit/ (use kit Hint)`, () => {
  const raw = rawWith("form-hint", "Hint");
  assert.ok(raw.length <= MAX_RAW_FORM_HINT,
    `${raw.length} raw form-hint elements, over the ${MAX_RAW_FORM_HINT} ratchet. Use <Hint tone?> from kit/Hint.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_FORM_HINT) console.log(`# ${raw.length} raw form-hint elements -- lower MAX_RAW_FORM_HINT in tools/webshape.test.mjs to lock that in`);
});

/** `tag` chips still hand-written outside kit/ (kit/Tag.tsx is the one). What is left: one <button> that is
 *  the chip (a run filter; Tag is a span). Lower it, never raise it. */
const MAX_RAW_TAG = 1;

test(`at most ${MAX_RAW_TAG} hand-written tag chips outside kit/ (use kit Tag)`, () => {
  const raw = rawWith("tag", "Tag");
  assert.ok(raw.length <= MAX_RAW_TAG,
    `${raw.length} raw tag chips, over the ${MAX_RAW_TAG} ratchet. Use <Tag tone?> from kit/Tag.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_TAG) console.log(`# ${raw.length} raw tag chips -- lower MAX_RAW_TAG in tools/webshape.test.mjs to lock that in`);
});

test("no <Button> static className starts with primary/danger (those are variant=; a computed one stays in className)", () => {
  const bad = [];
  for (const rel of webTsx()) {
    for (const b of jsxTags(rel, readFileSync(join(SRC, rel), "utf8"), (t) => t === "Button")) {
      if (b.static && /^\s*(primary|danger)(\s|$)/.test(b.strings[0])) bad.push(b.at);
    }
  }
  assert.deepEqual(bad, [], `Move primary/danger to variant=.`);
});

/**
 * Hand-rolled async reads — `let live|alive|cancelled|gone|dead = true|false` — in files that also call
 * the host (`api.x`, `ledgers.x`, a `<slice>Api.x`, `bgFetch(`/`nfetch(`/`jget(`). Such a flag drops a
 * late answer but leaves its request running to the 20 s fuse, and the APK has six HTTP/1.1 sockets to
 * the host: a few orphans and every read queues
 * behind them (edae4484, 41b3c8c3, 8c431b11). A read moves onto `useRemoteResource` or an effect-owned
 * `AbortController` whose signal reaches the request (`tools/hostreadabort.test.mjs` pins the client
 * half). Counted per flag over web/src and every extension's web half (a checkout with fewer extensions
 * only counts lower). The floor is not a dropped HOST read: a flag guarding a native-shell or
 * IndexedDB read in a file that also calls the host (install sources, whatsnew, hostTools' shell link
 * and push, the cold-start tail restore, useGallery's object-URL lookup), useVoice's recorder,
 * main.tsx's boot, and the gallery listing's own abort plus its "live landed" flag. Lower it, never
 * raise it. (Raised once, 10 → 18,
 * when review found the `gone`/`dead` spellings and the slice calls it had missed: a wider net, not
 * new hand-rolled reads.)
 */
const MAX_HAND_ROLLED_HOST_READS = 12;

test(`at most ${MAX_HAND_ROLLED_HOST_READS} hand-rolled 'let live = true' reads in files that call the host`, () => {
  const files = readdirSync(SRC, { recursive: true }).map((f) => f.split("\\").join("/"))
    .filter((f) => /\.tsx?$/.test(f) && !f.endsWith(".d.ts")).map((f) => [f, join(SRC, f)]);
  const EXT = join(ROOT, "packages", "extensions");
  for (const e of readdirSync(EXT)) {
    const web = join(EXT, e, "web");
    if (!existsSync(web)) continue;
    for (const f of readdirSync(web, { recursive: true })) {
      if (/\.tsx?$/.test(String(f)) && !String(f).includes("node_modules")) files.push([`extensions/${e}/web/${f}`, join(web, String(f))]);
    }
  }
  const hits = [];
  for (const [rel, abs] of files) {
    const text = readFileSync(abs, "utf8");
    if (!/\b(api|ledgers|\w+Api)\.[A-Za-z]+[.(]|\b(bgFetch|nfetch|jget)\(/.test(text)) continue;
    const n = (text.match(/\blet (live|alive|cancelled|gone|dead) = (true|false)\b/g) ?? []).length;
    for (let i = 0; i < n; i++) hits.push(rel);
  }
  assert.ok(hits.length <= MAX_HAND_ROLLED_HOST_READS,
    `${hits.length} hand-rolled host reads, over the ${MAX_HAND_ROLLED_HOST_READS} ratchet. Use useRemoteResource, or an ` +
    `AbortController in the effect whose signal reaches the request (abort it in the cleanup).\n${hits.join("\n")}`);
  if (hits.length < MAX_HAND_ROLLED_HOST_READS) console.log(`# ${hits.length} hand-rolled host reads -- lower MAX_HAND_ROLLED_HOST_READS in tools/webshape.test.mjs to lock that in`);
});

test("outbox.ts reads and writes through storedGuard, never lsSetJson or a bare JSON.parse(lsGet())", () => {
  const src = readFileSync(join(SRC, "outbox.ts"), "utf8");
  assert.match(src, /import\s*\{[^}]*\breadGuarded\b[^}]*\bwriteChecked\b[^}]*\}\s*from\s*"\.\/storedGuard"/,
    "outbox.ts must import readGuarded and writeChecked from ./storedGuard");
  assert.doesNotMatch(src, /\blsSetJson\(|import\s*\{[^}]*\blsSetJson\b[^}]*\}/, "lsSetJson swallows a refused write — the queue and drafts need the boolean");
  assert.doesNotMatch(src, /JSON\.parse\(\s*lsGet\(/, "a bare parse turns an unreadable store into an empty one");
  assert.match(src, /writeChecked\(\s*\w+,\s*key,\s*val,\s*shapeOf\(key\)\s*\)/, // the store is `lsStore()`'s (local/no-raw-storage)
    "write() must pass shapeOf(key): it is what copies an unreadable value aside at write time");
});

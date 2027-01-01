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
const MAX_APP_LINES = 389; // -2: the prompt pad left App with its feature

/** A feature file is a slice, never a new App. eslint's `max-lines` number,
 *  counted its way: comments are free (`codeLineCount`). The per-file ratchets
 *  further down count every line, notes included. */
const MAX_FEATURE_FILE_LINES = 900;

/** A core module is one of the things there must be ONE of — never the next
 *  App either. Same number as a feature file. */
const MAX_CORE_FILE_LINES = 900;

/** The folders `core/` may have: one per thing there is one of. A module that
 *  is none of these is a single file at `core/`'s top, or a feature. */
const CORE_DIRS = ["conn", "route", "term", "queue", "launch", "compose", "send", "sessions", "launcher", "session", "settings", "layout", "start"];

/**
 * The most `.ts`/`.tsx` source modules (tests not counted) `packages/web/src`
 * may hold at its top level, outside any folder. **Lower it when you move
 * modules into a folder**, in the same commit — the ratchet. 356 on 2026-11-27
 * (architecture review 2026-11-19): a new module goes in `core/<dir>`, a
 * `features/<name>/` or the layer its subject has, never the flat root.
 * Raising it is a decision, never a fix: 357 on 2026-12-21 for `compactSettingsDoor.ts`, a door the
 * context sheet opens and a feature may only import from the top level
 * (docs/decisions/2026-12-21-auto-compact-settings-proven-by-the-cli.md).
 */
const MAX_FLAT_MODULES = 346;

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
  "core/compose/useCompose.ts": 895,
  "core/queue/useQueue.ts": 801,
  "outbox.ts": 774,
  "core/session/TermArea.tsx": 596,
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
  waiting: ["data.ts", "nav.ts", "facts.ts", "slot.ts"], // agreed with the packages that build on them: the one reading, where the screen is, what an item's page says, and what it fills in the Send sheet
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


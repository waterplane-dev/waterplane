/**
 * Hand-rolled markup RATCHETS over the web client: raw `.key` buttons, row
 * titles, set-notes, form hints, tag chips, `<Button>` variants and the
 * `let live` host reads. Each count only goes down (use the kit component).
 * Split out of `webshape.test.mjs`. Read as TEXT (the TypeScript parser, no build).
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "packages", "web", "src");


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
  if (raw.length < MAX_RAW_KEY_BUTTONS) console.log(`# ${raw.length} raw .key buttons — lower MAX_RAW_KEY_BUTTONS in tools/webshapemarkup.test.mjs to lock that in`);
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
  if (raw.length < MAX_RAW_KEY_BUTTONS_EXT) console.log(`# ${raw.length} raw .key buttons in extensions — lower MAX_RAW_KEY_BUTTONS_EXT in tools/webshapemarkup.test.mjs to lock that in`);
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
  if (raw.length < MAX_RAW_KEY_BUTTONS_VSCODE) console.log(`# ${raw.length} raw .key buttons in the VS Code webview — lower MAX_RAW_KEY_BUTTONS_VSCODE in tools/webshapemarkup.test.mjs to lock that in`);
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
  if (raw.length < MAX_RAW_ROW_PARTS) console.log(`# ${raw.length} raw row-title/row-sub elements — lower MAX_RAW_ROW_PARTS in tools/webshapemarkup.test.mjs to lock that in`);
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
  if (raw.length < MAX_RAW_ROW_PARTS_EXT) console.log(`# ${raw.length} raw row-title/row-sub in extensions — lower MAX_RAW_ROW_PARTS_EXT in tools/webshapemarkup.test.mjs to lock that in`);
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
  if (raw.length < MAX_RAW_SET_PARTS) console.log(`# ${raw.length} raw set-note/set-row elements -- lower MAX_RAW_SET_PARTS in tools/webshapemarkup.test.mjs to lock that in`);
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
  if (raw.length < MAX_RAW_FORM_HINT) console.log(`# ${raw.length} raw form-hint elements -- lower MAX_RAW_FORM_HINT in tools/webshapemarkup.test.mjs to lock that in`);
});

/** `tag` chips still hand-written outside kit/ (kit/Tag.tsx is the one). What is left: one <button> that is
 *  the chip (a run filter; Tag is a span). Lower it, never raise it. */
const MAX_RAW_TAG = 1;

test(`at most ${MAX_RAW_TAG} hand-written tag chips outside kit/ (use kit Tag)`, () => {
  const raw = rawWith("tag", "Tag");
  assert.ok(raw.length <= MAX_RAW_TAG,
    `${raw.length} raw tag chips, over the ${MAX_RAW_TAG} ratchet. Use <Tag tone?> from kit/Tag.\n${raw.join("\n")}`);
  if (raw.length < MAX_RAW_TAG) console.log(`# ${raw.length} raw tag chips -- lower MAX_RAW_TAG in tools/webshapemarkup.test.mjs to lock that in`);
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
  if (hits.length < MAX_HAND_ROLLED_HOST_READS) console.log(`# ${hits.length} hand-rolled host reads -- lower MAX_HAND_ROLLED_HOST_READS in tools/webshapemarkup.test.mjs to lock that in`);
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

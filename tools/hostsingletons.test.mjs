/**
 * Module singletons live in `packages/host/src/slot.ts`, and the number of
 * hand-written ones only goes down.
 *
 * A top-level `let` that another module (or a test) assigns through an exported
 * function is a singleton: boot order or test order can make it wrong. The fix
 * is one mechanism, `slot<T>(name)`. This ratchet counts the top-level `let`s
 * per file as TEXT (no build, no import): a file not on the list, or a count
 * above its number, fails; a count below fails too, so the number is lowered
 * in the same commit that migrates one. Raising a number is a decision, never
 * a way to pass.
 *
 * Left on purpose (allowlisted, not migrated): origin.ts, jsonstore.ts,
 * pricegap.ts, cli/selfupdate.ts. Per-entity state Maps are out of scope.
 * Why: docs/notes/host-architecture.md, "Module singletons: slot.ts".
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "packages", "host", "src");

/** Top-level `let`s per file, counted from the working tree. Lower, never raise. */
const MAX_LETS = {
  "archivesearch.ts": 1,
  "binguard.ts": 2,
  "branddirs.ts": 1,
  "claudebin.ts": 1,
  "cli/selfupdate.ts": 2,
  "dictate.ts": 1,
  "dictatesetup.ts": 1,
  "doctorclaude.ts": 2,
  "env.ts": 1,
  "explainjob.ts": 1,
  "git.ts": 1,
  "gitnotify.ts": 1,
  "halt.ts": 1,
  "jsonstore.ts": 2,
  "lantls.ts": 1,
  "localledger.ts": 2,
  "localrt.ts": 1,
  "net.ts": 2,
  "netretrycfg.ts": 1,
  "ocrlocal.ts": 5,
  "origin.ts": 2,
  "pair.ts": 1,
  "peers/routes.ts": 1,
  "plugins/plugintoolkit/sessionof.ts": 1,
  "pricegap.ts": 1,
  "prs.ts": 2,
  "ptycap.ts": 2,
  "restartnote.ts": 1,
  "routes/apisystem.ts": 1,
  "sessionbudget.ts": 1,
  "sessions/haltall.ts": 1,
  "sessions/tmux.ts": 1,
  "shells.ts": 2,
  "slot.ts": 1,
  "sysstat.ts": 2,
  "themeoverlay.ts": 1,
  "thumbs.ts": 1,
  "toolchain.ts": 1,
  "webbundle.ts": 3,
  "wincpu.ts": 4,
  "wirerecord.ts": 2,
};

/** `let current|shared: X | null = null;` — the hand-written store pattern. Ends at 0. */
const MAX_STORE_PATTERN = 0;

function walk(dir) {
  const out = [];
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) out.push(...walk(p));
    else if (p.endsWith(".ts")) out.push(p);
  }
  return out;
}

const FILES = walk(SRC).map((p) => ({ rel: relative(SRC, p), text: readFileSync(p, "utf8") }));
const count = (text, re) => text.split("\n").filter((l) => re.test(l)).length;

test("top-level let counts per file only go down", () => {
  const seen = new Set();
  for (const { rel, text } of FILES) {
    const n = count(text, /^(export )?(let|var) /);
    if (n === 0) continue;
    seen.add(rel);
    const max = MAX_LETS[rel];
    assert.ok(
      max !== undefined,
      `${rel} has ${n} top-level let(s) and is not on the list: a module-level singleton goes in slot.ts`,
    );
    assert.ok(n <= max, `${rel} has ${n} top-level lets, over ${max}: a module-level singleton goes in slot.ts`);
    assert.ok(n >= max, `${rel} has ${n} top-level lets, under ${max}: lower the number in tools/hostsingletons.test.mjs`);
  }
  for (const rel of Object.keys(MAX_LETS)) {
    assert.ok(seen.has(rel), `${rel} is on the list but has no top-level let: remove its row`);
  }
});

test("the hand-written store pattern only goes down", () => {
  const n = FILES.reduce((s, f) => s + count(f.text, /^let (current|shared)\b.*\| null = null;/), 0);
  assert.ok(n <= MAX_STORE_PATTERN, `${n} hand-written stores, over ${MAX_STORE_PATTERN}: use slot.ts`);
  assert.ok(n >= MAX_STORE_PATTERN, `${n} hand-written stores, under ${MAX_STORE_PATTERN}: lower MAX_STORE_PATTERN`);
});

test("slot.ts has no import", () => {
  const f = FILES.find((x) => x.rel === "slot.ts");
  assert.ok(f, "packages/host/src/slot.ts is missing");
  assert.ok(!/^\s*(import|export\s.*\sfrom)\b/m.test(f.text) && !/\bimport\s*\(/.test(f.text), "slot.ts must have no imports");
});

test("a slot is never read at import time", () => {
  // Only names bound to slot(...) are checked, so a top-level Map.get() is not a hit. A column-0
  // line is a top-level statement; a function declaration, or anything after an arrow, runs later.
  const bad = [];
  for (const { rel, text } of FILES) {
    const names = [...text.matchAll(/^(?:export )?const (\w+)\s*=\s*slot\b/gm)].map((m) => m[1]);
    if (!names.length) continue;
    const read = new RegExp(`\\b(?:${names.join("|")})\\.(?:peek|get|getOr|update)\\(`);
    text.split("\n").forEach((l, i) => {
      if (!/^\S/.test(l) || /^(export )?(default )?(async )?function\b/.test(l)) return;
      const arrow = l.indexOf("=>");
      if (read.test(arrow < 0 ? l : l.slice(0, arrow))) bad.push(`${rel}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], "a slot read at import time sees nothing installed yet; read it inside a function");
});

// The scrollback's client half, pinned against the source (moved from scripts/e2e-screenlog.mjs):
// the archive must work with the socket down.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

// Static source checks: each is a rule that is silent on the desk when it regresses.
const check = (cond, label) => test(label, () => assert.ok(cond, label));
const src = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

// ── The client half has to work with the socket down ────────────────
const term = src("Terminal.tsx");
check(/liveRef\.current\.linkUp/.test(term) && /onReachBack/.test(term),
  "the terminal routes an upward pan somewhere else when the link is down (instead of dropping wheel bytes on the floor)");
check(/\.repeat\(Math\.abs\(lines\)\)/.test(term),
  "a flick is ONE write, not one frame per line — a bad link is what makes scrolling feel broken");
// What "the screen moved" MEANS is the whole assertion. Disarming the stall
// timer on any incoming write made the escape hatch unreachable on a busy
// session — a spinner repaints several times a second — so the discriminator is
// the TOP VISIBLE ROW: a repaint in place does not change it, a scroll does.
// (This used to grep for a comment, which an edit to the line above it silently
// broke; the rule is `topRow()`, so that is what is pinned.)
check(/SCROLL_STALL_MS/.test(term) && /topRow\(\) !== before/.test(term),
  "a scroll that WAS sent and moved nothing says where the local copy is — the poor-link half, not the dead-link half");

// The sheet used to talk to no host AT ALL, and that was the wrong rule. This
// device's archive is a RECONSTRUCTION — a view switch repaints the whole grid,
// which cannot be told from an enormous scroll, so the outgoing screen is
// archived whole and turns up again on the way back, and anything painted while
// the app was closed was never captured. Duplicated blocks and missing ones, as
// reported. The desktop has the real PTY bytes and one real VT, so with a link
// there is a better answer and the sheet asks for it.
//
// What has to stay true is the reason the sheet exists: with no link it renders
// the local archive and never a spinner or a blank. So the pin is the FALLBACK,
// not the absence of a fetch — the host read may only ever REPLACE what is
// already drawable, never gate it.
const sheet = src("features/scrollback/ScrollbackSheet.tsx");
check(/api\.scrollback\(/.test(sheet),
  "the sheet asks the DESKTOP first — its own copy is a reconstruction, the host's is the bytes");
check(/screenLogFor\(/.test(sheet) && /\.catch\(/.test(sheet),
  "…and a host that cannot be reached falls back to this device's archive, silently");
check(/const lines = host \? host\.lines : local;/.test(sheet),
  "the local copy is the DEFAULT and the host read replaces it — never a gate in front of it");
check(!/\bsend\(/.test(sheet),
  "still no socket here: a pan with the tunnel down must not need one");

const idb = src("idb.ts");
check(/createObjectStore\("screenlog"\)/.test(idb),
  "the archive survives a reload — a cold start with the tunnel down is exactly when it is wanted");

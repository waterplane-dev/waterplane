/**
 * R-ui-149: a tap changes the thing that was tapped. A copy is the commonest tap whose result is nowhere on the screen, so there is ONE copy
 * button (`packages/web/src/kit/CopyButton.tsx`), which says "copied" on itself, and this file lists every other `copyText(` with its reason.
 * Before it, 11 copy buttons said nothing at all and 16 only sent a toast (2026-12-26).
 *
 *     node --test tools/tapshows.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { underOwnRule } from "./ownrules.mjs";
import { globSync, readFileSync } from "node:fs";

/** The words go somewhere the person sees as well, or the tap closes its screen: the clipboard is the extra, not the answer. */
const NOT_A_COPY_BUTTON = {
  "packages/web/src/kit/CopyButton.tsx": 1, // the button itself
  "packages/web/src/webapi/webapiClipboard.ts": 1, // copyText's own definition
  "packages/web/src/Terminal.tsx": 1, // a selection made with the finger: the selection itself is the sign, a refusal is said
  "packages/web/src/core/queue/uploads.ts": 1, // the paths also go into the compose box
  "packages/web/src/features/clipboard/actions.ts": 3, // return the outcome to a button that shows it (LinkActions, CopyRefButton), or a menu that closes
  "packages/web/src/features/images/actions.ts": 5, // the annotator closes onto the box that took the path
  "packages/web/src/features/images/galleryActions.ts": 2, // the gallery closes onto the session that took the path
  "packages/web/src/features/images/navActions.ts": 1, // the path also goes into the compose box
  "packages/web/src/features/share/actions.ts": 1, // the share sheet closes
  "packages/web/src/features/shells/actions.ts": 1, // no shell on this desktop: the refusal says the line is copied instead
};

test("a copy button is kit CopyButton (or useCopied), which answers on itself", () => {
  const now = {};
  for (const f of globSync(["packages/web/src/**/*.{ts,tsx}", "packages/extensions/*/web/**/*.{ts,tsx}"])) {
    if (f.includes("/demo/") || underOwnRule(f, "tapshows")) continue;
    const n = (readFileSync(f, "utf8").match(/\bcopyText\(/g) ?? []).length;
    if (n) now[f] = n;
  }
  assert.deepEqual(now, NOT_A_COPY_BUTTON, "copy with kit CopyButton. If this copy is no button of its own, add it here and say what the person sees");
});

test("the copy button turns, and only a refusal is a toast", () => {
  const src = readFileSync("packages/web/src/kit/CopyButton.tsx", "utf8");
  assert.match(src, /if \(ok\) flash\(\); else showToast\(refused\)/);
  assert.match(src, /copied \? <Check /);
});

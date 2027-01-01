import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { cssFiles, readAllCss, WEB_SRC } from "../../../../tools/csssource.mjs";
import { DOCK_H, dockPlaces, withShown } from "./dockPlaces.ts";

const css = readAllCss().replace(/\/\*[\s\S]*?\*\//g, "");

test("nothing shown takes no room", () => {
  assert.equal(dockPlaces([], new Set()).height, 0);
  assert.equal(dockPlaces(["a", "b"], new Set()).height, 0);
  // Shown by an extension that is switched off meanwhile: it has no entry any more, so no room either.
  assert.equal(dockPlaces([], new Set(["a"])).height, 0);
});

test("shown strips stack in registry order, whichever came up first", () => {
  const { at, height } = dockPlaces(["a", "b", "c"], new Set(["c", "a"]));
  assert.deepEqual([...at], [["a", 0], ["c", DOCK_H]]);
  assert.equal(height, 2 * DOCK_H);
});

test("a report that changes nothing keeps the same set, so it draws nothing again", () => {
  const s = withShown(new Set(), "a", true);
  assert.equal(withShown(s, "a", true), s);
  assert.equal(withShown(s, "b", false), s);
  assert.deepEqual([...withShown(s, "a", false)], []);
  assert.deepEqual([...s], ["a"], "the set handed in is never changed");
});

const drawn = (cls) => Number(/height:\s*(\d+)px/.exec(css.slice(css.indexOf(`${cls} {`), css.indexOf("}", css.indexOf(`${cls} {`))))?.[1]);

test("the height a strip takes is the height it is drawn at", () => {
  assert.equal(drawn(".dock"), DOCK_H);
  // The two strips above it once drew 22 px and kept 18, so the lower edge lay over whatever stood below. Both now draw
  // what the sum everybody clears (`--ui-bars-h`) leaves them, so neither height can be stated twice.
  const rule = (cls) => css.slice(css.indexOf(`${cls} {`), css.indexOf("}", css.indexOf(`${cls} {`)));
  assert.match(rule(".net-pulse"), /height: calc\(var\(--ui-bars-h\) - var\(--ui-localrt-h, 0px\)\)/);
  assert.match(rule(".localrt-bar"), /height: calc\(var\(--ui-bars-h\) - var\(--ui-pulse-h, 0px\)\)/);
});

test("whatever makes room for the session tabs makes room for the docks", () => {
  // `.dock` itself stands below the tabs; every other sum is a screen, a sheet or a layer that must clear both.
  const sums = css.match(/[^;{}]*var\(--ui-tabs-h[^;{}]*/g).filter((d) => !d.includes("--dock-at"));
  assert.ok(sums.length >= 8, `${sums.length} sums found`);
  assert.deepEqual(sums.filter((d) => !d.includes("var(--ui-dock-h, 0px)")), []);
});

test("whatever makes room for the docks makes room for the halt banner under them", () => {
  // Every sum but the banner's own place: a screen, a sheet or a layer that left it out would lie under the banner.
  const sums = css.match(/[^;{}]*var\(--ui-dock-h[^;{}]*/g).filter((d) => !/\+ 4px\)/.test(d));
  assert.ok(sums.length >= 8, `${sums.length} sums found`);
  assert.deepEqual(sums.filter((d) => !d.includes("var(--ui-halt-h, 0px)")), []);
});

test("typing room and full screen hide core's strips and keep the dock: their own offsets clear it", () => {
  const rules = cssFiles().map((f) => readFileSync(f, "utf8").replace(/\/\*[\s\S]*?\*\//g, "")).join("\n").match(/[^{}]+\{[^{}]*\}/g);
  // The terminal's own corner (`.term-zoom-anchor`) hangs in the output, which starts under the dock already.
  const typing = rules.filter((r) => /data-typing="1"\]|\.screen\.typing \.topbar \{/.test(r) && r.includes("safe-area-inset-top") && !/\.dock \{|\.term-zoom-anchor/.test(r));
  assert.equal(typing.length, 3, `${typing.length} rules found`);
  for (const r of typing) assert.match(r, /var\(--ui-dock-h, 0px\)/, r);
  assert.ok(!rules.some((r) => /\.dock\b/.test(r) && /display:\s*none/.test(r)));
});

test("a tap on a strip leaves focus in the compose box, so the keyboard stays and nothing moves under the finger", () => {
  const bar = readFileSync(join(WEB_SRC, "core", "DockBar.tsx"), "utf8");
  assert.match(bar, /<div className="dock" onPointerDown=\{keepFocus\}/);
});

test("the strip is mounted beside App in the one branch that draws App, never on the passive screen", () => {
  const main = readFileSync(join(WEB_SRC, "main.tsx"), "utf8");
  assert.equal(main.split("<DockBar />").length, 2);
  assert.ok(main.indexOf("<DockBar />") > main.indexOf("<App />"));
  assert.ok(main.indexOf("<App />") > main.indexOf("<PassiveScreen "));
});

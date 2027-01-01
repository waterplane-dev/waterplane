/** The top-left button's room (R-tabs-023): what clears the two strips at the top clears it, and it goes where they go. */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readAllCss, WEB_SRC } from "../../../../../tools/csssource.mjs";

const css = readAllCss().replace(/\/\*[\s\S]*?\*\//g, "");
const rule = (sel) => { const at = css.indexOf(`${sel} {`); assert.ok(at >= 0, `no ${sel} rule`); return css.slice(at, css.indexOf("}", at)); };
const button = readFileSync(join(WEB_SRC, "core/layout/HomeButton.tsx"), "utf8");
const num = (name) => Number(new RegExp(`export const ${name} = (\\d+);`).exec(button)?.[1]);

test("R-tabs-023: at least 40 px high and about 56 wide, published for everybody", () => {
  assert.ok(num("HOME_H") >= 40); assert.ok(num("HOME_W") >= 48);
  assert.match(button, /setProperty\("--ui-home-h", `\$\{HOME_H\}px`\)/);
  assert.match(css, /html \{ --ui-bars-h: max\(var\(--ui-pulse-h, 0px\) \+ var\(--ui-localrt-h, 0px\), var\(--ui-home-h, 0px\)\); \}/);
});

test("R-tabs-023: nothing adds the two strips up by itself, so nothing can stand under the button", () => {
  const both = css.match(/[^;{}]*var\(--ui-pulse-h[^;{}]*/g).filter((d) => d.includes("--ui-localrt-h"));
  // The sum itself, and `.screen`, which keeps room for the machine strip while it is off.
  assert.equal(both.length, 2, both.join("\n"));
  assert.ok(both.every((d) => d.includes("var(--ui-home-h, 0px)")), both.join("\n"));
});

test("R-tabs-023: the strips start to its right, and full screen and typing room hide all three", () => {
  for (const s of [".net-pulse", ".localrt-bar"]) assert.match(rule(s), /left: var\(--ui-home-w, 0px\)/, s);
  const hides = css.match(/html\[data-typing="1"\] \.net-pulse,[^{]*\{ display: none; \}/)?.[0] ?? "";
  for (const s of [".localrt-bar", ".home-bar"]) assert.ok(hides.includes(`html[data-typing="1"] ${s},`), s);
});

test("R-tabs-023: mounted once, beside App in the branch that draws it, and never on a wide window", () => {
  const main = readFileSync(join(WEB_SRC, "main.tsx"), "utf8");
  assert.equal(main.split("<HomeButton />").length, 2);
  assert.ok(main.indexOf("<HomeButton />") > main.indexOf("<App />"));
  assert.match(button, /return useWide\(\) \? null : <Bar \/>;/);
});

test("R-tabs-023: the halt banner stands below the strips, so it never covers the button", () => {
  assert.match(rule("\n.staged-bar.halt-bar"), /top: calc\([^;]*var\(--ui-bars-h, 0px\)/);
});

test("the two strips' graphs are one width at every size (owner, 2026-12-29)", () => {
  const widths = css.match(/[^{}]*\.(?:np|lrt)-spark[^{}]*\{[^{}]*\bwidth:[^{}]*\}/g) ?? [];
  assert.ok(widths.length >= 3);
  for (const r of widths) assert.ok(r.includes(".np-spark") && r.includes(".lrt-spark"), r);
  const W = ["NetPulseBar.tsx", "LocalRtBar.tsx"].map((f) => /^const W = (\d+);/m.exec(readFileSync(join(WEB_SRC, f), "utf8"))?.[1]);
  assert.ok(W[0]); assert.equal(W[0], W[1]);
});

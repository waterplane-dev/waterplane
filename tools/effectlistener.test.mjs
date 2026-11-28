/**
 * `local/effect-listener-cleanup`, pinned both ways through ESLint itself: an effect that adds a
 * listener or an interval must take it off in the cleanup it returns. Precision over recall.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { Linter } from "eslint";
import tsParser from "@typescript-eslint/parser";
import local from "./eslint/rules.js";

const linter = new Linter({ configType: "flat" });
const config = [{
  files: ["**/*.ts", "**/*.tsx"], plugins: { local },
  languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
  rules: { "local/effect-listener-cleanup": "error" },
}];
const lint = (code) => linter.verify(code, config, { filename: "packages/web/src/X.tsx" }).map((m) => m.message);
const flagged = (code) => assert.equal(lint(code).length, 1, `should be flagged:\n${code}`);
const clean = (code) => assert.deepEqual(lint(code), [], `should pass:\n${code}`);

test("a listener with no cleanup, or a cleanup that does not remove it, is flagged", () => {
  flagged(`useEffect(() => { window.addEventListener("resize", f); }, []);`);
  flagged(`useEffect(() => { document.addEventListener("keydown", f); return () => {}; }, []);`);
  flagged(`useLayoutEffect(() => { el.addEventListener("x", f); return () => { other.removeEventListener("y", f); }; }, []);`);
  flagged(`React.useEffect(() => { window.addEventListener("resize", f); }, []);`);
  assert.match(lint(`useEffect(() => { window.addEventListener("resize", f); }, []);`)[0], /no matching `removeEventListener`/);
});

test("a matching remove in the cleanup passes, however the cleanup is written", () => {
  clean(`useEffect(() => { window.addEventListener("resize", f); return () => window.removeEventListener("resize", f); }, []);`);
  clean(`useEffect(() => { window.addEventListener("resize", f); return () => { window.removeEventListener("resize", f); }; }, []);`);
  clean(`useEffect(() => { window.addEventListener("resize", f); const off = () => window.removeEventListener("resize", f); return off; }, []);`);
  clean(`useEffect(() => { function off() { window.removeEventListener("resize", f); } window.addEventListener("resize", f); return off; }, []);`);
  clean(`useEffect(() => { const vv = window.visualViewport; vv?.addEventListener("resize", f); return () => vv?.removeEventListener("resize", f); }, []);`);
});

test("once, signal, a trusted returned unsubscribe, and an element the effect made are fine", () => {
  clean(`useEffect(() => { window.addEventListener("x", f, { once: true }); }, []);`);
  clean(`useEffect(() => { const ac = new AbortController(); window.addEventListener("x", f, { signal: ac.signal }); return () => ac.abort(); }, []);`);
  clean(`useEffect(() => { const off = subscribe(f); window.addEventListener("x", f); return off; }, []);`);
  clean(`useEffect(() => { window.addEventListener("x", f); return subscribe(f); }, []);`);
  clean(`useEffect(() => { const img = new Image(); img.addEventListener("load", f); }, []);`);
  clean(`useEffect(() => { const el = document.createElement("a"); el.addEventListener("click", f); }, []);`);
  clean(`useEffect(() => { return; }, []);`);
  clean(`function g() { window.addEventListener("x", f); }`);
  clean(`useEffect(() => { const h = () => window.addEventListener("x", f); h(); }, []);`);
});

test("signal without any cleanup is still flagged", () => {
  flagged(`useEffect(() => { const ac = new AbortController(); window.addEventListener("x", f, { signal: ac.signal }); }, []);`);
});

test("setInterval needs a clearInterval in the cleanup", () => {
  flagged(`useEffect(() => { setInterval(tick, 1000); }, []);`);
  flagged(`useEffect(() => { const id = window.setInterval(tick, 1000); return () => {}; }, []);`);
  clean(`useEffect(() => { const id = setInterval(tick, 1000); return () => clearInterval(id); }, []);`);
  clean(`useEffect(() => { const id = window.setInterval(tick, 1000); return () => window.clearInterval(id); }, []);`);
  clean(`useEffect(() => { const id = setInterval(tick, 1000); return stop; }, []);`);
  clean(`useEffect(() => { const id = setTimeout(tick, 1000); }, []);`);
});

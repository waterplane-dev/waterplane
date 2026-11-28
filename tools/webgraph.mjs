// Import graph of packages/web/src flat (top-level) modules: who imports each, by zone.
// `node tools/webgraph.mjs [out.json]` writes the rows to the file or stdout; the summary goes to stderr.
// Re-derives the lists in docs/analysis/web-flat-modules-plan.md.
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative, dirname, normalize } from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = fileURLToPath(new URL("..", import.meta.url)).replace(/\/$/, "");
const SRC = join(ROOT, "packages/web/src");
const EXT = join(ROOT, "packages/extensions");
const walk = (d) => readdirSync(d, { withFileTypes: true }).flatMap((e) => {
  const p = join(d, e.name);
  if (e.isDirectory()) return e.name === "node_modules" || e.name === "dist" ? [] : walk(p);
  return /\.(ts|tsx|mjs)$/.test(e.name) ? [p] : [];
});
const files = [...walk(SRC), ...walk(EXT).filter((f) => f.includes("/web/")), ...walk(join(ROOT, "packages/vscode")).filter(f=>!f.includes("node_modules")), ...walk(join(ROOT, "tools")), ...walk(join(ROOT, "scripts"))];
const flat = readdirSync(SRC).filter((f) => /\.(ts|tsx)$/.test(f) && statSync(join(SRC, f)).isFile());
const flatBare = new Map(flat.map((f) => [f.replace(/\.(tsx?)$/, ""), f]));
const zone = (abs) => {
  const r = relative(ROOT, abs);
  if (r.startsWith("packages/web/src/")) {
    const s = r.slice("packages/web/src/".length);
    if (!s.includes("/")) return s.includes(".test.") ? "flat-test" : "flat";
    const top = s.split("/")[0];
    if (top === "features") return "features/" + s.split("/")[1];
    if (top === "core") return "core/" + (s.split("/").length > 2 ? s.split("/")[1] : "(root)");
    return top; // sdk kit webapi demo transcript etc.
  }
  if (r.startsWith("packages/extensions/")) return "ext/" + r.split("/")[2];
  return r.split("/")[0] + (r.startsWith("packages/") ? "/" + r.split("/")[1] : "");
};
const re = /(?:import|export)\s[^;]*?from\s*["']([^"']+)["']|import\s*\(\s*["']([^"']+)["']\s*\)|import\s+["']([^"']+)["']/g;
const by = Object.fromEntries(flat.map((f) => [f, { importers: {}, typeOnlyFromFeatures: 0, imports: [] }]));
for (const f of files) {
  const t = readFileSync(f, "utf8");
  for (const m of t.matchAll(re)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (!spec.startsWith(".")) continue;
    let abs = normalize(join(dirname(f), spec)).replace(/\.(tsx?|js|mjs)$/, "");
    if (dirname(abs) !== SRC) continue;
    const name = flatBare.get(abs.slice(SRC.length + 1));
    if (!name) continue;
    const z = zone(f);
    const e = by[name];
    e.importers[z] = (e.importers[z] ?? 0) + 1;
    if (dirname(f) === SRC && !f.includes(".test.")) e.imports; // fill below
  }
}
// flat → flat edges
for (const f of flat) {
  const t = readFileSync(join(SRC, f), "utf8");
  for (const m of t.matchAll(re)) {
    const spec = m[1] ?? m[2] ?? m[3];
    if (!spec.startsWith("./")) continue;
    const b = spec.slice(2).replace(/\.(tsx?|js|mjs)$/, "");
    if (flatBare.has(b)) by[f].imports.push(flatBare.get(b));
  }
}
const loc = (f) => readFileSync(join(SRC, f), "utf8").split("\n").length;
const rows = flat.map((f) => {
  const imp = by[f].importers;
  const sum = (p) => Object.entries(imp).filter(([k]) => p(k)).reduce((a, [, v]) => a + v, 0);
  return { file: f, lines: loc(f),
    features: Object.keys(imp).filter((k) => k.startsWith("features/")).map((k) => k.slice(9)),
    core: Object.keys(imp).filter((k) => k.startsWith("core/")).map((k) => k.slice(5)),
    flatImporters: imp.flat ?? 0, ext: Object.keys(imp).filter((k) => k.startsWith("ext/")).map((k) => k.slice(4)),
    other: Object.fromEntries(Object.entries(imp).filter(([k]) => !/^(features|core|ext)\//.test(k) && k !== "flat")),
    importsFlat: [...new Set(by[f].imports)] };
});
const outJson = JSON.stringify(rows, null, 1);
if (process.argv[2]) writeFileSync(process.argv[2], outJson); else process.stdout.write(outJson + "\n");
const n = (p) => rows.filter(p).length;
console.error("flat source modules", rows.length);
console.error("imported by no feature/core/ext:", n((r) => !r.features.length && !r.core.length && !r.ext.length));
console.error("imported by exactly one feature (and no core):", n((r) => r.features.length === 1 && !r.core.length));
console.error("imported by core only (no feature):", n((r) => r.core.length && !r.features.length));
console.error("imported by 2+ features:", n((r) => r.features.length >= 2));
console.error("orphans (no importer anywhere):", n((r) => !Object.keys(by[r.file].importers).length && !r.flatImporters));

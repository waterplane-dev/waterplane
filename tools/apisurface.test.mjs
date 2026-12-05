// The two extension-facing API surfaces — the web SDK (`packages/web/src/sdk/index.ts`) and the
// plugin API (`packages/shared/src/plugin/api.ts`) — snapshotted as exported names + signatures
// into `tools/apisurface.golden.json`, together with the version constant each one declares.
// The test fails when the surface moved without the snapshot, and refuses a snapshot update that
// changes a surface but not its version (`SDK_VERSION`, `PLUGIN_API_VERSION`).
//
// Update after a deliberate API change: bump the version constant, then
//   UPDATE_API_SURFACE=1 node --test tools/apisurface.test.mjs
// and commit the golden file. Comments and whitespace never count; shapes do.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import ts from "typescript";

const ROOT = new URL("..", import.meta.url).pathname;
const GOLDEN = `${ROOT}tools/apisurface.golden.json`;

const TARGETS = {
  web: { file: "packages/web/src/sdk/index.ts", versionFile: "packages/web/src/sdk/version.ts", constant: "SDK_VERSION", bump: "SDK_VERSION in sdk/version.ts" },
  plugin: { file: "packages/shared/src/plugin/api.ts", versionFile: "packages/shared/src/plugin/version.ts", constant: "PLUGIN_API_VERSION", bump: "PLUGIN_API_VERSION in plugin/version.ts" },
};

function versionOf(t) {
  const src = readFileSync(ROOT + t.versionFile, "utf8");
  const m = src.match(new RegExp(`export const ${t.constant}\\s*=\\s*"([^"]+)"`));
  assert.ok(m, `${t.constant} not found in ${t.versionFile}`);
  return m[1];
}

const printer = ts.createPrinter({ removeComments: true });

function surfaceOf(t) {
  const file = ROOT + t.file;
  const program = ts.createProgram([file], {
    module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler, target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX, allowImportingTsExtensions: true, noEmit: true, skipLibCheck: true,
    // TypeScript 6 turned strict on by default; the snapshot was taken without it (no `| null` printed).
    strict: false,
  });
  const checker = program.getTypeChecker();
  const sf = program.getSourceFile(file);
  const mod = checker.getSymbolAtLocation(sf);
  assert.ok(mod, `${t.file} did not parse as a module`);
  const flags = ts.TypeFormatFlags.NoTruncation | ts.TypeFormatFlags.UseAliasDefinedOutsideCurrentScope;
  const out = {};
  for (const s of checker.getExportsOfModule(mod)) {
    const target = s.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(s) : s;
    const decls = (target.declarations ?? []).filter((d) => ts.isInterfaceDeclaration(d) || ts.isTypeAliasDeclaration(d));
    const parts = [];
    if (target.flags & ts.SymbolFlags.Value) {
      const d = target.valueDeclaration ?? target.declarations?.[0];
      parts.push(`value ${checker.typeToString(checker.getTypeOfSymbolAtLocation(target, d ?? sf), undefined, flags)}`);
    }
    for (const d of decls) {
      parts.push(printer.printNode(ts.EmitHint.Unspecified, d, d.getSourceFile()).replace(/\s+/g, " ").trim());
    }
    out[s.name] = parts.join(" | ") || "unresolved";
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : 1)));
}

function snapshot() {
  const o = {};
  for (const [k, t] of Object.entries(TARGETS)) o[k] = { file: t.file, version: versionOf(t), surface: surfaceOf(t) };
  return o;
}

function diff(want, got) {
  const lines = [];
  for (const n of Object.keys(got)) if (!(n in want)) lines.push(`  added   ${n}`);
  for (const n of Object.keys(want)) if (!(n in got)) lines.push(`  removed ${n}`);
  for (const n of Object.keys(got)) if (n in want && want[n] !== got[n]) lines.push(`  changed ${n}\n    was: ${want[n]}\n    now: ${got[n]}`);
  return lines;
}

if (process.env.UPDATE_API_SURFACE === "1") {
  test("update the API-surface snapshot", () => {
    const old = JSON.parse(readFileSync(GOLDEN, "utf8"));
    const now = snapshot();
    for (const k of Object.keys(TARGETS)) {
      const changed = diff(old[k]?.surface ?? {}, now[k].surface).length > 0;
      assert.ok(!changed || old[k]?.version !== now[k].version,
        `${k}: the surface changed but ${TARGETS[k].bump} is still ${now[k].version} — bump it first, then update.`);
    }
    writeFileSync(GOLDEN, JSON.stringify(now, null, 2) + "\n");
  });
} else {
  for (const [k, t] of Object.entries(TARGETS)) {
    test(`${k} API surface and ${t.constant} move together with the snapshot`, () => {
      const golden = JSON.parse(readFileSync(GOLDEN, "utf8"))[k];
      const now = { version: versionOf(t), surface: surfaceOf(t) };
      const d = diff(golden.surface, now.surface);
      const how = `Deliberate? Bump ${t.bump} (additive = minor, breaking = major), then run UPDATE_API_SURFACE=1 node --test tools/apisurface.test.mjs and commit tools/apisurface.golden.json.`;
      if (d.length && now.version === golden.version) assert.fail(`${t.file} changed but ${t.constant} is still ${now.version}:\n${d.join("\n")}\n${how}`);
      if (d.length) assert.fail(`${t.file} changed and ${t.constant} moved to ${now.version}, but the snapshot is stale:\n${d.join("\n")}\n${how}`);
      if (now.version !== golden.version) assert.fail(`${t.constant} is ${now.version}, snapshot says ${golden.version}, surface unchanged. Update the snapshot (${how})`);
    });
  }
}

/** The run-time names a TypeScript file exports, read off its text: a stand-in must offer the same ones, and half of the real files cannot be loaded under node. For the tests only. */
import { readFileSync } from "node:fs";
import ts from "typescript";

export function exportedNames(file) {
  const out = new Set();
  const has = (n, kind) => !!ts.getModifiers(n)?.some((m) => m.kind === kind);
  for (const n of ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true).statements) {
    if (ts.isExportDeclaration(n)) {
      if (n.isTypeOnly) continue;
      if (!n.exportClause || !ts.isNamedExports(n.exportClause)) throw new Error(`${file}: \`export *\` hides its names from this check`);
      for (const e of n.exportClause.elements) if (!e.isTypeOnly) out.add(e.name.text);
    } else if (ts.canHaveModifiers(n) && has(n, ts.SyntaxKind.ExportKeyword)) {
      if (ts.isVariableStatement(n)) for (const d of n.declarationList.declarations) out.add(d.name.getText());
      else if (ts.isFunctionDeclaration(n) || ts.isClassDeclaration(n) || ts.isEnumDeclaration(n)) out.add(has(n, ts.SyntaxKind.DefaultKeyword) ? "default" : n.name.text);
    }
  }
  return [...out].sort();
}

/**
 * A switch between VIEWS is `ViewTabs` (an underlined strip), never a filter pill (R-ui-146).
 *
 * `FilterChip clears={false}` is a one-of-N pill. It is right for a cut that is always lit
 * ("all · N" / sources) and for the SAME rows in another order, axis or unit (sort, weeks vs
 * commits). It is wrong for a row that opens a different body — that looked exactly like the
 * filters beside it and then opened a page (owner, 2026-11-30, vault Use › History/Users/Reach).
 *
 * Text check, no build: every file using `clears={false}` is listed here with its count and the
 * reason it is NOT a view switch. A new site fails until somebody decides which it is: a view
 * switch becomes `ViewTabs`; anything else gets a row here. A count below its number fails too,
 * so the list never keeps a stale excuse. Why: .claude/skills/ux/SKILL.md §2a.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;

/** path from repo root → [count, why it is not a view switch] */
const ALLOWED = {
  "packages/web/src/RepoHealthCards.tsx": [2, "MODE: weeks vs commits axis of the same chart"],
  "packages/web/src/RepoHealthRegion.tsx": [3, "MODE: which scope's series the same chart draws, plus the scope picker"],
  "packages/web/src/RepoHealthMags.tsx": [1, "FILTER: file types toggled in the same chart"],
  "packages/web/src/activity/ActivityHead.tsx": [1, "FILTER: kinds of activity rows"],
  "packages/web/src/backlog/BacklogSortBar.tsx": [1, "MODE: sort order of the same backlog"],
  "packages/web/src/features/sentLog/SentLogSheet.tsx": [1, "FILTER: all / automatic / yours"],
  "packages/web/src/features/plugins/DecisionLogSheet.tsx": [1, "FILTER: all · N vs one source"],
  "packages/web/src/features/whatsnew/WhatsNewSheet.tsx": [1, "MODE: which release's notes the same reader shows"],
  "packages/web/src/features/skills/SkillsSheet.tsx": [1, "MODE: sort order of the same skill rows"],
  "packages/vscode/webview/HealthView.tsx": [1, "MODE: which scope's series the same chart draws"],
  "packages/web/src/AgentsSection.tsx": [1, "MODE: how much time the same agent-count graph shows"],
  "packages/web/src/kit/ViewTabs.tsx": [1, "the doc comment naming the pill it replaces"],
};

/** An extension lists its own rows in `<ext>/web/viewtabs.json` ({"File.tsx": [count, why]}), so a
 *  private extension's sites never have to be named in this public file. */
function extensionRows() {
  const out = {};
  const ext = join(ROOT, "packages/extensions");
  for (const id of readdirSync(ext)) {
    const f = join(ext, id, "web", "viewtabs.json");
    if (!existsSync(f)) continue;
    for (const [file, row] of Object.entries(JSON.parse(readFileSync(f, "utf8")))) out[`packages/extensions/${id}/web/${file}`] = row;
  }
  return out;
}
Object.assign(ALLOWED, extensionRows());

function* walk(dir) {
  if (!existsSync(dir)) return;
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === "dist") continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* walk(p);
    else if (p.endsWith(".tsx")) yield p;
  }
}

function sources() {
  const dirs = [join(ROOT, "packages/web/src"), join(ROOT, "packages/vscode/webview")];
  const ext = join(ROOT, "packages/extensions");
  for (const id of readdirSync(ext)) dirs.push(join(ext, id, "web"));
  return dirs.flatMap((d) => [...walk(d)]);
}

test("every clears={false} pill is classified as not a view switch", () => {
  const seen = {};
  for (const p of sources()) {
    const n = (readFileSync(p, "utf8").match(/clears=\{false\}/g) ?? []).length;
    if (n) seen[relative(ROOT, p)] = n;
  }
  const errs = [];
  for (const [f, n] of Object.entries(seen)) {
    const row = ALLOWED[f];
    if (!row) errs.push(`${f}: ${n} new one-of-N pill(s). A switch to another view is <ViewTabs>; otherwise add a row with why it is not one.`);
    else if (n > row[0]) errs.push(`${f}: ${n} > ${row[0]}. A switch to another view is <ViewTabs>; otherwise raise the number with a reason.`);
    else if (n < row[0]) errs.push(`${f}: ${n} < ${row[0]}. Lower the number.`);
  }
  for (const f of Object.keys(ALLOWED)) if (!seen[f]) errs.push(`${f}: listed but has none — drop the row.`);
  assert.deepEqual(errs, []);
});

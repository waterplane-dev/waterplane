/**
 * The decision records (docs/decisions/<date>-<slug>.md, one file per decision; skill `decisions`):
 * read, checked for shape, and printed. No model call, and no index file on disk: the files are the
 * only source, so an overview can never disagree with them.
 *
 *   node tools/decisions.mjs [--all] [word …]   one line per live decision that contains every word
 *                                               (--all: superseded and dropped ones too)
 *
 * Checked: the file name, the title, the allowed words, that a reason and a rejected alternative are
 * there, and that `superseded-by` and any R-… or decision named in `affects` exist. NOT checked: whether
 * a reason is a good one, or whether an accepted record was reworded later.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DECIDERS, DECISION_KINDS, DECISION_STATUSES, parseDecision as parse } from "../packages/extensions/requirements/shared/decisions.mts";
import { readAll as readRequirements } from "./reqshape.mjs";

export { DECIDERS, DECISION_KINDS as KINDS, DECISION_STATUSES as STATUSES };
const NAME = /^\d{4}-\d{2}-\d{2}-[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** One record from its file name (without `.md`) and text, the text kept for the word search. */
export const parseDecision = (id, text) => ({ ...parse(id, text), text });

const refs = (s) => (s ?? "").split(",").map((x) => x.trim()).filter(Boolean);

/** Problems as `<id>: <sentence>`. `reqIds` = the requirement IDs that exist, or null: not checked. */
export function decisionProblems(list, reqIds) {
  const out = [];
  const byId = new Map(list.map((d) => [d.id, d]));
  for (const d of list) {
    const say = (s) => out.push(`${d.id}: ${s}`);
    const f = d.fields;
    if (!NAME.test(d.id)) say("the file name is not <yyyy-mm-dd>-<slug>.md");
    if (!d.title) say("no `# title` (the decision in one sentence)");
    for (const u of d.unknown) say(`unknown field "${u}"`);
    for (const [k, words] of [["status", DECISION_STATUSES], ["decided-by", DECIDERS], ["kind", DECISION_KINDS]])
      if (!words.includes(f[k])) say(`${k} is "${f[k] ?? ""}", not one of ${words.join("/")}`);
    if (!d.prose.Why) say("no `Why:` (write \"not recorded\" rather than guess)");
    if (!d.prose.Rejected) say("no `Rejected:` (nothing rejected means it is not a decision to record)");
    const by = f["superseded-by"];
    if (f.status === "superseded" && !by) say("superseded but no superseded-by");
    if (by && f.status !== "superseded") say(`superseded-by on a record that is ${f.status}`);
    if (by && (!byId.has(by) || by === d.id)) say(`superseded-by ${by}, which is not another record`);
    for (const r of refs(f.affects)) {
      if (/^R-/.test(r)) { if (reqIds && !reqIds.has(r)) say(`affects ${r}, which is not a requirement here`); }
      else if (NAME.test(r) && !byId.has(r)) say(`affects ${r}, which is not a record`);
    }
  }
  return out;
}

/** Every record under `<root>/docs/decisions`, newest first; none when the folder is absent (the public copy). */
export function readDecisions(root) {
  const dir = join(root, "docs", "decisions");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".md")).sort().reverse()
    .map((f) => parseDecision(f.slice(0, -3), readFileSync(join(dir, f), "utf8")));
}

/** The requirement IDs here, or null when this copy has no list. */
export function requirementIds(root) {
  return existsSync(join(root, "docs", "requirements")) ? new Set(readRequirements(root).map((i) => i.id)) : null;
}

/** The overview: live records (or all), each holding every word, ignoring case. */
export function overview(list, words = [], all = false) {
  const want = words.map((w) => w.toLowerCase());
  return list
    .filter((d) => all || d.fields.status === "accepted")
    .filter((d) => { const t = `${d.id}\n${d.text}`.toLowerCase(); return want.every((w) => t.includes(w)); })
    .map((d) => `${d.id} · ${d.fields.status} · ${d.fields["decided-by"]} · ${d.fields.kind} · ${d.title}`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const lines = overview(readDecisions(process.cwd()), args.filter((a) => a !== "--all"), args.includes("--all"));
  console.log(lines.join("\n") || "no matching decision");
}

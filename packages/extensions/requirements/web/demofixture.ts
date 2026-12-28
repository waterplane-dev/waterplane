/** Invented answers for `?demoPlugins` only (`sdk/demoPlugin.ts`): the layout and Back checks open both sheets on them. */
import type { DemoPlugin } from "@waterplane/sdk";
import { parseDecision } from "../shared/decisions.mts";
import type { DecisionList, ReqList, ReqSummary } from "../shared/methods.mts";

const ITEMS = [
  parseDecision("2026-11-20-sort-by-watering", `# Plants are sorted by when they next need water
- status: accepted
- decided-by: owner
- kind: product
- affects: src/list.ts

Why: the list is opened to find out what to water today.
Rejected: by name (every plant has to be read); by room (the same plant is looked for twice)
Revisit when: somebody has more than about fifty plants`),
  parseDecision("2026-11-12-one-json-file", `# The garden is saved as one JSON file
- status: accepted
- decided-by: agent
- kind: technical

Why: the whole garden is read at once, and a person can repair the file by hand.
Rejected: a database (one more thing to install for a few kilobytes)`),
  parseDecision("2026-11-02-sort-by-name", `# Plants are sorted by name
- status: superseded
- decided-by: agent
- kind: product
- superseded-by: 2026-11-20-sort-by-watering

Why: it was the simplest order to explain.
Rejected: the order they were added in (nobody remembers it)`),
];
const SUMMARY: ReqSummary = { setUp: false, built: false, requested: 0, total: 0, decisions: ITEMS.length };
const LIST: ReqList = {
  repoName: "todo-garden", setUp: false, scriptFound: true, lastRun: null, lastCostUsd: null, promptsBehind: null,
  commitsBehind: null, stalePrompts: 20, items: [], areas: [], commits: {}, decisions: ITEMS.length,
};
const DECISIONS: DecisionList = { items: ITEMS, parts: 1, version: "demo" };
const ok = <T>(result: T) => () => ({ ok: true, result });
/** One repo (trail-log) shows the sheet before its set-up, until "set up" is tapped; every other has the records. */
const BARE = "r3";
const setUpIn = new Set<string>();
const repoOf = (a: unknown) => String((a as { repo?: unknown } | null)?.repo ?? "");
const forRepo = <T extends { decisions: number }>(v: T) => (a: unknown) => ({ ok: true, result: repoOf(a) === BARE ? { ...v, decisions: 0 } : v });
const decisions = (a: unknown) => {
  const repo = repoOf(a);
  return repo === BARE ? ok<DecisionList>({ items: [], parts: 1, version: "none", setUp: setUpIn.has(repo) })() : ok({ ...DECISIONS, setUp: true })();
};
const setupDecisions = (a: unknown) => {
  setUpIn.add(repoOf(a));
  return ok({ applied: true, note: "wrote .claude/skills/decisions/SKILL.md, docs/decisions/README.md" })();
};

export const DEMO: DemoPlugin = { calls: { summary: forRepo(SUMMARY), list: forRepo(LIST), decisions, setupDecisions }, pushes: () => [] };

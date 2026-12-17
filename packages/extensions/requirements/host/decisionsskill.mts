/**
 * The skill a repo gets when its owner ticks "Decision records" on the set-up page: the same rules this
 * repo's own `.claude/skills/decisions/SKILL.md` follows, without the parts only waterplane has (its
 * search tool, its public allow-list). The phone reads the records through `decisions.mts`, so the
 * field names here are that parser's.
 */
export const DECISIONS_SKILL_REL = ".claude/skills/decisions/SKILL.md";
export const DECISIONS_DIR_REL = "docs/decisions";

export const DECISIONS_README = `# Decisions

One file per decision: why this repo is built the way it is, and what was turned down. The format is in
\`${DECISIONS_SKILL_REL}\`. They are read on the phone from the requirements sheet's *decisions* tab.
`;

export const DECISIONS_SKILL = `---
name: decisions
description: Why this repo is built the way it is — one file per decision under docs/decisions/, with the reason and what was rejected, taken by the owner or by an agent. Load before redesigning something, before reopening a settled choice, and when you have just picked one approach over a real alternative.
---

# Decision records

Requirements say WHAT is wanted; these say WHY it was done this way and what was turned down. Find
the ones that fit with \`grep -il <word> docs/decisions/*.md\` (or read the first line of each file)
and open only those. Never read the whole folder.

## When to write one

Only when **both** hold:

1. a real alternative was considered and rejected, and
2. somebody could sensibly reopen it later (it shapes structure, data, cost, security, or what a
   person sees).

Not a bug fix, a name, a wording, or the only way that works. Most commits have none. Your own
choices count as much as the owner's: that is half the point. In doubt, leave it out.

Write it when you decide, while you still know the reason, and commit it with the change. A
decision that leads to no change is committed on its own. A subagent that may not commit puts it
in its report. Never run a model over old transcripts to find more.

## The file

\`docs/decisions/<yyyy-mm-dd>-<slug>.md\`, under about 15 lines:

\`\`\`
# The decision in one sentence
- status: accepted
- decided-by: agent
- kind: technical
- affects: R-area-012, src/some/path

Why: the reason, in one to three sentences.
Rejected: the alternative (why not); another (why not)
Revisit when: what would change the answer
\`\`\`

- **status** — \`accepted\`, \`superseded\` (then \`- superseded-by: <file name without .md>\`), \`dropped\`.
- **decided-by** — \`owner\` only when the owner chose it or approved that exact choice. Everything
  else is \`agent\`, also when the owner asked for the feature around it.
- **kind** — \`technical\` (an architecture decision), \`product\` or \`business\`.
- **affects** (optional) — requirement IDs, other records, paths. \`Revisit when:\` is optional too.
- **Never invent a reason.** For an owner's decision, quote or closely follow their words; if none
  was given, write \`Why: not recorded\`.

## Changing one

- An accepted record is not reworded (a typo is fine). A new decision is a new file; the old one
  gets \`superseded\` and the link.
- **An owner's decision:** say that your plan goes against it and ask first.
- **An agent's decision:** you may replace it, with a new record that says what changed.
- A record can be out of date. If its reason no longer holds, say so instead of following it.
`;

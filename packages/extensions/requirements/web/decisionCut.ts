/**
 * The decisions sheet's cut, in ONE place, as `cut.ts` is for the requirements: the chips' numbers, the
 * rows and the "n of N" sentence all come from `matches`. Pure; node-tested (`decisionCut.test.mjs`).
 */
import type { Decision } from "../shared/decisions.mts";

export interface DecisionCut { by: string | null; kind: string | null }
export const NO_DECISION_CUT: DecisionCut = { by: null, kind: null };

/** THE predicate: who decided, what kind, and every typed word somewhere in the record. */
export function matches(d: Decision, cut: DecisionCut, q: string): boolean {
  if (cut.by && d.fields["decided-by"] !== cut.by) return false;
  if (cut.kind && d.fields.kind !== cut.kind) return false;
  const text = [d.id, d.title ?? "", ...Object.values(d.fields), ...Object.values(d.prose)].join(" ").toLowerCase();
  return q.trim().toLowerCase().split(/\s+/).every((w) => text.includes(w));
}

/** A chip counts what is left when IT is chosen, keeping the other axis and the search. */
export const bucket = (items: readonly Decision[], cut: DecisionCut, q: string, axis: keyof DecisionCut) => (k: string) =>
  ({ count: items.filter((d) => matches(d, { ...cut, [axis]: k }, q)).length });

/** What the cut leaves, against the uncut list; null when nothing is cut. */
export function cutWords(cut: DecisionCut, q: string, shown: number, all: number): string | null {
  const parts = [cut.by && deciderWord(cut.by), cut.kind, q.trim() && `“${q.trim()}”`].filter(Boolean);
  return parts.length ? [`${shown} of ${all}`, ...parts].join(" · ") : null;
}

/** The person reading is the owner. */
export const deciderWord = (by: string): string => (by === "owner" ? "by you" : by === "agent" ? "by the agent" : by);

/** "2026-12-15 · by you · technical", and the state only when the decision no longer stands. */
export function headWords(d: Decision): string {
  const { status, kind, "decided-by": by } = d.fields;
  return [d.id.slice(0, 10), by && deciderWord(by), kind, status === "superseded" ? "replaced" : status === "dropped" ? "dropped" : null]
    .filter(Boolean).join(" · ");
}

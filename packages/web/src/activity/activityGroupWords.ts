import type { ActivityBucket } from "./activityTypes.ts";
import { ACTIVITY_FILTERS } from "./activityFilters.ts";
import type { ActivityGroup } from "./activityTriage.ts";

/**
 * The words on a group's two counts, and the shortlist each one opens.
 *
 * A count is a filter: "1 more" opens exactly that one copy, and says which
 * chip it lives under, so the person knows where the tap goes before they make
 * it. `null` for a count of zero — no words, no tap.
 */
export function groupElsewhereWords(g: ActivityGroup): {
  ran: { text: string; focus: { keys: string[]; label: string } } | null;
  more: { text: string; focus: { keys: string[]; label: string } } | null;
} {
  const e = g.elsewhere;
  const label = (b: ActivityBucket) => ACTIVITY_FILTERS.find((f) => f.id === b)?.label ?? b;
  const where = e.otherBuckets.map(label).join(", ");
  return {
    ran: e.done > 0 ? {
      text: e.done === 1 ? "one of these already ran" : `${e.done} of these already ran`,
      focus: { keys: e.doneKeys, label: e.done === 1 ? "the copy of these words that already ran" : `the ${e.done} copies of these words that already ran` },
    } : null,
    more: e.other > 0 ? {
      text: `${e.other} more · ${where}`,
      focus: { keys: e.otherKeys, label: `the ${e.other === 1 ? "other copy" : `${e.other} other copies`} of these words (${where})` },
    } : null,
  };
}

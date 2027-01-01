/** One quiet line under the totals card, for a desktop that does not split its own calls by feature (`OwnSpendCard` does). Nothing when there are none. */
import type { MeterSummary } from "@waterplane/shared";
import { hostSpendWords } from "./hostSpendWords.ts";

export function HostSpendLine({ meter }: { meter: MeterSummary | null | undefined }) {
  const v = hostSpendWords(meter);
  if (!v) return null;
  return <div className="empty ts-caveat"><b>{v.lead}</b>: {v.text}.</div>;
}

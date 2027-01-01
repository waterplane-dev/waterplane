/** How often a rule repeats, in one wording for the list and the Send sheet. */
import { DAY_LABELS, type ScheduleRule } from "@waterplane/shared";

const WEEKDAYS = "1,2,3,4,5";

/** How often: "every week", "every weekday", "every Mon and Thu", "at every weekly reset". */
export function cadence(rule: ScheduleRule): string {
  if (rule.kind === "window") {
    const which = rule.periodId ? "budget" : rule.window === "weekly" ? "weekly" : "5-hour";
    return `${rule.edge === "before" ? "before" : "at"} every ${which} reset`;
  }
  const days = [...new Set(rule.days ?? [])].sort((a, b) => a - b);
  if (!days.length || days.length === 7) return "every day";
  if (days.length === 1) return "every week";
  if (days.join() === WEEKDAYS) return "every weekday";
  const names = days.map((d) => DAY_LABELS[d] ?? "?");
  return `every ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** ", every week" after a rule's next time, which alone reads like a single date. Nothing for what happens once. */
export const repeats = (r: ScheduleRule): string => (r.kind === "once" || r.oneShot ? "" : `, ${cadence(r)}`);

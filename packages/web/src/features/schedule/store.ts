/**
 * What the schedule feature holds. One writer: `actions.ts`.
 *
 * Rules are the desktop's (it owns the clock): nothing here works out a next time. **Seeded from the device cache,
 * never from `[]`**: "what runs tonight" is asked away from the desk, and "nothing" would be a false answer
 * (`packages/web/src/offlineLists.test.mjs` holds that line).
 */
import type { ScheduleEntry } from "@waterplane/shared";
import { createStore, useStore } from "../../sdk";
import { loadSchedulesSnap } from "../../localState";

export const schedules = createStore<ScheduleEntry[]>(loadSchedulesSnap().v);

/** The rule list as the host last said it (or as the cache remembers it). */
export function useSchedules(): ScheduleEntry[] {
  return useStore(schedules);
}

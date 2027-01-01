/** The one writer of the schedule feature's store. */
import type { ScheduleEntry } from "@waterplane/shared";
import { saveSchedulesSnap } from "../../localState";
import { schedules } from "./store";

/** `schedule.list`: the desktop's list, kept with the time it was confirmed. */
export function onScheduleList(entries: ScheduleEntry[]): void {
  schedules.set(entries);
  saveSchedulesSnap(entries);
}

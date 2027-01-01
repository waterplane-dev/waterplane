/** The rules a desktop starts work by on a clock, as it last said them. README.md says what this owns. */
import type { FeatureManifest } from "../../sdk";
import { onScheduleList } from "./actions";

export { useSchedules } from "./store";

export const manifest: FeatureManifest = {
  id: "schedule",
  messages: {
    "schedule.list": (msg) => onScheduleList(msg.entries),
  },
};

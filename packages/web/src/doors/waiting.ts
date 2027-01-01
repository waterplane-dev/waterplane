/**
 * Doors of the Backlog: one list, and a page each for what is not sent yet, one group and one item
 * (`features/waiting`, `waitingWork.ts`). The old ids `activity`, `queue`, `backlog`, `schedule` land on it
 * (`routing.ts` `waitingAlias`). The Home chips and the ☰ line are Home's doors (`home.ts`); the toolbar's are
 * the session's.
 */
import { TITLE } from "../sheetNames.ts";
import type { DoorArea } from "./types.ts";

const OLD = "an older name of the Backlog; a link or an extension that still says it lands there";

export const area: DoorArea = {
  doors: [
    // The send strip above the prompt bar: each state's button opens exactly the messages the strip counted.
    { label: "Backlog", from: "composer", to: "waiting", title: TITLE.waiting, task: "See or change what is waiting", taps: 1 },
  ],
  noDoor: {
    activity: OLD, queue: OLD, backlog: OLD, schedule: OLD,
    together: "opened by a question about one group (the card after a timed send, the backlog's check these N), whose words are the group's own",
  },
};

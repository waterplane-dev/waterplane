/** The demo's episodes: two invented projects and an invented week. Written the way the desktop's writer is asked to write. */
import type { AspectId } from "../shared/wire.mts";

export interface DemoChapter { readonly project: string; readonly aspect: AspectId; readonly title: string; readonly lines: readonly (readonly ["A" | "B", string])[] }

export const WEEK: readonly DemoChapter[] = [
  { project: "todo-garden", aspect: "built", title: "The garden list works in a cellar", lines: [
    ["A", "This episode is about one idea in two projects: nothing you typed may depend on a good connection. In the garden app that is now true for the whole list."],
    ["B", "What could I not do before?"],
    ["A", "Tick off a task in the cellar. The app asked the server first, and without an answer the tick jumped back. Now the tick is yours at once, and the server hears of it when it can be reached."],
    ["B", "And if two of us tick the same thing?"],
    ["A", "Then it is ticked. Each change carries the moment it was made, and the newer one wins for that one field, not for the whole task. So your new date and somebody else's tick both survive."],
    ["A", "One thing is still open. A task deleted on one phone and edited on another comes back. Nobody has decided yet which of the two should win."],
  ] },
  { project: "todo-garden", aspect: "technology", title: "Why a database moved onto the phone", lines: [
    ["A", "To keep the list without a server, the app needed a real store on the phone. The choice was between a plain file and a small database."],
    ["B", "A file sounds simpler. Why not the file?"],
    ["A", "Because the whole file is written again for every tick. With three hundred tasks that was slow enough to feel, and an app that is closed in the middle of it loses everything, not one line."],
    ["A", "The database is SQLite, a complete database that is one library inside the app, with no server behind it. It writes one row, and a write is either there or not there."],
    ["B", "What does it cost me?"],
    ["A", "The app is about one megabyte bigger, and every change of the task's shape now needs a small step that converts the old rows. The first of those steps is written; it has not met an old installation yet."],
  ] },
  { project: "todo-garden", aspect: "security", title: "A shared list was only as secret as its number", lines: [
    ["A", "You can share a list with a link. That link ended in the list's number, and the numbers were counted up by one."],
    ["B", "So anyone could count."],
    ["A", "Yes. Somebody with one link could try the next number and read a stranger's list. There is no sign in the records that it happened, but the records only go back two weeks."],
    ["A", "A link now ends in a long random word, and it can be taken back. The old links stopped working, on purpose, so you may be asked for new ones."],
  ] },
  { project: "tide-tables", aspect: "decisions", title: "The tide is computed on the phone now", lines: [
    ["A", "The second project had the same need from the other side. The tide tables came from a service, and at the beach there was often no connection."],
    ["B", "Could you not simply keep the last answer?"],
    ["A", "That was the first version. But an answer is for one harbour and seven days, and people walk on to the next bay. So the phone now computes the tide itself, from about thirty numbers per harbour."],
    ["B", "Is that as good as the service?"],
    ["A", "For the time of high water it was within four minutes on every harbour that was compared. For the height it can be wrong by a hand's width when the wind pushes the water, and the app now says so beside the number."],
    ["A", "What was given up is the storm warning. That one still needs the service, and without a connection the app says that it does not know."],
  ] },
  { project: "tide-tables", aspect: "challenges", title: "An hour that happened twice", lines: [
    ["A", "The hard part was not the tide, it was the clock. For one night in October every table was wrong by an hour."],
    ["B", "Because of winter time?"],
    ["A", "Because of the hour that comes twice. The app counted in local time, and that night two different moments have the same name. The insight was to count in one steady time everywhere, and to turn it into local time only at the last step, when it is shown."],
    ["A", "Now a table can no longer be an hour off, because nothing before the screen knows what an hour is called."],
  ] },
];
export const WEEK_TITLE = "Nothing typed is lost, and an hour that came twice";
export const WEEK_OPEN = [
  "Decide who wins when one phone deletes a task that another one edited.",
  "Tell the people you share a list with that they need a new link.",
];

export const DEEPER: DemoChapter = { project: "", aspect: "built", title: "", lines: [
  ["A", "Think of a paper list with a second sheet behind it. The first sheet is what you see. The second one holds every change that the server has not heard of, in the order you made them."],
  ["B", "And when the connection is back?"],
  ["A", "The second sheet is read out from the top, one change at a time, and a change is crossed out only when the server has said that it has it. If the connection drops in between, the same change is sent again, and the server knows it by its number, so it counts once."],
  ["A", "The other way would have been to send the whole list each time. That is less to build, but it would have overwritten what somebody else did in the meantime."],
] };

/** What the two say to any question that is asked while listening. */
export const ANSWER: DemoChapter = { project: "", aspect: "built", title: "What happens to a tick that never gets out", lines: [
  ["B", "So what happens to a tick that never reaches the server?"],
  ["A", "It stays on the phone and waits, for as long as it takes. There is no moment at which the app gives up on it."],
  ["B", "Even when I restart the phone?"],
  ["A", "Yes. The waiting changes are in the same database as the list, so a restart changes nothing. Only removing the app would lose them, and it warns you before that."],
] };

export const OLDER: readonly { readonly title: string; readonly days: number; readonly take: number }[] = [
  { title: "Reminders that wait until you are home", days: 3, take: 3 },
  { title: "Fewer screens, and one search for all of them", days: 8, take: 4 },
];

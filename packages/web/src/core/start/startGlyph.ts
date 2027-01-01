/** The icon of what a tap will do: on the start box's button and on each line of its "more ways". */
import { CalendarClock, ChevronDown, Hammer, Hourglass, Inbox, PanelTopOpen, Play, SendHorizontal, type LucideIcon } from "lucide-react";
import type { StartPlan } from "./startPlan.ts";

const GLYPH: Record<"now" | "later" | "free" | StartPlan["do"], LucideIcon> = {
  now: Play, later: CalendarClock, free: Hourglass, send: SendHorizontal, backlog: Inbox, open: PanelTopOpen, builds: Hammer, sheet: CalendarClock, pick: ChevronDown, wait: Hourglass,
};
export function glyphOf(p: StartPlan): LucideIcon {
  if (p.do !== "send") return GLYPH[p.do];
  if (p.intent.target.kind === "shell") return Hammer;
  if (p.intent.when.kind === "idle") return Hourglass;
  if (p.intent.when.kind !== "now") return CalendarClock;
  return p.intent.target.kind === "session" ? SendHorizontal : Play;
}

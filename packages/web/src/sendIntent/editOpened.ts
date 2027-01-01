/**
 * **What the Send sheet was opened ON**: an item that waits, a rule that repeats, or a message still on this phone,
 * as the answers the sheet shows. A change is a difference against these (`editChanges`). Pure, no React.
 */
import { DEFAULT_GRACE_MIN, itemHeadline, typedName, type Intent, type ItemCategory, type ItemValue, type LaunchOpts } from "@waterplane/shared";
import type { SendTarget, SendWhen } from "./sendTypes.ts";

/** The *Details* row: what an item is called and judged. `""` is "nobody said". */
export interface ItemDetails {
  name: string; category: ItemCategory | "";
  estimate: string;
  value: ItemValue | "";
}

/** The answers the sheet opened with, when they can't be read off an `Intent`. */
export interface OpenedOn {
  prompts: string[];
  target: SendTarget;
  when: SendWhen;
  /** Absent: this kind has no such answer, so it can't differ. */
  sequential?: boolean;
}

/** The sheet is open ON something that waits. */
export type SendEdit = { /** Opened by a control about its time: the When row starts unfolded. */ openWhen?: boolean } & (
  /** An item of the backlog, as it was when the sheet opened: a save sends only what differs from THIS, so a field
   *  nobody touched is never written back over something newer. */
  | { kind: "item"; row: Intent }
  /** A rule that repeats (or a sweep with a time). `id` is the rule's and its intent's. */
  | { kind: "rule"; id: string; was: OpenedOn }
  /** A message still on this phone; `id` is its ackId. `sends`: it goes nowhere by itself (it failed, or its session
   *  has closed), so a save is always a new send. */
  | { kind: "unsent"; id: string; was: OpenedOn; sends?: true });
export type ItemEdit = Extract<SendEdit, { kind: "item" }>;
export type UnsentEdit = Extract<SendEdit, { kind: "unsent" }>;

export const itemSteps = (i: Intent): string[] => (i.payload.kind === "prompt" ? i.payload.steps : []);

/** What the item waits for NOW. The hold wins over the trigger, as it does on the desktop. */
export function whenOf(i: Intent): SendWhen {
  if (i.manual) return { kind: "held" };
  const t = i.trigger;
  if (t.kind === "at") {
    return {
      kind: "at", rule: t.rule, graceMin: t.graceMin ?? DEFAULT_GRACE_MIN,
      name: i.label || typedName(i.title, itemSteps(i)[0] ?? "") || undefined,
      waitUntilFree: i.serial === true && i.holdForHost === true ? true : undefined,
    };
  }
  if (t.kind === "after") return { kind: "after", id: t.id, title: t.title, onlyIfOk: t.onlyIfOk };
  // Files on their way and a usage window wait like `idle`; unchanged, the item keeps its own trigger.
  return { kind: t.kind === "now" ? "now" : "idle" };
}

/** Where it goes, with every answer the To row can show, so an untouched one is told from a cleared one. */
export function targetOf(i: Intent): SendTarget {
  if (i.target.kind === "session") return { kind: "session", sessionId: i.target.sessionId, cwd: i.cwd };
  return {
    kind: "repo", cwd: i.cwd,
    ...(i.resume ? { resume: true } : {}),
    ...(typeof i.closeWhenDone === "boolean" ? { closeWhenDone: i.closeWhenDone } : {}),
    ...(i.flagWhenDone ? { flagWhenDone: true } : {}),
    ...(i.budget ? { budget: i.budget } : {}),
    ...(i.launch ? { launch: i.launch as LaunchOpts } : {}),
  };
}

/** What the item is called and judged. The name is the one its row shows (`itemHeadline`). */
export function detailsOf(i: Intent): ItemDetails {
  return {
    name: itemHeadline({ label: i.label, text: itemSteps(i)[0] ?? "", headline: i.headline }) ?? "",
    category: i.category ?? "", estimate: i.estimate ?? "", value: i.value ?? "",
  };
}

/** The answers a save is compared with, whichever kind it is. Only an item has details. */
export function openedOn(e: SendEdit): OpenedOn & { details: ItemDetails | null } {
  return e.kind === "item"
    ? { prompts: itemSteps(e.row), target: targetOf(e.row), when: whenOf(e.row), details: detailsOf(e.row) }
    : { ...e.was, details: null };
}

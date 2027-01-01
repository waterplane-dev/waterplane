/**
 * **The Send sheet opened ON something that waits** (`editOpened.ts`): what a save changes, and every sentence the
 * sheet says about it. Pure, no React.
 *
 * A save is a DIFFERENCE. The sheet draws the item's whole decision, and an answer nobody touched is not sent
 * back, so correcting a word cannot start the item, take its hold or its name off, or point it somewhere else.
 */
import { whenAt } from "../waiting/times.ts";
import { afterWords, categoryLabel, clockKey, isTimedWorkRow, typedName, describeRule, type Intent } from "@waterplane/shared";
import type { SendIntent, SendTarget, SendWhen } from "./sendTypes.ts";
import { clockBlocker, EMPTY_PROMPT_BLOCKER, sendBlocker, whenRoute } from "./sendLabels.ts";
export * from "./editOpened.ts";
import { detailsOf, itemSteps, openedOn, whenOf, type ItemDetails, type ItemEdit, type SendEdit } from "./editOpened.ts";

/** Can an edit land on this item? It waits, or its time passed and a new one brings it back (the host's `update()`). */
export function itemEditable(i: Intent): boolean {
  return i.state === "queued" || i.state === "blocked" || (i.state === "failed" && isTimedWorkRow(i));
}

/** The Details row's closed line: what is set, in the row's own words. */
export function detailsWords(d: ItemDetails): string {
  return [d.name.trim(), d.category && categoryLabel(d.category), d.estimate.trim(), d.value && `${d.value} value`]
    .filter(Boolean).join(" · ") || "no name, kind, estimate or value";
}

/** The line under the Name field: whose name it is, and what changing or emptying it does. */
export function nameHint(row: Intent, name: string): string {
  if (!name.trim()) return "Without a name the item shows its first words, and the app may suggest one.";
  return name.trim() === detailsOf(row).name && row.headlineBy !== "hand" && !typedName(row.label, itemSteps(row)[0] ?? "", 40)
    ? "The app suggested this name. Change it and it is yours."
    : "Your name stays. Empty it for a suggested one.";
}

export function sameWhen(a: SendWhen, b: SendWhen): boolean {
  if (a.kind === "at" && b.kind === "at") {
    return clockKey(a.rule, a.graceMin) === clockKey(b.rule, b.graceMin) && !!a.waitUntilFree === !!b.waitUntilFree;
  }
  if (a.kind === "after" && b.kind === "after") return a.id === b.id && !!a.onlyIfOk === !!b.onlyIfOk;
  return a.kind === b.kind;
}

/** Everything about "where" but the budget, which is saved by itself. */
const aim = (t: SendTarget): string => JSON.stringify(t.kind === "session" ? [t.sessionId]
  : t.kind === "repo" ? [t.cwd, !!t.resume, t.closeWhenDone ?? null, !!t.flagWhenDone, t.launch ?? null]
    : t.kind === "repos" ? [[...t.dirs].sort(), !!t.flagWhenDone, t.launch ?? null] : t);
const cap = (t: SendTarget): string => JSON.stringify((t.kind === "repo" || t.kind === "repos" ? t.budget : undefined) ?? null);

/** A rule's name is part of its time row; an item's is in its details. */
const ruleName = (w: SendWhen): string => (w.kind === "at" ? (w.name ?? "").trim() : "");

export interface EditChanges { words: boolean; when: boolean; target: boolean; budget: boolean; details: (keyof ItemDetails)[] }

/** What the person changed, against what the sheet opened on. The one notion of "changed": the save, the question on
 *  leaving and the footer all read it. */
export function editChanges(i: SendIntent, edit: SendEdit): EditChanges {
  const was = openedOn(edit), said = was.details, is = i.details ?? said;
  const trim = (s: string[]): string => s.map((p) => p.trim()).filter(Boolean).join("\f");
  return {
    words: trim(i.prompts) !== trim(was.prompts),
    when: !sameWhen(i.when, was.when),
    target: aim(i.target) !== aim(was.target) || (was.sequential !== undefined && was.sequential !== i.sequential),
    // A session has its own budget, so a move into one is no change of this one.
    budget: i.target.kind !== "session" && cap(i.target) !== cap(was.target),
    details: said && is ? (Object.keys(said) as (keyof ItemDetails)[]).filter((k) => is[k].trim() !== said[k].trim())
      : ruleName(i.when) !== ruleName(was.when) ? ["name"] : [],
  };
}
export const editTouched = (c: EditChanges): boolean => c.words || c.when || c.target || c.budget || c.details.length > 0;

export const EDIT_OFFLINE = "No connection, and the item is on the desktop. Your changes stay here until you can save.";
export const EDIT_OLD_DESKTOP = "This desktop runs an older version that can't save changes to an item. Update it, then save. Your changes stay here.";
export const EDIT_GONE = "This item is no longer waiting, so it can't be changed. Copy your words if you still need them.";
export const EDIT_STARTED = "This item has started, so it can't be changed any more.";
export const EDIT_SWEEP = "An item runs in one repo. Use Fan out for several.";
export const EDIT_RULE_TIME = "This rule is not on the desktop right now, so it keeps a time. Pick one.";
export const EDIT_NOTHING = "Nothing was changed.";

/** Why an item cannot be saved, in words on the button's place. `live` is the item as the desktop has it now. */
export function editBlocker(i: SendIntent, edit: ItemEdit, live: Intent | null, preview: number | null, desk: { online: boolean; edits: boolean }): string | null {
  if (!desk.online) return EDIT_OFFLINE;
  if (!desk.edits) return EDIT_OLD_DESKTOP;
  if (live?.state === "starting" || live?.state === "running") return EDIT_STARTED;
  if (!live || !itemEditable(live)) return EDIT_GONE;
  if (!i.prompts.some((p) => p.trim())) return EMPTY_PROMPT_BLOCKER;
  if (i.target.kind === "repos" || i.target.kind === "shell") return EDIT_SWEEP;
  if (i.target.kind === "session" ? !i.target.sessionId : !i.target.cwd) return "Pick where it goes.";
  // A time that passed while the item waits for something else is not this edit's business, unless it is the answer being saved.
  if (live.state !== "failed" && sameWhen(i.when, whenOf(edit.row))) return null;
  if (clockBlocker(i.when, preview)) return "That time has passed. Pick another.";
  if (i.when.kind === "after" && !i.when.id) return "Pick the item it waits for.";
  return null;
}

/** The same for a rule. Its save waits on this phone for the desktop, as it always did; only one that takes the repeat
 *  away changes the rule in place, and that needs the desktop now. */
export function ruleBlocker(i: SendIntent, live: Intent | null, preview: number | null, online: boolean): string | null {
  const why = sendBlocker(i, preview, live);
  if (why) return why;
  // Without the rule in hand such a save would leave it armed beside a second copy of its words.
  if (!live && i.when.kind !== "at") return EDIT_RULE_TIME;
  return !online && whenRoute(i, live).kind === "patch" ? EDIT_OFFLINE : null;
}

/** An item whose time passed is brought back by a time alone, so its button always names one. */
const keepsTime = (i: SendIntent, edit: SendEdit): boolean =>
  !(edit.kind === "item" && edit.row.state === "failed") && sameWhen(i.when, openedOn(edit).when);

const atWords = (w: Extract<SendWhen, { kind: "at" }>, preview: number | null): string => (preview != null ? whenAt(preview, Date.now()) : describeRule(w.rule));

/** The button: only "Save" while the time stays as it is, else the new time in the same words as its row. */
export function editLabel(i: SendIntent, edit: SendEdit, preview: number | null): string {
  if (keepsTime(i, edit)) return "Save";
  // closed: the sheet's own answer, never off the wire
  switch (i.when.kind) {
    case "now": return "Save and start now";
    case "idle": return "Save for when it's free";
    case "at": return `Save for ${atWords(i.when, preview)}`;
    case "after": return `Save for ${afterWords(i.when.title, i.when.onlyIfOk)}`;
    case "held": return "Save and wait for my tap";
  }
}

/** The receipt. It says the item is the SAME one, which nothing on the screen after it can show. */
export function editToast(i: SendIntent, edit: ItemEdit, c: EditChanges, preview: number | null): string {
  if (!editTouched(c) && edit.row.state !== "failed") return EDIT_NOTHING;
  if (!c.when && edit.row.state !== "failed") return i.when.kind === "held" ? "Saved. The same item, and it still waits for your tap." : "Saved. The same item, and its time did not change.";
  // closed: the sheet's own answer, never off the wire
  switch (i.when.kind) {
    case "now": return "Saved. The same item, and it starts as soon as the desktop can take it.";
    case "idle": return "Saved. The same item, and it starts by itself when it's free.";
    case "at": return `Saved. The same item, for ${atWords(i.when, preview)}.`;
    case "after": return `Saved. The same item, and it starts ${afterWords(i.when.title, i.when.onlyIfOk)}.`;
    case "held": return "Saved. The same item, and it waits for your tap.";
  }
}

export const EDIT_WAITS = "Not confirmed yet. Your changes are kept and reach the desktop when it answers.";
export const EDIT_SAVED = "Your changes to the item are saved.";
/** The desktop refused the save: why, and where the words are. `kept` is the rescue's own sentence. */
export function editRefusedToast(reason: string | undefined, kept: string | null): string {
  return `Not saved: ${(reason || "the desktop refused it").trim().replace(/\.$/, "")}.${kept ? ` Your words are ${kept}.` : ""}`;
}

export const EDIT_LEAVE_ASK = {
  title: "Leave without saving?",
  lines: ["Your changes to this item are not saved. The item stays as it was."],
  confirmLabel: "Leave", cancelLabel: "Keep editing",
};
/** On the To row, when the session an item was meant for has closed. */
export const EDIT_SESSION_CLOSED = "The session this item was for has closed. Pick another one, or a new session.";

/** The line over the words. A waiting item needs none. */
export function editOrigin(i: Intent): string | undefined {
  if (i.state === "failed" && isTimedWorkRow(i)) return "This item did not run. Give it a new time and it waits again.";
  if (i.state === "failed") return "This item did not run. Sending makes a new item, and the old one stays as it is.";
  if (i.state === "canceled") return "This item was called off. Sending makes a new item, and the old one stays as it is.";
  if (i.state === "done") return "This item is done. Sending makes a new item, and the old one stays as it is.";
  return undefined;
}

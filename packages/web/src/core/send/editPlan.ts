/**
 * **The one message that saves an edited item** — the pure half of `useSend.tsx`'s edit arm.
 *
 * Only what the person changed is stated (`editChanges`). It is ONE frame, so the desktop takes the edit whole or
 * refuses it whole: the words, the place and the time are the `patch`, what the item is called and judged and its
 * session's cap are the `details`, which the desktop writes after them in the same breath.
 *
 * Pure: no React, no socket. Imports carry `.ts` for `node --test` (`editPlan.test.mjs`).
 */
import { ruleRecurs, typedName, type ClientMessage, type Intent, type IntentPatch, type ItemDetailsPatch, type LaunchOpts } from "@waterplane/shared";
import { editChanges, itemSteps, targetOf, type EditChanges, type ItemEdit, type SendIntent, type SendWhen } from "../../sendIntent.ts";

type Wire = (o: LaunchOpts) => LaunchOpts;
export type EditOp = Extract<ClientMessage, { t: "intent.update" }>;

/**
 * The label and title that follow the words: a name somebody gave the item stays, and only the app's own slice of
 * the OLD words is cut again from the new ones.
 */
export function derivedNames(row: Intent, first: string, named = false): Pick<IntentPatch, "label" | "title"> {
  const old = itemSteps(row)[0] ?? "";
  return {
    // Named in this same save: the details have the label.
    ...(!named && row.label && !typedName(row.label, old, 40) ? { label: first.slice(0, 40) } : {}),
    ...(row.title && !typedName(row.title, old) ? { title: first.slice(0, 120) } : {}),
  };
}

/**
 * The new time, and what it does to the hold. `pinned` (past the automatic-work switch) is for an item let go, one
 * sent to a session, and one told to start by itself: a clock on a repo item waits for that switch, as it does when
 * it is sent with one.
 */
export function whenPatch(w: SendWhen, row: Intent, toSession = row.target.kind === "session"): IntentPatch {
  if (w.kind === "held") return { trigger: { kind: "idle" }, manual: true };
  return {
    trigger: w.kind === "at" ? { kind: "at", rule: w.rule, graceMin: w.graceMin }
      : w.kind === "after" ? { kind: "after", id: w.id, onlyIfOk: w.onlyIfOk, title: w.title }
        : { kind: w.kind },
    ...(w.kind === "at" ? holdPatch(w) : {}),
    ...(row.manual ? { manual: false } : {}),
    ...(row.manual || toSession || w.kind !== "at" ? { pinned: true } : {}),
  };
}

/** *hold until the desktop is free* is two gates, set together (`scheduleToIntent`): this repo and the whole desktop.
 *  Taken off, it leaves an item that is one at a time in its repo as it is. */
export const holdPatch = (w: Extract<SendWhen, { kind: "at" }>): IntentPatch =>
  (w.waitUntilFree ? { holdForHost: true, serial: true } : { holdForHost: false });

export function editOp(i: SendIntent, edit: ItemEdit, wireLaunch: Wire): { op: EditOp | null; changes: EditChanges } {
  const { row } = edit;
  const c = editChanges(i, edit);
  const steps = i.prompts.map((p) => p.trim()).filter(Boolean);
  const first = steps[0] ?? "";

  const d = i.details;
  const named = !!d && c.details.includes("name");
  // The item's own opening words are not a name: the desktop refuses them as one, and the item shows them anyway.
  const name = named ? typedName(d.name, first, 40) ?? "" : "";
  const said: ItemDetailsPatch = {
    // Both fields: `label` names the item in its list and the session it opens, `headline` everywhere else.
    ...(named ? { label: name, headline: name } : {}),
    ...(d && c.details.includes("category") ? { category: d.category } : {}),
    ...(d && c.details.includes("estimate") ? { estimate: d.estimate.trim() } : {}),
    ...(d && c.details.includes("value") ? { value: d.value } : {}),
    // `null` takes the cap off.
    ...(c.budget ? { budget: (i.target.kind === "repo" ? i.target.budget : undefined) ?? null } : {}),
  };

  const t = i.target, was = targetOf(row);
  // An item whose time passed is brought back only by a time, so it is always stated there.
  const when = c.when || row.state === "failed" ? whenPatch(i.when, row, t.kind === "session") : {};
  const recurs = i.when.kind === "at" && c.when && ruleRecurs(i.when.rule);
  const patch: IntentPatch = {
    ...(c.words ? { payload: { kind: "prompt", steps }, ...derivedNames(row, first, named) } : {}),
    ...when,
    // A rule that repeats becomes a schedule, whose card is titled by this field.
    ...(recurs && !row.title ? { title: (name || first).slice(0, 120) } : {}),
    ...(c.target && t.kind === "session" ? { target: { kind: "session", sessionId: t.sessionId }, cwd: t.cwd } : {}),
    ...(c.target && t.kind === "repo" ? {
      ...(was.kind !== "repo" ? { target: { kind: "repo" } } : {}),
      cwd: t.cwd,
      resume: !!t.resume,
      closeWhenDone: t.closeWhenDone ?? null,
      flagWhenDone: t.flagWhenDone ?? null,
      launch: t.launch ? wireLaunch(t.launch) : null,
    } : {}),
  };
  const details = Object.keys(said).length ? { details: said } : null;
  return { op: details || Object.keys(patch).length ? { t: "intent.update", id: row.id, patch, ...details } : null, changes: c };
}

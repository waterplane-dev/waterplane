/**
 * **Unsaved changes to something that waits, kept on disk.** The Send sheet's words are a draft that any other sheet
 * takes over, and its where, when and details were only in memory: a reload, or another item opened over it, lost
 * them. They are kept per item while they differ from it, and put back when the sheet opens on that item again.
 */
import { editChanges, editTouched, openedOn, type SendEdit, type SendIntent, type SendResume, type SendSeed } from "../../sendIntent.ts";
import { LS, lsJson, lsSetJson } from "../../storage.ts";

export const RESTORED_EDIT_TOAST = "Your changes are back. They are not saved yet.";

/** The sheet's answers, and what the thing said when they were given: only what differs is the person's. */
type Parked = SendIntent & Pick<SendResume, "kept" | "parkedAt"> & { was: ReturnType<typeof openedOn> };

const keyOf = (e: SendEdit): string => `${e.kind}:${e.kind === "item" ? e.row.id : e.id}`;
const all = (): Record<string, Parked> => lsJson<Record<string, Parked>>(LS.sendEdits, {});
const put = (key: string, value: Parked | null): void => {
  const m = all();
  if (value) m[key] = value;
  else if (key in m) delete m[key];
  else return;
  lsSetJson(LS.sendEdits, m);
};

/** Called on every change in the sheet: kept while something differs, dropped once nothing does. */
export function parkEdit(edit: SendEdit, now: SendIntent & Pick<SendResume, "kept" | "parkedAt">): void {
  put(keyOf(edit), editTouched(editChanges(now, edit)) ? { ...now, was: openedOn(edit) } : null);
}

/** Saved, discarded, or left on purpose. */
export const dropParkedEdit = (edit: SendEdit): void => put(keyOf(edit), null);

const same = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b);

/**
 * The words and answers to open `seed` with, or null. An answer the person never changed is the thing's own as it is
 * now, so a change made to it elsewhere in the meantime is not saved back over.
 */
export function restoreEdit(seed: SendSeed): { prompts: string[]; resume: SendResume } | null {
  const edit = seed.edit, p = edit && all()[keyOf(edit)];
  if (!edit || !p) return null;
  const now = openedOn(edit);
  const mine = <T>(said: T, then: T, fresh: T): T => (same(said, then) ? fresh : said);
  const details = p.details && p.was.details && now.details
    ? {
        name: mine(p.details.name, p.was.details.name, now.details.name),
        category: mine(p.details.category, p.was.details.category, now.details.category),
        estimate: mine(p.details.estimate, p.was.details.estimate, now.details.estimate),
        value: mine(p.details.value, p.was.details.value, now.details.value),
      }
    : undefined;
  return {
    prompts: mine(p.prompts, p.was.prompts, seed.prompts ?? now.prompts),
    resume: {
      target: mine(p.target, p.was.target, seed.target ?? now.target),
      when: mine(p.when, p.was.when, seed.when ?? now.when),
      sequential: mine(p.sequential, !!p.was.sequential, !!seed.sequential),
      details, kept: p.kept, parkedAt: p.parkedAt,
    },
  };
}

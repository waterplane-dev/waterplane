import { createStore, type Store } from "../sdk/store.ts";

/** An address another app of this phone hands over (`AloneOptions.offered`). It stands in the field to be read; only the person connects. */
export type Offered = Store<string | null>;
export const NONE: Offered = createStore<string | null>(null);
export const OFFERED_NOTE = "This address came from another app on this phone. Check it, then tap Connect.";
/** What becomes of an offered address: into an empty field, beside words that stand there already, nowhere once there is a desktop. */
export function offerCase(at: string | null, text: string, desktop: boolean): "fill" | "beside" | "there" | null {
  if (!at || desktop) return null;
  return !text.trim() ? "fill" : text === at ? "there" : "beside";
}

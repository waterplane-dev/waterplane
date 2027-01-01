/**
 * What a feature adds to the Send sheet while it is open ON something that waits: the line over the words, a fourth
 * fold and the footer's verbs. The sheet imports no feature (`local/feature-boundary`), so one hands them over at boot,
 * as `peersSlot.ts` does. Empty ⇒ the sheet is as it is without them.
 */
import type { ComponentType } from "react";
import type { LucideIcon } from "lucide-react";
import { createStore, useStore } from "./sdk/store.ts";

/** What the sheet is open on. `id`: an `Intent`'s; a rule's (its intent has the same one); an `OutboxEntry`'s ackId. */
export interface ItemRef { kind: "item" | "rule" | "unsent"; id: string }

/** `leave` closes the sheet as its arrow does: with changes it asks first. */
export interface ItemPartProps { item: ItemRef; leave(): void }
/** `unsaved`: something was changed and not saved, so nothing may act on the item as it is saved. */
export interface ItemMoreProps extends ItemPartProps { unsaved: boolean }

/** One footer button. They stand there only while nothing was changed, so none has words to save first. */
export interface ItemVerb {
  id: string;
  label: string;
  icon: LucideIcon;
  /** `main`: the filled one, at the right. `danger`: red. */
  tone: "main" | "plain" | "danger";
  /** Asks on the button itself; the second tap runs it. */
  confirm?: string;
  /** Why it can't run. Drawn as text in the button's place, never as a grey button. */
  blocked?: string;
  /** It opens a sheet over this one: this one stays, for Back to return to. */
  over?: boolean;
  /** The sheet closes after it, unless `over`. `false`: nothing was done (and it said why), so the sheet stays. */
  run(): boolean | void;
}

export interface ItemParts {
  /** The one reason line over the words. Draws nothing when there is no reason. */
  Top: ComponentType<ItemPartProps>;
  /** The open fold "More", under the others. */
  More: ComponentType<ItemMoreProps>;
  /** What the closed fold says, or null: no fold. Read on every draw of the sheet, as `foot` is. */
  moreWords(item: ItemRef): string | null;
  /** Up to three. None ⇒ the sheet's own cancel and Save. */
  foot(item: ItemRef): ItemVerb[];
}

const slot = createStore<ItemParts | null>(null);

export const setItemSlot = (parts: ItemParts | null): void => slot.set(parts);
export const useItemSlot = (): ItemParts | null => useStore(slot);

/** The footer's verbs, or none for cancel and Save: the first change swaps them, and undoing it swaps them back. `busy`
 *  is a picked file on its way into the words, which is a change already. */
export const footVerbs = (parts: ItemParts | null, item: ItemRef | null, touched: boolean, busy: boolean): ItemVerb[] =>
  (parts && item && !touched && !busy ? parts.foot(item).slice(0, 3) : []);

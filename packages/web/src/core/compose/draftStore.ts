/**
 * The compose box's text: one store, ONE draft per page.
 *
 * `useComposeDraft` has ONE call site (App), so there is one draft per page,
 * not one per hook instance; `compose.test.mjs` pins that. A second call site
 * would share this text, which is the point of the store, but it is a decision
 * for a person, not a drive-by.
 *
 * **One writer rule.** Text goes in only through `useComposeDraft`'s
 * `setCompose` (this store's `set`, an updater is accepted). Nothing else
 * imports `composeDraftStore` to write, and every `setCompose("")` still sits
 * after the accept that took the words (`local/no-draft-clobber`).
 *
 * `composeNow` is the read-only view dictation and the queue's upload
 * finalizers read. It is current the moment `setCompose` returns, not one
 * render later: held dictation that lands between a keystroke and the next
 * render appends onto the newest text, never an older one.
 */
import { createStore } from "../../sdk/store.ts";

// The dev server's hot update re-runs this module: the box keeps its words
// across it rather than starting empty (and then saving the empty box).
const hot = import.meta.hot;
export const composeDraftStore = createStore<string>((hot?.data?.draft as string | undefined) ?? "");
hot?.dispose((d) => { d.draft = composeDraftStore.get(); });

/** A session draft that now has another home (`keep/keepThings.ts`): the box still showing it lets go (`useCompose`), or its next change saves it again. */
export const draftMoved = createStore<{ id: string; text: string } | null>(null);

/** The box's current text, read at call time. Read-only: there is no setter. */
export const composeNow: { readonly current: string } = {
  get current() { return composeDraftStore.get(); },
};

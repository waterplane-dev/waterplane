/**
 * What the Backlog screen holds. One writer each: `nav.ts` writes the place, `keepActions.ts` the pace and the kept list.
 */
import type { Intent, WeekBurnStatus } from "@waterplane/shared";
import { createStore } from "../../sdk";
import { LIST_PLACE, type Place } from "./placeLogic";

/** Where the screen is: the repo picked, and the pages from the one it was opened on to the one on top. */
export const place = createStore<Place>(LIST_PLACE);

/** The usage pace as the desktop last said it ("use up the week"); null = not read yet. */
export const pace = createStore<WeekBurnStatus | null>(null);

/** The desktop's work as this phone last saved it, for a start without a connection. */
export const keptIntents = createStore<readonly Intent[] | null>(null);

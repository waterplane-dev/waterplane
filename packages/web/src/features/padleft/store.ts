/** What could not leave the retired pad. Written only by `setPadLeft` (`actions.ts`), for the mover (`core/queue/usePadMove.ts`). */
import type { PadNote } from "@waterplane/shared";
import { createStore } from "../../sdk";

export interface LeftNote { key: string; note: PadNote; why: string }
/** `unread`: the text of a pad that could not be read as notes. */
export interface PadLeft { notes: readonly LeftNote[]; unread: string | null }

export const padLeft = createStore<PadLeft>({ notes: [], unread: null });

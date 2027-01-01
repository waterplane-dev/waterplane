/**
 * The host's halt latch, as `halt.state` says it, and the list of what a halt
 * would end, as `halt.preview` says it. ONE writer: `actions.ts`. The latch
 * starts OFF until the host has said — a phone that has not heard yet must not
 * draw a banner claiming everything is stopped.
 */
import { HALT_OFF, type HaltPreview, type HaltState } from "@waterplane/shared";
import { createStore, useStore } from "../../sdk";

export const haltStore = createStore<HaltState>({ ...HALT_OFF });

export function useHalt(): HaltState {
  return useStore(haltStore);
}

/** `list` null: not answered (yet). `unsent`: the question never left the phone. */
export const previewStore = createStore<{ list: HaltPreview | null; unsent: boolean }>({ list: null, unsent: false });

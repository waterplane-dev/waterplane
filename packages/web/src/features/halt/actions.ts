/**
 * Every writer of the halt stores and every frame this feature sends. All are
 * LIVE-ONLY, never queued: a halt replayed an hour later is a halt nobody asked
 * for any more, and a lift replayed after a second halt undoes it.
 */
import type { HaltPreview, HaltState } from "@waterplane/shared";
import { core } from "../../sdk";
import { haltStore, previewStore } from "./store";

export function onHaltState(halt: HaltState): void {
  haltStore.set(() => halt);
}

export function onHaltPreview(list: HaltPreview): void {
  previewStore.set(() => ({ list, unsent: false }));
}

/** Open the sheet and ask what a halt would end. The sheet's button never waits for the answer. */
export function askHalt(): void {
  const sent = core().conn.liveAsk({ t: "host.haltPreview" }, "no link to the desktop: it cannot be halted from here right now");
  previewStore.set(() => ({ list: null, unsent: !sent }));
  core().nav.open("halt");
}

/** The sheet's one tap. */
export function haltNow(): void {
  const sent = core().conn.liveSend({ t: "host.halt", on: true }, "halting — every agent session is being stopped",
    "not halted: no link to the desktop right now");
  if (sent) core().nav.close("halt");
}

/** Lift the latch. Nothing that was stopped comes back by itself; only automatic work may start again. */
export function liftHalt(): void {
  core().conn.liveSend({ t: "host.halt", on: false }, "halt lifted — automatic work may start again; stopped sessions stay closed",
    "still halted: no link to the desktop right now");
}

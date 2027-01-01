/**
 * The Backlog: every piece of work that waits, runs or ran, as one list in six groups. README.md says what this owns
 * and which rules apply.
 */
import { createElement } from "react";
import { keepStores, type FeatureManifest } from "../../sdk";
import { onToast } from "../../toast";
import { carryPlace, registerWaitingReading, registerWaitingScreen } from "../../waitingWork";
import { BacklogScreen } from "./BacklogScreen";
import { onHostWords } from "./actions";
import { useWaiting, waitingNow } from "./data";
import { openScreen } from "./doorActions";
import { bootKeep } from "./keepActions";
import { addressOf, bootPlace, leavePlace, restorePlace } from "./nav";
import { bootItemSlot } from "./slot";
import { place } from "./store";

export { PendingPrompts } from "./PendingPrompts";

registerWaitingScreen(openScreen);
// Every number about waiting work outside this screen is a cut of this one list.
registerWaitingReading({ use: useWaiting, now: waitingNow });
// Tests only, never in a shipped build (as the demo's fault hook): a list cut to some items has no address of its own.
if (import.meta.env.VITE_DEMO_FAULTS === "1") (globalThis as Record<string, unknown>).__openWaiting = openScreen;
// At load for a reload, and again when the address is first written: a bundle swap puts it back after load.
carryPlace(addressOf);
restorePlace();

export const manifest: FeatureManifest = {
  id: "waiting",
  sheets: [{
    id: "waiting", persisted: true, render: () => createElement(BacklogScreen),
    onLeave: (reason) => { if (reason === "close") leavePlace(); }, keep: keepStores(place),
  }],
  boot: () => { const stops = [bootPlace(), bootKeep(), bootItemSlot(), onToast((text) => { if (text) onHostWords(text); })]; return () => stops.forEach((stop) => stop()); },
};

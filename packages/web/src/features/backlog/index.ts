/**
 * The desktop's backlog as it last said it, and its grooming: the assessment and the check of items that start
 * together. The list itself is `features/waiting`. README.md says what this owns.
 */
import { createElement } from "react";
import { keepStores, type FeatureManifest } from "../../sdk";
import { AssessmentSheet } from "./AssessmentSheet";
import { TogetherSheet } from "./TogetherSheet";
import { assessRepo, togetherAim } from "./store";
import { setSlotCheckOpener } from "../../slotAskStore";
import { bootGoThrough } from "./goThroughActions";
import { askAssessStates, onAssessState, onBacklogList, openSlotCheck } from "./actions";

export { useBacklog } from "./store";
export { ProposalsStrip } from "./ProposalsStrip";
export {
  onAssessAck, openAssessFor, openAssessResult, openSlotCheck,
} from "./actions";

export const manifest: FeatureManifest = {
  id: "backlog",
  // The ask after a timed send (`SlotAskLayer`, beside the toast) cannot import
  // a feature, so its *check* is this feature's door, registered here.
  boot: () => {
    setSlotCheckOpener(openSlotCheck);
    const stop = bootGoThrough();
    return () => { stop(); setSlotCheckOpener(null); };
  },
  sheets: [
    // Repo-scoped: with no repo in memory this returns null and falls through
    // to the screen underneath, rather than painting an empty sheet.
    { id: "assess", persisted: false, render: () => {
      const repo = assessRepo.get();
      return repo ? createElement(AssessmentSheet, { repo }) : null;
    } },
    // The items that start together: null with nothing in memory, like `assess`. A door over it (Send, the
    // assessment) comes back to the same group.
    { id: "together", persisted: false, keep: keepStores(togetherAim), render: () => {
      const aim = togetherAim.get();
      return aim ? createElement(TogetherSheet, { key: `${aim.check.scope.key}:${aim.added ?? ""}`, aim }) : null;
    } },
  ],
  messages: {
    // Which repos have an assessment — asked on every (re)connect.
    welcome: () => askAssessStates(),
    "backlog.list": (msg) => onBacklogList(msg),
    // A chatty push: progress frames re-render only while the sheet is on top.
    "assess.state": (msg) => onAssessState(msg.repoDir, msg.run),
  },
};

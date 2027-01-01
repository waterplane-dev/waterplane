/**
 * One posted piece of work, one row, for its whole life: what this phone's send queue holds and what the desktop holds,
 * read into one shape. The Backlog (`waiting/`) makes its items of these; nothing draws a row itself.
 *
 * Two rules. What the desktop says is taken as it says it: a state or a reason worked out a second time here would
 * disagree with the one it acts on. And an action that is off carries its reason, `disabledReason`, never a bare no.
 *
 * Pure: no DOM, no clock, no storage, and `./outbox` only as a type (that module patches `localStorage` at load), so
 * its rules come in through `deps`.
 *
 * This file is the barrel over `activity/`. `tools/activitypins.test.mjs` pins the export list and the rows over a matrix.
 */
export { entryProse, onlyUploadsFailed, queueRowKey, restorableFailed, runLane } from "./activity/activityPieces.ts";
export { intentTitle } from "./activity/activityIntentWords.ts";
export { activityRows } from "./activity/activitySelect.ts";

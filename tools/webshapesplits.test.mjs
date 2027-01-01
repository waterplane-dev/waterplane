/**
 * The web client's SPLIT TABLES: for each file that was cut into a folder, the
 * facade ratchets and the one list of every file in the folder with its own cap.
 * Split out of `webshape.test.mjs` (which keeps App's ratchet, the feature-folder
 * shape and `MAX_FLAT_MODULES`, the number `tools/webmove.mjs` rewrites) so a
 * feature commit that adds a file to one split edits this file, not the
 * most-edited one. Each split's reasoning is in its docs/notes/*-architecture.md.
 * Read as TEXT: no build, no import, no DOM.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SRC = join(ROOT, "packages", "web", "src");

const lines = (text) => text.split("\n").length - (text.endsWith("\n") ? 1 : 0);

/** A split file is held to the same cap as a feature file (webshape.test.mjs). */
const MAX_FEATURE_FILE_LINES = 900;

// ── The send sheet's split (docs/notes/send-architecture.md) ─────────────────
//
// `SendSheet.tsx` and `sendIntent.ts` are flat modules; each keeps its path as
// the facade and is cut into a folder beside it (`send/`, `sendIntent/`).
// Two tables each: the facades are RATCHETS (lower the number
// in the commit that moves code out); every file in the folders is LISTED once
// with its own cap, none over 500.
const SEND_FACADES = {
  "SendSheet.tsx": 70,
  "sendIntent.ts": 40,
};
const SEND_SPLIT_FILES = {
  "send/ComposeSection.tsx": 80,
  "send/DetailsSection.tsx": 55, // an edited item's name, kind, estimate and value
  "send/FlagWhenDoneRow.tsx": 30,
  "send/HeadActions.tsx": 26, // the two keys in the sheet's head: discard what was changed, delete
  "send/ItemVerbs.tsx": 23, // the footer of an item nobody changed yet
  "send/LaunchRow.tsx": 60,
  "send/LeadPick.tsx": 54,
  "send/MoreRule.tsx": 106,
  "send/MoreSection.tsx": 25, // the fold a feature fills (`itemSlot.ts`)
  "send/RetimeHint.tsx": 40,
  "send/RuleEditor.tsx": 134,
  "send/SendActions.tsx": 38, // +3: the verbs of an unchanged item stand where cancel and Save do
  "send/ToSection.tsx": 249, // +2: no sweep for an edited item, and its closed session said; +the flag-when-done row (FlagWhenDoneRow) in the repo and sweep arms; +the cap a backend change clears and its sentence (budgetAcrossBackend, C2-2), props one per line; +where a send really starts (sendBackend, review r3-1); +the model row's functional update and the effect that says the clear (review r3-1); +the When/defaults move re-checking the cap by the same rule (withStartAndCap, design round 4); +a cap a start cannot carry is KEPT aside and restored on the way back, with the note-and-apply effect that lands it (capOnStart, review r4-2 M1)
  "send/WhenSection.tsx": 161,
  "send/WindowRule.tsx": 150,
  "send/sendSheetTypes.ts": 79,
  "send/defaultRepoDir.ts": 12,
  "send/sendTargets.ts": 86,
  "send/useEdit.ts": 37, // what the sheet was opened ON decides: changed or not, why not, the button, the way out
  "send/useLeaveEdit.ts": 35, // leaving an item's edit unsaved: asked first, and the draft goes
  "send/useRuleFields.ts": 118, // the at-rule's fields, shared with BuildScheduleForm
  "send/useSendSheet.ts": 307, // was 350: the at-rule fields moved to useRuleFields.ts; +3: editing an item (its Details, its button, leaving it); +4: its unsaved changes kept on disk
  "sendIntent/sendChain.ts": 172,
  "sendIntent/sendDurable.ts": 65,
  "sendIntent/sendClock.ts": 150,
  "sendIntent/sendFlag.ts": 29,
  "sendIntent/editOpened.ts": 86, // the sheet opened ON an item, a rule or an unsent message: what it was
  "sendIntent/sendEdit.ts": 164, // what an edit changed, and every sentence about it
  "sendIntent/sendLabels.ts": 309, // +the flag-when-done clause on the To row; +3 `// closed:` notes (local/total-wire-words)
  "sendIntent/sendLaunch.ts": 43,
  "sendIntent/sendSeedMode.ts": 30,
  "sendIntent/sendLead.ts": 77,
  "sendIntent/sendRetime.ts": 140,
  "sendIntent/sendRule.ts": 115,
  "sendIntent/sendTypes.ts": 296, // +10: the seed of an edited item, `held`, its details; +2: SendSeed.askKey (2026-11-22), +4: SendSeed.stay (2026-12-28)
};
const SEND_SPLIT_DIRS = ["send", "sendIntent"];

test("the send facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(SEND_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower SEND_FACADES["${rel}"] in tools/webshapesplits.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New send code belongs in send/ or sendIntent/ — docs/notes/send-architecture.md.`);
});

test("every file in send/ and sendIntent/ is listed once, under its cap", () => {
  const onDisk = SEND_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(SEND_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in SEND_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(SEND_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `TranscriptView.tsx` is the facade of the reader; its state hook and region
// components live in `transcript/` (docs/notes/transcript-architecture.md).
// `tv` prefix because basenames are unique across packages (host: `transcript.ts`).
const TV_FACADES = { "TranscriptView.tsx": 100 };
const TV_SPLIT_FILES = {
  "transcript/TvBlocks.tsx": 100,
  "transcript/TvFindBar.tsx": 60,
  "transcript/TvOutline.tsx": 70,
  "transcript/TvTop.tsx": 75,
  "transcript/TvStrips.tsx": 100,
  "transcript/TvTail.tsx": 110,
  "transcript/TvTurn.tsx": 171,
  "transcript/TvXMsg.tsx": 60,
  "transcript/crossMsg.ts": 60,
  "transcript/tvLive.ts": 90,
  "transcript/shellsLine.ts": 30,
  "transcript/tvParts.tsx": 85,
  "transcript/readThrough.ts": 30,
  "transcript/spentVerb.ts": 30,
  "transcript/tvRows.ts": 80,
  "transcript/tvTypes.ts": 170,
  "transcript/turnWhen.ts": 20,
  "transcript/useReread.ts": 30,
  "transcript/useTranscriptView.ts": 500,
};

test("the transcript facade does not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(TV_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New reader code belongs in transcript/ — docs/notes/transcript-architecture.md.`);
});

test("every file in transcript/ is listed once, under its cap", () => {
  const onDisk = readdirSync(join(SRC, "transcript"), { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `transcript/${f.split("\\").join("/")}`).sort();
  assert.deepEqual(onDisk, Object.keys(TV_SPLIT_FILES).sort(), `List each new file in TV_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(TV_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── The rows of waiting work (docs/notes/activity-architecture.md) ───────────
//
// `activityRows.ts` is the facade over `activity/`: what an entry of the send queue and an intent of the desktop say
// and allow. A ratchet for the facade; every file in the folder is LISTED once with its own cap, none over 500.
const ACTIVITY_FACADES = {
  "activityRows.ts": 20,
};
const ACTIVITY_SPLIT_FILES = {
  // 330 → 334 (2026-10-29, R-connection-024 stalled rows): the `NetStalled` import, its one
  // element and its comment line; the note, retry now and the switch live in `NetStalled.tsx`.
  "activity/activityIntentRow.ts": 25,
  "activity/activityIntentWords.ts": 36,
  "activity/activityPieces.ts": 68,
  "activity/activityQueueRow.ts": 140,
  "activity/activitySelect.ts": 38,
  "activity/activityTypes.ts": 103,
};
const ACTIVITY_SPLIT_DIRS = ["activity"];

test("the activity facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(ACTIVITY_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower ACTIVITY_FACADES["${rel}"] in tools/webshapesplits.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New activity code belongs in activity/ — docs/notes/activity-architecture.md.`);
});

test("every file in activity/ is listed once, under its cap", () => {
  const onDisk = ACTIVITY_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(ACTIVITY_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in ACTIVITY_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(ACTIVITY_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `waiting/` is the pure core of the one list of waiting work: group, line, verbs, counts.
// Screens import `waiting/index.ts` and nothing deeper, so a second count has nowhere to start. `times.ts` (and `cadence.ts`, its words for a rule) is the one leaf
// open to all: words for an instant, and the Send sheet would otherwise import the list that imports it.
const WAITING_FILES = {
  // What a person filed away or vouched for on this phone; one store each, kept as the old Activity screen kept them.
  "waiting/activityDismiss.ts": 35,
  "waiting/activityDone.ts": 69,
  "waiting/marks.ts": 21,
  "waiting/cadence.ts": 25, // how often a rule repeats: the list's line and the Send sheet's When
  "waiting/counts.ts": 40,
  "waiting/group.ts": 152,
  "waiting/hold.ts": 23,
  "waiting/index.ts": 19,
  "waiting/items.ts": 278,
  "waiting/line.ts": 270,
  "waiting/pace.ts": 33,
  "waiting/peer.ts": 38,
  "waiting/sweep.ts": 45,
  "waiting/times.ts": 45,
  "waiting/types.ts": 157,
  "waiting/verbKit.ts": 36,
  "waiting/verbs.ts": 331,
  "waiting/whyNot.ts": 60,
  "waiting/wordsVerbs.ts": 56,
};

test("every file in waiting/ is listed once, under its cap, and has one door", () => {
  const src = readdirSync(SRC, { recursive: true }).map((f) => f.split("\\").join("/")).filter((f) => /\.(ts|tsx)$/.test(f));
  assert.deepEqual(src.filter((f) => f.startsWith("waiting/")).sort(), Object.keys(WAITING_FILES).sort(), `List each new file in WAITING_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(WAITING_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  for (const rel of src.filter((f) => !f.startsWith("waiting/"))) {
    const deep = /from "(?:\.{1,2}\/)+waiting\/(?!index|times|cadence)[^"]+"/.exec(readFileSync(join(SRC, rel), "utf8"));
    if (deep) bad.push(`${rel}: ${deep[0]} goes past waiting/index.ts`);
  }
  assert.deepEqual(bad, []);
});

// `assessRows.ts` (the assessment's pure rules) and `AssessSheet.tsx` are the
// facades of the assessment; their slices and the sheet's hook + regions live in
// `assess/` (docs/notes/assess-architecture.md). `arows`/`asx` prefixes because
// basenames are unique across packages (host and shared have `assess.ts`).
// Lower these in every commit that moves code out.
const ASSESS_FACADES = { "assessRows.ts": 110, "AssessSheet.tsx": 180 };
const ASSESS_SPLIT_FILES = {
  "assess/arowsAccept.ts": 260,
  "assess/arowsAfter.ts": 320,
  "assess/arowsApply.ts": 350,
  "assess/arowsBulk.ts": 210,
  "assess/arowsDisplay.ts": 130,
  "assess/arowsGroups.ts": 295,
  "assess/arowsRun.ts": 190,
  "assess/AsxActions.tsx": 71,
  "assess/AsxAsks.tsx": 95,
  "assess/AsxFooter.tsx": 80,
  "assess/AsxHead.tsx": 45,
  "assess/AsxMergeCard.tsx": 110,
  "assess/AsxNews.tsx": 120,
  "assess/AsxParts.tsx": 115,
  "assess/AsxRowCard.tsx": 155,
  "assess/AsxSlotCards.tsx": 135,
  "assess/AsxStrips.tsx": 110,
  "assess/AsxTail.tsx": 50,
  "assess/AsxTop.tsx": 120,
  "assess/assessPicks.ts": 120,
  "assess/asxConst.ts": 58,
  "assess/asxTypes.ts": 130,
  "assess/useAssessSheet.ts": 400, // + the slot check's splits (ticks, confirm) and conflict/split cards
};

test("the assessment facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(ASSESS_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New assessment code belongs in assess/ — docs/notes/assess-architecture.md.`);
});

test("every file in assess/ is listed once, under its cap", () => {
  const onDisk = readdirSync(join(SRC, "assess"), { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `assess/${f.split("\\").join("/")}`).sort();
  assert.deepEqual(onDisk, Object.keys(ASSESS_SPLIT_FILES).sort(), `List each new file in ASSESS_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(ASSESS_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── App's split (docs/notes/app-architecture.md) ─────────────────────────────

/** Every file App's split created, with its cap — the next App is a file in
 *  this list that grew. None over 500. */
const APP_SPLIT_FILES = {
  "core/conn/useHostFrames.ts": 260,
  "core/route/overlayViews.tsx": 230,
  "core/route/useOutsideOpens.ts": 130,
  "core/session/runToolbar.ts": 120,
  "core/launcher/useLauncherView.ts": 110,
  "core/sessions/useTabStripBridge.ts": 110,
  "core/sessions/useHostState.ts": 80,
  "core/settings/useSettingsAdoption.ts": 70,
  "core/queue/useQueueSignals.ts": 70,
  "core/launcher/useRepoRefresh.ts": 72, // +re-list when a sheet closes onto the launcher
  "core/settings/useInstallOffer.ts": 50,
};

test("every file App's split created exists and is under its cap", () => {
  const bad = [];
  for (const [rel, max] of Object.entries(APP_SPLIT_FILES)) {
    const at = join(SRC, rel);
    if (!existsSync(at)) { bad.push(`${rel}: missing (moved back into App? drop it here and in apppins' MOVED)`); continue; }
    const n = lines(readFileSync(at, "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── pull.ts and link.ts, split (docs/notes/pulllink-architecture.md) ─────────
//
// Both keep their paths as barrels over `pull/` and `link/`. RATCHETS for the
// barrels (lower the number when code moves out); every file in the folders is
// LISTED once with its own cap, none over 500.
const PULLLINK_FACADES = {
  "pull.ts": 50,
  "link.ts": 70,
};
const PULLLINK_SPLIT_FILES = {
  "link/hostRestart.ts": 130, // "the desktop is restarting": the three edges and the strip's words
  "link/httpSilence.ts": 75, // requests unanswered under a live socket: the LAN route leaves
  "link/linkBus.ts": 50,
  "link/linkDoc.ts": 135,
  "link/linkLog.ts": 190,
  "link/linkMeters.ts": 175,
  "link/linkOps.ts": 85,
  "link/linkPulse.ts": 165,
  "link/linkRetry.ts": 20, // a refresh tapped while the link is down dials at once
  "link/linkSeries.ts": 270, // the minute rows: binning, drops, route moves (pure)
  "link/linkSeriesStore.ts": 110, // the same rows on disk
  "link/linkStalls.ts": 180, // the stall record: context, fetch/XHR register, the socket sender
  "link/linkStatus.ts": 80,
  "link/linkStore.ts": 120,
  "link/linkSync.ts": 90,
  "link/linkTraffic.ts": 125,
  "link/linkTypes.ts": 200,
  "link/linkVerdict.ts": 105,
  "link/pulseTrouble.ts": 70, // when the connection strip shows itself in trouble mode
  "link/stallRecorder.ts": 150, // the stall record's pure half
  "pull/pullBgFetch.ts": 240,
  "pull/pullConsts.ts": 100,
  "pull/pullEngine.ts": 170,
  "pull/pullManager.ts": 130,
  "pull/pullMime.ts": 60,
  "pull/pullNative.ts": 255, // +the keep-only-the-Downloads-copy switch, +measured rate
  "pull/pullQueue.ts": 321,
  "pull/pullRange.ts": 220,
  "pull/pullRate.ts": 40,
  "pull/pullSave.ts": 240, // +a dropped app copy: no save, and gone from Downloads is gone
  "pull/pullTypes.ts": 185, // +droppedAt
};
const PULLLINK_SPLIT_DIRS = ["pull", "link"];

test("the pull and link barrels do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(PULLLINK_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower PULLLINK_FACADES["${rel}"] in tools/webshapesplits.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New code belongs in pull/ or link/ — docs/notes/pulllink-architecture.md.`);
});

test("every file in pull/ and link/ is listed once, under its cap", () => {
  const onDisk = PULLLINK_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(PULLLINK_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in PULLLINK_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(PULLLINK_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `contextPlot.ts` and `kit/chart/statsPlot.ts` are the facades of the two chart geometries; their
// slices live in `contextPlot/` and `kit/chart/stats/` (docs/notes/charts-architecture.md), the
// primitives both share in `kit/chart/chart*.ts`. Lower in every commit that moves code out.
const CHART_FACADES = { "contextPlot.ts": 62, "kit/chart/statsPlot.ts": 46 };
const CHART_SPLIT_FILES = {
  "contextPlot/cplotAgentTop.ts": 70,
  "contextPlot/cplotAgents.ts": 182,
  "contextPlot/cplotCompactSet.ts": 45,
  "contextPlot/cplotHold.ts": 60,
  "contextPlot/cplotAxis.ts": 275,
  "contextPlot/cplotModels.ts": 130,
  "contextPlot/cplotPaths.ts": 195,
  "contextPlot/cplotSession.ts": 265,
  "contextPlot/cplotSessionAgents.ts": 90,
  "contextPlot/cplotSessionSpend.ts": 175,
  "contextPlot/cplotSessionWords.ts": 215,
  "contextPlot/cplotSkills.ts": 135,
  "contextPlot/cplotSpark.ts": 185,
  "contextPlot/cplotSpend.ts": 305,
  "contextPlot/cplotWords.ts": 150,
  "kit/chart/chartFmt.ts": 50,
  "kit/chart/chartPath.ts": 40,
  "kit/chart/chartScale.ts": 95,
  "kit/chart/chartWords.ts": 15,
  "kit/chart/stats/splotBars.ts": 150,
  "kit/chart/stats/splotDay.ts": 180,
  "kit/chart/stats/splotFrame.ts": 55,
  "kit/chart/stats/splotTicks.ts": 35,
  "kit/chart/stats/splotMix.ts": 375,
  "kit/chart/stats/splotUsage.ts": 305,
  "kit/chart/stats/splotWeeks.ts": 215,
};

test("the chart facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(CHART_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New chart code belongs in contextPlot/, kit/chart/stats/ or kit/chart/ — docs/notes/charts-architecture.md.`);
});

test("every chart slice is listed once, under its cap", () => {
  const onDisk = [
    ...readdirSync(join(SRC, "contextPlot")).map((f) => `contextPlot/${f}`),
    ...readdirSync(join(SRC, "kit", "chart", "stats")).map((f) => `kit/chart/stats/${f}`),
    ...readdirSync(join(SRC, "kit", "chart")).filter((f) => /^chart.*\.ts$/.test(f)).map((f) => `kit/chart/${f}`),
  ].filter((f) => /\.(ts|tsx)$/.test(f)).sort();
  assert.deepEqual(onDisk, Object.keys(CHART_SPLIT_FILES).sort(), `List each new file in CHART_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(CHART_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// `ImageAnnotator.tsx` is the composer of the annotator: one state hook, four handler factories, the
// regions and the pure geometry / drawing live in `annotator/` (docs/notes/charts-architecture.md).
const ANNOTATOR_FACADES = { "ImageAnnotator.tsx": 40 };
const ANNOTATOR_SPLIT_FILES = {
  "annotator/AnnBars.tsx": 100,
  "annotator/AnnConfig.tsx": 75,
  "annotator/AnnHeadKeys.tsx": 45,
  "annotator/AnnPrompt.tsx": 40,
  "annotator/AnnSendBar.tsx": 58, // +the start page's box: one verb, "Add"
  "annotator/AnnStage.tsx": 48,
  "annotator/AnnTextOnly.tsx": 45,
  "annotator/AnnToolbar.tsx": 105,
  "annotator/annAutoRead.ts": 140, // the phone's text-in-marks read (R-images-015)
  "annotator/annDraw.ts": 270,
  "annotator/annEdit.ts": 150,
  "annotator/annGeom.ts": 95,
  "annotator/annClip.ts": 115,
  "annotator/annKnobs.ts": 288,
  "annotator/annLayout.ts": 124, // +rotate (R-images-029)
  "annotator/annMove.ts": 91,
  "annotator/annReadPlan.ts": 87,
  "annotator/annRotate.ts": 60,
  "annotator/annOcr.ts": 70,
  "annotator/annPointer.ts": 280,
  "annotator/annRead.ts": 115,
  "annotator/annSend.ts": 155,
  "annotator/annSendGrid.ts": 20,
  "annotator/annStray.ts": 70, // fingers off the picture still pan (R-images-018)
  "annotator/annTypes.ts": 170,
  "annotator/useAnnotator.ts": 305, // +"text only" (annOcr.ts) state, +the phone's mark reader (annAutoRead.ts)
  "annotator/useAutoPlace.ts": 35,
};

test("the annotator facade does not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(ANNOTATOR_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New annotator code belongs in annotator/ — docs/notes/charts-architecture.md.`);
});

test("every file in annotator/ is listed once, under its cap", () => {
  const onDisk = readdirSync(join(SRC, "annotator"), { recursive: true })
    .filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `annotator/${f.split("\\").join("/")}`).sort();
  assert.deepEqual(onDisk, Object.keys(ANNOTATOR_SPLIT_FILES).sort(), `List each new file in ANNOTATOR_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(ANNOTATOR_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── The HTTP client, the gallery and the repo-health words (docs/notes/webclient-architecture.md) ──
//
// `api.ts`, `Gallery.tsx` and `repoHealthWords.ts` stay at their paths as
// facades over `webapi/`, `gallery/` and `repoHealthWords/`. Facades are
// RATCHETS; every file in the three folders is LISTED once with its own cap.

/** The most lines each facade may have. Lower it when you move code out. */
const WEBCLIENT_FACADES = {
  "api.ts": 39, // +the workspace slice (import + spread): the workspace calls have a subject of their own (R-workspaces)
  "Gallery.tsx": 20,
  "repoHealthWords.ts": 61, // +the aim slice
};

/** Every file in the split folders, by path under `packages/web/src`, and its cap. */
const WEBCLIENT_SPLIT_FILES = {
  "webapi/apnsAnswer.ts": 10, // the iOS push registration answer, read
  "webapi/webapiAnswer.ts": 30, // a 4xx the host worded is an answer (the Make it a repo plan)
  "webapi/webapiAskRules.ts": 30,
  "webapi/webapiBg.ts": 30,
  "webapi/webapiBody.ts": 50, // a body read with a stall fuse + progress, and JSON under it
  "webapi/webapiClipboard.ts": 43, // +fallback keeps focus and selection
  "webapi/webapiFetch.ts": 130, // +jgetBody, a GET whose refusal is an answer; +jpostAnswer, its POST twin
  "webapi/webapiFiles.ts": 153, // +fileBlob, the gallery combine's bytes; +abortXhr, the stall record
  "webapi/webapiGit.ts": 94, // +pull, +log/show/fetch, +blob progress, +explain, +the PR card (lease, merge, auto-merge, close, log), +the explain job's state, +check, +push up to
  "webapi/webapiHost.ts": 200, // +screenshot into the desktop clipboard, +dictate setup start/state (local whisper on a tap), +the dictation model list and choice (R-voice-015), +on-device whole-picture OCR, +plugin README (About fold), +handleAt (done on another desktop's alerts)
  "webapi/webapiNet.ts": 157, // +the iOS shell's APNs token (register, unsubscribe)
  "webapi/webapiPad.ts": 16, // the pad's notes to the backlogs
  "webapi/webapiPlugins.ts": 62, // the plugin README, asset, tile and per-repo tile switch routes (moved out of webapiHost.ts); +the tile's choose (2.14); +the tile's history list and one past picture (2.18, R-plugins-068)
  "webapi/webapiRouteWords.ts": 30, // words for the start page's list: one POST that never throws
  "webapi/webapiRepoOps.ts": 151, // +the set-up page's seen mark; earlier: +the Setup check (read, all repos, waive) and the efficiency-rules write (plan P1); earlier: // +skills switch (read, write, recommend); +opt-ins (read, choice, and the row cleaner); +compliance accept (exposure watch); +exposure re-run; +repo-health re-cut; +agent readings; +agent points and markers; +own readings read back (R-metrics-065); +setup block to the outbox (R-metrics-073); +lookup probe view, results, start (R-metrics-074)
  "webapi/webapiRepos.ts": 94, // +plainFolders/initPlainFolder, rescan names a folder with no git; +setRepoDisplayName, the name a repo is shown under
  "webapi/webapiRoot.ts": 20,
  "webapi/webapiSessions.ts": 119, // +screenTail, the offline terminal of a session this phone never attached
  "webapi/webapiStats.ts": 97, // +the desktop's record of itself
  "webapi/webapiTree.ts": 116, // +bookmark set/remove and the archived reader's two reads; +another backend's conversations list/delete
  "webapi/webapiTypes.ts": 145,
  "webapi/webapiWorkspace.ts": 30, // add a workspace, its topics, make a topic a repo
  "gallery/DocIcon.tsx": 30,
  "gallery/GalleryBar.tsx": 105, // where/what moved to GalleryFilters
  "gallery/GalleryFilters.tsx": 65,
  "gallery/GalleryPickBar.tsx": 31, // +the door to the file tree
  "gallery/GalleryGrid.tsx": 105, // +the empty grid under a time cut, with its way out; +the combine pick on a tile
  "gallery/GallerySessionPick.tsx": 65,
  "gallery/GalleryTiles.tsx": 60,
  "gallery/GalleryViewer.tsx": 153,
  "gallery/galleryCuts.ts": 20,
  "gallery/galleryOpenSync.ts": 20,
  "gallery/galleryPick.ts": 20,
  "gallery/galleryTypes.ts": 144, // +onBrowse, initialSince
  "gallery/galleryUrls.ts": 25,
  "gallery/useGallery.tsx": 209, // +follow a same-path regeneration
  "gallery/useGalleryListing.ts": 190,
  "gallery/useGalleryOpen.ts": 50,
  "gallery/useGalleryPick.ts": 35,
  "gallery/useGalleryViewer.ts": 110,
  "repoHealthWords/repoHealthWordsAim.ts": 55, // which way is better, per metric (owner, 2026-11-14)
  "repoHealthWords/repoHealthWordsCentral.ts": 70, // a repo's disable/override of a central reading, on its tile
  "repoHealthWords/repoHealthWordsEngine.ts": 115,
  "repoHealthWords/repoHealthWordsFmt.ts": 85, // +middleEllipsis, the longest card's path
  "repoHealthWords/repoHealthWordsOwn.ts": 90,
  "repoHealthWords/repoHealthWordsPlot.ts": 155,
  "repoHealthWords/repoHealthWordsRank.ts": 130, // +KPI_MEANING for the two import-graph tiles
  "repoHealthWords/repoHealthWordsRegion.ts": 195, // +notesSummaryWords, plotAxisModeWords (weeks | commits)
  "repoHealthWords/repoHealthWordsRun.ts": 130, // +outcomeRepeatsReadError, a failed read said once; +the re-cut button's words
  "repoHealthWords/repoHealthWordsScope.ts": 60,
  "repoHealthWords/repoHealthWordsStale.ts": 130, // +seriesStatusWords, the one line over the series charts
};
const WEBCLIENT_SPLIT_DIRS = ["webapi", "gallery", "repoHealthWords"];

test("the web-client facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(WEBCLIENT_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
  }
  assert.deepEqual(over, [], `New code belongs in the slice folders — docs/notes/webclient-architecture.md.`);
});

test("every file in webapi/, gallery/ and repoHealthWords/ is listed once, under its cap", () => {
  const onDisk = WEBCLIENT_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  assert.deepEqual(onDisk, Object.keys(WEBCLIENT_SPLIT_FILES).sort(), `List each new file in WEBCLIENT_SPLIT_FILES.`);
  const bad = [];
  for (const [rel, max] of Object.entries(WEBCLIENT_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > 500) bad.push(`${rel}: cap ${max} is over 500`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

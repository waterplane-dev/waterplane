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

// ── The backlog sheet's split (docs/notes/backlog-architecture.md) ───────────
//
// `Backlog.tsx` and `backlogFilter.ts` are flat modules (the backlog FEATURE
// wraps them), so they are not under the feature caps above. Each is cut into
// a folder of its own beside it; the facade keeps its path, so no importer
// changes. The facades are RATCHETS (lower the number in the commit that moves
// code out), and every file in the two folders is LISTED here exactly once with
// its own cap — a new file is a line in this table, not a file nobody counts.

/** The most lines each facade may have. Lower it when you move code out. */
const BACKLOG_FACADES = {
  "Backlog.tsx": 72,
  "backlogFilter.ts": 60, // +proposals.ts (2026-11-10: the launcher's proposals strip, a subject of its own)
};

/** Every file in the split folders, by path under `packages/web/src`, and its
 *  cap. None may exceed 900 (`MAX_FEATURE_FILE_LINES`); aim ≤ 500. */
const BACKLOG_SPLIT_FILES = {
  "backlog/BacklogBody.tsx": 60,
  "backlog/BacklogSortBar.tsx": 45, // newest first / run order / most value / cheapest (`rowSort.ts`)
  "backlog/BacklogFilterBar.tsx": 160, // +one kit FilterChip row per axis, and the archived chip
  "backlog/BacklogList.tsx": 75,
  "backlog/BacklogRow.tsx": 205,
  "backlog/BulkBars.tsx": 230, // +the Bar helper (note, then one link on the chips' edge)
  "backlog/PickBars.tsx": 150, // the re-time/name row, above the list in both orders, + one pick per clock, + the slot check
  "backlog/Notices.tsx": 115, // +the auto-off sentence behind its Explain
  "backlog/RepoBar.tsx": 120,
  "backlog/RowActions.tsx": 185,
  "backlog/RowChips.tsx": 300, // +a set cap is a tap to edit (R-automation-044)
  "backlog/RowEditor.tsx": 115, // +when & where: the row's Send sheet from the edit form, or the save-first sentence
  "backlog/WeekBurnLink.tsx": 45, // the week-end burn from the repo bar: its sentence, its rows as a cut, its sheet
  "backlog/WorthChips.tsx": 50, // the value and cost filter chips
  "backlog/RowBudgetEdit.tsx": 40,
  "backlog/RowFlagChoice.tsx": 25,
  "backlog/RowNotes.tsx": 310, // +the flag-when-done tick under the close choice, +the budget… chip and its editor
  "backlog/backlogLabels.ts": 125,
  "backlog/backlogTypes.ts": 435,
  "backlog/useBacklogCuts.ts": 470,
  "backlog/useBacklogDraft.ts": 30,
  "backlog/useBacklogDrag.ts": 68,
  "backlog/useBacklogEdit.ts": 90,
  "backlog/scopedRepo.ts": 25, // which repo the sheet shows; the items-derived pick is pinned into the cut
  "backlog/useBacklogFilters.ts": 125,
  "backlog/useBacklogSort.ts": 25,
  "backlog/useBacklogUi.ts": 70,
  "backlog/useClearOnNewRow.ts": 40,
  "backlogFilter/rowBuckets.ts": 100,
  "backlogFilter/calledOff.ts": 50,
  "backlogFilter/clockGroups.ts": 200,
  "backlogFilter/cutCounts.ts": 330, // +drawnChips (a chip that cuts nothing is not drawn) and the pools it reads
  "backlogFilter/dropClock.ts": 150,
  "backlogFilter/proposals.ts": 60, // the launcher's proposals strip: one cut for its number and doors
  "backlogFilter/nextFire.ts": 70, // the one `▶ next` predicate, shared with the Automation foot
  "backlogFilter/rowFilter.ts": 130,
  "backlogFilter/rowSort.ts": 60,
  "backlogFilter/rowSearch.ts": 20,
  "backlogFilter/sortDefault.ts": 15,
  "backlogFilter/titleWords.ts": 175,
  "backlogFilter/worthBuckets.ts": 45, // value + cost buckets
  "backlogFilter/retimeMany.ts": 140, // +clockPicks: one clock's movable rows as one tap; +editFormDirty and the edit form's when words
  "backlogFilter/rowWords.ts": 120, // +holderOffer (the serial row's way to the session it waits behind)
  "backlogFilter/runAgain.ts": 355,
  "backlogFilter/scheduleWords.ts": 60,
  "backlogFilter/badgeCut.ts": 45,
  "backlogFilter/queuedOps.ts": 25,
};
const BACKLOG_SPLIT_DIRS = ["backlog", "backlogFilter"];

test("the backlog facades do not grow", () => {
  const over = [];
  for (const [rel, max] of Object.entries(BACKLOG_FACADES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (n > max) over.push(`${rel} is ${n} lines, over its ${max} ratchet by ${n - max}`);
    else if (n < max - 50) console.log(`# ${rel} is ${n} lines — lower BACKLOG_FACADES["${rel}"] in tools/webshapesplits.test.mjs to lock that in`);
  }
  assert.deepEqual(over, [], `New backlog code belongs in backlog/ or backlogFilter/ — docs/notes/backlog-architecture.md.`);
});

test("every file in backlog/ and backlogFilter/ is listed once, under its cap", () => {
  const onDisk = BACKLOG_SPLIT_DIRS.flatMap((d) => (existsSync(join(SRC, d))
    ? readdirSync(join(SRC, d), { recursive: true }).filter((f) => /\.(ts|tsx)$/.test(f)).map((f) => `${d}/${f.split("\\").join("/")}`)
    : [])).sort();
  const listed = Object.keys(BACKLOG_SPLIT_FILES).sort();
  assert.deepEqual(onDisk, listed, `List each new file in BACKLOG_SPLIT_FILES (and drop a deleted one).`);
  const bad = [];
  for (const [rel, max] of Object.entries(BACKLOG_SPLIT_FILES)) {
    const n = lines(readFileSync(join(SRC, rel), "utf8"));
    if (max > MAX_FEATURE_FILE_LINES) bad.push(`${rel}: cap ${max} is over ${MAX_FEATURE_FILE_LINES}`);
    if (n > max) bad.push(`${rel}: ${n} lines, over its ${max} cap`);
  }
  assert.deepEqual(bad, []);
});

// ── The send sheet's split (docs/notes/send-architecture.md) ─────────────────
//
// `SendSheet.tsx` and `sendIntent.ts` are flat modules; each keeps its path as
// the facade and is cut into a folder beside it (`send/`, `sendIntent/`).
// Same two tables as the backlog's: the facades are RATCHETS (lower the number
// in the commit that moves code out); every file in the folders is LISTED once
// with its own cap, none over 500.
const SEND_FACADES = {
  "SendSheet.tsx": 70,
  "sendIntent.ts": 40,
};
const SEND_SPLIT_FILES = {
  "send/ComposeSection.tsx": 80,
  "send/FlagWhenDoneRow.tsx": 30,
  "send/LaunchRow.tsx": 60,
  "send/LeadPick.tsx": 60,
  "send/MoreRule.tsx": 110,
  "send/RetimeHint.tsx": 40,
  "send/RuleEditor.tsx": 140,
  "send/SendActions.tsx": 35,
  "send/ToSection.tsx": 247, // +the flag-when-done row (FlagWhenDoneRow) in the repo and sweep arms; +the cap a backend change clears and its sentence (budgetAcrossBackend, C2-2), props one per line; +where a send really starts (sendBackend, review r3-1); +the model row's functional update and the effect that says the clear (review r3-1); +the When/defaults move re-checking the cap by the same rule (withStartAndCap, design round 4); +a cap a start cannot carry is KEPT aside and restored on the way back, with the note-and-apply effect that lands it (capOnStart, review r4-2 M1)
  "send/WhenSection.tsx": 180,
  "send/WindowRule.tsx": 150,
  "send/sendSheetTypes.ts": 79,
  "send/defaultRepoDir.ts": 20,
  "send/sendTargets.ts": 90,
  "send/useRuleFields.ts": 120, // the at-rule's fields, shared with BuildScheduleForm
  "send/useSendSheet.ts": 300, // was 350: the at-rule fields moved to useRuleFields.ts
  "sendIntent/sendChain.ts": 175,
  "sendIntent/sendDurable.ts": 65,
  "sendIntent/sendClock.ts": 150,
  "sendIntent/sendFlag.ts": 30,
  "sendIntent/sendLabels.ts": 308, // +the flag-when-done clause on the To row; +3 `// closed:` notes (local/total-wire-words)
  "sendIntent/sendLaunch.ts": 50,
  "sendIntent/sendSeedMode.ts": 30,
  "sendIntent/sendLead.ts": 80,
  "sendIntent/sendRetime.ts": 170,
  "sendIntent/sendRule.ts": 115,
  "sendIntent/sendTypes.ts": 282, // +2: SendSeed.askKey (2026-11-22)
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

// ── The activity sheet's split (docs/notes/activity-architecture.md) ─────────
//
// `activityRows.ts` and `ActivitySheet.tsx` keep their paths as the facades and
// are cut into `activity/`. Same two tables as the backlog's: the facades are
// RATCHETS (lower the number in the commit that moves code out); every file in
// the folder is LISTED once with its own cap, none over 500.
const ACTIVITY_FACADES = {
  "activityRows.ts": 160,
  "ActivitySheet.tsx": 110,
};
const ACTIVITY_SPLIT_FILES = {
  "activity/ActivityBulkBar.tsx": 55,
  "activity/ActivityGroupCard.tsx": 96, // +6: the two counts are taps (a count is a filter) and say where the copies sit
  "activity/ActivityHead.tsx": 65,
  "activity/ActivityList.tsx": 35,
  "activity/ActivityNotices.tsx": 51, // +5: "back to the earlier list" under a shortlist opened from a shortlist
  // 330 → 334 (2026-10-29, R-connection-024 stalled rows): the `NetStalled` import, its one
  // element and its comment line; the note, retry now and the switch live in `NetStalled.tsx`.
  "activity/ActivityRowCard.tsx": 335, // +1: the date import (dateFmt.ts), the two stamps now follow the person's format
  "activity/activityBucket.ts": 35,
  "activity/activityGroupWords.ts": 35,
  "activity/activityBulk.ts": 125,
  "activity/activityChips.ts": 60,
  "activity/activityFilters.ts": 85,
  "activity/activityIntentRow.ts": 295,
  "activity/activityIntentWords.ts": 230,
  "activity/activityLabels.ts": 95,
  "activity/activityPieces.ts": 145,
  "activity/activityPullRow.ts": 90,
  "activity/activityQueueRow.ts": 328, // +2: a relayed row says why it cannot be rewritten or discarded (`isRelayedLive`); +5: a stuck one is offered "remove from the list" and never told to rewrite (`isRelayedStuck`)
  "activity/activitySelect.ts": 150,
  "activity/activitySheetTypes.ts": 140,
  "activity/activityTriage.ts": 210,
  "activity/activityTypes.ts": 360,
  "activity/useActivityModel.ts": 150, // +5: `focusOn` and the `ActivityFocus` it stacks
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
  "assess/asxConst.ts": 55,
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
  "contextPlot/cplotAgents.ts": 180,
  "contextPlot/cplotCompactSet.ts": 45,
  "contextPlot/cplotHold.ts": 60,
  "contextPlot/cplotAxis.ts": 275,
  "contextPlot/cplotModels.ts": 130,
  "contextPlot/cplotPaths.ts": 195,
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
  "annotator/AnnSendBar.tsx": 56,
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
  "webapi/webapiPlugins.ts": 62, // the plugin README, asset, tile and per-repo tile switch routes (moved out of webapiHost.ts); +the tile's choose (2.14); +the tile's history list and one past picture (2.18, R-plugins-068)
  "webapi/webapiRepoOps.ts": 151, // +the set-up page's seen mark; earlier: +the Setup check (read, all repos, waive) and the efficiency-rules write (plan P1); earlier: // +skills switch (read, write, recommend); +opt-ins (read, choice, and the row cleaner); +compliance accept (exposure watch); +exposure re-run; +repo-health re-cut; +agent readings; +agent points and markers; +own readings read back (R-metrics-065); +setup block to the outbox (R-metrics-073); +lookup probe view, results, start (R-metrics-074)
  "webapi/webapiRepos.ts": 94, // +plainFolders/initPlainFolder, rescan names a folder with no git; +setRepoDisplayName, the name a repo is shown under
  "webapi/webapiRoot.ts": 20,
  "webapi/webapiSessions.ts": 119, // +screenTail, the offline terminal of a session this phone never attached
  "webapi/webapiStats.ts": 95, // +the auto-compact settings read and write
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

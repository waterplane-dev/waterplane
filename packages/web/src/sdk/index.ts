/**
 * The ONE import a feature needs. `local/feature-boundary` refuses `core/` and
 * `App` from inside `features/`, so everything a feature may reach of the core
 * is exported here — and anything not exported here is not part of the
 * contract. Reasoning: docs/notes/web-architecture.md.
 *
 * Only what something outside `sdk/` imports is listed. The pure helpers under
 * it (`mapWithout`, `useRepoMap`, `cachedList`, the run caps and upserts) stay
 * exported from their own modules for `sdk.test.mjs`; add one here the day a
 * feature needs it, not before.
 */
export type {
  ApprovalLine, ApprovalLineDef, ApprovalLineEntry, Availability, CommandDef, ImageTextReader, ConnInfo, ContributionIcon, CoreApi, DockDef, DurableOp, FeatureManifest, FirstScreenDef, LauncherItemCount, LauncherItemDef, LedgerSummary, MenuItemDef, SecretFillContext, SecretFillerDef, SecretFillerEntry, LedgerViewDef, LedgerViewParts, LedgerViewProps,
  LeaveReason, MessageHandlers, QueueBacklogOpts, ReaderActionDef, ReaderMark, ReaderPick, RepoActionDef, RepoChipCount, RepoChipDef, RepoSetupSectionDef, ReturnTo, SessionViewDef, SettingsGroupId, SettingsRowsDef, SetupRowDef, SheetDef, SheetId,
  ToolbarItemDef, TurnActionDef, UploadApi, UploadBuf, UploadProgress,
} from "./types.ts";
export { core } from "../core/api.ts";
/** The one way to write the clipboard (`local/one-copy-path`): true when it landed; scrubs read tickets. Never for a secret. */
export { copyText } from "../webapi/webapiClipboard.ts";
export { createStore, keepStores, useStore, type Store } from "./store.ts";
export { mapWith, mapWithout, useCore, useLatest, useQueueEntries } from "./hooks.ts";
export { armStep, useBackStep } from "../backStep.ts";
/** This device's preferences (`core/prefs.ts`) — read-only from a feature; the
 *  Settings sheet is their writer. */
export { useConnStatus, watchConnStatus } from "./connStatus.ts";
/** Another app of this phone, by its name; "cannot" in a browser and in an older app shell. */
export { openApp, type AppOpened } from "./shellApps.ts";
/** Another app of this phone asks to be connected to this desktop: register for its name in `boot`, show the question, nothing more. */
export { onAppPairAsk } from "./appPairs.ts";
/** What sounds, for the lock screen and a headset's keys; in the Android app it is also what keeps the sound going in the background. */
export { showNowPlaying, type NowPlaying, type PlayKey } from "./nowPlaying.ts";
export { activeHostBase, activeHostName, otherDesktopAt, savedDesktops, savedEntries, type SavedDesktop } from "./hostName.ts";
export { prefRef, setPref, usePref, type DevicePrefs, type PrefKey } from "../core/prefs.ts";
/** Every date an extension prints goes through these: the person's own pattern (Settings › date format). */
export { clockText, dateText, dateTimeText, dayText, dayTimeText, useDateFmt } from "../dateFmt.ts";
export type { CachedListStore, CachedLists } from "./cached.ts";
export { repoRunStore, type RepoRunStore, type RunLike } from "./repoRun.ts";
export { featureSheetId, type FeatureSheetId } from "../routing.ts";
export { pluginClient, type PluginClient } from "./pluginClient.ts";
/** The demo seam: `isDemo()` and a plugin's registered fixture (`registerDemoPlugin`; see `demoPlugin.ts`). */
export { isDemo, registerDemoPlugin, demoPluginPushes, type DemoPlugin } from "./demoPlugin.ts";
export { extDeviceStorage, extStorage, type ExtStorage } from "./extStorage.ts";
/** Is an extension switched on (`useExtensionEnabled`/`isExtensionEnabled`, by its manifest id),
 *  and where its downloaded assets are cached and served (`extAssetCacheName`, `extAssetUrl`). */
export { featureManifests } from "./extensions.ts";
export { EXT_CACHE_PREFIX, extAssetCacheName, extAssetUrl, isExtensionEnabled, useExtensionEnabled, watchExtensionEnabled } from "./extensions.ts";
/** How core opens the screen an extension owns for this phone's own apps (`FeatureManifest.appsDoor`) without importing it:
 *  `useAppsDoor()` answers null while no such extension is on — the caller's off state. */
export { useAppsDoor, useOptInDoor, type OpenAppsDoor } from "./extensions.ts";
export type { AppsDoor, AppsDoorCut } from "./appsDoor.ts";
/** The Android shell's installer (`shellInstall`, `useInstallCaps`, `useInstallSources`, the allow-list). */
export { setInstallAllow, shellInstall, useInstallAllow, useInstallCaps, useInstallSources, type InstallCaps, type InstallSources } from "./install.ts";
/** This phone's download records (read-only) and the per-repo auto-download rules. */
/** What became of an op queued with `track` (`core/queue/fireFate.ts`), outside React. */
export { fireFateNow, watchFires } from "./fires.ts";
export { canShareSaved, enableBuilds, fetchBuild, phoneDownloads, pullBytes, pullRules, setRepoApps, shareSaved, stopFetch, usePullRecords, watchPullRecords, type PullRecord } from "./downloads.ts";
/** A repo's build buttons: what ran, and running one. `setBuildSource` is the build feature's own, at its boot. */
export { repoBuilds, setBuildSource, useBuildRuns } from "./builds.ts";
/** This phone's stable id (the one the desktop's install log and link log name it by). */
export { deviceId } from "../link/linkLog.ts";
export { deviceModel, deviceName, setDeviceName } from "../deviceInfo.ts";
/** An extension's downloaded engine files, kept in IndexedDB for offline use (works in the APK and on plain http). */
export { extAssets, type ExtAssets } from "./extAssets.ts";
export { extDeviceBlobs, type ExtDeviceBlobs } from "./extDeviceBlobs.ts";
/** The bytes of a file the desktop half offers (`api.offerFile`), for a sheet that uses them itself; a file to KEEP is `files.downloadArtifact`. */
export { pluginFileBytes } from "./pluginFile.ts";
export type { PluginCallResult, PluginMethods } from "@waterplane/shared";
export { openStream, type StreamCallbacks, type StreamHandle, type StreamState, type StreamStats, type StreamStopCause } from "./stream.ts";
export type { StreamFrame } from "@waterplane/shared";
export { ledgers, type CachedRead } from "./ledgers.ts";
export { aimEvidence, cutByIds, evidenceCutWords, peekEvidence, useEvidenceFocus } from "./evidence.ts";
/** A host list's rows with its read time, read as unread / empty / rows (`listRead.ts`). */
export { listRead, type HostList, type ListRead } from "../listRead.ts";
/** The way back to one conversation (`PluginWorkConversation`): its live session, or the archive. */
export { conversationWay } from "../archiveOpen.ts";
export { liveSessionFor, type ConversationDoor, type ConversationRef } from "./conversationDoor.ts";
export { secretFillers } from "./secretFillers.ts";
export { approvalLines } from "./approvalLines.ts";
/** What an extension offers when something on the desktop looks wrong, for another extension's screen to draw. */
export { emergencyActions, registerEmergencyAction, type EmergencyAction, type EmergencyActionDef } from "./emergencyActions.ts";
/** What an extension has waiting for a "fine as it is now", for another extension's screen to lead to. */
export { registerSettleLine, settleLines, type SettleLine, type SettleLineDef } from "./settleLines.ts";
/** Open a URL outside the app — the one call that works in both a browser tab and the Android shell. */
export { openExternal } from "../openExternal.ts";
/** The button for a screen that asks to have this app's storage cleared: what is only on this phone goes to the desktop first. */
export { KeepThings } from "../keep/KeepThings.tsx";
// Under an ask-the-agent button: the session that button started last time (a seed's `askKey`, `lastAsk.ts`).
export { LastAskLink } from "../LastAskLink.tsx";
/** The app's one download button: it starts the transfer, says how far it is, and leads to where the file is. Never an `<a download>`. */
export { DownloadButton } from "../DownloadButton.tsx";
/** A full-resolution screenshot of the desktop, into a repo's `.claude/outbox/` or the desktop's own clipboard. */
export { desktopScreenshot, desktopScreenshotToClipboard } from "../desktopShot.ts";
/** Hide (or bring back) the Android shell's system bars; false where the shell cannot. */
export { shellImmersive } from "../immersive.ts";
export {
  modelRows, pacing, pacingLine, periodCap, periodReadSpan, periodTitle, primaryUsdPeriod, usdWords,
  type ModelRow, type Pacing,
} from "../periodWords.ts";
export { explainCostPrompt, type CostSubject } from "../explainCost.ts";
export { plainHostRoute, plainShellRoute } from "../hostUrl.ts";
export { pqKem, type PqKem, type PqKemPair } from "../pqKem.ts";
export { nativeKeystore, isKeystoreError, KEYSTORE_CODES, MACHINE_CHECK_UPDATE_APP, type KeystoreCode, type KeystoreError, type KeystoreStatus, type MachinePin, type MachinePinStatus, type MachineVerdict, type NativeKeystore, type PromptText } from "../nativeKeystore.ts";
export { hasShellTls, shellTls, shellTlsRefusal } from "./shellTls.ts";
/** What a session is doing as one of five words (`exited`, `blocked`, `wait`, `done`, `coding`): the one
 *  reading core's attention counts and tab dots use, so an extension's number cannot disagree with them.
 *  Pass the backend list (or null) so a shell, which has no turns, reads `done`. */
export { sessionStatus, type SessionStatus } from "../attention.ts";
/** Is any microphone of the app recording (`micOpen`, or told on each change by `watchMic`): a voice reading aloud pauses then. */
export { micOpen, watchMic } from "../core/mic.ts";
/** A session's turns outside the reader: the desktop's now, or this phone's saved copy and its age, or why there are none. */
export { readTurns } from "./turns.ts";
export type { TurnsRead } from "../core/session/turnsRead.ts";
/** Marks one block of an answer in the reader, and moves the reader along with it for a person who is reading there. */
export { setReaderMark } from "../core/session/readerMark.ts";
export { useViewerFlag } from "./useViewerFlag.ts";
export { markCmd, useCmdState, type CmdState } from "./useCmdState.ts";
export { SDK_VERSION } from "./version.ts";

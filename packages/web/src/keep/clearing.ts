/**
 * What becomes of every key of this app when its storage is cleared in Android's settings, or the app is deleted. A record over all of `LS`, so a new key
 * without an answer is a type error: that is how a new thing that lives on the phone alone gets noticed before somebody loses it.
 *
 *   desktop  synced: the next pairing brings it back
 *   kept     a choice of this phone's, or words that belong to one place: "Keep my things first" puts it on the desktop (`phoneKept`) and the next pairing back
 *   words    typed or spoken and not sent: they go to the desktop now (`keepThings.ts`)
 *   again    a copy of what the desktop has, a reading, or a mark of this app's own machinery: made anew
 *   lost     gone, and nobody can bring it back; the screen says so
 *   never    a sign-in, a key, who may update the app, which desktops there are: it is not copied anywhere
 *
 * What an extension keeps (`EXT_PREFIX`, `EXT_DEVICE_PREFIX`) is `never` as a whole: this app cannot tell a choice from a key there.
 */
import type { LS } from "../storage.ts";

export type Cleared = "desktop" | "kept" | "words" | "again" | "lost" | "never";
const of = <C extends Cleared, K extends string>(c: C, keys: K): Record<Split<K>, C> => Object.fromEntries(keys.split(" ").map((k) => [k, c])) as Record<Split<K>, C>;
type Split<S extends string> = S extends `${infer A} ${infer B}` ? A | Split<B> : S;

export const CLEARED = {
  ...of("desktop", "snippets headerCmds fanoutPresets toolbar launch launchAsk sideColumn sideColWidth spendWarn newStripHide pad hiddenRepos pinnedRepos enterSends startRoute routeWords dictateTerms"),
  ...of("desktop", "autoSend updatesAutoCheck serialSessions confirmQueue confirmClose readerTools annKnobs annTools hints repoColors dateFormat installAllow closeWhenDone closeFinished"),
  ...of("desktop", "localSessions agentWarn diskMarkGb agentWindowWarn starAsked tabOrderShared tabOpensShared phoneKept"),
  ...of("kept", "healthAxis pluginTileAuto pluginTileFolded annPrompt newStripSessOff weekAllDesktops deviceName dataSaver bgFresh uploadScale netPulse netPulseWhen localRtBar unfoldToEnd repoSort"),
  ...of("kept", "sessionTabs sessionTabsPhone logoCount startView buttonCounts sessionTabsCount sessionTabsOrder sessionTabsLimit tabRowFacts homeRowFacts tabRowShow homeRowShow agentRowShow tabTiles agentTiles sessionTabsSync tabsSaverAsked favFiles"),
  ...of("kept", "dictateLang dictateLangs snippetRecent fanoutModel pullAuto pullBrowserAsk pullAutoSave cmdHistory fileRemarks"),
  ...of("kept", "sessionOrder collapsedRepos sendMemory slotAskOff launchLast newProjectPicks wheelHidden toolbarOpen readMode cliMode termCostOpen typingRoom hintChip termCornerPos"),
  ...of("kept", "wideSideW wideBesideW widePanelW sessChromeH agentListH outlineH launcherChromeH repoTilesH closeKbOnSend shortcutCard busySend btwToCli theme textScale iconScale termZoom"),
  ...of("kept", "readerZoom scrollZoom gitZoom gitExplainFoci gitExplainNote gitExplainLast textDumpWrap readerTableWrap closeCustomH schedPctLeft schedLeadMin closeBy closeKeepStar collageGap collageLabels"),
  ...of("kept", "hostedAck notifInfoNote whatsNewSeen dismissInsecure dismissPhoneSetup codeFolderLater annHintHidden stowed stowExplained toldNoticed headerViews setupShareName setupShareImports"),
  ...of("words", "outbox compose composeDrafts composeOutbox composeSheets startBox startStash backlogDraft fanoutText dictations padAsk padUnread"), // glossary-ignore: names of keys, no words of a screen
  ...of("again", "syncTs passive pluginList upKbps netlog netTraffic netSync localRt reachNoted tabOpens tabFiles pendingAdopted lastAsks deadUploads sheetCopies sendEdits startChoices pendingStars pendingFollowUps fanoutSel"),
  ...of("again", "giveups giveupsMigrated padRescue padRescueMigrated padRaw padMoved padStuck activityDismissed activityConfirmedDone snapSessions snapRepos snapReposAt snapRecent snapClosed snapBacklog snapHistory snapBuilds"),
  ...of("again", "snapSchedules snapCliHealth snapAt themeOverlay themeOverlayCss slashCache fileMtimes artMarks filesDir newImages usage notifSeen costNoticed agentNoticed spendNoticed starUse"),
  ...of("again", "dismissedUpdate dismissedSelfUpdate updatesReceiptSeen hostBoots lastForcedReload webUpdateRecoverySeen webUpdateStaged webUpdateAuto webUpdateApply webUpdateApplyTries webUpdateSnooze"),
  ...of("again", "routeLast routeResume brandMigrated brandStores demo demoReturn demoTour phoneSince phoneTaken"),
  ...of("lost", "pullState toastLog"),
  ...of("never", "appLock appLockBlob tokenSeal tokenSealOn tokenSealDead tokenSealAuth tokenSealTry deviceId hostBase hosts hostActive hostSwitch hostSwitchFailed pairCodesSent hostOpenAfter hostsGone deviceToken lanIdentity"), // glossary-ignore: names of keys, no words of a screen
} as const satisfies Record<keyof typeof LS, Cleared>;

/** What clearing ends whatever is kept first, in the words of the screen that offers it. */
export const STAYS_LOST: readonly string[] = [
  "This phone's sign-in to every desktop, the app lock and which desktop may update the app: you pair again.",
  "What the app had downloaded and not saved, the list of downloads, and the terminal text and pictures it keeps for reading offline.",
  "What extensions remember on this phone.",
];

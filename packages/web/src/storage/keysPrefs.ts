/**
 * Keys of the LS registry, slice 1: authored/synced preferences, device identity, the link.
 * Moved out of `storage.ts` byte-identical; `LS` there spreads the three slices in order.
 */
import { lsKey } from "@waterplane/shared";

export const LS_PREFS = {
  // ── Authored content and preferences (all synced) ──────────────────────
  /** Reusable prompt text the compose box appends — "prompt templates". */
  snippets: lsKey("snippets"),
  /** One-tap chips in the session header. */
  headerCmds: lsKey("headerCmds"),
  /** Fan-out sweep presets. */
  fanoutPresets: lsKey("fanout.presets"),
  /** Terminal toolbar layout: order, hidden items, pinned header actions. */
  toolbar: lsKey("toolbar"),
  /** Default launch flags (model / effort / permission mode) for new sessions. */
  launch: lsKey("launch"),
  /** Ask which backend and model to run every time, rather than using `launch`. */
  launchAsk: lsKey("launchAsk"),
  /** The spend warnings' orange/red thresholds (`shared/spendwarn.ts`). */
  spendWarn: lsKey("spendWarn"),
  /** The "new files" strip switched off everywhere or per repo (`shared/striphide.ts`). Synced. */
  newStripHide: lsKey("newStripHide"),
  /** Session ids whose "new files" strip is off on this phone, capped (`shared/striphide.ts`). */
  newStripSessOff: lsKey("newStripSessOff"),
  weekAllDesktops: lsKey("weekAllDesktops"),
  /** The prompt pad — untargeted drafts, written on one device, sent from another. */
  pad: lsKey("pad"),
  /** Repos hidden from the launcher list. */
  hiddenRepos: lsKey("hiddenRepos"),
  /** Repos pinned to the top of the launcher, in their placed order (`core/launcher/model.ts` `pinAt`). Synced. */
  pinnedRepos: lsKey("pinnedRepos"),
  /** Enter submits vs. inserts a newline. */
  enterSends: lsKey("enterSends"),
  /** The start page's box fills in repo and time from the words (`core/start/`). Default on, synced. */
  startRoute: lsKey("start.route"),
  /** The words it goes by (`shared/routewords.ts`), as written. Synced. */
  routeWords: lsKey("start.routeWords"),
  /** Dictation vocabulary: terms the transcriber should spell the person's way. */
  dictateTerms: lsKey("dictate.terms"),
  /** Drain the send queue automatically when the link returns. */
  autoSend: lsKey("autoSend"),
  /** Check daily for waterplane and plugin updates (host: `updates/checker.ts`). `"false"`/`"0"`/`"off"` = off, else on. Synced. */
  updatesAutoCheck: lsKey("updates.autoCheck"),
  /** Run queued session-opens for one repo one at a time. */
  serialSessions: lsKey("serialSessions"),
  /** Ask before draining text that was queued offline. */
  confirmQueue: lsKey("confirmQueue"),
  /** Ask before closing a session that would lose work (uncommitted, unmerged, shells). */
  confirmClose: lsKey("confirmClose"),
  /** Reader view: how much of a tool call is shown, and downloaded at all. */
  readerTools: lsKey("readerTools"),
  /** Annotator move mode: knobs on strings (`annKnobs.ts`), not drag. Synced (`SYNCED_SETTING_KEYS`). */
  annKnobs: lsKey("annKnobs"),
  /** Annotator toolbar: shown controls, order, rail or row (`annLayout.ts`). Synced. */
  annTools: lsKey("annTools"),
  /** Annotator: the session's prompt shown above the picture (phone; a wide
   *  window draws the session beside it instead). Per device, never synced. */
  annPrompt: lsKey("annPrompt"),
  /** Button hints: the mode, and which explanations have been dismissed. */
  hints: lsKey("hints"),
  /**
   * Which ring the per-repo colours come from, and every hue pinned by hand
   * (`shared/repocolor.ts`). Synced: a repo's colour is how it is recognised,
   * and a repo recognised by one colour on the phone and another on the desktop
   * is not recognised at all.
   */
  repoColors: lsKey("repoColors"),
  /** How a date is written (`dateFmt.ts`); synced. Absent = the device's own. */
  dateFormat: lsKey("dateFormat"),
  /** Packages a downloaded build may install by itself (`installPolicy.ts`). */
  installAllow: lsKey("installAllow"),
  /** Close an AUTOMATIC session once its work is done — `"1"` on, else OFF. The HOST reads it
   *  (`closeWhenDoneSetting`); a row's own `closeWhenDone` overrides it either way. Synced. */
  closeWhenDone: lsKey("backlog.closeWhenDone"),
  /** Any finished session closes itself: absent = on (`closeFinishedSetting`, read by the host). Synced. */
  closeFinished: lsKey("closeFinished"),
  /** LOCAL-model sessions working at once; `"0"` no cap, absent = desktop default (host: `localSessionsSetting`). Synced. */
  localSessions: lsKey("local.maxSessions"),
  /** Tokens at which a RUNNING subagent is called large (`agentWindowWarnSetting`); the host pushes on it too. Synced. */
  agentWindowWarn: lsKey("agentWindowWarn"),
  /** `"1"` once the star question was answered, whichever way (`features/starAsk`). Synced: one answer for every device. */
  starAsked: lsKey("starAsked"),
  /** What a phone kept of its own before its app was cleared (`keep/`): written by one phone, read and emptied once by the same phone's next pairing. */
  phoneKept: lsKey("phoneKept"),
  /** When this app's storage began, ms; "0" = before anybody asked. Tells an app that was just cleared from one in use. */
  phoneSince: lsKey("phoneSince"),
  phoneTaken: lsKey("phoneTaken"),
  /** Parallel-agent count's amber/red marks (`agentCount.ts`). Synced. */ agentWarn: lsKey("agentWarn"),
  /** Free disk space (GB) under which the desktop strip shows it (`localRt.ts` `cleanDiskMark`). Synced. */ diskMarkGb: lsKey("diskMarkGb"),

  // ── This device's identity and its pairing ─────────────────────────────
  /** What makes this device this device, in the usage/netlog docs. */
  deviceId: lsKey("deviceId"),
  /**
   * What to CALL this device in the install log.
   *
   * Deliberately NOT synced: it is the one setting whose whole job is to be
   * different on each phone, and a synced copy would have the second device
   * overwrite the first one's name with its own (`shared/settings.ts` keeps
   * `deviceId` out for exactly this reason).
   */
  deviceName: lsKey("deviceName"),
  /**
   * The last `plugin.list` this desktop sent, cut to what "is it on" reads (id, switch, state).
   * A cache of a host document, parked with its host: a cold start with the tunnel down reads the
   * desktop's last word instead of "every optional extension is off" (`features/plugins/logic.ts`).
   */
  pluginList: lsKey("pluginList"),
  /**
   * The ACTIVE host's address — what the request shim and the socket dial.
   * Rewritten from `hosts` + `hostActive` at every boot (`hosts.ts`), so it is
   * a derived copy, kept because every reader predates the list.
   */
  hostBase: lsKey("hostBase"),
  /** The desktops this phone knows (`SavedHost[]`, `shared/hosts.ts`). */
  hosts: lsKey("hosts"),
  /** Which of `hosts` is active: its keys are the bare ones. */
  hostActive: lsKey("hostActive"),
  /**
   * A host switch asked for and not yet carried out: `{from, to, drop?}`.
   * The park/restore runs at the NEXT boot, before any other module has read
   * or can write a host key (`hostBoot.ts`) — never in the page that asked,
   * whose pagehide flushes would land in the new host's namespace.
   */
  hostSwitch: lsKey("hostSwitch"),
  /**
   * A host switch that ran out of localStorage room at boot (`hosts.ts`
   * `settleFullSwitch`): `{stage, from, to, at}`. Read once and deleted by the
   * hosts feature's boot, which says it in words.
   */
  hostSwitchFailed: lsKey("hostSwitchFailed"),
  /**
   * Where to land after a host switch a tap asked for (`hosts.ts` `switchTo(id, open)`): one
   * `shellOpen` string (`plugin:<id>`, a session id). Written beside the switch marker, read once
   * and deleted by the hosts feature's boot, which hands it to `window.shellOpen`.
   */
  hostOpenAfter: lsKey("hostOpenAfter"),
  /**
   * Hosts removed from the list whose parked keys are still on this phone.
   * Re-adding the same address reuses the id, which is what brings the
   * parked drafts and queue back (`hosts.ts` `addHost`).
   */
  hostsGone: lsKey("hostsGone"),
  /**
   * This phone's device token on the ACTIVE host (`POST /api/auth/token`), sent
   * as `Authorization: Bearer` / the `<protocol>-tok.` subprotocol (`deviceToken.ts`).
   * HOST-scoped: a token is one desktop's ledger row, parked with its host.
   */
  deviceToken: lsKey("deviceToken"), passive: lsKey("passive"), // "1": that token is a passive one (`passiveMode.ts`)
  /**
   * The sealed sign-ins (`tokenVault.ts`): `{ v, ct, nonce, hosts, lan? }`, every full token this
   * phone holds (and those desktops' LAN identities) under the Keystore key, and `"1"` while that mode is on. DEVICE-scoped: one blob for all
   * desktops, so a host switch never moves it. Kept by the hard reset (`resetKeys.ts`), never synced.
   */
  tokenSeal: lsKey("tokenSeal"), tokenSealOn: lsKey("tokenSealOn"),
  /**
   * Beside them, same scope and same keep. `tokenSealDead`: the blob of a seal the phone retired,
   * set aside and never read by the app, so a wrong verdict has not destroyed the last copy.
   * `tokenSealAuth`: `"any"`/`"biometric"`, what opens the key, as `generate` said when it made it.
   */
  tokenSealDead: lsKey("tokenSealDead"), tokenSealAuth: lsKey("tokenSealAuth"),
  /**
   * `"1"` while the blob is UNPROVEN: a boot turned the mode on over a blob that does not cover
   * every plain token, so the blob has never been opened since. Boot deletes no plain copy while
   * it stands; an open that shows the blob current, a re-wrap, or the seal ending clears it.
   */
  tokenSealTry: lsKey("tokenSealTry"),
  /**
   * The active host's LAN identity `{hostId, secret}` (`GET /api/lan/identity`,
   * read over the tailnet) — what a LAN address must prove it knows before this
   * phone sends it anything (`lanRoute.ts`). HOST-scoped, like the token, and sealed with it:
   * while the sign-ins are sealed it is in the blob, not here (`deviceToken.ts` `lanIdentity()`).
   */
  lanIdentity: lsKey("lanIdentity"),
  pairCodesSent: lsKey("pairCodesSent"),

  // ── Properties of the LINK (never synced — see SYNCED_SETTING_KEYS) ────
  /** Data saver: skip thumbnails and prefetch. `bgFresh`: the hidden app's catch-up (`core/term/bgFresh.ts`). */
  dataSaver: lsKey("dataSaver"), bgFresh: lsKey("bgFresh"),
  /** Long edge an upload is re-encoded to before it goes up. */
  uploadScale: lsKey("uploadScale"),
  /** Measured uplink, used to size the send queue's receipt deadlines. */
  upKbps: lsKey("upKbps"),
  /** The bounded request-timing window `netlog.ts` keeps. */
  netlog: lsKey("netlog"),
  /** Byte totals for the traffic half of the pulse strip. */
  netTraffic: lsKey("nettraffic"),
  /** Last-connected / last-full-sync, persisted across the watchdog reload. */
  netSync: lsKey("netsync"),
  /** The permanent connection strip, on or off. Per device, deliberately. */
  netPulse: lsKey("netPulse"),
  /** The connection strip drawn always, or only while something is wrong (`link/pulseTrouble.ts`). Per device. */
  netPulseWhen: lsKey("netPulseWhen"),
  /**
   * The LOCAL RUNNER strip, on or off — `netPulse`'s argument, verbatim.
   *
   * Switching it on spends THIS desktop's poll, THIS phone's radio on a frame
   * every few seconds, and a line of THIS screen. All three are facts about the
   * device in your hand and the machine it is paired with, none about the
   * person. `always` by default so a new device sees the runner without hunting
   * for the row; one tap turns it off where it is noise.
   */
  localRtBar: lsKey("localRtBar"), unfoldToEnd: lsKey("unfoldToEnd") /* launcher unfold → last row */, repoSort: lsKey("repoSort") /* launcher repo order */, sideColumn: lsKey("sideColumn") /* wide: header beside the terminal, auto/on/off */, sideColWidth: lsKey("sideColWidth") /* that column's dragged width, px */,
  /**
   * The SESSION-TAB strip: on or off, how many tabs fit the screen, and whether
   * the order is the sequence they were opened in or the ones opened most.
   *
   * Per device, `netPulse`'s argument verbatim — and the COUNT makes it plainer
   * than either strip above: "four fit" is a measurement of THIS screen, and a
   * phone's answer carried onto a desktop tab is four tabs stretched across
   * 1200 px. The switch and the ordering stay beside it rather than being split
   * off as preferences, because a strip configurable from two places is one you
   * can only half configure from the device you are looking at.
   */
  sessionTabs: lsKey("sessionTabs"),
  /** The same switch at PHONE width (`layout.ts`), default OFF: on a phone the
   *  list button sits in the machine strip instead (owner, 2026-11-20). Its own
   *  key so a phone that once stored "on" still gets the new default. */
  sessionTabsPhone: lsKey("sessionTabs.phone"),
  /** The open-tabs count drawn on the top-left logo (`HomeButton`). Default on. */
  logoCount: lsKey("logoCount"),
  /** Which view of the start page was used last, `sessions` or `advanced`; absent = never chosen (`startView.ts`). */
  startView: lsKey("startView"),
  /** The count badges on header buttons (bell, ☰, counted keys). Default on; off hides them app-wide via `<html data-counts="off">`. */
  buttonCounts: lsKey("buttonCounts"),
  sessionTabsCount: lsKey("sessionTabs.count"),
  sessionTabsOrder: lsKey("sessionTabs.order"), sessionTabsLimit: lsKey("sessionTabs.limit"),
  /** What a row shows: the open tabs, Cockpit's card, the Agents view's card (`rowFacts.ts`). JSON lists, per device. */
  tabRowShow: lsKey("sessionTabs.show"), homeRowShow: lsKey("launcher.show"), agentRowShow: lsKey("agents.show"),
  /** The plugin tiles on the Sessions and the Agents view, by plugin id (`ViewTiles.tsx`). JSON lists, per device. */
  tabTiles: lsKey("sessionTabs.tiles"), agentTiles: lsKey("agents.tiles"),
  /** The two lists from before 2026-12-31, facts only: read until the first change (`rowPicksFrom`). */
  tabRowFacts: lsKey("sessionTabs.facts"), homeRowFacts: lsKey("launcher.facts"),
  /**
   * How many times each session has been opened FROM THIS DEVICE — what the
   * dynamic order sorts on.
   *
   * Per device because it is a record of taps on one screen, and because the
   * alternative is a counter two phones race to increment. Pruned to the
   * sessions that still exist every time the strip is published, so a daemon
   * that has been up for months does not carry a count per archived
   * conversation.
   */
  tabOpens: lsKey("sessionTabs.opens"), tabFiles: lsKey("sessionTabs.files"), // pinned files: a choice, never in UI_RESET_KEYS
  /** Favourite files per repo — the header heart's list (`features/images/FavFiles.tsx`). A choice, never in UI_RESET_KEYS. */
  favFiles: lsKey("favFiles"),
  /**
   * This device's strip follows the order every device shares — `"0"` off,
   * absent ON. Per device: opting one screen out must not turn it off on the
   * others.
   */
  sessionTabsSync: lsKey("sessionTabs.sync"),
  /** `"1"` once this device was offered to stop that sharing during the
   *  current saver spell (`core/sessions/tabsSyncSaver.ts`); cleared when no
   *  saver is on, so the next spell asks again. */
  tabsSaverAsked: lsKey("sessionTabs.saverAsked"),
  /**
   * The SHARED tab order and open history, used instead of `sessionTabsOrder`
   * and `tabOpens` while `sessionTabsSync` is on. Synced (`shared/settings.ts`);
   * the opens are merged on adopt (`mergeOpens`), never last-write-wins, and
   * hold sessions only — a file looked at is this device's.
   */
  tabOrderShared: lsKey("tabsShared.order"), tabOpensShared: lsKey("tabsShared.opens"),
  /**
   * The last local-runner reading this phone was told, so an offline open can
   * say "last seen: qwen3-coder:30b holding 18.2 GB, 2h ago" instead of nothing.
   *
   * The RING is memory-only and deliberately not here: a series drawn as
   * current must BE current, and a chart rebuilt from an hour-old buffer after
   * a reload is the stale-presented-as-live failure the whole readout exists to
   * avoid. Only the last sample and its age persist. Per device for
   * `snapCliHealth`'s reason — it describes one desktop's runner, and carried to
   * a phone paired with another machine it would report the wrong one.
   */
  localRt: lsKey("localrt"),
  /** The id of the last reach-guard outage the phone named after a reconnect (`features/tools/reachNote.ts`): each is named once. */
  reachNoted: lsKey("reachnoted"),

} as const;

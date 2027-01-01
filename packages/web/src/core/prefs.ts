/**
 * This device's preferences, as ONE store (`prefStore.ts` is the machinery).
 *
 * Every entry keeps the key and the reader/writer it always had — nothing here
 * invents a storage key (`storage.ts` owns them) and nothing bypasses a
 * module's own setter (`setThemeChoice` pushes the theme to `<html>`,
 * `setTermZoom` refits the terminal, `setPulseEnabled` drops the window…).
 * What changed is where the VALUE is held: once, here, instead of a `useState`
 * in App plus a ref mirror plus a write effect.
 *
 *  - read in a component: `usePref("theme")`
 *  - read in a long-lived callback (the queue pump, a socket handler):
 *    `prefRef("autoSend").current` — updated in the same call as the write, so
 *    it is never a render behind
 *  - write: `setPref("theme", "dark")` — saves, then publishes
 *
 * A synced key adopted from another device (`settings.ts`' `onSettingsChange`)
 * re-reads the pref naming it, here, so App no longer carries a `case` per key.
 * Dictation's three are re-read on `subscribeDictateLang`, because the
 * microphone's pill writes them mid-recording.
 *
 * Not here, on purpose: `toolbarOpen` (features/toolbarCfg owns it), `readMode`
 * (core/term), the launch defaults (a document, core/launch), and anything
 * about work in flight.
 */
import { createPrefs, flagText, onIfOne, onUnlessZero, sameList, type PrefDef } from "./prefStore.ts";
import { LS, lsBool, lsDel, lsGet, lsJson, lsSet, lsSetBool, lsSetJson } from "../storage.ts";
import { ROUTE_WORDS_DEFAULT, agentWindowWarnSetting, cleanSpendWarn, type SpendWarnCfg } from "@waterplane/shared";
import { dataSaver, setDataSaver } from "../media.ts";
import { bgFresh, setBgFresh, type BgFresh } from "./term/bgFresh.ts";
import { setThemeChoice, themeChoice, type ThemeChoice } from "../theme.ts";
import { iconScale, readerZoom, setIconScale, setReaderZoom, setTermZoom, setTextScale, termZoom, textScale } from "../uiScale.ts";
import { pulseEnabled, pulseWhenMode, setPulseEnabled, setPulseWhen } from "../link.ts";
import { localRtMode, setLocalRtMode, type LocalRtMode } from "../localRt.ts";
import { setTabsCount, setTabsEnabled, setTabsLimit, setTabsOrder, setTabsSynced, tabsCount, tabsEnabled, tabsLimit, tabsOrder, tabsSynced, type TabOrder } from "../sessionTabs.ts";
import { readerToolsMode, setReaderToolsMode, type ReaderToolsMode } from "../transcriptUtil.ts";
import { hintMode, hintSeenCount, setHintMode, type HintMode } from "../hints.ts";
import {
  dictateLang, dictateTermsText, offeredLangCodes, setDictateLang, setDictateTermsText, setOfferedLangs,
  subscribeDictateLang,
} from "../dictateLang.ts";
import { onSettingsChange } from "../settings.ts";
import type { RepoOrder } from "./launcher/model.ts";
import { AGENT_PICKS_DEFAULT, HOME_PICKS, HOME_PICKS_DEFAULT, ROW_PICKS, rowPicksFrom, TAB_PICKS_DEFAULT, type RowPick } from "../rowFacts.ts";
import { track } from "../usage.ts";
import { cleanSessOff, cleanStripHide, type StripHide } from "@waterplane/shared";
import { loadAgentWarn, saveAgentWarn, type AgentWarnCfg } from "../agentCount.ts";

export interface DevicePrefs {
  /** Data saver: smaller images, slower polling (`media.ts`). Per device. */
  saver: boolean;
  /** What the open terminal does while the app is hidden (`core/term/bgFresh.ts`). Per device. */
  bgFresh: BgFresh;
  /** Drain the send queue by itself when the link returns. Default ON, synced. */
  autoSend: boolean;
  /** Queued opens for one repo run one session at a time. Default ON, synced. */
  serialSessions: boolean;
  /** Ask before text queued offline goes out. Default ON, synced. */
  confirmQueue: boolean;
  /** Ask before closing a session that would lose work. Default ON, synced. */
  confirmClose: boolean;
  updatesAutoCheck: boolean;
  dismissedSelfUpdate: string;
  /** Ask backend + model before every fresh launch. Default OFF, synced. */
  launchAsk: boolean;
  /** Ask for the fingerprint before showing this app (`features/appLock`). Default OFF, this phone only. */
  appLock: boolean;
  /** Are this phone's device tokens sealed (`tokenVault.ts`)? Default OFF, this phone only. */
  tokenSeal: boolean;
  /** The spend marks' thresholds (`shared/spendwarn.ts`). Default ON at 2%/5% of a week, synced. */
  spendWarn: SpendWarnCfg;
  /** The "new files" strip off everywhere or per repo. Synced (`shared/striphide.ts`). */
  newStripHide: StripHide;
  /** Sessions whose "new files" strip is off on this phone. Per device. */
  newStripSessOff: string[];
  /** Close an automatic session once its work is done. Default OFF, synced —
   *  read by the HOST; a backlog row's own answer overrides it. */
  closeWhenDone: boolean;
  closeFinished: boolean;
  /** The local-model session cap as its raw synced string — `""` is the
   *  desktop's own default, `"0"` no cap. Read by the HOST. */
  localSessions: string;
  /** The large-subagent line as its raw synced string (`agentWindowWarnSetting` parses; `""` = the default). Read by the HOST for its push. */
  agentWindowWarn: string;
  /** The parallel-agent count's marks (`agentCount.ts`). Default 10 / 30, synced. */
  agentWarn: AgentWarnCfg;
  /** Return sends (vs inserts a newline). Default ON, synced. */
  enterSends: boolean;
  /** The start page's box fills in repo and time by itself. Default ON, synced. */
  startRoute: boolean;
  /** The list it reads (`shared/routewords.ts`), as written. The built-in one until it is changed. Synced. */
  routeWords: string;
  /** The compose box is a raw key pipe. Per device, never synced. */
  cliMode: boolean;
  /** Button hints: the mode, and how many have been dismissed. */
  hints: { mode: HintMode; seen: number };
  /** Hide the chrome above the compose box while typing. */
  typingRoom: boolean;
  /** Close the keyboard after a send. Default ON, per device. */
  closeKbOnSend: boolean;
  /** The open-tabs count on the top-left logo (`HomeButton`). Default ON, per device. */
  logoCount: boolean;
  /** The count badges on header buttons — bell, ☰, counted keys. Default ON, per device. */
  buttonCounts: boolean;
  /** Hold Ctrl/⌘/Alt alone → the shortcut card (`ShortcutCard.tsx`). Default ON, per device. */
  shortcutCard: boolean;
  /** After a `/btw` sent from the reader: ask, or the remembered answer. Per device. */
  btwToCli: "" | "switch" | "stay";
  /** Send tapped while the session works: ask, or the remembered answer. Per device. */
  busySend: "" | "now" | "idle";
  /** The `?` chip: "" never asked, "asked" kept, "hidden" removed (`HintToggle`). */
  hintChip: "" | "asked" | "hidden";
  /** The update-bar signature dismissed on this device. */
  dismissedUpdate: string;
  /** The connection strip. Per device. */
  netPulse: boolean;
  /** The connection strip always, or only while something is wrong. Per device. */
  netPulseWhen: "always" | "trouble";
  /** The local-runner strip's mode. Per device. */
  localRtBar: LocalRtMode;
  /** Unfolding a launcher repo scrolls to its last row. Default ON, per device. */
  unfoldToEnd: boolean;
  /** Wide layout: header and compose box in a column beside the terminal (`core/layout/sideColumn.ts`).
   *  Experimental: `off` (default) · `auto` · `on` · `stacked`. Synced. */
  sideColumn: "off" | "auto" | "on" | "stacked";
  /** That column's dragged width, CSS px (`SideColGrip.tsx`). Default 420, synced. */
  sideColWidth: number;
  /** The launcher's repo order (`core/launcher/model.ts`). Default by name, per device. */
  repoSort: RepoOrder;
  /** Repos pinned to the top of the launcher, in their placed order. Synced, per host. */
  pinnedRepos: string[];
  /** The session-tab strip: on, how many fit, which order, how many drawn. Per device. */
  tabsOn: boolean;
  tabsN: number;
  tabsSort: TabOrder;
  /** The order and open history follow every device (default on). Per device. */
  tabsSync: boolean;
  tabsMax: number;
  /** What an open-tabs row, a Cockpit card and an Agents card show (`rowFacts.ts`). Per device. */
  tabFacts: RowPick[];
  homeFacts: RowPick[];
  agentFacts: RowPick[];
  /** Plugin tiles (the simulators) on the Sessions and on the Agents view, by plugin id, whatever the repo. Per device. */
  tabTiles: string[];
  agentTiles: string[];
  /** How much of a tool call the reader shows/downloads. Synced. */
  toolsMode: ReaderToolsMode;
  /** Light / dark / follow the OS. Per device. */
  theme: ThemeChoice;
  /** Text and icon size, and the two surfaces' own zooms (`uiScale.ts`). */
  txtScale: number;
  icScale: number;
  tZoom: number;
  rZoom: number;
  /** Dictation: the language, the languages the pill lists, the vocabulary. */
  dictLang: string;
  dictLangCodes: string[];
  dictTerms: string;
}

/** A `"1"`/`"0"` flag on one key, through `lsGet`/`lsSet`. */
function flag(key: string, parse: (raw: string | null) => boolean, synced = false): PrefDef<boolean> {
  return {
    load: () => parse(lsGet(key)),
    save: (v) => lsSet(key, flagText(v)),
    keys: synced ? [key] : undefined,
  };
}

/** The count badges hide by one attribute on `<html>` (CSS `.notif-badge`, `.count-badge`), so no
 *  badge site has to remember the switch. Returns the value so `load` can apply it at boot. */
function applyButtonCounts(on: boolean): boolean {
  if (typeof document !== "undefined") {
    if (on) document.documentElement.removeAttribute("data-counts");
    else document.documentElement.setAttribute("data-counts", "off");
  }
  return on;
}

/** Typing room is OFF until a person turns it on (journey D8: tapping the box must not hide
 *  the header unasked). A stored choice, either way, is kept. */
function loadTypingRoom(): boolean {
  return lsGet(LS.typingRoom) === "1";
}

export const prefs = createPrefs<DevicePrefs>({
  saver: { load: dataSaver, save: setDataSaver },
  bgFresh: { load: bgFresh, save: setBgFresh },
  autoSend: flag(LS.autoSend, onUnlessZero, true),
  serialSessions: flag(LS.serialSessions, onUnlessZero, true),
  confirmQueue: flag(LS.confirmQueue, onUnlessZero, true),
  confirmClose: flag(LS.confirmClose, onUnlessZero, true),
  // Default ON, and the host's own words for off: it reads this key as a STRING ("false"/"0"/"off").
  updatesAutoCheck: {
    load: () => !["false", "0", "off"].includes((lsGet(LS.updatesAutoCheck) ?? "").trim().toLowerCase()),
    save: (v) => lsSet(LS.updatesAutoCheck, v ? "true" : "false"),
    keys: [LS.updatesAutoCheck],
  },
  dismissedSelfUpdate: { load: () => lsGet(LS.dismissedSelfUpdate) || "", save: (v) => lsSet(LS.dismissedSelfUpdate, v) },
  // Default OFF, so `lsBool` and not `!== "0"`: a device that has never heard
  // of this key must not read its absence as "ask me".
  launchAsk: { load: () => lsBool(LS.launchAsk), save: (v) => lsSetBool(LS.launchAsk, v), keys: [LS.launchAsk] },
  // Default OFF for the same reason; a device key, so no `keys` list.
  appLock: { load: () => lsBool(LS.appLock), save: (v) => lsSetBool(LS.appLock, v) },
  // A reading, never a switch: the flag moves only inside `tokenVault.ts`'s commits, after the
  // blob is on disk. `setPref` only refreshes what a mounted row shows.
  tokenSeal: { load: () => lsBool(LS.tokenSealOn), save: () => { /* the vault is the one writer */ } },
  newStripHide: {
    load: () => cleanStripHide(lsJson<unknown>(LS.newStripHide, null)),
    // A default is never written back: shown everywhere deletes the key.
    save: (v) => { if (v.all || v.repos.length) lsSetJson(LS.newStripHide, v); else lsDel(LS.newStripHide); },
    keys: [LS.newStripHide],
    same: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  },
  newStripSessOff: {
    load: () => cleanSessOff(lsJson<unknown>(LS.newStripSessOff, null)),
    save: (v) => { if (v.length) lsSetJson(LS.newStripSessOff, v); else lsDel(LS.newStripSessOff); },
    same: sameList,
  },
  spendWarn: {
    load: () => cleanSpendWarn(lsJson<unknown>(LS.spendWarn, null)),
    save: (v) => lsSetJson(LS.spendWarn, v),
    keys: [LS.spendWarn],
    same: (a, b) => JSON.stringify(a) === JSON.stringify(b),
  },
  // Default OFF for `launchAsk`'s reason: absent must read as "keep them open",
  // the default the person chose (`closeWhenDoneSetting` reads it the same way).
  // Default ON (`closeFinishedSetting`): finished sessions close themselves until somebody says no.
  closeFinished: { load: () => lsBool(LS.closeFinished, true), save: (v) => lsSetBool(LS.closeFinished, v), keys: [LS.closeFinished] },
  closeWhenDone: { load: () => lsBool(LS.closeWhenDone), save: (v) => lsSetBool(LS.closeWhenDone, v), keys: [LS.closeWhenDone] },
  // Absent is the DESKTOP's default (`WATERPLANE_LOCAL_SESSIONS`, else 1), so
  // choosing "desktop default" deletes the key rather than writing a number.
  localSessions: {
    load: () => lsGet(LS.localSessions) ?? "",
    save: (v) => (v ? lsSet(LS.localSessions, v) : lsDel(LS.localSessions)),
    keys: [LS.localSessions],
  },
  agentWindowWarn: {
    load: () => lsGet(LS.agentWindowWarn) ?? "",
    save: (v) => (v ? lsSet(LS.agentWindowWarn, v) : lsDel(LS.agentWindowWarn)),
    keys: [LS.agentWindowWarn],
  },
  agentWarn: {
    load: loadAgentWarn,
    save: saveAgentWarn,
    keys: [LS.agentWarn],
    same: (a, b) => a.warn === b.warn && a.alarm === b.alarm,
  },
  enterSends: flag(LS.enterSends, onUnlessZero, true),
  startRoute: flag(LS.startRoute, onUnlessZero, true),
  routeWords: { load: () => lsGet(LS.routeWords) ?? ROUTE_WORDS_DEFAULT, save: (v) => lsSet(LS.routeWords, v), keys: [LS.routeWords], reread: true },
  cliMode: flag(LS.cliMode, onIfOne),
  hints: {
    load: () => ({ mode: hintMode(), seen: hintSeenCount() }),
    // The mode is the only half a tap writes; `resetHints()` clears the seen
    // half itself and the caller RE-READS (`prefs.reload`) — a `setPref` there
    // wrote `waterplane.hints` a second time, one more sync push for nothing.
    save: (v) => setHintMode(v.mode),
    keys: [LS.hints],
    same: (a, b) => a.mode === b.mode && a.seen === b.seen,
  },
  closeKbOnSend: flag(LS.closeKbOnSend, onUnlessZero),
  logoCount: flag(LS.logoCount, onUnlessZero),
  buttonCounts: {
    load: () => applyButtonCounts(onUnlessZero(lsGet(LS.buttonCounts))),
    save: (v) => { lsSet(LS.buttonCounts, flagText(v)); applyButtonCounts(v); },
  },
  shortcutCard: flag(LS.shortcutCard, onUnlessZero),
  btwToCli: {
    load: () => { const v = lsGet(LS.btwToCli); return v === "switch" || v === "stay" ? v : ""; },
    save: (v) => { if (v) lsSet(LS.btwToCli, v); else lsDel(LS.btwToCli); },
  },
  busySend: {
    load: () => { const v = lsGet(LS.busySend); return v === "now" || v === "idle" ? v : ""; },
    save: (v) => { if (v) lsSet(LS.busySend, v); else lsDel(LS.busySend); },
  },
  hintChip: {
    load: () => { const v = lsGet(LS.hintChip); return v === "asked" || v === "hidden" ? v : ""; },
    save: (v) => { if (v) lsSet(LS.hintChip, v); else lsDel(LS.hintChip); },
  },
  typingRoom: { load: loadTypingRoom, save: (v) => lsSet(LS.typingRoom, flagText(v)) },
  dismissedUpdate: { load: () => lsGet(LS.dismissedUpdate) || "", save: (v) => lsSet(LS.dismissedUpdate, v) },
  netPulse: { load: pulseEnabled, save: setPulseEnabled },
  netPulseWhen: { load: pulseWhenMode, save: setPulseWhen },
  localRtBar: { load: localRtMode, save: setLocalRtMode },
  unfoldToEnd: flag(LS.unfoldToEnd, onUnlessZero),
  // `sideColumn.ts`'s `sideColumnMode`, inline: that module reads this one. The default is never written.
  sideColumn: {
    load: () => { const v = lsGet(LS.sideColumn); return v === "auto" || v === "on" || v === "stacked" ? v : "off"; },
    save: (v) => { if (v === "off") lsDel(LS.sideColumn); else lsSet(LS.sideColumn, v); },
    keys: [LS.sideColumn],
  },
  // 320..800 and 420 by default, `sideColumn.ts`'s numbers inline for the same reason. Never written at the default.
  sideColWidth: {
    load: () => { const n = Number(lsGet(LS.sideColWidth)); return lsGet(LS.sideColWidth) && Number.isFinite(n) ? Math.round(Math.min(800, Math.max(320, n))) : 420; },
    save: (v) => { if (v === 420) lsDel(LS.sideColWidth); else lsSet(LS.sideColWidth, String(v)); },
    keys: [LS.sideColWidth],
  },
  repoSort: { load: () => lsGet(LS.repoSort) === "name" ? "name" : "sessions", save: (v) => { if (v === "name") lsSet(LS.repoSort, v); else lsDel(LS.repoSort); } },
  pinnedRepos: {
    load: () => { const v = lsJson<unknown>(LS.pinnedRepos, []); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; },
    save: (v) => { if (v.length) lsSetJson(LS.pinnedRepos, v); else lsDel(LS.pinnedRepos); },
    keys: [LS.pinnedRepos], same: sameList,
  },
  tabsOn: { load: tabsEnabled, save: setTabsEnabled },
  tabsN: { load: tabsCount, save: setTabsCount },
  tabsSort: { load: tabsOrder, save: setTabsOrder, keys: [LS.tabOrderShared] },
  tabsSync: { load: tabsSynced, save: setTabsSynced },
  tabsMax: { load: tabsLimit, save: setTabsLimit },
  tabFacts: rowPicksPref(LS.tabRowShow, ROW_PICKS, TAB_PICKS_DEFAULT, LS.tabRowFacts),
  homeFacts: rowPicksPref(LS.homeRowShow, HOME_PICKS, HOME_PICKS_DEFAULT, LS.homeRowFacts),
  agentFacts: rowPicksPref(LS.agentRowShow, ROW_PICKS, AGENT_PICKS_DEFAULT),
  tabTiles: idsPref(LS.tabTiles),
  agentTiles: idsPref(LS.agentTiles),
  toolsMode: { load: readerToolsMode, save: setReaderToolsMode, keys: [LS.readerTools] },
  theme: { load: themeChoice, save: setThemeChoice },
  txtScale: { load: textScale, save: setTextScale },
  icScale: { load: iconScale, save: setIconScale },
  tZoom: { load: termZoom, save: setTermZoom },
  rZoom: { load: readerZoom, save: setReaderZoom },
  dictLang: { load: dictateLang, save: setDictateLang, reread: true },
  dictLangCodes: { load: offeredLangCodes, save: setOfferedLangs, reread: true, same: sameList },
  dictTerms: { load: dictateTermsText, save: setDictateTermsText, keys: [LS.dictateTerms], reread: true },
});

export type PrefKey = keyof DevicePrefs;

/** Re-render on one preference. */
export function usePref<K extends PrefKey>(k: K): DevicePrefs[K] {
  return prefs.use(k);
}

/** Save one preference and publish it. */
export function setPref<K extends PrefKey>(k: K, v: DevicePrefs[K]): void {
  prefs.set(k, v);
}

/** The large-subagent line in tokens, for a render or callback outside a pref hook: the ONE reading
 *  the chip, the toast and the sheet share with the host's push (`agentWindowWarnSetting`). */
export function agentWarnTok(): number {
  return agentWindowWarnSetting(lsGet(LS.agentWindowWarn));
}

/** The current value for a callback that runs outside a render. */
export function prefRef<K extends PrefKey>(k: K): { readonly current: DevicePrefs[K] } {
  return prefs.ref(k);
}

/**
 * One step of the console zoom, from the terminal's own corner or from
 * Settings. The applying is `uiScale.ts`'s, through the event `Terminal.tsx`
 * is subscribed to — which refits the grid and reports the new cols/rows, so
 * the host resizes the PTY and the CLI actually gets the room the zoom made.
 */
export function applyTermZoom(v: number): void {
  track("action:uiscale.term");
  setPref("tZoom", v);
}

/** The same step for the reader: one `--ui-font` override on its subtree
 *  (`readerScale`), one repaint and no re-render of anything below. */
export function applyReaderZoom(v: number): void {
  track("action:uiscale.reader");
  setPref("rZoom", v);
}

// Another device's copy of a synced key landed: re-read the pref naming it.
// Module-lifetime on purpose — the preference outlives any one screen.
onSettingsChange((key) => { prefs.adopt(key); });
// The microphone's pill writes dictation's three mid-recording; Settings
// redraws from the same store.
subscribeDictateLang(() => { for (const k of ["dictLang", "dictLangCodes", "dictTerms"] as const) prefs.reload(k); });

/** What a row shows: the default is never written back (no key reads as it). `old`: the key of the facts alone, read
 *  until the first change and dropped with it, or taking everything back to the default would bring the old list up. */
function rowPicksPref(key: string, allowed: readonly RowPick[], dflt: readonly RowPick[], old?: string): PrefDef<RowPick[]> {
  return {
    load: () => rowPicksFrom(lsJson<unknown>(key, null), old ? lsJson<unknown>(old, null) : null, allowed, dflt),
    save: (v) => { if (sameList(v, dflt)) lsDel(key); else lsSetJson(key, v); if (old) lsDel(old); },
    same: sameList,
  };
}

/** A list of ids, empty by default. */
function idsPref(key: string): PrefDef<string[]> {
  return {
    load: () => { const v = lsJson<unknown>(key, []); return Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []; },
    save: (v) => { if (v.length) lsSetJson(key, v); else lsDel(key); },
    same: sameList,
  };
}

/**
 * Settings that follow the USER, not the browser.
 *
 * Everything the app remembers has lived in localStorage, which was right for
 * most of it — a send queue, a scroll watermark, a measured uplink rate all
 * describe THIS device. But the same store also held the things the user
 * AUTHORED: prompt templates (snippets), fan-out presets, header commands, the
 * prompt pad, the toolbar layout, the default launch flags. Those are not
 * properties of a browser, and keeping them there meant a phone, a desktop tab
 * and the Android shell each had their own private copy — write a template on
 * the phone and it does not exist anywhere else, reinstall the PWA and it is
 * gone. There is exactly one host and it already persists far more valuable
 * state, so that is where they belong.
 *
 * The design is deliberately dumb, because the alternative is a sync engine:
 *
 *  - **Opaque values.** The host stores the raw localStorage STRING per key and
 *    never parses it. Shapes change with the client (`presets.ts`'s
 *    `{ list, removed }` grew a field once already); a host that understood
 *    them would have to be upgraded in lockstep with the UI it serves — which
 *    it explicitly is not, since `webbundle.ts` lets the phone update its own
 *    web bundle without touching the daemon.
 *  - **Last write wins, per key, on a timestamp the WRITER stamps.** No
 *    merging: two devices editing the same list concurrently is rare (one
 *    person, one phone in hand) and a wrong merge of a prompt list is worse
 *    than a lost edit that is still visible in the other client's UI until it
 *    reloads. The pad is the one key whose CLIENT merges on adopt
 *    (`shared/pad.ts`, per note, with tombstones): the host still stores a
 *    string and still compares a `ts`, and this contract is unchanged.
 *  - **An allow-list, not a mirror.** Syncing everything would drag the send
 *    outbox, the paired host address and per-device cache state onto other
 *    devices — the outbox especially, where a second device replaying another
 *    device's queue is a prompt typed twice. Keys are opted IN, one at a time.
 *
 * The list below is the contract both ends check against, which is why it is
 * here rather than in either package.
 */

import { lsKey } from "./brand.js";
import { AGENT_LARGE_TOK } from "./sessioncost.js";

/** One synced setting as the host holds it: the client's raw string + when. */
export interface SettingRecord {
  /** Exactly what the client had in localStorage — never parsed by the host. */
  value: string;
  /** Epoch ms stamped by the client that wrote it. Last write wins. */
  ts: number;
  /** Which device wrote it last, for the "changed elsewhere" notice. */
  device?: string;
}

/** The whole synced document, keyed by localStorage key. */
export type SettingsDoc = Record<string, SettingRecord>;

/**
 * The keys that follow the user.
 *
 * Every entry is content or a preference the user set ON PURPOSE and would be
 * annoyed to re-create on another device. Anything describing the device, the
 * link, or work in flight stays local — see the note below the list.
 */
export const SYNCED_SETTING_KEYS = [
  /** Reusable prompt text the compose box appends — "prompt templates". */
  lsKey("snippets"),
  /** One-tap chips in the session header (`headerCmds.ts`). */
  lsKey("headerCmds"),
  /** Fan-out sweep presets (`presets.ts`). */
  lsKey("fanout.presets"),
  /** Terminal toolbar layout: order, hidden items, pinned header actions. */
  lsKey("toolbar"),
  /** Default launch flags (model / effort / permission mode) for new sessions. */
  lsKey("launch"),
  /**
   * Ask which backend and model to run EVERY time a new session is started,
   * instead of applying `<prefix>launch` silently.
   *
   * Synced beside the defaults it modifies, and for the same reason: "I want to
   * be asked" is a statement about how this person works, not about the browser
   * they happened to say it in. A phone that asked and a desktop tab that did
   * not would make the same tap mean two different things.
   */
  lsKey("launchAsk"),
  /**
   * The experimental side column (web `core/layout/sideColumn.ts`): off, when
   * there is room, always, or held off for now. Opting into an experiment is
   * the person's choice, and "when there is room" already decides per screen.
   */
  lsKey("sideColumn"),
  /** That column's width as dragged by its left edge, CSS px (the default 420 is never written). */
  lsKey("sideColWidth"),
  /**
   * The spend warnings' thresholds (`spendwarn.ts`): orange and red as a share
   * of the week, and in dollars where no week is calibrated. How much one
   * session may spend before it is worth a mark is the person's budget, not a
   * fact about the phone it was set on.
   */
  lsKey("spendWarn"),
  /**
   * Where the session screen's "new files" strip is switched off: every repo, or
   * the repos listed (`striphide.ts`). What a person wants to see
   * follows them to their other phone; the per-session answer stays per device.
   */
  lsKey("newStripHide"),
  /** The prompt pad — untargeted drafts, written on one device, sent from another. */
  lsKey("pad"),
  /** Repos hidden from the launcher list. */
  lsKey("hiddenRepos"),
  /** Repos pinned to the top of the launcher list, in the order they were placed. */
  lsKey("pinnedRepos"),
  /** Enter submits vs. inserts a newline. */
  lsKey("enterSends"),
  /** The start page fills in the repo and the time from the words, by the list below. */
  lsKey("start.route"),
  /** That list (`routewords.ts`): what this person calls their repos, and the words for later. Absent: the built-in one. */
  lsKey("start.routeWords"),
  /**
   * The person's dictation vocabulary (`dictateterms.ts`) — words the
   * transcriber keeps getting wrong. Unlike the dictation LANGUAGE, which is a
   * fact about the phone being spoken into, this is a fact about the person's
   * work: `BA3` is misheard the same way on every device they carry.
   */
  lsKey("dictate.terms"),
  /** Drain the send queue automatically when the link returns. */
  lsKey("autoSend"),
  /** Check for waterplane and plugin updates once a day (a read; nothing applies itself). Default on. `host/updates/checker.ts` reads it. */
  lsKey("updates.autoCheck"),
  /**
   * Run queued session-opens for one repo ONE AT A TIME rather than all at once
   * (`shared/queue.ts`'s `serial`). A statement about how the person wants their
   * account's usage spent and their repo edited, which is the same wherever they
   * queue the work from — the phone that wrote the queue is rarely the device
   * that watches it drain.
   */
  lsKey("serialSessions"),
  /** Ask before draining text that was queued offline. */
  lsKey("confirmQueue"),
  /** Ask before closing a session with uncommitted or unmerged work. Default on. */
  lsKey("confirmClose"),
  /**
   * Reader view: how much of a tool call is shown, and how much of it is even
   * downloaded (`web/transcriptUtil.ts`). A preference about reading, which is
   * the same on every device the same person reads on.
   */
  lsKey("readerTools"),
  /**
   * The image annotator moves, sizes and turns a mark by KNOBS on strings
   * instead of by relative drag (`web/annKnobs.ts`). A way of pointing this
   * person chose on purpose and asked to have remembered; the annotator opens on
   * whichever device the picture happens to be on, and flipping it back every
   * time is the annoyance. Relative drag stays what a new person starts on.
   */
  lsKey("annKnobs"),
  /**
   * The image annotator's toolbar as the person arranged it — which controls
   * show, their order, rail or row (`web/annLayout.ts`). Authored, like the
   * terminal toolbar's layout above, and for the same reason.
   */
  lsKey("annTools"),
  /**
   * Button hints: the mode, and which explanations have been dismissed
   * (`web/hints.ts`). Synced because the whole point of dismissing one is not
   * being told again — being re-taught on the desktop what you already read on
   * the phone is the annoyance the feature exists to remove.
   */
  lsKey("hints"),
  /**
   * Which ring the per-repo identity colours come from, and every hue a person
   * pinned over it (`shared/repocolor.ts`).
   *
   * Synced, unlike `<prefix>theme` two rules below — and the two look alike enough
   * that the difference is worth stating. The theme is a fact about the DEVICE
   * (a phone in a dark bedroom, a desktop under a window). Which colour a repo
   * is, is a fact about the PERSON: it is the thing they use to recognise a
   * group header at a glance and a tab at 85 px, and having it be one colour on
   * the phone and another on the desktop would cost exactly the recognition the
   * colour exists for.
   */
  lsKey("repoColors"),
  /** How a date is written (`datefmt.ts`, e.g. `yyyy.mm.dd`): a fact about the person, like the colours. */
  lsKey("dateFormat"),
  /**
   * Which apps a build downloaded from the desktop may install by itself
   * (`web/installPolicy.ts`, mirrored into the Android shell).
   *
   * Synced for the same reason `<prefix>repoColors` is: it is a fact about the
   * PERSON and their own apps — "Tiptoi and TalkingPictures are mine, put the
   * new build on without asking" is the same answer on every phone they carry,
   * and a second phone that had to be taught it again would be asked the one
   * question this feature exists to stop asking.
   *
   * It grants nothing by itself. The phone's own "install unknown apps" access
   * is per DEVICE and is not synced, cannot be, and is the thing that actually
   * decides whether anything installs.
   */
  lsKey("installAllow"),
  /**
   * Close an AUTOMATIC session (`backlog · <repo> · <label>`, the one a fired
   * item opens) once its work is done and it has lingered — `"1"` on, anything
   * else (and absent) OFF. Read by the HOST, which is why it is a constant
   * below rather than only a localStorage name: `closeWhenDoneSetting` is the
   * one parse. An item's own `Intent.closeWhenDone` overrides it either way.
   *
   * Synced because it is a statement about how the person works — "leave what
   * the machine did open until I have looked at it" — and the desktop is the
   * one place it acts, whichever device said it.
   */
  lsKey("backlog.closeWhenDone"),
  /**
   * Close ANY session by itself once its work is finished and nothing is left in it
   * (R-sessions-076) — absent is ON, `"0"` off. Read by the HOST (`closeFinishedSetting`),
   * the one place that can act; synced for the reason the key above is.
   */
  lsKey("closeFinished"),
  /**
   * How many LOCAL-model coding sessions may be working at once on this
   * desktop (`LOCAL_SESSIONS_KEY`, read by the HOST — `localSessionsSetting` is
   * the one parse). A whole number; `"0"` is no cap; absent is the desktop's
   * own default (`WATERPLANE_LOCAL_SESSIONS`, else 1). Synced because the cap
   * acts on the desktop whichever device set it.
   */
  lsKey("local.maxSessions"),
  /**
   * The parallel-agent marks (`web/agentCount.ts`): above `warn` the strip's
   * count turns amber, above `alarm` red, each rise one toast. Synced: how many
   * agents at once is "too many" is the person's answer about their own desktop
   * and account, not a fact about the phone it was set on.
   */
  lsKey("agentWarn"),
  /**
   * Free disk space, in GB, under which the desktop strip shows it (`web/localRt.ts`,
   * `cleanDiskMark`). Synced: how much room is too little is about the desktop's disk.
   */
  lsKey("diskMarkGb"),
  /**
   * The context size, in tokens, at which a RUNNING subagent is called large
   * (`AGENT_WINDOW_WARN_KEY`, `agentWindowWarnSetting` the one parse): the
   * context sheet's line and the host's one push per agent. Synced because the
   * host pushes on it whichever device set it.
   */
  lsKey("agentWindowWarn"),
  /**
   * The one-time star question was answered (`web/features/starAsk`). Synced
   * because it is asked once per person: a "no thanks" on the phone must hold
   * on the laptop too.
   */
  lsKey("starAsked"),
  /** Choices one phone kept here before its app was cleared, for its own next pairing (`web/keep/keptDoc.ts`). Never a sign-in or a key. */
  lsKey("phoneKept"),
  /**
   * The session-tab strip's order and its open history, SHARED — read in place
   * of the per-device pair (`sessionTabs.order`, `sessionTabs.opens`) while a
   * device has "sync tab order" on (`web/sessionTabs.ts`; the default). The
   * owner asked for the strip to read the same on the phone and the desktop:
   * "last opened first" answers "where was I", and that is the same answer
   * whichever screen you were last on. The per-device pair stays, untouched,
   * for a device switched off. The opens are merged on adopt, never
   * last-write-wins — two devices bump different sessions at once.
   */
  lsKey("tabsShared.order"),
  lsKey("tabsShared.opens"),
] as const satisfies readonly string[];

/** The synced key the host reads for the local-model session cap. */
export const LOCAL_SESSIONS_KEY = lsKey("local.maxSessions");

/** The biggest cap a person may type; anything above is "no cap" in practice. */
export const LOCAL_SESSIONS_MAX = 16;

/**
 * The local-model cap off its raw string: a whole number 1..16 is that cap,
 * `"0"` is NO cap (`null`), and absent, empty or garbage is `fallback` — the
 * desktop's own default, never a guessed number.
 */
export function localSessionsSetting(raw: string | undefined | null, fallback: number | null): number | null {
  const v = (raw ?? "").trim();
  if (!/^\d{1,2}$/.test(v)) return fallback;
  const n = Number(v);
  if (n === 0) return null;
  return n <= LOCAL_SESSIONS_MAX ? n : fallback;
}

/** The synced key the host and the phone read for the large-subagent line. */
export const AGENT_WINDOW_WARN_KEY = lsKey("agentWindowWarn");

/** The smallest and largest line a person may set, in tokens. */
export const AGENT_WINDOW_WARN_MIN = 50_000;
export const AGENT_WINDOW_WARN_MAX = 2_000_000;

/**
 * The large-subagent line off its raw synced string: a positive whole number
 * of tokens within [50k, 2M] is that line; absent, empty, fractional, out of
 * range or garbage is `AGENT_LARGE_TOK` — the default, never a guessed number.
 */
export function agentWindowWarnSetting(raw: string | undefined | null): number {
  const v = (raw ?? "").trim();
  if (!/^\d{1,7}$/.test(v)) return AGENT_LARGE_TOK;
  const n = Number(v);
  return n >= AGENT_WINDOW_WARN_MIN && n <= AGENT_WINDOW_WARN_MAX ? n : AGENT_LARGE_TOK;
}

/** The synced key the host reads for the global close-when-done default. */
export const CLOSE_WHEN_DONE_KEY = lsKey("backlog.closeWhenDone");

/**
 * The global *close automatic sessions when done* default, off the raw synced
 * string. `"1"`/`"true"` is on (the client's flag spelling); absent, empty or
 * anything else is OFF — the default the person chose: nothing closes a
 * session they did not ask to have closed.
 */
export function closeWhenDoneSetting(raw: string | undefined | null): boolean {
  return raw === "1" || raw === "true";
}

/** The synced key the host reads for "finished sessions close themselves". */
export const FINISHED_CLOSE_KEY = lsKey("closeFinished");

/** Off the raw synced string: ON unless the person switched it off (the owner's default, 2026-12-24). */
export function closeFinishedSetting(raw: string | undefined | null): boolean {
  return raw !== "0" && raw !== "false";
}

/** The synced key the host reads for which apps may install by themselves. */
export const INSTALL_ALLOW_KEY = lsKey("installAllow");

/** Its package names off the raw synced string; `null` when no phone ever sent the list or it does
 *  not read. Absent is not "none allowed". */
export function installAllowSetting(raw: string | undefined | null): string[] | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && !!s) : null;
  } catch { return null; }
}

export type SyncedSettingKey = (typeof SYNCED_SETTING_KEYS)[number];

/**
 * Why the obvious candidates are NOT in the list above — kept as prose because
 * the next person to add a key will ask exactly this.
 *
 *  - `<prefix>outbox` / `<prefix>compose.*` / `<prefix>deadUploads` — work in flight.
 *    Replaying another device's queue types the same prompt twice; the ack
 *    ledger de-dupes a RETRY of the same ackId, not a second device deciding to
 *    send someone else's entry.
 *  - `<prefix>hostBase`, `<prefix>deviceId` — what makes this device this device.
 *  - `<prefix>dataSaver`, `<prefix>uploadScale`, `<prefix>upKbps` — properties of the
 *    LINK. A phone on a DERP-relayed 5G path and a desktop on the LAN want
 *    opposite answers, and copying one over the other makes the bad link worse.
 *  - `<prefix>theme` — light, dark, or follow the OS (`web/theme.ts`). The one
 *    that looks most like a fact about the PERSON and is not: the phone is held
 *    in a dark bedroom and the desktop sits under an office window, the two
 *    panels are different, and "dark on OLED" is a battery decision about one
 *    of them. `system` — the DEFAULT — already carries the per-person answer,
 *    since each OS is told the same thing by the same person; what an explicit
 *    pick overrides is THIS device's OS, which is a fact about this device.
 *    There is a second reason, learned while building it. Every synced key is
 *    last-write-wins on a CLIENT-SUPPLIED timestamp, and a client that reports
 *    a wrong clock parks that key for as long as the skew lasts: nothing ever
 *    lowers a stored `ts`, so every later pick loses to it and is echoed back
 *    undone. For the pad or the toolbar that risk buys a feature worth having.
 *    For a setting whose whole job is one tap that changes what you are looking
 *    at, a failure mode where the tap silently reverts is worse than not
 *    syncing at all.
 *  - `<prefix>netPulse` — the permanent connection strip (`web/netpulse.ts`). It
 *    looks like a display preference, but switching it on spends THIS device's
 *    radio on an extra ping every three seconds and THIS device's screen on
 *    22 px: exactly the trade a phone on a bad tunnel wants to make and a
 *    desktop on the LAN does not. Same reason as the row above.
 *  - `<prefix>snap.*`, `<prefix>slashCache`, `<prefix>artMarks`, `<prefix>trSeen.*`,
 *    `<prefix>pull.state`, `<prefix>netlog` — caches and per-device reading
 *    positions, all re-derivable and all bigger than they look.
 *  - `<prefix>dismiss*`, `<prefix>lastForcedReload`, `<prefix>webUpdate.*` — this
 *    browser's own history with its own banners.
 */
/** Cheap membership test that also narrows the type. */
export function isSyncedKey(key: string): key is SyncedSettingKey {
  return (SYNCED_SETTING_KEYS as readonly string[]).includes(key);
}

/**
 * Per-value cap, sized ABOVE what the client's own caps can produce: a full
 * preset list is 80 items × 8000 chars ≈ 640 KB, and a value the host refuses
 * is the worst outcome available — the two ends then disagree with nothing on
 * screen saying so. Anything past this is a client bug, not a big list.
 */
export const MAX_SETTING_BYTES = 1024 * 1024;

/** Whole-document cap, so a misbehaving client cannot grow the file forever. */
export const MAX_SETTINGS_BYTES = 4 * 1024 * 1024;

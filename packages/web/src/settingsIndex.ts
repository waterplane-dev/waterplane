/**
 * What is IN Settings, as data — the one list of every row on that screen, the
 * group it belongs to and the words somebody would type looking for it.
 *
 * It exists for three jobs that were previously done three different ways or
 * not at all:
 *
 *  - **Search.** Seventeen sections and sixty-odd switches is past the point
 *    where scrolling is a way to find anything. A query is matched against this
 *    catalogue, never against the rendered DOM: a row's *keywords* are how
 *    "dark mode", "font", "password" or "battery" find the rows that actually
 *    answer them, and none of those words appear in the labels.
 *  - **Grouping.** The seventeen sections were seventeen decisions taken one at
 *    a time, and three of them ("Usage", "Usage limit", "Usage budget") were
 *    one subject filed under three heads. The group a row lives in is stated
 *    here once, so moving a row between groups is an edit to this file and not
 *    a cut-and-paste of JSX.
 *  - **A check.** `settingsIndex.test.mjs` reads `App.tsx` and fails when a
 *    rendered row carries an id this file does not name, or when this file
 *    names an id nothing renders. A catalogue nothing verifies is a catalogue
 *    that silently goes stale, and a stale one makes search quietly lie —
 *    the row is on screen and the query that should find it does not.
 *
 * Pure on purpose: no React, no DOM, no storage. The kit that draws the rows is
 * `SettingsKit.tsx`; what the rows DO stays in `App.tsx`, which is where the
 * state they mutate lives.
 */

/** The six SECTIONS Settings draws, named after the task that brings a person
 *  there (whole-app journey spec D6). A row's `group` below is its section. */
export type SettingsSectionId = "sessions" | "notifications" | "appearance" | "offline" | "connection" | "limits";

/** The group a feature's settings rows name (`SettingsRowsDef` in `sdk/types.ts`): a section id, or one
 *  of the two retired groups ("writing", "tools") a manifest may still name — `sectionOfGroup` says
 *  where those land. Code ids are never renamed, only where they are drawn. */
export type SettingsGroupId = SettingsSectionId | "writing" | "tools";

/** A section of rows, in the order Settings draws them. */
export interface SettingGroupMeta {
  id: SettingsSectionId;
  /** The heading, exactly as it reads on screen. */
  title: string;
}

/** One row — a switch, a choice, an action, a stepper or a slider. */
export interface SettingRowMeta {
  id: string;
  /** Owning section id (an extension's row may name a retired group; `addSettingRows` maps it). */
  group: SettingsSectionId;
  /** The label on the row, as it reads on screen. */
  label: string;
  /**
   * The words that are NOT on the row but are what somebody types. "dark" for
   * the theme, "font" for text size, "battery" for the background link. Split
   * on whitespace like the query is, so order does not matter.
   */
  keywords?: string;
}

/**
 * Six sections, each named after a task (spec D6, Q10). Settings opens with
 * all six folded: the headings are the table of contents, and the 100-odd
 * rows under them were past the point where scrolling finds anything. What
 * brings somebody here is a session behaving differently from how they want
 * it to, so that is first. "Tools & diagnostics" and "Writing & reading" are
 * gone: their rows went to the task each one serves.
 */
export const SETTING_GROUPS: SettingGroupMeta[] = [
  { id: "sessions", title: "Start sessions" },
  { id: "notifications", title: "Notifications" },
  { id: "appearance", title: "Look and feel" },
  { id: "offline", title: "Phone and offline" },
  { id: "connection", title: "Desktops and connection" },
  { id: "limits", title: "Limits and cost" },
];

/** Where a manifest's group is drawn when the row itself does not say (an extension's row). */
const GROUP_SECTION: Record<SettingsGroupId, SettingsSectionId> = {
  sessions: "sessions", notifications: "notifications", appearance: "appearance", offline: "offline",
  connection: "connection", limits: "limits", writing: "appearance", tools: "connection",
};

/** The section a manifest's group lands in. */
export function sectionOfGroup(g: SettingsGroupId | string): SettingsSectionId {
  return GROUP_SECTION[g as SettingsGroupId] ?? "connection";
}

/** A section's heading. */
export function sectionTitle(id: string): string | undefined {
  return SETTING_GROUPS.find((g) => g.id === id)?.title;
}

/*
 * A group carries no keywords of its own, deliberately.
 *
 * It did, and every word in the list matched every row underneath: "gemini" on
 * the Sessions group meant a search for it returned all fourteen session rows —
 * the backend, the model, both budget ceilings — instead of the eight that were
 * about the oracle (now a plugin, found under Tools' `plugins` row). A
 * group-level word is a word about a dozen rows at once,
 * which is the opposite of what a query is for. The group's TITLE still matches
 * its rows, because searching "notifications" to see the notification settings
 * is a person asking for the group; a synonym of a single row belongs on that
 * row.
 */

/**
 * Every row on the screen.
 *
 * Keywords carry the vocabulary the labels do not: the failure this is written
 * against is a person who knows exactly what they want to change and cannot
 * find the word the app chose for it.
 */
export const SETTING_ROWS: SettingRowMeta[] = [
  // ── Sessions ───────────────────────────────────────────────────────────
  { id: "launch-backend", group: "sessions", label: "backend", keywords: "binary claude engine which runs cli plugin" },
  { id: "launch-model", group: "sessions", label: "model", keywords: "opus sonnet haiku alias version local hosted default" },
  { id: "launch-effort", group: "sessions", label: "effort", keywords: "reasoning thinking depth high low" },
  { id: "launch-permission", group: "sessions", label: "permission mode", keywords: "approvals dangerous skip ask tool calls yolo bypass" },
  { id: "launch-remote", group: "sessions", label: "remote control", keywords: "claude.ai steer remote-control" },
  { id: "launch-ask", group: "sessions", label: "ask before each launch", keywords: "prompt every time silently defaults pick" },
  { id: "week-all-desktops", group: "limits", label: "count every paired desktop", keywords: "week share percent calibration peer desktop spend weekly limit other machine sum" },
  { id: "spend-warn", group: "limits", label: "spend marks", keywords: "cost warning orange red triangle threshold dollars percent week alert expensive api" },
  { id: "confirm-close", group: "sessions", label: "ask before closing a session", keywords: "close confirm uncommitted unmerged warning don't ask again dialog" },
  { id: "close-finished", group: "sessions", label: "close finished sessions", keywords: "automatic auto-close done idle nothing left recently closed memory keep open fan-out" },
  { id: "close-when-done", group: "sessions", label: "close automatic sessions sooner", keywords: "backlog scheduled linger keep open reap slot auto-close" },
  { id: "local-sessions", group: "sessions", label: "local model sessions at once", keywords: "ollama qwen gpu runner local model limit cap one at a time concurrent" },
  { id: "hosted-notice", group: "sessions", label: "hosted-model notice", keywords: "privacy disclaimer acknowledge server third party leaves machine" },
  { id: "limit-auto", group: "limits", label: "auto-continue after a usage limit", keywords: "rate limit resume reset blocked wall resurrect" },
  { id: "net-retry", group: "sessions", label: "retry on network errors", keywords: "network wifi offline dns outage api error continue retry automatic connection lost" },
  { id: "budget", group: "limits", label: "usage budget", keywords: "reserve headroom pause unattended percent ceiling session window" },
  { id: "budget-session", group: "limits", label: "session ceiling", keywords: "5-hour window percent reserve pause headroom" },
  { id: "automation", group: "sessions", label: "Backlog", keywords: "automation waiting work queued scheduled schedule schedules clock cron runs on its own backlog auto peer" }, // glossary-ignore: the old name, kept as a search word
  { id: "weekburn", group: "limits", label: "Usage pace", keywords: "week-end burn usage pace this week's burn spend leftover unused budget subscription repos improve" }, // glossary-ignore: the old name, kept as a search word
  { id: "budget-weekly", group: "limits", label: "weekly ceiling", keywords: "week cap percent reserve" },
  { id: "budget-leftover", group: "limits", label: "leftovers in a new week", keywords: "leftover reset week spare budget before reset waiver" },
  { id: "billing-profile", group: "limits", label: "billing profile", keywords: "api key subscription bedrock vertex cloud account detect override console" },
  { id: "billing-periods", group: "limits", label: "dollar periods and caps", keywords: "month monthly week day spend cap budget dollars billing cycle anchor rolling span time zone limit" },
  { id: "ask-rules", group: "sessions", label: "ask before", keywords: "ask rules permission confirm git push force main master deploy publish dangerous irreversible guard tap prod release" },
  { id: "auto-compact-default", group: "sessions", label: "auto-compact window", keywords: "autoCompactWindow compact context 400k repo setup settings.json threshold" },

  // ── Notifications ──────────────────────────────────────────────────────
  { id: "notif-push", group: "notifications", label: "Notifications on this phone", keywords: "os push web push system notification https secure context service worker" },
  { id: "notif-feed", group: "notifications", label: "In-app feed", keywords: "notifications alerts unread inbox in-app list bell notification" },
  { id: "notif-info-push", group: "notifications", label: "push information too", keywords: "receipts buzz quiet information pushes push" },
  { id: "notif-kinds", group: "notifications", label: "what may fire", keywords: "mute kinds needs you limit cli backlog prompt not delivered per type" },
  { id: "phone-setup", group: "notifications", label: "phone setup", keywords: "permission allow android background notifications install unknown apps checklist" },
  { id: "notif-shell-link", group: "notifications", label: "background link", keywords: "android apk foreground service app closed freezer wake" },
  { id: "notif-shell-battery", group: "notifications", label: "allow background use", keywords: "battery doze exemption reboot android optimisation optimization" },

  // ── Appearance ─────────────────────────────────────────────────────────
  { id: "theme", group: "appearance", label: "Theme", keywords: "dark light mode night match phone follow device colour color scheme" },
  { id: "text-size", group: "appearance", label: "text size", keywords: "font bigger smaller larger zoom readable accessibility scale" },
  { id: "icon-size", group: "appearance", label: "icon size", keywords: "glyph bigger smaller tap target thumb scale" },
  { id: "terminal-zoom", group: "appearance", label: "terminal size", keywords: "console font columns rows grid pty wrap diff cli zoom" },
  { id: "side-column", group: "appearance", label: "header beside the terminal", keywords: "wide desktop big screen monitor layout column sidebar right compose vertical height room tall" },
  { id: "repo-colours", group: "appearance", label: "repo colours", keywords: "color hue ring pin per repo tab stripe colour blind cvd" },
  { id: "date-format", group: "appearance", label: "date format", keywords: "dates day month year yyyy mm dd iso calendar locale pattern" },
  { id: "tabs", group: "appearance", label: "session tabs", keywords: "strip open sessions switch between bar top" },
  { id: "logo-count", group: "appearance", label: "number on the logo", keywords: "open tabs count badge home main screen start page top left hide" },
  { id: "button-counts", group: "appearance", label: "numbers on buttons", keywords: "bell unread count badge dot menu notifications hide header" },
  { id: "tabs-count", group: "appearance", label: "tabs that fit", keywords: "how many width narrower wider strip" },
  { id: "tabs-limit", group: "appearance", label: "most tabs shown", keywords: "limit cap max maximum how many strip hide" },
  { id: "tabs-order", group: "appearance", label: "tab order", keywords: "sort opened frequent recent where was i" },
  { id: "tabs-sync", group: "appearance", label: "same tab order on every device", keywords: "sync share phone desktop devices order opened recent across" },
  { id: "tab-facts", group: "appearance", label: "on each session in Sessions", keywords: "more on each open-tabs row fields columns data points first latest prompt started flag cost context curves graph created opened when idle how long model context age details list ctrl+e" },
  { id: "tab-tiles", group: "appearance", label: "simulators in Sessions", keywords: "garmin xcode iphone apple watch android emulator simulator tile picture plugin start page every repo" },
  { id: "agent-facts", group: "appearance", label: "on each session in Agents", keywords: "more on each card fields first latest prompt started flag cost context curves graph model idle opened details" },
  { id: "agent-tiles", group: "appearance", label: "simulators in Agents", keywords: "garmin xcode iphone apple watch android emulator simulator tile picture plugin start page every repo" },
  { id: "repo-order", group: "appearance", label: "repo order", keywords: "launcher sort alphabetical sessions open busiest list repos rank" },
  { id: "home-facts", group: "appearance", label: "on each session in Cockpit", keywords: "more on each session card first latest prompt started flag cost context curves graph hide home main screen fields data points created opened when idle how long age details row" },
  { id: "unfold-to-end", group: "appearance", label: "unfolding a repo shows its last row", keywords: "launcher expand collapse fold scroll bottom end list sessions chevron" },
  { id: "net-pulse", group: "appearance", label: "connection strip", keywords: "ping latency graph round trip bar link live network" },
  { id: "local-rt", group: "appearance", label: "desktop strip", keywords: "local runner ollama lm studio model loaded memory pressure cpu gpu utilization machine mac bar" },
  { id: "disk-mark", group: "appearance", label: "show free disk space under", keywords: "disk storage drive full low space left gb limit threshold warn desktop strip hard drive ssd" },
  { id: "new-strip", group: "appearance", label: "new files strip: show again", keywords: "new files images pictures screenshots strip hide hidden dismiss reset show again thumbnails" },
  { id: "agent-warn", group: "appearance", label: "warn above this many agents", keywords: "parallel subagents running at once count concurrent amber notice threshold" },
  { id: "agent-alarm", group: "appearance", label: "alarm above this many agents", keywords: "parallel subagents running at once count concurrent red limit threshold too many" },
  { id: "ui-reset", group: "appearance", label: "reset UI settings to default", keywords: "restore defaults factory look layout hidden buttons theme size zoom tabs strips" },

  // ── Writing & reading ──────────────────────────────────────────────────
  { id: "enter-sends", group: "appearance", label: "what Return does", keywords: "enter key send newline keyboard compose submit" },
  { id: "start-route", group: "appearance", label: "fill in repo and time for me", keywords: "start page box suggest choose repo session when model automatic words" },
  { id: "route-words", group: "appearance", label: "words that fill in the start page", keywords: "start page repo nickname keyword regex regular expression list tonight tomorrow backlog suggest ai" },
  { id: "dictate-lang", group: "appearance", label: "dictation is read as", keywords: "voice speech microphone mic whisper language german english translate transcribe auto detect" },
  { id: "dictate-langs", group: "appearance", label: "languages on the microphone", keywords: "voice speech dictation picker list offer languages mic which" },
  { id: "dictate-local", group: "appearance", label: "local dictation", keywords: "voice speech whisper microphone mic model choose change automatic turbo small large size transcribe install setup local desktop download brew" },
  { id: "dictate-terms", group: "appearance", label: "words dictation should know", keywords: "voice speech vocabulary glossary dictionary custom terms names jargon misheard recognise spelling whisper prompt" },
  { id: "close-kb-on-send", group: "appearance", label: "keyboard after Send", keywords: "keyboard close hide dismiss blur send focus" },
  { id: "shortcut-card", group: "appearance", label: "hold Ctrl to see shortcuts", keywords: "keyboard shortcut shortcuts chord hotkey cheat sheet ctrl cmd command alt option modifier hold card" },
  { id: "busy-send", group: "appearance", label: "Send while it works", keywords: "send busy working turn running queue when free ask now wait" },
  { id: "btw-to-cli", group: "appearance", label: "/btw from the reader", keywords: "btw aside overlay cli terminal switch ask reader" },
  { id: "typing-room", group: "appearance", label: "typing room", keywords: "hide chrome header keyboard space terminal rows full" },
  { id: "reader-tools", group: "appearance", label: "tool calls in the reader", keywords: "transcript fold list full download details offline" },
  { id: "hints-mode", group: "appearance", label: "button hints", keywords: "explain long press help tooltip first time" },
  { id: "hints-explain", group: "appearance", label: "explain mode", keywords: "help what does this button do tap" },
  { id: "hints-chip", group: "appearance", label: "? button on a wide window", keywords: "help question mark explain chip hide remove space header launcher" },
  { id: "hints-reset", group: "appearance", label: "explain them again", keywords: "reset dismissed hints help" },

  // ── Offline & data ─────────────────────────────────────────────────────
  { id: "install", group: "offline", label: "install this app", keywords: "pwa home screen add standalone chrome ios safari" },
  { id: "auto-send", group: "offline", label: "send by itself when back online", keywords: "auto-send the queue offline queued messages reconnect deliver hold send now" },
  { id: "serial-sessions", group: "offline", label: "messages from this phone wait their turn", keywords: "one session at a time per repo queue parallel serialize worktree agents limit" }, // glossary-ignore: the old name, kept as search words
  { id: "confirm-queue", group: "offline", label: "ask on reconnect", keywords: "queue review before sending offline drafts stale" },
  { id: "queue-manage", group: "offline", label: "Backlog", keywords: "not sent yet waiting work manage the queue queued queued messages waiting outbox" }, // glossary-ignore: the old name, kept as a search word
  { id: "bg-fresh", group: "offline", label: "in the background", keywords: "battery drain power hidden background stream offline dead zone fresh latest screen catch up" },
  { id: "data-saver", group: "offline", label: "data saver", keywords: "roaming hotel bandwidth smaller images polling mobile" },
  { id: "downloads", group: "offline", label: "downloads", keywords: "pull files artifacts background fetch resume auto copy once duplicate space keep" },
  { id: "upload-scale", group: "offline", label: "upload size", keywords: "image width shrink annotator camera photo auto slow link" },

  // ── Connection ─────────────────────────────────────────────────────────
  { id: "hosts", group: "connection", label: "Desktops", keywords: "desktop address daemon apk android pair change ip switch add remove lan wifi peer desktops tailnet tailscale computer machine" },
  { id: "code-folder", group: "connection", label: "Code folder", keywords: "root repos folder scan dev projects directory path where desktop host workspace env variable" },
  { id: "add-desktop", group: "connection", label: "Add a desktop", keywords: "new desktop host computer machine pc mac linux windows tailnet tailscale found discover scan add pair peer" },
  { id: "web-desktops", group: "connection", label: "Another desktop, in a browser", keywords: "browser web pwa no app without apk iphone ios pair second desktop another phone home screen address tailnet code" },
  { id: "demo", group: "connection", label: "try the demo", keywords: "demo sample example pretend fake tour first look leave play store reviewer" },
  { id: "pair-phone", group: "connection", label: "Pair another phone", keywords: "qr code pairing new phone add device scan invite tailscale" },
  { id: "paired-devices", group: "connection", label: "Phones signed in", keywords: "revoke sign in token phones ledger last seen remove device" },
  { id: "app-version", group: "connection", label: "app version", keywords: "apk update build install shell android" },
  { id: "endpoints", group: "connection", label: "how you reach this host", keywords: "url address lan tailscale https tunnel origin reopen connection" },
  { id: "lan-password", group: "connection", label: "LAN password", keywords: "auth gate local network secure token login public" },
  { id: "lan-gate-tailscale", group: "connection", label: "gate Tailscale too", keywords: "password auth peers trusted" },
  { id: "lan-logout", group: "connection", label: "log out this device", keywords: "auth token sign out lan" },
  { id: "app-lock", group: "connection", label: "lock this app", keywords: "fingerprint biometric face unlock pin screen lock secure phone app lock" },
  { id: "token-seal", group: "connection", label: "lock the desktop sign-ins", keywords: "token device key seal encrypt fingerprint biometric protect credential password desktop sign-in alerts background link" },
  { id: "sync-push", group: "connection", label: "push this device's settings", keywords: "sync host copy conflict templates presets toolbar wins" },

  // ── Tools & diagnostics ────────────────────────────────────────────────
  { id: "token-stats", group: "limits", label: "Token usage", keywords: "usage cost spend money per day model repo cache history tokens" },
  { id: "tool-secret", group: "connection", label: "Add a secret", keywords: "api key write only env credential" },
  { id: "desktop-setup", group: "connection", label: "desktop setup", keywords: "checklist mac screen recording accessibility permission grant live desktop helper privacy security system settings" },
  { id: "tool-repo-setup", group: "sessions", label: "Setup & health", keywords: "repo setup readings checklist gitignore claude.md context weight check fix" }, // glossary-ignore: the old name, kept as a search word
  { id: "tool-speedtest", group: "connection", label: "Speed test", keywords: "bandwidth latency diagnostics connection throughput" },
  { id: "tool-net-health", group: "connection", label: "Connection", keywords: "connection health link prompts delivery retries lost dropped" }, // glossary-ignore: the old name, kept as a search word
  { id: "tool-storage", group: "offline", label: "Storage", keywords: "space full disk bytes cache clear downloads thumbnails quota evicted free up" },
  { id: "tool-cli-health", group: "connection", label: "CLI health", keywords: "heuristics detector hook echo probe conversation log broken degraded" },
  { id: "tool-features", group: "appearance", label: "feature usage", keywords: "which features used never analytics track" },
  { id: "tool-host-stat", group: "connection", label: "host stat", keywords: "cpu memory load desktop mac pressure temperature" },
  { id: "whats-new", group: "offline", label: "what's new", keywords: "release version changelog new features overview 0.1.8 automation burn downloads notifications" },
  { id: "star-github", group: "offline", label: "star on GitHub", keywords: "star github project page source code repository support thanks open source" },
  { id: "tool-updates", group: "connection", label: "updates", keywords: "update self plugin install available new version restart roll back wait days week delay hold" },
  { id: "tool-decisions", group: "sessions", label: "decision log", keywords: "activity auto-continue usage limit what a plugin answered suggested history archive" },
  { id: "updates-auto", group: "connection", label: "check daily for updates", keywords: "update plugin automatic check github new version" },
  { id: "plugins", group: "connection", label: "plugins", keywords: "plugin extension add-on installed oracle gemini enable disable" },
];

/** Row lookup, built once — search runs on every keystroke. */
const BY_ID = new Map(SETTING_ROWS.map((r) => [r.id, r]));
const GROUP_BY_ID = new Map(SETTING_GROUPS.map((g) => [g.id, g]));

/**
 * The words a row is findable by: its own label, its own keywords, its id, and
 * its group's HEADING — nothing else. See the note on `SETTING_GROUPS`.
 */
function haystack(row: SettingRowMeta): string {
  const g = GROUP_BY_ID.get(row.group);
  return [row.label, row.keywords, g?.title, row.id.replace(/-/g, " ")]
    .filter(Boolean).join(" ").toLowerCase();
}

const HAY = new Map(SETTING_ROWS.map((r) => [r.id, haystack(r)]));

/**
 * Rows an extension catalogues for itself (`SettingsRowsDef.rows`). An
 * extension lives outside this repo's core, so its row cannot be a line in
 * `SETTING_ROWS` — and an uncatalogued row is not merely unfindable: under any
 * query it matches nothing, so its group's `gone` hides it along with the
 * heading. The vault row vanished on "vault" that way. A core id wins over an
 * extension claiming the same one.
 */
const EXTRA: SettingRowMeta[] = [];

/** Row id → the extension that contributed it (`addSettingRows`' `owner`). In-repo core rows have none. */
const OWNED = new Map<string, string>();

// ── a plugin scope on the pin ───────────────────────────────────────────────
/** The pin (`settingsFocus.ts` `settingsOnly`) is a row id, or `plugin:<id>` = ONE plugin: the `plugins`
 *  row (its section only) plus every row that extension contributes. */
export const PLUGIN_SCOPE = "plugin:";

/** The plugin id a pin scopes to, or null for a row pin / no pin. */
export function pluginScopeOf(only: string | null | undefined): string | null {
  return only && only.startsWith(PLUGIN_SCOPE) ? only.slice(PLUGIN_SCOPE.length) : null;
}

/** Core rows that ARE one builtin plugin's settings (a fixed builtin has no section in the `plugins` row, so
 *  without this its Settings button would open on a row about something else). Plugin id → core row ids. */
const CORE_OWNED: Readonly<Record<string, readonly string[]>> = { "token-stats": ["token-stats"] };

/** The row ids a plugin scope shows: the `plugins` row (only for a plugin that has a section in it: a fixed builtin
 *  in CORE_OWNED has none, and the row would draw an empty card under a code warning), the core rows that are this
 *  plugin's, then the rows the extension contributed. */
export function scopeRowIds(pluginId: string): string[] {
  const core = Object.hasOwn(CORE_OWNED, pluginId);
  return [...(core ? [] : ["plugins"]), ...(core ? CORE_OWNED[pluginId]! : []), ...[...OWNED].filter(([, o]) => o === pluginId).map(([id]) => id)];
}

const SCOPE_NAMES = new Map<string, string>();
/** The name the filter bar prints for a plugin scope (the `plugin.list` handler is the one writer). */
export function setPluginName(id: string, name: string): void { SCOPE_NAMES.set(id, name); }

// ── a named set of rows on the pin ──────────────────────────────────────────
/** `set:<name>` = a fixed handful of core rows that configure ONE thing on screen together — the gear on a
 *  screen opens Settings showing exactly them (`openSettingsSet`). Same filter bar, same "n of N". */
export const SET_SCOPE = "set:";

/** Every named set: what the filter bar calls it, and its rows (ids in `SETTING_ROWS`, held there by the test). */
export const ROW_SETS: Readonly<Record<string, { name: string; rows: readonly string[] }>> = {
  // The three lines pinned to the top of every screen: each one's show/hide, and what each one holds.
  // One set for all three gears (connection, this desktop, open tabs): hiding a line is the first thing
  // asked of any of them, and the other two lines' switches are the next.
  strips: {
    name: "the lines at the top",
    rows: ["net-pulse", "local-rt", "disk-mark", "agent-warn", "agent-alarm", "tabs", "logo-count", "button-counts", "tabs-count", "tabs-limit", "tabs-order", "tabs-sync", "tab-facts"],
  },
  // The key on the start page's Sessions view and on its Agents view (`core/sessions/ViewGear.tsx`).
  "sessions-view": { name: "the choices for Sessions", rows: ["tab-facts", "tab-tiles"] },
  "agents-view": { name: "the choices for Agents", rows: ["agent-facts", "agent-tiles"] },
};

/** The rows a `set:` pin shows, or null for any other pin. */
export function setScopeRows(only: string | null | undefined): readonly string[] | null {
  if (!only || !only.startsWith(SET_SCOPE)) return null;
  return ROW_SETS[only.slice(SET_SCOPE.length)]?.rows ?? null;
}

function pinIncludes(only: string, rowId: string): boolean {
  const set = setScopeRows(only);
  if (set) return set.includes(rowId);
  const p = pluginScopeOf(only);
  return p === null ? rowId === only : scopeRowIds(p).includes(rowId);
}

export function addSettingRows(rows: readonly (Omit<SettingRowMeta, "group"> & { group: SettingsGroupId })[], owner?: string): void {
  for (const raw of rows) {
    if (BY_ID.has(raw.id)) continue;
    const r: SettingRowMeta = { ...raw, group: sectionOfGroup(raw.group) };
    if (owner) OWNED.set(r.id, owner);
    EXTRA.push(r);
    BY_ID.set(r.id, r);
    HAY.set(r.id, haystack(r));
  }
}

/**
 * Words a row is findable by that only exist at run time — the `plugins` row
 * holds a section per installed plugin, and "sensors" or a plugin's own name
 * must find it. Replaced whole by the one writer that knows them.
 */
const WORDS = new Map<string, string>();

export function setRowWords(id: string, words: string): void {
  WORDS.set(id, words.toLowerCase());
}

/**
 * Every term must appear somewhere in the row's words — AND, not OR.
 *
 * OR is the wrong answer for a screen this size: "tab order" under OR matches
 * every row with the word "order" in it and the query stops narrowing anything.
 * Substring rather than whole-word so "colour" finds "colours" and "notif"
 * finds "notifications" while you are still typing.
 */
export function rowMatches(id: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const base = HAY.get(id);
  if (base == null) return true; // an id this file does not know is never hidden
  const hay = WORDS.has(id) ? `${base} ${WORDS.get(id)}` : base;
  return wordsMatch(hay, q);
}

/** `rowMatches`' rule over any words: every term, as a substring, case-insensitive. */
export function wordsMatch(hay: string, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const h = hay.toLowerCase();
  return q.split(/\s+/).every((term) => h.includes(term));
}

/**
 * A piece NESTED inside a row (one plugin's section inside `plugins`): shown
 * whole when the parent's CATALOGUED words answer the query ("plugin" means all
 * of them), else only when its own `words` do — so a plugin's name shows that
 * plugin's section, and the sections beside it (which made the row match only
 * through `setRowWords`) step aside.
 */
export function nestedMatches(parentId: string, words: string, query: string): boolean {
  if (!query.trim()) return true;
  const base = HAY.get(parentId);
  if (base != null && wordsMatch(base, query)) return true;
  return wordsMatch(words, query);
}

/**
 * Does any row in this group match?
 *
 * Used to HIDE the heading, never to skip rendering the rows: a group that
 * skipped its children stopped them counting themselves, and the filter bar's
 * denominator silently became "rows in groups that survived". The rows are
 * rendered either way and hide themselves; this only decides whether the
 * heading above them is drawn, and it is safe to ask because a group matches
 * exactly when one of its rows does.
 */
export function groupMatches(groupId: string, query: string): boolean {
  if (!query.trim()) return true;
  return [...SETTING_ROWS, ...EXTRA].some((r) => r.group === groupId && rowMatches(r.id, query));
}

/**
 * A door from elsewhere in the app ("change this") narrows the screen to ONE
 * row instead of landing on the top of a 54-row screen. The pin wins over the
 * query while it is set; typing in the box ends it (the sheet clears it).
 */
export function rowShown(id: string, query: string, only?: string | null): boolean {
  if (only) return pinIncludes(only, id);
  return rowMatches(id, query);
}

/** The heading's half of `rowShown` — see `groupMatches`. */
export function groupShown(groupId: string, query: string, only?: string | null): boolean {
  if (only) {
    const set = setScopeRows(only);
    if (set) return set.some((r) => BY_ID.get(r)?.group === groupId);
    const p = pluginScopeOf(only);
    return p === null ? BY_ID.get(only)?.group === groupId : scopeRowIds(p).some((r) => BY_ID.get(r)?.group === groupId);
  }
  return groupMatches(groupId, query);
}

/** The row's own metadata, for a caller that wants its label or group. */
export function settingRow(id: string): SettingRowMeta | undefined {
  return BY_ID.get(id);
}

/**
 * What the filter bar says.
 *
 * `total` is what the screen WOULD show with no query — counted from the rows
 * that actually rendered this pass, never from this file's length: a good third
 * of these rows are conditional (no plugin installed, not the Android shell, tabs
 * switched off), and a denominator that counts rows the screen cannot show is a
 * denominator that makes the filter look broken.
 *
 * Which is also why a group is never hidden as a WHOLE under a query. It was,
 * and the rows inside a hidden group then never rendered, never counted
 * themselves, and the bar read "1 of 8" on a screen holding 54 — a denominator
 * that silently meant "of the rows in groups that survived", which is not a
 * number anybody can act on. Every row draws and hides itself; a group left
 * with none is removed by `:has()` in the stylesheet.
 */
export function filterSummary(shown: number, total: number, query: string, only?: string | null): string {
  if (only) {
    const set = setScopeRows(only) ? ROW_SETS[only.slice(SET_SCOPE.length)] : undefined;
    if (set) return `showing ${set.name} only — ${shown} of ${total} settings`;
    const p = pluginScopeOf(only);
    if (p !== null) {
      const name = SCOPE_NAMES.get(p) ?? p;
      if (shown === 0) return `${name} has no settings on this screen right now — ${total} settings here`;
      return `showing ${name} only — ${shown} of ${total} settings`;
    }
    const label = BY_ID.get(only)?.label ?? only;
    if (shown === 0) return `“${label}” is not on this screen right now — ${total} settings here`;
    return `showing “${label}” only — ${shown} of ${total} settings`;
  }
  const q = query.trim();
  if (!q) return "";
  if (shown === 0) return `nothing matches “${q}” — ${total} settings on this screen`;
  return `${shown} of ${total} settings match “${q}”`;
}

// ── search over screens (whole-app journey spec D6, T21) ────────────────────

/** Feature rows whose section is not their manifest group's default (`sectionOfGroup`), keyed by the
 *  settings table's row key `<feature id>:<index in its settings list>` (`core/featureRun.ts`). The
 *  screen places a feature's rows by this, and `settingsIndex.test.mjs` holds the catalogue to it. */
export const FEATURE_ROW_SECTION: Readonly<Record<string, SettingsSectionId>> = {
  "limits:0": "limits", // auto-continue after a usage limit, the usage budget and its ceilings
  "tokens:0": "limits", // Token usage
  "tokens:1": "limits", // billing profile, dollar periods and caps
  "tokens:2": "limits", // count every paired desktop
  "weekburn:0": "limits", // Usage pace
  "plugins:1": "sessions", // decision log
  "whatsnew:0": "offline", // what's new
  "starAsk:0": "offline", // star on GitHub
};

/** The section a feature's settings row (by its table key and manifest group) is drawn in. */
export function sectionOfFeatureRow(key: string, group: SettingsGroupId | string): SettingsSectionId {
  return FEATURE_ROW_SECTION[key] ?? sectionOfGroup(group);
}

/** One screen the search box offers. */
export interface ScreenResult {
  /** The overlay it opens. */
  to: string;
  /** The words drawn: the title, and the tab of a merged screen ("Waiting work › Backlog"). */
  name: string;
  /** Where it lives elsewhere in the app ("Home menu"), or null when Settings is its only door. */
  where: string | null;
}

/** A door's place, said as a person finds it. */
const FROM_WORDS: Record<string, string> = {
  "home": "Home", "home menu": "Home menu", "repo row": "a repo on Home", "repo menu": "a repo's menu on Home",
  "status strip": "the status strip", "session header": "a session's header", "toolbar menu": "a session's toolbar menu",
  "composer": "the prompt box", "send menu": "Send's menu", "settings": "Settings", "notification": "a notification",
  "welcome": "the welcome card",
};

interface DoorLike { label: string; from: string; to: string | null; title: string; tab?: string }

/**
 * Screens whose title, tab or words answer `query` — `rowMatches`' rule (every term, a substring).
 * `search` are the search doors (`doors/settings.ts` `SEARCH_DOORS`), `words` their extra words,
 * `all` every door in the registry (where else each screen is reached from). Empty for an empty query.
 */
export function screenResults(query: string, search: readonly DoorLike[], words: Readonly<Record<string, string | undefined>>, all: readonly DoorLike[]): ScreenResult[] {
  if (!query.trim()) return [];
  const out: ScreenResult[] = [];
  for (const d of search) {
    if (!d.to) continue;
    const hay = [d.label, d.title, d.tab, words[d.to]].filter(Boolean).join(" ");
    if (!wordsMatch(hay, query)) continue;
    const other = all.find((x) => x.to === d.to && x.from !== "search" && x.from !== "settings" && FROM_WORDS[x.from]);
    out.push({ to: d.to, name: d.tab ? `${d.title} › ${d.tab}` : d.title, where: other ? FROM_WORDS[other.from]! : null });
  }
  return out;
}

# plugins — installed waterplane plugins, and the decision log

A waterplane plugin is code the machine's owner installs on the DESKTOP (outside this repo) that extends
the daemon; see `docs/notes/plugins.md` and the contract `packages/shared/src/plugin.ts`. **The
phone never runs plugin code.** A plugin declares settings fields, actions, per-session toggles, a
badge and a status line; this folder draws those with the app's own controls. The in-core Gemini
oracle that used to live in `features/oracle` is now such a plugin.

**Owns**
- stores (`store.ts`): `plugins` (`plugin.list`), `results` (one per action button, by `actionKey`,
  pending until `plugin.actionResult` with the same `reqId`), `errors` (the last refused
  `plugin.set`/`plugin.enable`, verbatim from `plugin.error`, or a typed value the phone refused
  before sending), `decisions` (`decisions.log`), `decisionScope` (the session the log is cut to).
- `PluginsSettings.tsx`: Tools' one catalogued row `plugins` with a section per plugin inside it
  (name, version, description, source path, state with the load error verbatim, the enable
  switch, status line, env names set/unset — never values — fields by kind, global actions), and
  the rack door `tool-decisions`. Empty: "No plugins installed" and where they go.
- `PluginsToolbar.tsx`: the session menu's `plugins` item (toggles, the core-owned "let <name>
  answer" switch, session actions) and `PluginBadges` for a session row.
- **Plugin manager** (`PluginManagerSheet.tsx`, overlay `pluginManager`; pure half `managerLogic.ts`, sdk `featureManifests()`
  for the web halves): a card per listed plugin (`plugin.list`, fixed builtins too) with state, summary, tags, the on/off switch
  (`enablePlugin`, the Settings path; a fixed one says why in words), status, missing env, the load error verbatim, "Where to find
  it" (derived from contributions, a manifest's `places` winning for the same place, an openable one a button) and a Settings button
  (`openPluginSettings`: its own overlay `pluginSettings` over the manager, the same `SettingsSheet` narrowed by `pluginScope`; Back lands on the manager, the filter bar's clear closes back to it, typing in the search box widens it in place; Settings underneath stays unfiltered). Filters All/On/Off/Beta (previews and experimental)/Private sit above the list, counted and cut by one function. The
  door is a plain "Plugins" button at the top of Settings (no count), with an "Updates" door beside it (`UpdatesTopDoor`; its count is the same filter as Tools' door); the head's button goes to Updates, where Add by URL lives.
- **Updates** (`UpdatesParts.tsx`, `UpdatesSheet.tsx`, `UpdatesSettings.tsx`, `updatesActions.ts`; the pure half is in
  `logic.ts`, stores `updatesStatus`/`applies` in `store.ts`): the host's `updates.status` drawn as installed
  plugins with a maturity tag + source + an update button only where shared `updatesDue` lists it, the
  catalogue's available plugins (install, or the problems in words), Add by URL, and waterplane's own row
  (update / roll back for a tarball; npm and checkout: update with its caveat and the hand command beside it; unknown: why there is no button). Overlay `updates` opens on EXACTLY
  the due rows ("n of N", show all); its door `tool-updates` carries the same count, and `UpdatesBanner`
  (`core/Banners.tsx`) is shown for a due waterplane update and only opens the sheet. Every apply asks
  (`askConfirm`) and goes live once with `ackId = reqId`, never queued or retried; `updates.result` is shown
  verbatim; `self.lastResult` is said once (`LS.updatesReceiptSeen`). Switch `updates-auto` writes the synced
  `updates.autoCheck`. **A version that waits** (`UpdatesStatus.wait`, `waiting` on a row; R-updates-020) is no
  update: no count, no banner, no plain update button. `WaitSwitch` stands above the rows (absent on an older
  host) and `WaitingLine` under a row says until when, with the button that takes it early: it sends the `id`
  on screen as `early`, and its confirm says the wait is skipped (`selfConfirm`/`updatePluginConfirm` `skipDays`).
  Wire: `updates.get|check|wait|apply` out, `updates.status|result` in.
- `DecisionLogSheet.tsx`: overlay `decisions` (not persisted) — limit rows and plugin rows, a
  source filter that says "n of N", archive/delete/archive-all.
- wire frames in: `plugin.list`, `plugin.actionResult`, `plugin.error`, `decisions.log`. Out:
  `plugin.list|set|enable|action|sessionToggle|sessionAnswer`, `decisions.get|archive|delete|archiveAll`.
- exports for core: `openDecisions(sessionId | null)`, `PluginBadges`, `usePlugins()`.

**Reads from `core()`**: `conn` (liveSend/liveAsk/send/status), `nav`, `world.sessions`,
`say.toast`/`track`. No storage keys.

**Tests**: `updatesLogic.test.mjs` (rows, source words, buttons, confirms, count = cut, results, receipt, banner), `logic.test.mjs` (state line, env rows, field parsing, one-key `plugin.set`, which
toggles/actions a session shows, toggle-to-default, badges, the decision-log cut).

**The main-view tile** (plugin API 2.13, `api.tile`; R-plugins-046..050). A running plugin whose `PluginView.tile`
is set AND whose `tile.repos` holds a repo gets a compact tile in that repo's card on Home (`RepoTiles` in `PluginTiles.tsx`, drawn by `core/launcher/RepoGroup.tsx` in the empty left column under the pending lines; default off, the switch is the repo's set-up page → *Simulators* (`RepoSimulators.tsx`, FIRST on that page) and, from the plugin's side, its card in the plugin manager and its settings (`TileRepos.tsx`: a switch per repo it is on, a picker for one more), handed to that page through the manifest's `repoSetupSections`, saved on the desktop by `setTileRepo` → `POST /api/plugin-tile/:id/repo`): the latest
picture (a tap enlarges it in the `pluginTile` sheet, `TileSheet.tsx`), the title, the status lines and the age,
and a refresh button. The plugin ships no UI. `tileActions.ts` is the ONE writer of `tiles`/`autoOn`/`enlarged` (declared in `store.ts`) (per plugin id: the latest
picture as an in-memory data URL, lines, note, `inflight`, last error) and the only caller of `api.pluginTile`
(`POST /api/plugin-tile/:id`); the picture is never stored anywhere else. It is asked for by exactly four things (the fourth: once after a taken pick, below): a refresh
tap, the tile's first showing in an app run, and the per-phone, per-plugin "auto-update every 2 s" switch (`LS.pluginTileAuto`,
device class, off by default, with its cost warning), which polls 2 s after the previous answer lands and only while the page
is visible and a tile or the enlarged view is mounted. `tileLogic.ts` holds the pure rules (`shouldPoll`, the answer reducers,
the age and error words) and is node-tested. A failed refresh keeps the previous picture and lines and says how old they are.
The sheet's action buttons go through `runPluginAction`, so `plugin.actionResult` toasts still work.
**Which one it shows** (2.14, R-plugins-053): when an answer offers 2 or more `choices`, the open tile and the enlarged
sheet draw one compact row of `.seg` segments above the picture (`TileChoices` in `TileParts.tsx`), the shown one in the
pick fill. A tap is `chooseTile` → `api.pluginTileChoose` (`POST /api/plugin-tile/:id/choose`), then one fresh read; the
pick stays marked until that read lands, and a refusal is a sentence under the row (`chooseErrorWords`).
**Who uses it** (2.15, R-plugins-054): an answer's `usedBy` (the sessions the desktop found the plugin's pids running
under) is one `TileUsedBy` line on the open tile and in the sheet, "Used by <name>, <name>", each name a `link-btn` that
opens that session (`openTileUser` → `core().nav.attach`, closing the sheet first; a session this phone no longer lists
is a toast). The name is the tab's own (`tabLabel` via `tabNameOf`), else the desktop's `title`.
**Time travel** (2.18, R-plugins-068, `TileHistory.tsx`): under the enlarged picture a slider runs from the oldest past
picture the desktop keeps to "now", with older/newer steps (at either end the step gives way to "oldest"/"now"). The list is
`GET /api/plugin-tile/:id/history` (silent `bgFetch`), re-read when the sheet opens, on each live reading while at "now" and when
the person starts scrubbing; a picture is `GET …/history/:entryId` through `nfetch` (not an opaque-read route, so never an
`<img src>`), turned into an object URL kept in a 40-picture in-memory LRU that revokes what it drops, the shown one's neighbours
fetched ahead; while dragging only the picture where the finger rests 120 ms is fetched (`tileHistoryActions.ts`). Looking back
shows when that picture was on screen, its label, its app and device (`about`, 2.21) or `shows`, and "back to live"; the lines and buttons below stay live, the
picture is capped lower so that row stays on screen, a list landing mid-drag waits for the finger's release, and the 2 s loop
waits meanwhile (`setTileLookingBack` → `shouldPoll`; "Auto-update paused." when it was on). No past = no slider; no past and not recorded = one line why.
Mapping, words and the LRU are `tileHistoryLogic.ts`, node-tested.
**To the annotator** (R-plugins-071, `TilePicks.tsx`): *select* copies the bytes of the picture shown (live or past) into
`picks`, one in-memory selection over every tile with `tilePickActions.ts` as its one writer; *annotate* hands the files and
their words (`pickFacts` in `tilePicksLogic.ts`, node-tested: simulator, app, device, time; R-plugins-073) to `files.attachFiles` (session on screen) or, after
`nav.openSend`, `files.annotate` (a card on Home, `enlargedAt`). The selection is emptied at the hand-over. A past picture goes
by its ENTRY, never by the pixels on screen (while it loads, the one before it is still drawn), and carries no status lines: those
describe now.
**Two-tap actions** (2.15, R-plugins-055): a manifest action with `confirm` is drawn as `SetAction confirm=…`, the
settings row's `ConfirmButton` (first tap arms it red with the sentence, second runs it, it disarms by itself) in
Settings and beside the enlarged picture, where the armed sentence also says "In use by <names>." (`actionConfirmWords`).
**On the start page itself** (R-tabs-032, `ViewTiles` in `PluginTiles.tsx`): a person puts any tile on Sessions or on
Agents, whatever repo it is on for (prefs `tabTiles`, `agentTiles`; the rows are `core/settings/RowShowRows.tsx`). The
same `TileCard`, with a fold of its own (`view:<name>`); a picture annotated from there is aimed at the first repo the
tile is on for, else the first repo, and the Send sheet changes it.

**In a session's header** (R-plugins-063, `SessionTileTabs.tsx`): a tile on for the session's repo (its clone's main
worktree, `tileRepoPath`) and not folded on this phone is a tab in `core/session/SessionHeader.tsx`'s `PairTabsSeg`,
beside the session's own tab and the ☰-opened views; the tap is `openTile`, the same sheet as the picture on Home. Past
two tabs the strip is icons only, and a tile's icon is its latest picture (read by the card, never fetched by the header),
else its title's initials (`tileInitials`). No ×: the tile's own switches take the tab down.

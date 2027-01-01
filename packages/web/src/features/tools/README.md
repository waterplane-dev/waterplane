# tools

The host-tool sheets: each sheet component lives here (with the connection test, storage and
local-runtime readings they draw) and is wired to the core. `speedtest` (`SpeedTestSheet.tsx`), `secret` (`SecretSheet.tsx`), `features` (the
feature-usage list, `UsageSheet.tsx`), `storage` (`StorageSheet.tsx`), `nethealth`
(`NetHealthSheet.tsx`), `localrt` (`LocalRtSheet.tsx`), `repocolor` (`RepoColorSheet.tsx`) and
`archive` (`ArchiveSheet.tsx`). The sheets' own rules are in their skills (`web-chrome` for
the archive and repo colours, `web-config` for the local runner, `web-files` for
storage).

**Owns**

- `store.ts` — `netFocus` and `localRtFocus`: which reading on the connection strip / the
  local-runtime strip was tapped, so the sheet opens at that section. Not in the route (a focus is
  about the tap, not the screen). Written by `actions.ts`, cleared by each sheet's `onLeave`.
  **`onLeave` fires on ANY leave** — ×, Back, AND another sheet opened on top — so a focus does
  not survive a side trip: nethealth → *open storage* → Back lands on nethealth at the top, not
  re-flashing the tapped section. Deliberate (a focus answers the tap that opened the sheet, and a
  covered sheet is no longer answering it), and a change from the pre-feature App, where
  `netFocus` was never cleared and `localRtFocus` only on ×.
- `actions.ts` — `bootStripDoors` (the manifest's `boot`): the two always-on strips are mounted
  above `App` and ask for their sheet by window event (`app:open-nethealth`,
  `app:open-localrt`, each carrying its `focus`).
- `logic.ts` — the **feature-usage catalog** (`OVERLAY_IDS`, `ACTION_IDS`, `knownFeatureIds`),
  moved here from `App.tsx` with the sheet that reads it: every id `track()` can emit, so the usage
  sheet can list features with ZERO uses. Keep it in sync when adding a `track()` call anywhere.
  Plus, for the archive: `archiveStartRepo`; `liveConversationIds`/`liveSessionFor` (either
  `claudeSessionId` or a plugin session's `backendSessionId`); `archiveBackends` (claude first, then
  every non-shell backend whose `caps.conversations` is true — one entry draws no switch) and
  `archiveBackendHint` (the one sentence a non-claude list says about itself).
- **The reach guard** (R-connection-046): `ReachOutages.tsx` is a section of *This desktop*
  (`LocalRtSheet.tsx`): the desktop guard's outages (`GET /api/host/outages`), newest first, eight at a
  time; absent where the host says `supported: false` (Windows, Linux) or is too old, and a guard that
  never ran or stopped running is SAID, never drawn as "no outages". `actions.ts`' boot also starts the
  one-time note (`bootReachNote` in `logic.ts`): after the link was down a minute or more, or on app open,
  it waits 45 s for the guard to write the gap, reads once and toasts the newest outage not yet named
  (`LS.reachNoted`, per desktop); a sleep is never named.
- **The desktop over time** (R-desktop-034): `DeskHistory.tsx` draws the desktop's own record (`GET /api/host/machine`,
  `/api/host/agentcount`) on *This desktop*, every chart on one `SpanBar`, so they move and zoom together; `deskHistoryLogic.ts`
  makes each headline from the points on screen. A 404 is an older desktop and a 503 one whose record is off: one sentence, and this phone's own
  readings (`LiveChart`) in the same look. How to use a chart, and the way out of a zoom, are said once: under the first. With nothing picked a legend says what its words mean (the mean of the stretch, its highest, the reading of now); fewer than `FEW` readings are a sentence (`fewWords`), never an empty frame. The order is the same whole or cut: figures of now, charts, then long rows. Temperature and fans are in no record and are always `LiveChart`.
- **Who used a local model** (R-local-models-007): `LocalCallers.tsx` draws the rows of who used them, under the charts, on *This desktop*
  (`GET /api/localusage/callers`). The card's count and the rows are one cut (shared `localCallersOf`); a live session opens in
  its tab, an ended one in the archive's reader, and a row that opens nothing says why. A kept copy never says "connected now"
  (`callersAsRead`); an older host's 404 falls back to the count its reading carries.
- **The local models over time** (R-local-models-008): `LocalModelsCharts.tsx` draws them from `GET /api/host/machine`, words and
  sums in `localModelsLogic.ts` (tested). `LocalModelsHistory.tsx` is the phone's mount, on the record and the span `useDeskHistory` already has (`led`: the desktop's charts above bring the bar); VS Code's panel mounts the charts with its
  own `read`, so they import neither `api` nor `../../kit` (always `@waterplane/kit`). A colour follows its model while the screen is
  open; the sixth model on is grey, and work with no name never looks like a model. A desktop without the record draws nothing here.
- `ToolSheets.tsx` — the eight wirings.
- Sheets: `storage`, `repocolor`, `archive` persisted (as `PERSISTED_OVERLAYS` says); the rest not.
- Track ids: `overlay:nethealth`, `overlay:localrt`, `overlay:storage`, `overlay:sweep`,
  `action:queue.manage` (unchanged).

**Reads from core**: `world.repos/visibleRepos/activeRepo/sessions/backends/launch`,
`launch.wire/openCwd` (the archive's resume and fork launch claude EXPLICITLY — every row is a
Claude Code log), `nav.open/close/attach`, `files.openSweep` (storage's per-repo
outbox figure is a filter), `useQueueEntries()` (the undelivered count), `say.toast/track`.

**Rules that apply**: a count is a filter (the undelivered count opens the Backlog on exactly
those items); a live conversation in the archive offers a jump, never a second
`--resume`.

**Tests**: `logic.test.mjs` (the reach note with a fake link and clock, too).

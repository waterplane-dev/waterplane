# pull

Downloads is for files (R-downloads-020/021). Its first page is one line that says what comes by itself,
the apps' line (`appsDoor`'s `DownloadsLine`, drawn only), what is coming now and the files on this
phone; an app is listed here only while it downloads. Its second page, "What comes by itself", is one
switch for the phone, one per repo and everything finer under a fold. The transfers themselves —
retries, resume offsets, the Background Fetch / native / chunked engines — stay in `pull/` (`pull.ts`
is its facade); this feature wires them to the socket and draws the screen. The strips core draws
elsewhere (`PullBar`, `PullBrowserAsk`) stay in `PullSheet.tsx`, which core may import. Rules: skill
`web-files`.

**Owns**

- `store.ts` — `records` (a snapshot of `pulls.list()`, written only by the subscription `boot`
  opens), `cfgs` (per-repo `AutoPullConfig` by worktree path, written by the `pull.config` handler
  and by `putCfg` on save — optimistic, the host echoes it back) and `rulesFor` (which repo the
  sheet opens on; set by `openPullRules`, cleared by the `pull` sheet's `onLeave`).
- Sheet: `pull`, `persisted: true` (in `PERSISTED_OVERLAYS` — it holds no state
  that cannot be re-read offline).
- Wire frames in: `pull.list` (→ `pulls.sync`), `pull.new` (→ `pulls.add`), `pull.config`. Out, via
  `core().conn`: `pull.get` (liveAsk), `pull.save`, `pull.dismiss` (liveSend). Rules are small and
  idempotent, so they are live sends, never durable ops.
- `actions.ts` — `putCfg`, `openPullRules`, `clearRules`, and `bootPull`. `store.ts` also holds `usePullRecords()`.
- `sectionsLogic.ts` (pure) — `splitDownloads` is THE split behind every section's count, rows and
  "delete all"; `ruleRepos` and `byItselfWords` are the second page's list and the top row's state.
  `statusLogic.ts` (pure) words one row's status.
- `DownloadsSheet.tsx` (wiring, which page), `MainPage.tsx`, `DownloadRow.tsx`, `ByItselfPage.tsx`,
  `PhoneSettings.tsx`. A rule is asked for every listed repo when the sheet opens, and an unread
  rule is never written.
- `boot` (`bootPull`): `pulls.start()`, the records mirror, the Automation foot's rule source (`automationSlot.ts`), and the `OPEN_DOWNLOADS_EVENT` listener that opens
  the sheet from a toast or a gallery button.
- No storage keys of its own — `pull.ts` and `installPolicy.ts` own theirs.

**Exports for App**: `usePullRecords()`, `pullSummary(records)` (the menu
chip's bytes-not-files progress), `openPullRules(repoDir)`.

**Settings rows** (`PullSettings.tsx`, Offline & data, order 10): `downloads`, `upload-scale`.

**Stays in App**: `pulls.pump()` on `welcome`, the service-worker `open-pulls` / pull-message
bridge, and the `PullBar` strip (it reads `usePullRecords()`).

**Tests**: `logic.test.mjs` (`pullSummary`), `sectionsLogic.test.mjs`, `statusLogic.test.mjs`; back-lands
(the second page); e2e `autopull`.

---
name: host-machine
description: "waterplane host as the machine the phone drives (packages/host/src): `files.ts` (inbox, outbox, sweep), `tree.ts`, `builds.ts` + `artifacts.ts`, `sysstat.ts` + `localrt.ts`, `dictate.ts`, `ocrlocal.ts`, `autopull.ts`, `repohealth.ts` + `healthwatch.ts`, the setup checklist (`compliance.ts`, `setupwatch.ts`, `contextlimits.ts`), the Android toolchain and signing key (`toolchain.ts`, `signkey.ts`), `workspace.ts`, `worktreeleftover.ts`, `secrets.ts`, `git.ts` (push, and PR mode through `forge/`). Load BEFORE touching uploads, artifacts, file writes, builds, screenshots, machine telemetry, dictation, OCR, the repo-health series, a setup check or fix, the Android SDK or signing key, a push or PR, or a worktree's removal."
---

# waterplane host — the machine

This desktop as a resource the phone reaches: its files and worktrees, its build commands, its screens, its hardware readings and its microphone, and the setup checks that say what a repo is missing — host-side plumbing that acts on the machine rather than on a session. Router: `host`. Reasoning: [host.md](../../../docs/notes/host.md); the cut-out measurements and design prose: [moved out of this skill](../../../docs/notes/host/machine.md#moved-out-of-skill-host-machine-2026-10-17).

- `files.ts` — inbox uploads, artifact gallery, traversal guards. **`DISCOVERABLE` ≠ `VIEWABLE`**;
  **Serving an artifact (`routes/apirepofiles.ts`):** artifacts over `STREAM_MIN` are **piped, not
  buffered**; resuming rests on `accept-ranges`, a correct `content-range`, **416 not 200** past the
  end, and `if-range` — on the buffered path too. `artifact?…&stat=1` answers mtime+size and no
  bytes, behind the same gate.
  `.env` refused everywhere. The repo badge is `countOutbox()` — UNSEEN OUTBOX files, never the inbox.
  **`listTransport`/`sweepTransport` are the BULK cleanup** (`GET`/`POST /api/repos/:id/sweep/*`, in `routes/apirepofiles.ts`):
  listing is EVERY file in the transport dir, not the paintable subset (a `.zip` is bytes), `.seen`
  never listed (deleting it un-reads the repo), containment is **`deleteArtifact`'s, never a second
  `rmSync`**, and it takes **PATHS never an age** — a set re-cut here is a set nobody approved.
  `missing` (already gone) is split from `failed` (still on disk), which needs `contained()` not
  `resolveInTree()`. `sweepfiles.test.mjs`.
- `transportsurvey.ts` + `hoststore.ts` — **what the DESKTOP is holding, one level above the sweep.**
  The survey is every discovered worktree ranked by its two transport dirs and it **walks nothing of its own** — every tally is `listTransport`, as
  the per-repo sweep serves.
  Past an entry budget a repo's tally is **`null`, never a partial count**, plus a yield between
  repos (the loop pumps every PTY); the budget is NOT an env knob. No host-side cache.
  `hoststore.ts` reports the state dir (`<state dir>`) by owner and by BOUND (a row's `cant` names the cap that already holds it). Only two things are ever cleared: `thumbs/` (via its OWNER, `thumbs.ts`'
  `clearThumbCache` — a foreign `rmSync` races the rename-in) and `*.json.{bak,migrated}`. A file the
  catalogue does not name is `unknown`: counted, shown, never touched, and the FALLBACK is `unknown`
  so a new store is never deleted by default. **Containment is NOT `contained()`** — this dir is
  outside every worktree: no path arrives from the client, names are **matched never sanitised**
  symlinks skipped, plus `inRoot()` as the realpath belt. **`at` is
  the contract**. **Lost stores** (`jsonstore.ts`): a corrupt/unreadable read or a swallowed save (`recordWriteLoss(path, e)` from that catch) is ONE record in `store-losses.json` (last 50; persisted only inside the bound state dir, else `memoryOnly`), listed as the report's `losses` and as the owning reading's `loss` (`budget.state`, `sent.log`, `GET /api/ui-usage`); `POST …/host/loss/dismiss` (in `apistats.ts`) hides one, never touches bytes. `GET /api/storage/transport` · `GET /api/storage/host` · `POST …/host/clear`, outside the
  `/api/repos/` prefix, clear **200 even when it refuses**. `hoststore.test.mjs` ·
  `transportsurvey.test.mjs` · `e2e-storage.mjs`.
- `localrt.ts` + `localspeed.ts` — **what the LOCAL runner holds**, off ollama's `/api/ps` + the OS.
  **`reachable:false` is NOT an empty model list**. Every `parsePs` field degrades alone (no name ⇒ dropped, bad size ⇒
  0 never NaN, bad `expires_at` ⇒ ABSENT). Watching is a **LEASE not a subscription** (no
  socket-close hook); polls only while a lease is live; `WATERPLANE_LOCAL_RUNTIME=0` ⇒ one-shot `disabled` frame, not the
  same as unreachable. **Host keeps NO ring.** **Tokens/sec**: the runner's log line, for the ONE resident model only.
- `sysstat.ts` + `wincpu.ts` (Windows-wide CPU under WSL2) — **the machine as `top` tells it**, in that same poll:
  CPU split, memory and who holds it, temperature, fans. A failed reader is an ABSENT field. **CPU is a DELTA** (`cpuBusyFrom`, pure): `nice`
  goes in with user and `irq` with system; a changed core count, a counter that went backwards or a FIRST
  reading is `null` (the load average never stands in for it). **`vm_stat`'s page size is READ, never assumed**; `used` is app + wired + what the
  compressor OCCUPIES, never what is STORED in it. Linux gets `MemAvailable` and **no invented
  app/wired split**. Processes are **FOLDED BY PROGRAM**, a `pid` survives only a fold of one, and `rssSumBytes`
  double-counts shared pages. **macOS temperature is ABSENT with a sentence**:
  `powermetrics` is root-only and this daemon never prompts for a password; **a PLUGIN contributes
  the reader** (`api.thermalReader` → `registerThermalReader`) and core only
  checks figures (`cleanThermal`: a temperature not in (0, 150) °C, or non-finite ⇒ DROPPED); none ⇒
  `MAC_THERMAL_NOTE`. The
  two expensive readers run on `WATERPLANE_SYSSTAT_SLOW_MS` (15 s, floored) and **carry their own
  timestamp**. `sysstat.test.mjs`.
- `localusage.ts` — **what the local runner DID, kept** (`GET /api/localusage`): compute time,
  tokens and memory per model per day, read PASSIVELY off ollama's `server.log` (`print_timing` +
  the `[GIN]` access line) and `/api/ps` — never a request path. Off: `WATERPLANE_LOCAL_USAGE=0`, `WATERPLANE_LOCAL_RUNTIME=0` (`localrt.ts` too). **Runner time and time to answer
  are never one number**; the log names no model, so a request is tied to one only by the ps
  samples around it, else `model: null` with its sentence — never the last-loaded guess, no
  back-fill. Commit-point parsing + the cursor saved with the data (a restart re-counts nothing). `localusage.test.mjs`.
- `localcallers.ts` — **which sessions and programs used it** (`GET /api/localusage/callers`): `lsof` on the
  runner's port, tied to a session by the walk to our pane or its inherited `WATERPLANE_SESSION_ID`. **Connected
  is not "used"**: a reading counts only inside a request the runner LOGGED, with no more callers than requests
  (else dropped); a program only for a proven use. The host's own model calls go through `ownRunnerCall`
  (`localrt.ts`). Of an environment only the id is kept, of a command only the program.
- `tree.ts` — the worktree as a tree, and the one place that WRITES a file back. **A save must present
  `baseSha`** (the second writer is an AGENT in the same repo); mismatch ⇒ `stale` (409), nothing
  written. **A body we could not show in full carries NO `sha`.** Creates nothing, refuses `.env` both
  ways, tmp+rename carrying the original mode.
- `builds.ts` — per-repo build commands without a session; the rate-limit escape hatch. **Two files, one
  list**: `.waterplane-shared/builds.json` is COMMITTED (every checkout), `.waterplane/builds.json` is this
  desktop's own; `list()` = shared then local, local REPLACING a shared id in place; `save(repo, list, local?)`
  partitions back (no `local` ⇒ where it lives, new ⇒ shared), keeps a shadowed shared entry untouched,
  writes a file ONLY when its content changed (git), never overwrites one that does not parse. A desktop
  path (JAVA_HOME) is always a LOCAL override. `buildsmerge.test.mjs`. The config is
  SNAPSHOTTED onto the row at fire time. Artifacts are "written since the run started", so a run that
  touched nothing falls back to the newest deliverables **flagged `stale`**.
  **An entry may ASK before it runs** (rules: `shared` skill, `buildparams.ts`, one implementation
  for the form and the shell): `dir` is substituted BEFORE `contained()`, so the guard still holds,
  and the missing-value refusal is synchronous, beside "unknown build" — what an unattended fire and
  an older bundle hit. A choice's options may be
  READ (`optionsCmd`, `build.options`, repo ROOT never the parameterised `dir`, **async** — it runs on
  the loop pumping every PTY). **An `optionsCmd` from a committed file needs a person's tap before it ever runs** — it arrived with a clone, so running it on form OPEN is code execution without a tap; approval is (realpath repo, sha256 command) in `build-approvals.json`, a changed command asks again, running a build does not approve it, and any probe error fails CLOSED; a failure is a SENTENCE per parameter, never an empty list. Values are
  snapshotted onto the payload  and into the TITLE.
  `scripts/e2e-buildparams.mjs`.
  A benchmark a backend extension ships (its own `scripts/`, run as a build) is a build command in
  exactly this sense: measured, no session, nothing applies itself — the rules live with it.
- `buildversions.ts` — **which build each artifact last was**, read off `<repo state dir>/versions.jsonl` (appended by the build itself — `scripts/build-record.mjs` — or an agent, never by the host: only the build knows what it baked in), tail-bounded, sent as `build.list`'s `versions`; rules and wording are shared `buildstamp`. An entry's `artifact` names its records, else its `id`.
- `appready.ts` + `apkcheck.ts`' `apkRepoFacts` — **the repo half of every app's quiet install, as
  DATA** (read by the android-apps extension through `api.repoApps()`; core has no readiness route): package (+ suffix variants), key kind, targetSdk, outbox APKs,
  APK-ish build commands (a LABEL, never a filter), and whether the auto-download rule takes the
  newest APK. Primary checkouts only, one repo at a time; a package-less module beside a named one is dropped. Facts, never a verdict — the phone words them.
- **The install log (moved):** the android-apps extension's `host/installlog.mts` owns **which version of what is on which phone** over plugin methods; core's install-log module, `install.*` messages and hello push are gone. Storage keeps `settings.ts`' posture (`<state dir>/installs.json`, tmp+rename, re-cleaned on the way IN). **RECORDS, never decides.** A report is a RE-STATEMENT (whole history per `hello`): the merge is keyed `<deviceId>:<pullId>:<at>` (a re-install is a second entry) and the route is QUIET when nothing changed. **The host stamps only `reportedAt`**; an absent `at` stays absent. Merge rules: the extension's `shared/wire.mts`.
- `artifacts.ts` — **what a build LEAVES BEHIND, and what it is called.** Rules (naming, `familyKey`,
  policy defaults): `shared` skill, `artifacts.ts`; disk here. After every run: FOLD the same bytes under two names into one
  artifact (size **and** a head+tail fingerprint ), COLLECT what is
  not already in `.claude/outbox/` under `<repo>-<variant>-<version|sha|stamp>`, PRUNE older builds
  of **exactly what this run produced** (newest `keep`, `deleteArtifact` never a second `rmSync`).
  **A COW clone, never a hard link** . Per-repo policy in `<repoDir>/.waterplane/artifacts.json`, on by default, `artifacts.get`/
  `.save` → `artifacts.config` (broadcast, contained, `pull.save`'s shape). **Never fails a build**,
  never touches what the build wrote, and every action is a LINE in the run's output.
  `artifactcollect.test.mjs` · `e2e-artifacts.mjs`.
- `buildscan.ts` — **what a repo can already build, read off its own manifests** — the free half of
  the Build sheet's "set up", for adding one command without spending a turn on it. The walk is here
  (bounded: depth 3, 400 dirs, 256 KB/file, `SKIP_DIRS` pruned BEFORE descending ); every RULE is `@waterplane/shared`'s `buildscan.ts`, so
  it is pinned with no disk (what may be offered, flagged or marked: `shared` skill). A failed scan
  answers an EMPTY list, never silence.
- `reposkill.ts` + `reposkilltext.ts` — **making a driven repo waterplane-aware**: the `waterplane` skill,
  generated into `<config dir>/claude-plugin/` and passed to every spawned `claude` with
  `--plugin-dir` — never written into a repo, so never stale (the rule itself: CLAUDE.md).
  `tools/reposkill.test.mjs` fails on a per-repo `.waterplane/` file the text never names.
- `autopull.ts` — **start pulling the moment it exists**: the RULE is per repo in `<repo state dir>/autopull.json` (beside `builds.json`); the QUEUE is host-wide in `<state dir>/pulls.json` (the file usually outlives the tab that asked) and persists across a restart. 'Done' is per-device client state, not the host's.
- `ocrlocal.ts` — the highlighter's Gemini reader (readtext) was REMOVED 2026-10-18; core makes no Gemini call, and a highlight is read by nobody but the agent.
  `ocrlocal.ts`: the WHOLE picture's words read LOCALLY (`POST /api/host/ocr`; macOS Vision through a Swift helper compiled once into the state dir, Windows `Windows.Media.Ocr`, else `tesseract`) — **nothing leaves the machine, by design opposite to the Gemini path: never wire it to the cloud path.** Same posture as `dictate.ts`; degrades to a REASON, never a guess.
- `compliance.ts` + `setupwatch.ts` + `compactsettings.ts` + `contextlimits.ts` + `alwayson.ts` + `setupshare.ts` + `tailscaleguard.ts` + `reachguardscript.ts` + `reachguard.ts` + `eraseen.ts` + `exposure.ts` + `exposurewatch.ts` + `exposurerun.ts` + `exposurepush.ts` — **the setup checklist** (the exposure watch's readings are its rows; `exposurepush.ts` stores, sweeps and sends their alerts) (rows for the plugin side come from `host-core`'s setup contributions).
  `compliance.ts`: fixes only ever ADD, and `CONFIRM_GATED_FIXES` ones are two taps, never in *Fix all*, never counted one-tap fixable. The report's `instructions` (`RepoInstructionsDoc`, from `alwayson.ts`: the repo's rows plus this desktop's rows) is LISTED beside the `context-weight` row, which counts only `countedByThreshold` Claude rows; `alwayson.ts` reads the config dir through `claudeconfig.ts` and `.claude.json` sits BESIDE the default config dir (inside it under `CLAUDE_CONFIG_DIR`); an unreadable source is one row saying so; a throw sends `{files: [], desktop: null, why}`. `setupwatch.ts`: **never writes into a repo**; **absent ≠ clean**; host-scope checks excluded.
  - The requirements row is an in-repo extension (`packages/extensions/requirements/host/requirements.mts`, pinned by `requirementsrow.test.mjs`): not set up is NO ROW (the offer is the Opt-ins region's, which runs the same `requirements` fix), never a warn on every repo; counts prompts by reading only the bytes appended since the last sweep; **never runs the build** — it quotes `scripts/requirements/update.mjs` for the phone to hand to the repo's agent.
  - **`context-weight`** row (what a repo costs to have OPEN: `CLAUDE.md` + skill DESCRIPTIONS, since skill BODIES are on-demand and must never count against a repo that did the split — the rule is `@waterplane/shared`'s `contextweight.ts`) carries **no `fix`**: which half is reference is a judgement only the author can make, so it names the *groom CLAUDE.md* fan-out preset instead.
  - **`auto-compact`** row and `compactsettings.ts` (its sheet): rules in `@waterplane/shared`'s `autocompact.ts` + `compactsettings.ts`; a file's window counts only as a NUMBER ≥ 100k; pass ≤ 500k (or the Settings default), else WARN; the fix is confirm-gated; the sheet re-proves each write with the free `claude -p "/context"` ⇒ [machine.md](../../../docs/notes/host/machine.md#auto-compact-settings-compactsettingsts).
  - **`contextlimits.ts`** — the per-repo threshold override, `<state dir>/contextlimits.json` keyed by REALPATH — a host store, never a file written into a repo. Resolution is **repo > env > default, per FIELD** (`resolveContextLimits`): an unset field keeps inheriting. A settable singleton like `clihealth.ts` — **unset is a silent no-op**, so `inspectRepo()` still answers with env+defaults. **The quoted number is ATTRIBUTED** (repo, env or default). **Out of range is refused in words, never stored repaired.**
- `toolchain.ts` + `androidenv.ts` + `signkey.ts` + `confirmgate.ts` — **the Android toolchain and key**:
  find first (`androidenv.ts`: read-only JDK/SDK probe), then a user-local install (`toolchain.ts`), **NEVER sudo** (`run` refuses and ends `needs-you` with the command). The SDK licence needs `acceptLicences:true` consent, never `--licenses`; the zip is SHA-256-pinned. **ONE signing key per DESKTOP** in `<config dir>/keys/sideload.jks` (700/600); the repo gets only a gitignored `keystore.properties`. **An existing `.jks` is NEVER overwritten or regenerated** (it would orphan every APK). Every fix in `CONFIRM_GATED_FIXES` (`shared/autocompact.ts`) is `confirmgate.ts`-gated: an `Origin` that passes `origin.ts` plus a one-shot token minted by the GET that drew the confirm (Origin-less is refused HERE, not by loosening `origin.ts`); the same gate covers `/api/onboard` and the rev-bound `PUT /api/askrules`.
- The path guards are **three, deliberately**:
  in `paths.ts`, `inRoot` is REALPATH-resolving for a directory a client NAMES, `contained` is LEXICAL for a path joined onto a trusted worktree (the half CLAUDE.md's "never loosen" does not spell out), and `containedReal` adds the symlink rule — every client-driven read or write of file BYTES uses it (`tree.ts`, `secrets.ts`, `repohealthapproval.ts`).
- `secrets.ts` — **write-only**, behind a gitignore gate.
- `webpush.ts` · `pushsend.ts` · `apnspush.ts` · `notifytypes.ts` · `notifyprefs.ts` · `attentionstore.ts` · `agentwatch.ts` · `diskwatch.ts` · `linkback.ts` · `gitnotify.ts` · `decisionlog.ts` · `sentlog.ts` — the notification feed and the logs beside it.
  One clause each: `webpush.ts` is Web Push (`pushsend.ts` one delivery, on `node:crypto` alone) and fans out to `apnspush.ts` (APNs; no key ⇒ off; never logs key or token); `notifyprefs.ts`: a payload carrying `pull` bypasses the gate; `decisionlog.ts`: limit auto-continues + plugin decisions, `<state dir>/decision-log.json`, migrates `oracle-log.json` once and renames it `.migrated`, never deletes it; `sentlog.ts`: a verdict CORRECTED later sits **beside `result`, never instead of it**.
- `git.ts` · `repos.ts` · `workspace.ts` · `workspacemake.ts` · `workspacedefault.ts` · `workspacebackend.ts` · `workspacetopic.ts` · `workspacegit.ts` · `workspacepromote.ts` · `discover.ts` · `reponames.ts` · `gitlog.ts` · `gitfetchfail.ts` · `landedbase.ts` · `pushprogress.ts` · `pushverdict.ts` · `pushlanded.ts` · `pushreach.ts` · `prepushcheck.ts` · `branchrules.ts` · `prpush.ts` · `prs.ts` · `prmergestore.ts` · `localcistatus.ts` · `protectmain.ts` — git sheet, discovery, push, PR mode. Workspaces: [host.md](../../../docs/notes/host.md).
  `repos.ts`, `discover.ts` find the worktrees; `reponames.ts`: **the name a person gave a clone to be SHOWN** (`RepoTarget.displayName`, store `repo-names.json` keyed by the primary checkout, applied in `repos.ts`' scan to every worktree; `PUT /api/repodisplayname`, primary only, never passive). **Display only**: `repoName`, ids, paths, vault `allowRepos` and stored keys stay the folder's; **nothing seeds it**; a push is reworded at SEND time (`shownTitleForCwd`), never the stored title. `gitlog.ts`: the sheet's ↑N ↓M, and its only write is a fetch (so "incoming" is as of now). `pushprogress.ts`: parsed off the local-CI hook's own lines as they stream; an unknown format yields NO steps, never invented ones.
  `prepushcheck.ts`: the hook run without a push (a job in `git.ts`' push map, so a pull waits on it), fed git's own stdin. **A verdict is a mark, never a gate: the real push always runs the hook, never `--no-verify`.** A working-tree hook speaks only for a clean HEAD; a chosen commit and *push up to here* need `waterplane.prePushTestsCommit`. A stopped run: none.
  **PR mode** (`branchrules.ts`, `prpush.ts`, `prs.ts`, `localcistatus.ts`, `forge/`): the remote's own rules decide; absent or unparseable rules behave as direct push. In PR mode the branch is pushed and the PR opened FIRST, and only then does `git reset --keep` move local default back (it refuses rather than overwrite an edit; the PR still stands). Only `forge/github.ts` may spawn `gh` (`tools/forgeseam.test.mjs`); reasoning [forge.md](../../../docs/notes/forge.md).
- The small modules, no rule beyond their header: `settings.ts` · `slash.ts` · `thumbs.ts` · `httpio.ts` · `update.ts` · `host.ts` · `webbundle.ts` · `net.ts` · `doctor.ts` · `doctorclaude.ts` · `doctormac.ts` · `doctorwsl.ts` · `doctorproc.ts` · `speedtest.ts` · `uistats.ts` · `netstats.ts` · `linklog.ts` · `tailnetpeers.ts` · `ptycap.ts` · `newproject.ts` · `hostclip.ts`.
  `thumbs.ts`: **null ⇒ serve original**. `httpio.ts`: never on 206. `tailnetpeers.ts`: read-only discovery; `DISCOVER_MAX_PEERS` 40; a 401 with `authRequired` is listed as `gated`. `ptycap.ts`: why a PTY could not be allocated, as a sentence; degrades to the raw message, never to a wrong number. `scaffold.ts`, `auth.ts` and `origin.ts` are the security boundary, argued in CLAUDE.md; the screen readers and the VT replay (`render.ts`) are the `heuristics` skill's.
- `optins.ts` + `setupprefs.ts`' `optInChoices` — **offers, not findings**: one row per shared `OPT_INS` entry, answered by filesystem + local-repo probes only (never paid, never the network, never the repo's code), `unknown` rather than a guess, and never in the setup checklist, its badge or `summarize()`. `GET`/`POST /api/repos/:id/optins[/choice|/seen]`; `picks` (an agent's suggestions, the repo's own file) are shown, never applied. `optins.test.mjs`.
- `collect.ts` + `readers.ts` + `store.ts` (`setupcheck/`) + `efficiencywrite.ts` — **Setup check collectors**: a throwing source is an ABSENT fact ("not checked"), never a pass. `GET /api/setupcheck/repos`: `sweepRepos` reads machine sources once (`sharedOnce`), a repo that throws is "not checked"; auto-compact from user level is one machine finding. The efficiency-rules write needs a confirm token, refuses symlinks, a stale sha and a hand-edited block, never commits.
- `dictate.ts` + `dictatesetup.ts` (on a person's tap) + `dictatechoice.ts` — **speech the phone recorded, words back** (whisperd, else `whisper-cli`; `WATERPLANE_DICTATE_KEEP=1` keeps clips). `ocrlocal.ts`' posture: DECIDES and writes nothing, no repo; audio lives only in a buffer and a `tmpdir()` file removed in a `finally`; the log has the duration, NEVER the words. **The phone writes 16 kHz mono WAV: NO transcoder.** `dictateStatus()` is asked BEFORE the mic opens; each no-engine case is a SENTENCE at a 200. **Model (XDG): env, taken as said even when missing > a person's choice, per engine > turbo**; a chosen one that is gone falls back, never refuses; an id is never a path. `auto` or whisper TRANSLATES the other one.
- `repohealth.ts` + `repohealthapproval.ts` — **the zero-token metric series over git history, reached from the phone**
  (`GET /api/repos/:id/repohealth`, `POST …/repohealth/refresh`, running `update` → `narrate` →
  `html`). Its own module  — it must be **provably
  unable to spend**: it imports nothing from `sidecar.ts`, and the tool's one paid branch (`judge`)
  never appears in the argv log. **SINGLE-FLIGHT PER WORKTREE** — `.waterplane/repohealth.jsonl` is
  append-only and two concurrent `update`s both read before either writes, appending a duplicate
  row PERMANENTLY. **A plain POST, not a durable op with an ackId**: it types into no session. **Both routes ALWAYS 200 with an `ok`** — exit 3 is a REFUSAL, not an error
  (stderr relayed VERBATIM in `refused.text`, `narrate` skipped). **Staleness in COMMITS, never
  wall-clock**. **WHICH ENGINE:
  the worktree's own `tools/repohealth.mjs` when it has one AND its bare imports resolve — else bundled with `ownSkipped` saying which package (argv WITHOUT `--root=`, because a repo
  shipping the tool is the authority on its own root), else the bundled engine with
  `--root=<worktree>`** (`WATERPLANE_REPOHEALTH_ENGINE`, else this checkout's copy three hops up — the
  rule `main.ts` uses for `.env`). Neither ⇒ the sentence blames THE DESKTOP, never the repo, and
  containment is unchanged: the worktree arrives as an id matched against `discoverTargets`, no
  path in the request is read, `--root=` is that worktree verbatim, no shell, fixed argv.
  **The GET is TWO reads — `status` then `plot`, in that order and nothing else in its argv** (status parsed LENIENTLY — an older copy of the tool prints none of it; plot carries the TOOL'S OWN reading of each series, never re-derived on the phone). **A failed `plot` is `plot: null` with `series` intact** — one reader falling over is an
  absent field, never a failed view — and neither read may appear in a refresh's three steps.
  `repohealthapproval.ts` holds the approval half (engine key incl. the entry's relative imports — static and literal dynamic — the approvals store, the gates, the consent token); an engine the key cannot pin (an `import()`/`require()` argument that is not one plain string, `eval`, `Function()`, `vm`/`worker_threads`, loader hooks, a `#` map entry, a URL module, an import outside the repo, a dependency committed under any `node_modules` or the repo's own package name) is never approvable and `engineUnapprovable(wt)` says why — the plain shapes, by a text scan, not a parser.
  **A repo's OWN readings run the repo's code** (`.waterplane-shared/health.json`, `tools/repohealth/own.mjs`): the same trust a repo's own engine already gets — declaration read out of the COMMIT, argv only, cwd the worktree, minimal env, HEAD only, absent with a reason never 0, and nothing from a request ever reaches the argv. They never enter the index. The same file's `central` may DISABLE or OVERRIDE one of the five index readings (`tools/repohealth/central.mjs`, same trust, override HEAD-only, `why` required); a change of it is a CARRIED index week (`central.fp`), and the phone gets it as each series' `variant` — the host adds nothing.
  `scripts/e2e-repohealth.mjs`.
- `healthwatch.ts` + `repohealthscopes.ts` — **keeps the health index current**: an hourly sweep, a weekly refresh, and a FIRST measurement for a repo with no series (never one whose `repo-health` offer was declined): `update` alone until a person taps refresh, so nothing lands in an outbox unasked; the state dir is ignored through `.git/info/exclude` first (`stateignore.ts`), and a first reading never pushes; `/api/repos` reads the cache only (the engine never runs in a request path; unknown ⇒ absent, never 0); one push per called move, `(week, kind)` persisted in `healthindex.json` so a restart does not re-fire; `WATERPLANE_HEALTH_WEEKLY=0` stops both. `repohealthscopes.ts`: which subtrees get their OWN readings — kept in the repo's own state dir (not a central file, which would outlive a renamed repo) and a person's picks (nothing applies itself). Reasoning: [host.md](../../../docs/notes/host/machine.md#the-health-score-kept-current-by-healthwatchts).
- `worktreeleftover.ts` + `worktreeowner.ts` — a leftover agent worktree. Removal is offered only when NOTHING lives only there; the remove re-derives the whole check rather than trusting the reading the phone looked at, and uses `git worktree remove` WITHOUT `--force` and `git branch -d` where it can (`-D` only when every commit ahead was shown by patch to be on base), so git refuses too if the check is ever wrong. A worktree whose folder is gone is not discovered, and says so in words, never `spawn git ENOENT`. `worktreeowner.ts` reads which live session made a worktree off `subagents/agent-*.meta.json`'s `worktreePath` — the CLI's own files, no guessing from branch names or mtimes.

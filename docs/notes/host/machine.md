# Host: the machine

_Split out of `docs/notes/host.md` (index: [host.md](../host.md)); headings and text moved verbatim, relative links one directory deeper. Notes index: [docs/notes/README.md](../README.md)._

### `files.ts`

- `files.ts` — inbox uploads (any kind), artifact gallery, traversal guards. **`DISCOVERABLE` ≠
  `VIEWABLE`**: source/config extensions may be *served* but must not flood discovery. `.env` refused
  everywhere. `x-dedupe` makes queued uploads re-sendable. Outbox = `OUTBOX_SUBDIRS`. The repo
  count badge is `countOutbox()` — UNSEEN OUTBOX files (`.seen` marker, cleared by opening the tab),
  never the inbox: the badge asks "did an agent leave me something", and the inbox is what this
  phone uploaded. A count opens the tab AND the window it was counted over (`initialAllTime`) —
  a badge that opens on an empty grid is worse than no badge. `e2e-outboxbadge.mjs`.
- **`listTransport` + `sweepTransport` — the bulk cleanup** (`SweepSheet.tsx` is the screen; the
  rules and the sentences are `shared/sweep.ts`). Two things they do NOT inherit, both of which are
  silent when wrong:
  - **A sweep lists more than the gallery does.** `discoverArtifacts` filters by extension because
    it answers "what can the phone PAINT". A cleanup asks the opposite question — what is taking up
    room — and transport directories here hold `.zip`, `.log`, `.json` and the odd `.tar.gz`, none
    of them `DISCOVERABLE` and all of them bytes. A sweep that inherited that filter would report a
    directory clean while leaving most of it on disk. Dotfiles stay out, and `.seen` is the reason:
    deleting the marker would silently un-read every artifact in the repo.
  - **Containment is `deleteArtifact`'s, unchanged.** Every removal in the bulk path goes through
    the one guarded delete this daemon has — resolved path, inbox-or-outbox only, files only. A
    second `rmSync` would be a second place to get the traversal check wrong, and this is the path
    reached over HTTP with a client-supplied LIST of paths, which is exactly the shape that guard
    exists for (`artifactdelete.test.mjs` is why the guard resolves before it compares).

  It takes PATHS and never an age: the phone sends the rows a person looked at, and re-deriving that
  set here would delete files that were never on their screen. The outcome splits `missing` (already
  gone — the sweep succeeding by another route) from `failed` (refused or un-removable, i.e. bytes
  still on disk), which needed `contained()` rather than `resolveInTree()` — that one folds "escapes
  the tree" and "is not there" into the same null, and those are the two outcomes this function
  exists to tell apart. Sizes are read BEFORE the unlink or the byte total is always zero.
  Routes are `GET /api/repos/:id/sweep?scope=` (the plan, writes nothing) and `POST` the same path
  (deletes, capped at `SWEEP_MAX` paths and REFUSED IN WORDS past it rather than truncated — a sweep
  that silently dropped the tail would report success over files it never touched). The POST answers
  200 even with failures: the body says what became of every path, and a non-2xx would make a
  partial success indistinguishable from a refusal on the phone. `sweepfiles.test.mjs`.

### `localrt.ts` — what the LOCAL model runner is holding

A hosted model's cost is a number on somebody's invoice. A local model's cost is this machine: 18 GB
resident for `qwen3-coder:30b`, 9.2 GB for `gemma4:e4b` (both measured), on a desktop carrying 26 GB
of `claude` processes and a nearly-full swap file before anybody asked it to think. From a phone that
cost was completely invisible — a session works, and nothing says the machine just paged in 18 GB.

Measured from ollama's own `/api/ps`: which models are RESIDENT, bytes held, the VRAM split, and when
the runner intends to evict them. Measured from the OS: CPU and memory, and — Apple Silicon only, via
`host.ts`'s `readGpuStat`/`parseGpuIoreg`, off `ioreg -r -d 1 -c IOAccelerator` — GPU utilization and
GPU memory in use. **Both GPU keys are read from ONE `PerformanceStatistics` block, and only when
there is exactly one**: a two-accelerator box (an Intel iGPU+dGPU pair, a Mac Pro) prints a block per
device, and matching each key independently over the whole dump could pair one device's utilization
with the other's memory figure — a composite neither device reports, so several blocks answers `null`,
the same as none. All local, all cheap, no tokens.

**The distinction the whole readout rests on: `reachable: false` is not an empty model list.** "The
runner answered and is holding nothing" and "nobody answered" are opposite facts, and a strip that
collapsed them would report a missing runner as an idle one. `parsePs` degrades every field
independently — no name ⇒ the row is dropped, an unreadable size ⇒ 0 rather than a `NaN` that
poisons every total drawn from it, an unparsable `expires_at` ⇒ ABSENT rather than a guessed instant.

**Watching is a LEASE, not a subscription** (`LEASE_MS` 60 s, renewed every 25 s by the phone). The
route table has no socket-close hook, so watch state must not be able to outlive its socket; a client
that stops renewing simply lapses, costing at most one lease period of extra loopback GETs — the
cheap direction to be wrong in. A set the host prunes on close is a leak the day a close event is
missed. The poll runs only while a live lease exists and **stops with its last watcher**; `dueWatchers`
is the pure half so renewal, lapse and empty-stops-polling are pinned with no daemon. `WATERPLANE_LOCAL_RUNTIME=0`
answers a one-shot `disabled` frame and never polls — "polling is off here" is a different sentence
from "the runner did not answer", and the wire keeps them apart with their own field.

**Five seconds, and the reason is the events.** What this catches is model load/evict (ollama's
`keep_alive` default is 5 minutes) and memory pressure. Neither moves sub-second. The link probe's
faster cadence answers a different question.

**The host keeps NO history** — it emits samples, the phone keeps the ring (`link.ts`'s pulse split:
a ring buffer on the host is a second copy of a series the phone is already drawing).

**Tokens per second is the runner's own figure, or absent** (`localspeed.ts`, 2026-12-31). `/api/ps`
has none, but ollama's `server.log` prints it about every three seconds while a request runs and once
at its end. The lines name no model, so the figure is shown only while exactly one is resident and the
newest server start loaded that model's own file. PTY bytes over wall clock stay ruled out: a TUI
repaints, and a model thinking prints nothing. `packages/host/test/localspeed.test.mjs`,
`packages/host/test/localrt.test.mjs`,
`packages/host/test/gpustat.test.mjs`.

### `sysstat.ts` — the machine, the way `top` would have told you

The sheet above said **"memory free 1.1 GB of 64.0 GB"** on a desktop holding NO local model at all,
and had nothing to say about who had the other 62.9 GB. Both halves of that were bad. `os.freemem()`
on macOS counts genuinely untouched pages, so a healthy Mac with a warm file cache reports almost
nothing free for ever — measured here the same minute: 1.0 GB free, **33.2 GB available**, 15.1 GB of
it file cache the OS hands back the moment anything wants it. And the question the number provokes —
*then WHO has it?* — was unanswerable anywhere in the app. (It was 23 `claude` processes holding
11.7 GB, 11 `opencode` holding 3.9 GB.) `cpuPct` had the same shape of problem: it is the one-minute
load average over the core count, which is a QUEUE LENGTH, not utilization, and reads well past 100%
on a busy build. So both travel now, worded apart, and neither replaces the other.

Four readers, each independent, each degrading to an ABSENT field and never to a zero:

- **CPU** — `os.cpus()` tick deltas, pure node, no subprocess. `cpuBusyFrom` is the pure half:
  cumulative counters, so `nice` goes in with user and `irq` with system (a machine running a `nice`d
  build otherwise reads as idle), a changed core count or a counter that went backwards answers
  `null`, and **the FIRST reading of a process has no interval to describe** and therefore no split.
- **Memory** — `vm_stat` + `sysctl vm.swapusage` on macOS, `/proc/meminfo` on Linux. **The page size
  is read from `vm_stat`'s own header, never assumed**: 4096 on Intel and 16384 on Apple Silicon, and
  hard-coding either is a 4× error on half the fleet. `usedBytes` follows Activity Monitor — app
  (anonymous minus purgeable) + wired + what the compressor OCCUPIES, never what is STORED in it,
  which is the compressor's win and not a cost. Linux gets `MemAvailable` — the kernel's own
  estimate — and **no invented app/wired/compressed split**; the phone words the caption off `source`.
- **Processes** — `ps -Ao pid=,rss=,pcpu=,comm=`, **folded BY PROGRAM**. The fold is the feature: the
  honest answer to "what has my memory" is one browser wearing twelve renderers, and twelve identical
  rows say it badly while pushing everything else off a phone screen. `procs` carries the count and
  `pid` survives only on a fold of one, because a pid beside a fold of twenty-three names whichever
  process `ps` printed first. RSS **counts a shared page once per process holding it**, so
  `rssSumBytes` ships too (38.3 GB over 830 processes on a 64 GB machine) and the phone says that out
  loud rather than letting somebody total the column and conclude their desktop is overcommitted.
- **Temperature and fans** — Linux reads `/sys/class/thermal` + `/sys/class/hwmon` directly, no
  subprocess. **macOS has no unprivileged reader and the absence is deliberate**: measured on this
  desktop, `powermetrics` answers `powermetrics must be invoked as the superuser`, and `--samplers
  smc` does not even exist on Apple Silicon. A daemon whose job is spawning `claude` must not prompt
  for a root password, and `sudo -n` in a poll loop is a password prompt waiting for the timestamp to
  expire. Reading the SMC without root takes a third-party helper, and which one (and how it is
  built) is not core's to choose: a **plugin contributes the reader** (`api.thermalReader`, 1.3) and
  core only checks its figures (`cleanThermal` — a `0.0` from a sensor that has not answered yet, or a
  digit lifted out of an error message, is dropped, never drawn). With none, the field is absent with a
  SENTENCE (`MAC_THERMAL_NOTE`) saying a plugin fills it in — **this repo's rule is that a heuristic
  degrades to absent, and the corollary nobody writes down is that an absence a person cannot explain
  reads as a bug in the app.** (Until 2026-10 core shelled out to `smctemp`/`istats` itself; on an M4
  Max that read `smctemp -f` — fail-soft mode — as the fan list, and took the first digit of
  `smctemp -g`'s "In M2 Mac…" error as a 2 °C GPU.)

**Cost.** This runs inside `localrt.ts`'s 5 s watch, in the process that pumps every PTY, so the two
expensive readers are on a slower cadence of their own (`WATERPLANE_SYSSTAT_SLOW_MS`, 15 s, floored at 5 s)
and cached between: a full `ps -A` measured 31 ms over 793 processes, a cached sample 2.3 ms. **The
cached rows carry their OWN timestamp** and the phone says the age — a 14-second-old table drawn as
current is the stale-presented-as-live failure the whole strip exists to prevent.
`WATERPLANE_SYSSTAT_PROCS=0` stops sending program names at all, and the section then says it was switched
off rather than that nothing is running. `packages/host/test/sysstat.test.mjs`.

### `tree.ts`

- `tree.ts` — **the worktree as a tree, and the one place that WRITES a file back.** The gallery
  answers "what did an agent leave me" (flat, mtime-sorted, deliverables only); this answers "what
  is in this repo", which is a directory at a time, every extension, dotfiles included. Listing is
  lazy — one `readdir` per request, so opening `node_modules` is cheap — and the single recursive
  path (the `q` name search) uses `files.ts`'s `SKIP_DIRS`. Git marks come from one `status
  --porcelain` per listing, with an ancestor walk because porcelain COLLAPSES an untracked directory
  to one `?? src/` line; `ignored` is asked per listing with `check-ignore --stdin`, never
  `status --ignored` (which enumerates all of `node_modules`). A save must present `baseSha`, the
  sha256 of the bytes it read: the second writer here is an AGENT in the same repo, so last-write-
  wins would silently delete a turn's work, and a mismatch is refused `stale` (409) with nothing
  written. The corollary is easy to lose in a refactor — **a body we could not show in full (binary,
  or past `MAX_EDIT_BYTES`) carries NO `sha`**, which is what makes a prefix un-writable over the
  rest of the file. Creates nothing (missing path ⇒ refused), refuses `.env` both ways, tmp+rename
  carrying the original mode (a rename installs the tmp inode — a hook script loses its +x
  otherwise). `e2e-tree.mjs`.

### `builds.ts`

- `builds.ts` (per-repo build commands without a session — the rate-limit escape hatch. Keeps
  everything mechanical: the pty spawn with `CI=1`, the output ring and the streaming frames (keyed
  by `runId`, which IS the intent id, so `build.output` is unchanged), `cancel`, and
  `detectArtifacts`. The runs ring and its never-evict-a-running-run loop are gone — a run is a
  `{payload:"build", target:"shell"}` intent, and the store's compaction rule already refuses to
  evict anything unsettled; the config is snapshotted onto the row at fire time, because a run that
  renames itself when `builds.json` is edited is a lie about what ran. The
  sheet's **set up** button fires a predefined prompt in a real session that writes
  `.waterplane-shared/builds.json` itself (the committed file; `.waterplane/builds.json` only for a desktop-only path), since wiring one by hand means typing a gradle task on a phone.
  Artifacts are "what was written since the run started", which an INCREMENTAL build satisfies for
  nothing at all — a successful `assembleRelease` with 50 tasks UP-TO-DATE produced no file — so a
  run that touched nothing falls back to the newest matching deliverables, flagged `stale`: "here is
  the APK" and "this run made it" are different claims) ·
  `autopull.ts` (per-repo rule + host-wide persisted queue, `familyKey` newest-only supersede) ·
  `meter.ts`/`usage.ts` · `context.ts` · `compliance.ts` (fixes only ever ADD) ·
  `setupwatch.ts` (**the checklist run on its own**: primaries swept on a timer, plus every
  `session.created`, so a repo nobody opened in the sheet still gets flagged. Verdict rollup on
  `RepoTarget.setup` → the launcher row's amber chip, and the repo menu's always-drawn
  `repo setup · N` entry for the repo with nothing to badge. **Never writes into a repo** — flagging is the
  feature, the fix stays a tap; **absent ≠ clean** (unchecked publishes no rollup); **host-scope
  checks are excluded** (`scope: "host"` — a fact about the daemon must not flag every repo; the
  retired Gemini-key row was the one such row).
  Store `.waterplane/setup.json`, keyed by realpath, and the checklist routes write their verdict back so
  the badge clears on the next listing) ·
  `secrets.ts` (**write-only**, gitignore gate) · `update.ts` · `host.ts` · `auth.ts` ·
  `webbundle.ts` (content-derived build id, per-file sha256; owns `WEB_DIST`).

### Which build is this: `shared/buildstamp.ts` and `buildversions.ts`

Measured failure, 2026-10-27: the VS Code entry's *install latest* had `waterplane-0.2.0.vsix`
written into its command since 2026-10-16, so every tap from 0.3.0 to 0.7.0 packaged the new build
and installed the old one; the owner could only say it "does not feel like" the latest. A version
alone would not have caught it either — a rebuild of 0.7.0 is still 0.7.0 — so the identifier is
**version · commit · build time** (`+ edits` when uncommitted changes went in), worded by ONE
function (`buildStampText`) both inside the artifact and on the build row, so a person compares
by eye.

The record is a line in `<repo state dir>/versions.jsonl`, written by the BUILD (or the agent
running a release), never by the host: only the build knows what it baked in, and an agent's
release never passes through a build button. The host (`buildversions.ts`) only reads the tail and
ships it on `build.list`; an entry names its records with `artifact`, else its `id`. Other repos
learn the convention from `reposkilltext.ts`; `scripts/build-record.mjs` is dependency-free so a
repo can copy it.

Waterplane's own phone app has two halves, stamped separately and shown one line each on the
app-update screen (`AppUpdate.tsx`): **the web bundle** writes `dist/buildstamp.json` beside
`build-id.txt` (`vite.config.ts webStamp`), and **the shell** gets it from `build.gradle` as
BuildConfig fields (`ShellUpdate.info()`), plus `assets/buildstamp.json` inside the APK/AAB (what
`release:build --apk` and `release:play` record from, so a pre-built file is recorded as what it
is) and `android/app/build/generated/buildstamp/buildstamp.json` (what the build entries record).
**The web stamp is never a `define`**: a commit or a clock in the JS changes the bundle's bytes,
so `build-id.txt` — the OTA identity, a hash of the output — would move on every build and every
phone would re-download an identical bundle. It is written after the hash, and an unchanged
build-id keeps the stamp it was first built with. Artifact names: `web-bundle`, `apk-dev`,
`apk-dev-release`, `aab-play`.

### A build that ASKS: `shared/buildparams.ts`

- **The case that forced it**: a Garmin monorepo where one screenshot pipeline serves forty apps
  under `apps/`. A build command was a constant, so saying WHICH app meant forty near-identical
  buttons or a command typed out on a phone keyboard — the friction this app exists to remove. An
  entry may now declare `params`, and the value is asked for at the moment you tap run.
- **Four rules, all in `shared/buildparams.ts` so the phone's form and the host's shell cannot hold
  two opinions**, and three of them exist because the plausible alternative fails SILENTLY:
  - A value is substituted VERBATIM at `{{id}}` in `cmd` **and in `dir`** (`apps/{{app}}` is how one
    entry serves one member of a monorepo), and is ALSO exported as `WATERPLANE_PARAM_<ID>` whether or not
    the command line names it — verbatim because a parameter is as legitimately a flag fragment as a
    word, and the env copy is what a command that wants safety reads (`"$WATERPLANE_PARAM_APP"`).
  - **A value is ONE LINE** (`cleanParamValue`, applied on the way in, once): a newline substituted
    into a command line is a second command nobody typed.
  - **A placeholder nothing declares is LEFT AS WRITTEN.** Substituting an empty string turns
    `--app {{ap}}` — a typo — into `--app`, which builds something, successfully, that nobody asked
    for. Left alone the shell sees the braces and it fails loudly, which is the only outcome readable
    off a build log afterwards. The editor SAYS which placeholders are unanswered; it never refuses.
  - **A declared parameter with no value and no default REFUSES the run**, synchronously, naming the
    field — beside "unknown build" and "invalid working dir", and for their reason: while there is
    still a socket to tell. That refusal is what an unattended fire (a schedule, a chain, Activity's
    *run it now*) and an older bundle sending no `params` both hit, and the alternative is a build
    that runs on whatever was last picked, at 3 a.m., reporting success.
- The dir is substituted BEFORE `contained()`, never after: the guard runs on the resolved path, so a
  value cannot walk out of the repo (`e2e-buildparams.mjs` pins `{{app}}` set to `../../../etc`).
- **A choice's options may be READ rather than transcribed** — `optionsCmd`, a shell one-liner run in
  the repo ROOT when the form opens (never the entry's `dir`, which may itself be parameterised, so
  resolving it would need the answer this call exists to produce). Wire: `build.options` →
  `build.options`, additive, `PROTOCOL_VERSION` stays 1, contained for `build.list`'s reason and the
  stronger form of it (this ends in a shell), not durable. **ASYNC on purpose** — it runs on the loop
  that pumps every live PTY, and a six-second synchronous listing is a six-second outage for every
  session. A failure is a SENTENCE per parameter, never an empty list: "that command is broken" and
  "this monorepo has no apps" are opposite facts and only one of them means the form should quietly
  offer a typed field instead.
- The values are snapshotted onto the row (`BuildPayload.params`) for `cmd`'s reason and one of their
  own: `cmd`/`cwd` are already substituted, so this is what the executor still needs in order to
  export `WATERPLANE_PARAM_*` — and a run reconciled after a restart would otherwise re-spawn the same
  command line with the environment missing. They ride back on `BuildRun.params` and into the
  intent's TITLE (`buildRunTitle`), because with parameters two runs of one button are two different
  builds and a row that cannot say which app it screenshotted cannot be told from the four above it.

### `buildscan.ts` — the free half of "set up"

- `shared/buildscan.ts` is the decider and `host/buildscan.ts` is the walker, and the split is what
  makes every rule below testable from literals.
- **Its claim to being trustworthy is that it invents nothing.** Every row was read out of a file
  somebody already wrote in this repo, so the list cannot contain a gradle task that does not exist.
  Concretely: `assembleRelease`/`bundleRelease` are offered only when the build file applies
  `com.android.application`, an android LIBRARY gets assemble and no bundle, and a plain JVM project
  gets `build` and `test` — the two the base plugin gives every gradle project. `./gradlew` is
  suggested only in a directory that HAS a wrapper. A suggest list that names a task the project
  does not have teaches people it lies, and one that has lied once is one nobody reads again.
- **A suggestion is typing, not saving.** Tapping a row fills the editor's three fields; the Save tap
  is still the user's, the command is still editable, and no candidate has run by having been
  suggested. That is what lets the list be generous — a row you disagree with is a row you don't tap,
  not a build that ran. It is `Nothing applies itself` at the size of one form.
- **A publishing command is flagged, never filtered.** `PUBLISHY` matches on the whole command line
  AND, for an npm script, on its BODY (`npm publish` inside a script called `rel`), and the row
  carries a sentence saying these run later with nobody watching. It is not dropped: a release script
  is a legitimate thing to want on a phone, and silently hiding the one command somebody came here
  for sends them back to typing it into a phone keyboard, which is the friction this exists to
  remove. The caution also survives the dedupe — the same command described by two files is one row,
  and the row keeps the note.
- **An already-configured command stays in the list, flagged `already`.** Filtering them out would
  make the list silently shrink as you use it, which is indistinguishable from the scan breaking.
  `already` is keyed on cmd AND dir, because `npm run build` in `packages/web` is not the one at the
  root.
- **What CI contributes is single-line `run:` steps and nothing else.** A block scalar (`run: |`) is
  a script and half of one is worse than nothing; a step carrying `${{ … }}` is resolved by the CI
  runner and would reach our shell verbatim; `npm ci`, `apt-get`, `brew` and friends are every
  workflow's plumbing and nobody's phone button — and the `sudo` strip before that check is not
  cosmetic, since `sudo apt-get install -y tmux` is exactly the line it is there to drop and survived
  without it. CI's `npm test` is rewritten to `npm run test` so it dedupes against the manifest's own
  script instead of appearing as a second, different-looking button.
- **Ranking is by what comes out.** Things that produce a downloadable file rank above checks, which
  rank above everything else, and shallower paths win inside a band — a build button's whole point is
  the artifact at the end of it, and `builds.ts` offers exactly those for download when a run
  finishes.
- The list is capped (60) but `total` rides back with it, so the editor can say what it is not
  showing rather than implying the repo has sixty commands. An unparseable `package.json` contributes
  NOTHING rather than a row saying so, and a repo describing no build at all answers with an empty
  list — a real answer, worded as one by the sheet, and not the same claim as "nobody has asked yet".

### `context-weight` — what a repo costs to have open

A row on the repo-setup checklist (`compliance.ts`, swept by `setupwatch.ts`), and the rule behind it
is `@waterplane/shared`'s `contextweight.ts`.

**What it measures.** `CLAUDE.md` (plus any `.claude/CLAUDE.md`) and every skill's frontmatter
`description`. That sum is re-read on every turn of every session and every subagent, so it is
multiplied by everything the repo ever does. Measured on this desktop, one repo's `CLAUDE.md` had
reached 148,582 chars — ~37k tokens — and was **21% of every token that repo spent in a week**.

**Why skill bodies are excluded, and reported anyway.** A skill's body is loaded only when the skill
is invoked; its description is in the listing on every turn. Counting bodies would tell somebody who
correctly moved their reference out of `CLAUDE.md` that they had made things worse — and they would
move it back. So bodies are reported beside the verdict as what was successfully taken OFF the
always-on path: evidence the split is working, never debt.

**The calibration.** Defaults are 16,000 chars to warn (~4k tokens/turn) and 40,000 to say so loudly
(~10k). 16k was picked against this repo after its own split: 9,672 chars of `CLAUDE.md` plus 2,762
of skill descriptions = 12,434. A threshold that flags a repo which has already done the right thing
is one people learn to ignore, and those 2,762 chars are good spend — they are what keeps 58k of
reference off every turn. Overridable per host with `WATERPLANE_CONTEXT_WARN_CHARS`,
`WATERPLANE_CONTEXT_HARD_CHARS` and `WATERPLANE_CONTEXT_MAX_SKILLS`, because the checklist is swept with no
client attached — the same argument `budget.ts` makes for being host-side rather than synced.

**It warns and never fails, and carries no `fix`.** There is no correct size: a repo with genuinely
hard-won invariants needs a bigger file than a scratch project, and which half is reference is a
judgement only the author can make. A checklist that auto-trimmed a `CLAUDE.md` would be deleting the
one thing it cannot read. It names the *groom CLAUDE.md* fan-out preset instead.

Run across eleven real repos when it was written: seven lean, four warning at 21k–39k.
`contextweight.test.mjs`.

**The line is per repo now, and the sentence says whose it is.** The row's own wording gave the game
away: *"over the 16k you asked to be warned at"* — about a number nobody had ever been offered. The
knobs were env-only, host-wide and needed a restart, so the phone could see neither the threshold nor
a way to move it, and the two repos that most need different lines are exactly the ones that could
not have them: a scratch project where 16k of instructions is already absurd, and a repo whose
invariants are genuinely load-bearing and which therefore sits amber for ever. An amber that cannot
be answered is an amber that gets ignored, which costs the check the only thing it has.

So a threshold has a SOURCE — `repo` > `env` > `default`, resolved per field in
`resolveContextLimits()` — and `weighContext()` takes those sources and attributes the number it
quotes: *"you set for this repo"*, *"you asked to be warned at"*, or plainly *"default"*. Four rules
hold the rest up:

- **The override is a HOST store keyed by the worktree's realpath** (`contextlimits.ts`,
  `<STATE_DIR>/contextlimits.json`), never a file written into the repo. `setupwatch.ts` inspects
  repos nobody has opened and its one boundary is that it never writes into one; and a threshold is
  not a fact about the source tree, it is this desktop's opinion about a directory on it. Realpath
  for the same reason as `setupwatch.ts`'s key: a worktree arrives spelled two ways, and two
  spellings would mean the override you just saved is not the one the sweep reads.
- **A partial is a partial.** An entry holds only the fields that were set; the rest keep falling
  through. Storing all three would freeze the untouched two at today's defaults, so a later change to
  a shipped default would silently never reach the repo. Pinned by e2e (`a field the repo did not set
  still inherits`).
- **The editor opens on the stored override, never on the effective number.** They differ whenever
  env is doing the work, and pre-filling from `effective` would quietly convert *inheriting 20k* into
  *pinned at 20k for ever* the first time anyone pressed Save. Hence `ContextLimitsView` carries
  `repo` and `env` separately from `effective`.
- **Out of range is refused in words, never repaired.** A stored fixed-up number is a number the user
  did not choose, quoted back at them in a sentence claiming they did — the original bug, rebuilt.
  The one thing resolution does move is a `hardChars` left below a raised `maxChars` (otherwise
  "steep" swallows "heavy" and the warn line can never fire), and it says so in `note` rather than
  doing it quietly.

The row still carries no `fix`: raising the line is the user disagreeing with a threshold, which is
theirs to do, while trimming a `CLAUDE.md` remains a judgement no checklist can make.
`ContextLimits.tsx` is the control, on the one row that quotes a number; `e2e-setup.mjs` pins the
override reaching the CHECK, outranking env, being refused, and being given back.

### What every turn carries — measured per session

`context-weight` answers "what will this repo put in every turn" from the files. The session's own
answer is read off the CLI's log: `ctxlog/ctxcursor.ts` keeps the `attachment` records written before
the first assistant usage (`instructions`, `skill_listing`, `mcp_instructions_delta`,
`deferred_tools_delta`, `agent_listing_delta`, `hook_additional_context`) through a substring
pre-filter, and the first `prompt_snapshot`. That record is UNDOCUMENTED, so it is optional and
labelled so; it may land after the anchor, and whichever is seen first is kept. The anchor is the
first assistant usage (input + cache_creation + cache_read), shipped as `firstRequestTok` beside the
per-part chars; what the parts do not explain is a named remainder row, not hidden. Only the INITIAL
set counts; a later delta is a changed KIND (`laterDeltas` counts kinds, `laterKinds` names them; per-prompt hook context and an identical re-send, as on a resume, never count) and is said in a sentence. A resumed log's first
request wins, so the phone says "measured on this log's first request". A log past `MAX_READ` is
truncated but KEEPS `carried` (the head is read from byte 0); `carried` is absent only on an older host or a log whose head held no attachment record. It rides `GET /api/context`; no new
message.

### The desktop's rows

The pure halves live in `@waterplane/shared`: `agentfiles.ts` (the repo inventory, with `countedByThreshold`), `desktopfiles.ts` (`desktopInventory`, taking an injected fs so the host and VS Code each read their own) and `alwaysonwords.ts` (`alwaysOnRows`, `carriedRows`: the one wording for phone and editor).

`alwayson.ts` (`desktopInstructionRows`, `repoInstructionsDoc`) adds what this desktop puts in every
session regardless of repo: user `CLAUDE.md`, the auto-memory `MEMORY.md`, user skills, plugin skills
(`installed_plugins.json`), user MCP server names. It reads through `claudeconfig.ts`; `~/.claude.json`
sits beside the default config dir and inside it under `CLAUDE_CONFIG_DIR`. MCP rows are unsized
(names only). An unreadable plugin or MCP source is one row saying so. The compliance report carries
this as `instructions`; the `context-weight` threshold is untouched (D1: subagent descriptions,
`CLAUDE.local.md` and MCP rows are listed, not folded in, or the working-tree figure would drift from
the commit-series figure). `desktopSources()` honours `enabledPlugins` (user < project < local
settings): a disabled plugin is one row, not its skills. Local-scope MCP servers
(`~/.claude.json` `projects[<realpath>].mcpServers`) and project plugins are listed unsized; a
`.mcp.json` server in `disabledMcpjsonServers` is marked declined. A `SessionStart` or
`UserPromptSubmit` hook (the only events that inject text) is one unsized row per file and event, in
`settings.json`, the repo's two settings files or an enabled plugin's `hooks/hooks.json`: the log
records the event, never the command, so its size exists only as the session's measured "hook
context". Why it is listed: a third-party mode ran for weeks from hooks copied into `settings.json`
while its plugin row said disabled. Managed or synced plugin packs no
file names are ONE unsized row pointing at the session's measured skill listing — the disk list is
what is on disk, the session view is what was sent.

### `auto-compact` — how large one conversation may grow (`autocompact.ts`)

Measured first: a subagent in one repo ran 819 requests averaging 484k of context and peaking at
967k of a 1M window, about a quarter of a week's usage. The CLI's `autoCompactWindow` then defaulted to
`auto`, which compacts near the MODEL's window — on a 1M model, ~1M re-read on every step. So the
checklist states which value a session waterplane spawns in the repo would see, and from where.

- **Precedence**: `CLAUDE_CODE_AUTO_COMPACT_WINDOW` in the daemon's environment (a spawned PTY
  starts from `ptyEnv()`, and claude's `spawnEnv` carries only `DISABLE_AUTOUPDATER`) beats every settings file — read out of
  the installed CLI bundle, which returns `source:"env"` before it looks at settings. Between the
  files it is Claude Code's documented merge, `.claude/settings.local.json` > `.claude/settings.json`
  > `~/.claude/settings.json` (`CLAUDE_CONFIG_DIR` honoured), measured for this key on 2.1.353.
  Within ONE file `modelSettings.<model>.autoCompactWindow` (what `/autocompact` saves) beats the
  top-level key for that model; a higher file's top-level value still beats it. A session asks for
  its own model; the checklist asks for none, so it lists the per-model windows and passes when every
  one is a size within the line. A pane in an existing tmux server takes the server's environment, which
  this read cannot see.
- **Values**: `auto`, `400k`, `1M`, `1.5M`, a bare integer, a JSON number. Anything else is
  UNPARSEABLE and the row quotes it — never a guessed number. A settings file that is not a JSON
  object is named and decides nothing (the CLI cannot read it either).
- **Level**: pass at a size ≤ 500k; unset, `auto`, larger or unreadable is a WARN, never a fail —
  the `context-weight` posture: nothing is broken, a session is only allowed to get expensive.
- **The write**: `fix: "auto-compact"` sets `"autoCompactWindow": "400k"` in the repo's
  `.claude/settings.json`, keeping every other key (2-space indent, trailing newline, tmp+rename),
  refusing a file that is not a JSON object, and refusing a `.claude` that realpaths out of the repo.
  Offered only where that file would WIN (not under the env var or `settings.local.json`). It is a
  CHOSEN setting, not a repaired convention, so it is `CONFIRM_GATED_FIXES`: a two-tap
  `ConfirmButton` on the row, never in *Fix all*, never counted as "one-tap fixable". Where no write
  is offered, the row goes to the repo's agent with guidance that changes nothing when the value is
  the person's own (env or local).

### Advisory rows — a thing to consider, and ignorable (`setupprefs.ts`)

`context-weight` and `auto-compact` (`ADVISORY_CHECKS` in `@waterplane/shared`) read what a repo COSTS
against a line somebody chose. Nothing is broken, and "leave it" is a legitimate answer — yet both sat
amber in the findings cut and in the repo badge beside a committed secret, so the person asked for
them to be *a thing to consider only*, and to be able to ignore them.

- **`advisory: true` on the check, set in ONE place** at the end of `inspectRepo()`, so no row's own
  code can forget it. It keeps its `warn` status (the fact is still on that side of the line), but
  `isSetupFinding` excludes it: never in the badge, never in *Fix all*, never in the bulk agent
  hand-off. `isSetupConsider` is its twin predicate; the row still offers its remedy (the groom
  preset, the confirm-gated write) and draws with a `Lightbulb` and the word *consider*.
- **Ignore is per repo, host-side** (`<STATE_DIR>/setupprefs.json`, realpath-keyed, the
  `contextlimits.ts` arrangement and for the same reasons). **Only advisory ids** — a finding is not a
  switch. An ignored row is still measured and still sent (`ignored: true`) and folds under *Ignored in
  this repo* with *stop ignoring*, so un-ignoring shows what it says today rather than a guess.
- **The window the `auto-compact` fix writes is a Settings choice** (Sessions → *auto-compact window*,
  `/api/host/setupprefs`), host-side because the sweep needs it with no phone attached and
  `settings.ts` never parses its strings. Range-checked and refused in words (`cleanAutoCompactDefault`,
  100k–900k). The row PASSES at ≤ max(500k, chosen), so the value the checklist itself writes can
  never read as a warning; a smaller choice never lowers the 500k line.


### `optins.ts` — offers a repo can turn on, which are not findings

The setup checklist is hygiene: pass/warn/fail, counted in the badge. A requirements list, a weekly
security review or a pre-push hook are worth having and their absence is not a defect, so they live in
the shared `OPT_INS` catalog and this module answers the one question about each: *already on here?*

- **Probes are filesystem + local repo reads, bounded, never paid.** No network, no model, no `gcloud`,
  no spawning the repo's code. Each `detail` is one sentence naming what was read; a probe that cannot
  read answers `unknown` with the reason, never a guessed on/off. `gcp-cleanup` is ALWAYS `unknown`:
  the registry's policy is in the cloud, so the person closes it by saying *done*.
- **A repo's own health readings count only when COMMITTED** (the file at `HEAD`, non-empty
  `readings`), the same rule `repohealth.ts` runs under. Written but uncommitted reads `off`, saying so.
- **Two inputs are injected, not imported:** `standingPrompts(worktree)` (the route wires it from the
  intent store: recurring, not archived, not spent, realpath-equal cwd; a prompt carrying
  `optInMarker(id)` is the card's own schedule) and the registered fix ids (`requirements` is offered
  only while its extension is loaded). `null` prompts ⇒ `unknown`.
- **The Android offer is one row, `apk-download`** (two until 2026-12-28). On or off is the repo's
  `autopull.json` alone (`pullRule`): its `apps` switch, or a file rule that takes the newest APK. The synced
  `installAllow` list only words the detail (updates by itself / install it once), because whether an app is
  installed is each phone's to know, and the Android apps screen says that half.
- **`links` is answered by the links extension** (`api.optIn`, plugin API 2.11): its pins are its own file, so
  core asks it rather than reading `links.json`. No answer ⇒ the extension is off: the offer stays, its card
  says where to switch it on, because it ships off and nothing else in a repo names it.
- **The person's word** (`declined`/`done`) lives in `setupprefs.json` under `optIns`, realpath-keyed,
  and is only STAMPED on the row; it never changes `state`. Ids outside the catalog and any other
  choice are refused in words; `null` clears.
- **Nothing here touches `inspectRepo`**, `ComplianceCheck`, the sweep's store or the badge
  (`optins.test.mjs` pins it). `GET /api/repos/:id/optins` · `POST …/optins/choice` `{id, choice}`
  (a POST: it writes), answering with the fresh report.
- **The set-up page is offered once per repo.** `RepoTarget.setupUnseen` is a primary checkout with no seen
  mark, choice or sent time; `repos.ts` reads it when it answers, not when it scans, so a listing served from the
  last scan never offers a closed page. `POST …/optins/seen` marks it (the first mark stands).
- **An agent may suggest, never set up.** `OptInReport.picks` is `<repo state dir>/setup-picks.json`, written by the
  session `optInLookPrompt` starts. Repo bytes: a plain file inside the worktree, 16 KB, cleaned by
  `cleanOptInPicks`, shown and never applied. The page's rows, ticks and counts are shared `reposetup.ts`.

## `dictate.ts` — speech the phone recorded, words back

### Why local, measured before it was written

Reported: *"So far I was using my android Gboard voice input for this project but
it is not good."* That is a true report about a real engine. Android's
dictation — and the Web Speech API the compose bar's microphone used, which on
Chrome is the same cloud service — commits each word as it is spoken. It never
sees the end of a sentence before deciding the start, so it punctuates badly
and mangles English identifiers inside German prose, which is exactly the shape
of every prompt written here.

Whisper sees the whole utterance first. The question was only whether a local
model is fast enough to be a dictation path rather than a transcription job, so
it was measured on this desktop before a line was written (M4 Max,
`ggml-large-v3-turbo`, Metal, via the copy the other local service already had):

| clip | audio | wall time |
| --- | --- | --- |
| English | 15.1 s | 0.79–1.06 s |
| German, with "OpenAI", "Eleven Labs", "GCP" in it | 28.6 s | 0.95 s |

About 30× realtime, with punctuation, and with the mixed-language technical
words intact. The clip is 32 kB per second over a tunnel already carrying a
terminal, so the whole round trip is roughly a second after you stop talking.

The same run CPU-only (`-ng`) takes 5.62 s for the 28.6 s clip at eight threads,
and the q5_0 quantization does not rescue it (5.03 s — this size is compute-
bound, not memory-bound). That is the number to quote for any machine without a
GPU whisper.cpp can use: still faster than realtime, but a wait rather than an
answer, and the fix there is a smaller model rather than a quantized big one.

### What this ruled out, and what it did not

Paid transcription was priced at the same time, per minute of audio: Groq's
whisper turbo at \$0.00067, Fireworks at \$0.0009, OpenAI `gpt-4o-mini-transcribe`
at \$0.003 and `gpt-4o-transcribe` at \$0.006, Deepgram Nova-3 at \$0.0035,
ElevenLabs Scribe around \$0.004–0.0067, OpenAI's realtime streaming at \$0.017.
At a heavy 12.5 minutes of dictation a day — about 375 minutes a month — the
dearest of those is a couple of euros a month and the cheapest is pennies. So
cost is NOT what decides this, and a note claiming it is would be wrong:

* **Latency decides it.** None of them can be faster than a path with no round
  trip, and the streaming one that would feel comparable is the most expensive
  line in the table.
* **Privacy decides it.** A prompt dictated here quotes the code being worked
  on. The local path sends nothing anywhere.
* **A prepaid cap was the ask** (*"a service where I can put 5 euro and consume
  it without overrunning it"*). OpenAI, Groq and Deepgram all do prepaid credits
  that hard-stop with auto-recharge off; ElevenLabs is a subscription and is the
  one that does not fit that sentence. None of this is needed while the engine
  is local, and the module's shape — one `transcribe()` behind a status probe —
  is what would take a second engine if a laptop with no GPU ever needs one.

### The posture: it decides nothing

This module DECIDES nothing, exactly like `ocrlocal.ts`' picture reader (and the
highlighter's removed `readtext.ts` it was first modelled on). The sentence it returns is shown to the person who pressed
the microphone, who edits or drops it before it can reach an agent. There is no
repo in the route, nothing is written anywhere, and the audio exists only as a
buffer plus a file under `tmpdir()` removed in a `finally`. The log line it
writes on a failure carries the duration and the reason and never the words —
this is the one place in the daemon where a log could carry what somebody said
out of the process that heard it.

Every way it can fail is a different sentence at a 200, because "install
whisper-cpp" is an answer and not something to retry: the kill switch, no
binary, no model, a model named by hand that is not there, audio that is not
16-bit PCM, silence, a clip past the cap, and a run that failed or timed out.
`dictateStatus()` is asked BEFORE the microphone opens so a button is never
offered for a thing that will fail, and `doctor.ts`'s `dictate` line is always
`ok` for `checkDictate`'s reason — a desktop with no whisper model is not
broken, it simply falls back to the browser's recogniser, and the absence is
only worth naming because it is otherwise invisible.

### The format is the phone's job, and that is deliberate

`whisper-cli` reads 16 kHz mono PCM and nothing else. The obvious shape —
`MediaRecorder` on the phone, ffmpeg on the host — was rejected because ffmpeg
is a binary this daemon otherwise does not need, and on the machine this was
written on it was BROKEN (`Library not loaded: libx265.216.dylib`) while
everything else worked. A dictation path that dies because a video codec was
upgraded is not a dictation path. So the phone opens its capture graph at the
rate whisper wants and writes the 44-byte header itself (`shared/dictate.ts`),
and the host only CHECKS the shape — arithmetic that cannot fail for an
environmental reason.

`wavFacts` walks the chunks rather than assuming `data` at offset 36 (a
recorder that writes a `LIST` chunk is still writing a valid WAV) and measures
the body by the bytes that ARRIVED rather than the length field, because a
socket that died mid-upload otherwise reports the duration of audio that never
came.

### The model lives in XDG, and turbo wins

Weights are machine state, not repo state: `~/.local/share/waterplane/models`
(`$XDG_DATA_HOME` honoured), because 1.6 GB per repo under `.waterplane/` is 1.6 GB
per repo. `WATERPLANE_WHISPER_MODEL` is taken as said INCLUDING its absence — falling
through to a scan would answer a typo by transcribing with some other model,
which is a wrong answer wearing the right shape. The scan prefers turbo and the
unquantized one of those, since on this desktop both run in about a second and
the difference is audible in exactly the mixed-language case this exists for.

Language defaults to `auto`: pinning one makes whisper TRANSLATE the other
rather than transcribe it, and these prompts switch language mid-sentence.

Handed audio with no speech in it, whisper emits its training corpus's subtitle
boilerplate ("Untertitelung des ZDF für funk, 2017"). Those strings are stable
and documented, so matching them needs no threshold — but only the unmistakable
ones are listed, because "Vielen Dank." is also a perfectly ordinary thing to
dictate. `packages/host/test/dictate.test.mjs` pins the model choice and every
no-engine sentence; `packages/shared/test/dictate.test.mjs` pins the format.

### The whisper daemon first, whisper-cli as the fallback

`whisper-cli` loads the whole model for every clip: of the ~0.95 s a 7.6 s
German dictation took, most was the 1.6 GB load. A resident whisper daemon (a
separate repo) is a loopback-only daemon that keeps one `whisper-server` per
model resident, unloads it after ten idle minutes, and is shared with the
another local service's read-along route — one resident model instead of one load per
clip per consumer. The same clip through it: ~0.74 s warm. The model, the
decoding settings and so the words are the same.

It is an accelerator, never a dependency. `viaWhisperd` returns null — use the
CLI — when the whisper daemon is not running, is busy (503), failing (502) or does not
have the model (404); only a 400 ("that is not audio") is final, because the
CLI would refuse the same bytes. The artifact and prompt-echo refusals apply
to both paths, and the whisper daemon's own `heard_no_speech` (a transcript that is only
`[Musik]`-style annotation) is refused the same way. `WATERPLANE_WHISPERD_URL=off`
is CLI only; `WATERPLANE_WHISPERD_MODEL` picks the model (the benchmark in
that daemon's own benchmark report is what the default rests on). The GET the phone asks
before opening the microphone (`dictateStatusLive`) also says yes when only
the whisper daemon is there, and names the model of whichever engine would
answer; `dictateStatus()` is the synchronous CLI check on its own.

`WATERPLANE_DICTATE_KEEP=1` is the one deliberate exception to "nothing is written
anywhere": each successful clip and its text are saved to
`~/.local/share/waterplane/dictations` (outside every repo, 0600) so real dictations
accumulate for re-running that benchmark. Off unless set, and the log still
never carries the words.

### Which model, and who decides

A host setting (`WATERPLANE_WHISPERD_MODEL`, `WATERPLANE_WHISPER_MODEL`) beats the model a person
chose in Settings, and that beats the automatic rule (`turbo` on the whisper daemon, the
unquantized turbo file for the CLI). The choice is kept per engine in
`<state dir>/dictate-models.json` (`dictatechoice.ts`), because the daemon names its models and the
CLI reads files. A chosen model that is gone is no choice: the automatic one reads the clip, since a
refused dictation costs more than a different model. The list the phone draws
(`GET /api/host/dictate/models`) is what the engine that would answer now has, plus the models
`dictatesetup.ts` can download for the CLI; an id is compared with that list and never becomes a path.
A download changes no choice, so using the new model is a second tap.

### The person's vocabulary — `shared/dictateterms.ts`

Some words are used constantly and never heard right: an app called `BA3`, a
product name the model has not seen. whisper takes an initial prompt
(`--prompt`) and conditions decoding on it, which is the only lever that moves
the SPELLING rather than patching it afterwards. The host has no way to know
the words, so the list lives on the phone as a synced setting
(`waterplane.dictate.terms` — a word is misheard the same way on every device, unlike
the language, which is a fact about the microphone) and rides with each clip in
the query string, re-parsed and re-capped on the host by the same function.

The prompt's SHAPE was measured, on a clip saying "kwixel" (large-v3-turbo):
`Kwixel.` alone changed nothing — "Quixel" both ways — while `Kwixel, Kwixel.`,
`BA3, Kwixel.` and a "Glossary:" lead-in all spelled it the person's way, and
none changed a German clip in the same run. So the prompt is the bare
comma-separated terms, a list of one said twice, and no English lead-in.

A prompt biases, it does not guarantee, so each line may also name what the
term keeps arriving as (`BA3: bee a three`) and those are replaced afterwards.
Without any, a single-word term arriving SPLIT (`BA 3`, `B.A.3`) is rejoined,
and one that is identifier-shaped (three characters or more, a digit or an
inner capital) is re-cased. An ordinary-word term is never re-cased, or a
term `Go` would rewrite every "go" anyone said. Given a prompt and silence,
whisper sometimes answers WITH the prompt — the same family as the subtitle
boilerplate — so a transcript that is the prompt is refused as no speech. The
browser engine cannot be prompted and gets the corrections only.
`packages/shared/test/dictateterms.test.mjs`.

## `repohealth.ts` — the codebase's own vital signs, asked for from the phone

(The approval half — engine key, approvals store, gates, consent token — lives in `repohealthapproval.ts`, split out for the 900-line cap; the key also covers the entry's relative imports, transitively — static, and dynamic `import()`/`require()` with a literal path — contained to the worktree. An engine the key cannot pin is never approvable and the phone is told why: an `import()`/`require()` argument that is not one plain string, `eval` in any form, `Function()`, the `vm` or `worker_threads` module, `module.register` hooks, a `#` import-map entry, a module from a URL or an absolute path, an import outside the repo, a dependency committed under ANY `node_modules` (a nested or symlinked one too) or imported by the repo's own `package.json` name, a `/dev/zero` link where the entry or health.json should be, or a tree too big to read whole; comments and string text are stripped first (one tokenizer, recursive through `${…}`; a doubtful `/` is a division so a misread exposes code rather than hiding it) so prose about `import()` is not a hit. Honest scope: the plain shapes — a child process running `node <file>`, or an alias the scan does not know, still loads what the approval never saw. Found by the 2026-10-22 security pass: `await import(new URL("./lib/x.mjs", import.meta.url))` kept the key unchanged while `lib/x.mjs` could be swapped by a pull.)

`tools/repohealth.mjs` is a **zero-token metric series over git history**: git, regex and
arithmetic, one row per first-parent commit in `.waterplane/repohealth.jsonl`, the sentences about what
MOVED in `.claude/outbox/repohealth.md`, the four magnitudes drawn in
`.claude/outbox/repohealth.html`. Its constants are pre-registered and its backfill is committed as
a fixture, so a changed definition is a two-part commit that shows the history rewriting itself.
`repohealth.ts` is the small host module that lets a phone ask for all that: `GET
/api/repos/:id/repohealth` describes the series, `POST /api/repos/:id/repohealth/refresh` brings it
up to date, and both always answer 200 with an `ok`.

**Why it is its own module and not `builds.ts`.** On paper a refresh is a build — a command, a
worktree, artifacts in the outbox when it finishes. It is not, and the difference is the part that
matters. A build entry is *configured*: it is whatever string somebody put in `builds.json`, it may
ask for parameters, it runs in a PTY so a person can watch it, and its deliverable is "files written
since the run started", falling back to the newest thing it can find. Here the command is not a
parameter at all — it is three fixed subcommands of one resolved engine — there is nothing to
watch, because the two outputs have known paths, and "what did it write" is not a guess. Folding it
in would put an arbitrary configured string on the same path as this one, which is exactly the
distinction worth keeping.

### Which engine reads a worktree, and why that is not a containment change

For most of this module's life the engine WAS the worktree's own `tools/repohealth.mjs`, and a repo
without one got `tool: false` — twelve of the thirteen repos on this desktop. The phone drew a dead
end whose only implied remedy was to copy ten thousand lines of tool, plus a fixture of *this*
repo's history, into the other repo. The engine takes `--root=<path>` now and derives what a repo is
written in from an extension census, so one copy reads every tree, and the resolution is:

1. **The worktree's own `tools/repohealth.mjs`** when it exists — argv `[path, step]`, cwd the
   worktree, and deliberately **no `--root=`**. A repo that ships the tool is the authority on its
   own root: it may be a version either side of this one and may default somewhere on purpose. It is
   also what keeps this repo self-hosting and every test written against that shape green. The flag
   is a single argv token precisely so an older parser ignores it rather than reading a path as a
   subcommand, so the omission is about *who decides*, not about compatibility.
2. **The bundled engine** — `WATERPLANE_REPOHEALTH_ENGINE` when set, else this checkout's own copy three
   hops up from the module, the same rule `main.ts` uses to find `.env`. It resolves identically
   from `packages/host/src` under tsx and from `packages/host/dist` after a build.
3. **Neither** ⇒ no engine, and the sentence says THE DESKTOP has none. The old sentence blamed the
   repo, which after this change is never the reason and always the wrong place to look.

The containment question is the one a reader should ask, because "the daemon runs a script against a
directory" is new. The answer is that nothing was widened: a worktree reaches this module only as an
`id` matched against `discoverTargets(ctx.root)` — directories under `WATERPLANE_ROOT` holding a `.git`,
plus the entries their own `git worktree list` reports — so **no path in the request is ever read**.
`--root=` is that already-discovered worktree verbatim; the engine path is a host constant or an env
var on this desktop; there is no shell and the argv is fixed. `paths.ts`, `containRepoDir` and
`scaffold.inRoot` are untouched. What changed is what the host may RUN against a directory the
client could already name, not what a client may name.

`status` also carries what a phone needs before a repo has ever been measured — the first-parent
commit count, the engine's version, the active language packs and their file counts, the derived
source groups, and the exact re-cut command for that root and that engine. All of it is parsed
leniently, field by field: a repo carrying an older copy of the tool prints none of it and must
still work. Field by field is load-bearing here — this parser rebuilds its result from the fields it
names, and the last field added to this wire reached the host and was dropped on the floor with no
error anywhere, which took a live read to find.

**Why it is not `assess.ts`, which is the sharper half.** Every other unattended runner in this
daemon goes through `sidecar.ts`, because every one of them buys a model call. This one must be
*provably unable to*. `tools/repohealth.mjs`'s own header argues out why `judge.mjs` — the one paid
command — is a dynamic `import()` inside a single branch: a top-level import would put a model call
one transitive hop from `update`, which runs unattended, and an unattended spender is how a tool
that cost nothing starts costing something nobody chose. A host module that reached for
`sidecar.ts` for any reason at all would hand that guarantee straight back at the seam. So this
module imports none of the spender machinery, and `scripts/e2e-repohealth.mjs` pins the other end of
it: across every subprocess the daemon spawned, `judge` never appears in the argv log. The tool's
test proves the free path cannot *import* the paid one; the e2e proves the daemon cannot *invoke*
it.

**One run per worktree at a time, and it is load-bearing rather than tidy.**
`.waterplane/repohealth.jsonl` is append-only. `update` loads the file, works out which shas are missing
and appends the rest. Two of those overlapping both read before either writes, and both append a
row for the same commit — and there is no undo for that. The duplicate is in the series for ever,
and every later reading is drawn through it: the rank of a value within its trailing window and the
sign of its trailing slope are both computed over rows, so a doubled row silently re-weights the
window it lands in. Single-flight is keyed by WORKTREE and not globally, because two different
repos measuring themselves at once is harmless and a global lock would make one phone wait on
another's backfill for no reason at all.

**A grown file is packed, never trimmed.** Every row names every unreached module and every dead export, so
this repo's file reached 545 MB at 5,346 rows, 89% of it lists that hardly move between commits. Deleting old
lists would have changed old scores (the score counts them) and emptied the narrative (it names them). So past
256 MB `update` rewrites the file with each list as a difference from a whole row at most 50 rows back
(shared `healthpack.ts`, `packSeries`), and swaps it in only when every line unpacks to the row it came from.
`load` and `parseHealthRows` unpack; a smaller file stays plain rows, which an older VS Code extension reads. An
older reader of a packed file finds the lists absent, so it shows no score rather than a wrong one.

**The refresh is a plain POST and not a durable op with an ackId.** Everything on that ladder exists
because words ran twice or never ran — a prompt typed into a live session, a scheduled item, a
delivery that has to survive the daemon dying. None of it applies here. The refresh types nothing
into a session; the tool is idempotent by its own construction, so a second `update` over the same
HEAD appends nothing and says `nothing new`; and what a durable op would buy is delivery an hour
late, which for a repo-health reading means measuring a tree nobody is looking at any more. The
honest failure mode for a read-and-redraw is "it did not happen, tap it again", and an ack ledger
around it would be ceremony that makes the stale answer *more* likely to arrive.

**A refusal answers 200, because a refusal is not an error.** Exit 3 out of `update` is the tool
having run, looked at the file, and declined — the series holds rows measured under two definitions
of the same metric, and appending would put them on one plot while leaving every row individually
correct. The refusal it prints is a paragraph that ends in the one command the reader is supposed to
run themselves. `{ ok: false, refused: { text } }` at a 200 keeps that paragraph; a 4xx or 5xx
collapses it into the phone's generic "the request failed", which is the one state that throws the
remedy away. The stderr is relayed VERBATIM for the same reason the tool refuses instead of
rewriting: a host that paraphrased would be a second place the remedy is written, and the two would
drift. Nothing applies itself — the module does not delete the series, and it does not offer to.

**Staleness is counted in COMMITS, not in wall-clock.** The obvious line is "last measured three
days ago", and it is the wrong number twice. The series has one row per first-parent commit, so
"up to date" means "there is a row for HEAD" and says nothing about the calendar. And this repo's
own history has a 57-day hole in it: across that gap a commit distance of 0 is exactly right and a
day count of 57 reads as the tool being broken, so a reader would go looking for a fault that is a
holiday. `behind` is therefore not a git command at all, and the host runs none in this path
either — `repohealth.ts` has no `rev-list` anywhere in it. `listCommits` reads the WHOLE
first-parent history once, oldest first (`git rev-list --reverse --first-parent --format=… HEAD`),
and the tool's `status` subcommand finds the last row's sha in that array and subtracts its index
from HEAD's — `commits.length - 1 - at`, index arithmetic over a list already sitting in memory,
not a second git call scoped to `<last row>..HEAD`. The host only parses the JSON line this prints;
re-deriving `behind` itself would be the daemon re-implementing a definition of the series that the
tool already owns, which is the one thing this module is built not to do. A tree nobody has touched
for a month is not stale — it is measured.

**The plot is a second read, not a field of the status.** They answer different questions. A status
is what the series IS — how many rows, under which `PREREG_VERSION`, through which commit — and it
is the answer every caller needs, including the ones that will never draw anything: the repo row,
the staleness sentence, the refusal warning. A plot is what the series LOOKS LIKE: every point of
every tracked scalar, which is a couple of orders of magnitude more JSON. Folding the points into
`status` would make the cheap answer wait on the expensive one and would hand it to callers that
cannot use it — a phone older than the drawing still has to be told how far behind the repo is, and
an APK in the field is exactly the reader that is older than the feature. Two reads at ~50 ms each
over the same file is not a cost worth trading that for. Both are still reads: the GET's argv is
`status` then `plot` and nothing more, and neither appears in a refresh's three steps, so a drawing
that failed can never be the reason a series did not get appended to.

**A failed plot is an absent field, never a failed view.** The read route has exactly one job that
cannot be allowed to fail — saying what is on disk — and the drawing is an extra that arrived later.
A repo whose tool predates the `plot` subcommand exits 2; a series with nothing in it has no points;
a line that arrives truncated fails validation whole. All three land as `plot: null` beside a
`series` that answers normally, because the alternative is a sheet that shows nothing at all about a
perfectly healthy series on the day the drawing half broke. It is the same rule as everywhere else
in this file — degrade to absent, never to a wrong number — applied one field at a time rather than
to the response.

**…and the null now says which of those three it is, because one of them has no remedy.**
`plot: null` says a chart could not be drawn. It does not say whether the *refresh* button would
change that, and the sheet's standing sentence promised it would: *the repo-health engine read no
series to plot here — refresh it to measure one*. That is right for a repo nobody has measured. It
is false for ever for a worktree carrying its own copy of the engine older than the subcommand: a
repo that ships the tool is spawned WITH that copy and WITHOUT `--root=` — it is the authority on
its own root — so the desktop's newer engine never reads it, every tap runs the same old copy, and
the sentence aims the reader at the one control that cannot help. So `readPlot` returns a reason
beside the null and the view carries it as `plotError`: exit 2 is *this engine has no `plot`
subcommand*, worded by WHICH engine ran (update the copy in this repo, or update the desktop's
checkout), a timeout and any other exit are *the chart could not be read* in `classifyExit`'s own
words, and the ordinary "no series yet" carries no reason at all so the standing remedy stands.
`repoHealthPlotUnavailableText` takes it as a second argument and REPLACES the remedy with it
rather than printing both — two sentences, one of them pointing at a dead button, is worse than the
one that is true. No repo on this desktop is in that state today; the state is designed for
explicitly, here, which is exactly why the sentence had to stop lying about it.

### A repo's own readings — and whose a reading is

The engine's readings are the same method in every repo, which is what makes the health index
comparable across repos — and what makes them blind to anything only one repo knows about itself.
waterplane's own example: how many of the ten CLI screen/log readers have no proof on the installed
`claude` — no fixture, host capture or live good from that version (`tools/screenfixtures.mjs --reading`). So a repo may declare readings of its
own in a COMMITTED `.waterplane-shared/health.json` (`REPOHEALTH_OWN_FILE`; the committed per-repo
config dir `builds.json` already uses — `.waterplane/` is gitignored and holds this desktop's own
things): `{ "readings": [{ key, name, means, better: "lower"|"higher", unit?, run: [argv…] }] }`.

- **Run at HEAD only, by `update`** (`tools/repohealth/own.mjs`): no backfill, no checkout, so a
  reading's history starts when it is declared and every row before is a hole, never a 0. It runs in
  the checkout as it stands — the one caveat for an author: an uncommitted edit is in it.
- **One JSON number or `{"value": n}` on stdout, or ABSENT with the reason** — non-zero exit (its
  last stderr line quoted), 30 s timeout, more than 64 KB, a program not on PATH, text, NaN. At most
  eight run; the rest are listed absent. A file that is not the shape is refused whole, in words.
- **Beside the measurements, never one of them.** Stored under the row's `own` key, which no metric,
  no `readings.mjs` series and no index entry reads; stripped from `fixture.json` (it cannot be
  recomputed from a sha); `PREREG_VERSION` and the pack hash do not move. `plot` ships them as
  `own: { file, declared, series, absent?, problems? }` with `source: "repo"` on each series, and
  every central series carries `source: "central"` — the engine's, worded `BRAND.displayName`'s on
  the phone, so a rename never touches the wire. A scope's plot has no `own` at all.
- **Trust** is the paragraph in `repohealth.ts`' header: this is repo-supplied code run by the
  daemon, the same trust a repo's own `tools/repohealth.mjs` and its build commands already get.
  Declaration read out of the commit (only committed words run), argv only, cwd the measured
  worktree, a minimal env (no key the daemon holds), nothing from a request in the argv.
- **The phone names provenance once per group, as a heading** (`RepoHealthOwn.tsx`, its states in
  `repoHealthWords`' `ownShow`) — "waterplane's readings — measured the
  same way in every repo", "<repo>'s own readings — declared in <file>" — never a badge per tile.
  An own tile carries the repo's `means` and the direction the REPO says it wants ("usmc aims for this
  to rise"), never the sheet's verdict. A repo declaring nothing gets ONE line naming the file; an
  engine sending no `own` block (older, or a repo's older copy) gets nothing, because absent is not
  "declares none". The index's caption says it is built from the engine's five only.

### A repo's say over the central readings — disable or override one, never fork the engine

A repo that disagreed with ONE of the five index readings used to have one exit: ship its own
`tools/repohealth.mjs`, which replaces the whole engine (rule 1 above, still honoured) and freezes the
repo on the day it forked. The same committed `health.json` now carries a `central` object keyed by
index entry (`size`, `retouch`, `hatches`, `context`, `untested`; `tools/repohealth/central.mjs`):
`{ "disable": true, "why": "…" }` or `{ "run": [argv…], "why": "…", "means"?: "…" }`.

- **`why` is required.** Without it — or with an unknown key, both verbs, neither, a bad argv — the entry
  is IGNORED and the sentence lands in `central.problems` on the row and the plot, the way an own reading
  with a bad field is listed absent with its reason.
- **Disable** runs nothing and is honoured per commit from that commit's own declaration (the file is
  read only at the commits that touched it, `declarationsByIndex`). The reading is still measured and
  drawn; it leaves the index mean, and the baseline needs only the entries still enabled (all five
  disabled = no index, never 100).
- **Override** runs in `own.mjs`'s sandbox and prints the number in the central reading's OWN unit,
  lower = healthier (`UNITS`: `retouch`/`untested` a fraction 0–1 — over 1 is refused, not clipped).
  **HEAD only**, like own readings: no history before its first measurement, and a recut restarts it
  at one point. Older rows keep the engine's value; the central value is measured beside the override
  on HEAD too, so dropping the override has history to fall back to.
- **The fingerprint makes a tweak a gap week (score measured, move not compared), never a move.** Each row holding the field carries
  `central.fp` over what was APPLIED (disabled keys + overrides that RAN, with argv); `healthIndex`
  marks a gap where a week's fingerprint differs from the one before, exactly as for a prereg change (`gapReason: "central"`).
  Fixture: `central` is stripped like `own`.
- **Wire**: each central plot series may carry `variant` — `{kind:"disabled", why}` or
  `{kind:"override", why, means, unit, points, last, since, absent?}`, `points` non-null only where
  the same argv ran — plus a document-level `central: {file, problems?}`. Trust: the paragraph in
  `repohealth.ts`' header, the same as own readings.

### What `2026-10-16a` changed in the definitions

One prereg bump carrying two definition changes, so the chain broke once:

- **hatches**: every occurrence is classified (`metrics/hatches.mjs`, per pack `hatchExplain`): a
  TO-DO (`TODO`, `FIXME`, Kotlin's `TODO(` stub — counted once per position), EXPLAINED (the reason on
  the same line after the mark — ESLint's ` -- why`, words after `@ts-expect-error`, `# noqa: X -- why`,
  a trailing comment after `as any`/`!!` — or a comment line with words directly above that is not
  itself an escape), or UNEXPLAINED. The index and the `hatches.perKloc` tile read the unexplained per
  kLOC; `value` keeps every kind's total (the new-kind tripwire), and `split` carries
  `{explained, unexplained, todo, byKind}` as detail.
- **retouch**: a pair that fires a clock counts only when the later commit REMOVES OR CHANGES a line
  the earlier one ADDED — its `-` ranges overlap the earlier `+` ranges, exact because the earlier
  commit is the file's previous first-parent touch. A registry only ever appended to stops reading as
  churn; those pairs are `appends`. Cost: one `git log -p -U0` walk per `update` with rows to measure
  (`git.readHunks`, bytes scanned by hunk count; ~120 MB / ~1.5 s for git on this repo's 1,400 commits).
- **Tile detail, never index**: `size.nearMax` (files within 10% of the largest — the shelf under a lint
  cap), `context.skillBodyChars` (the on-demand bodies beside the always-on chars), `retouch.appends`,
  `hatches.split`. Index points carry `tree: {files, loc}`, `spanDays` (Monday to Monday since the
  previous measured week — a link over 7 spans weeks nobody measured), `gapReason`, the repo's
  `central` fingerprint, `disabled`, `overridden`; `healthIndexVs(points)` is the pure "vs 12 weeks
  ago" (`ratio`, `delta`, the two points, `weeks` between them): the latest measured week AT LEAST 12 back, however far, and the phone names that week; null only when none is that old.
- **On the phone**: a `variant` is said ON its tile (`repoHealthWordsCentral.ts`) — a disabled reading
  draws no curve, only *Disabled here — <why>*; an override prints the repo's own value beside the
  engine's curve with its `means`, `since` and `why` — and `plot.central` is one line under the central
  heading plus one per ignored entry. The index caption counts the basket (*Built from 4 of the 5
  readings; Untested modules is disabled here*) off the latest point and then drops "compares across
  repos". A link with `spanDays > 7` is dashed and its readout says how many weeks it spans; a gap
  week says which of the three `gapReason`s. "This week" is claimed only when the latest MEASURED week
  is the phone's current ISO week (`healthWeekWhen`/`weekWhenWords`) — a repo with no commits this
  week otherwise read "+3 this week" about a month-old week. The two asks (`healthAskPrompts.ts`)
  carry the basket, the carried-by-config weeks, the engine's detail sentences verbatim and the
  vs-12-weeks figure with the week it used.
- **The chip follows the file** (`healthwatch.ts`): `summaryFor` re-derives when the series file's
  mtime+size moved since the cache was filled — the file is also rewritten by a CLI re-cut or the
  VS Code extension, and the chip once read 112 beside an index view computing 98.

### `repohealth.ts` and `repohealthread.ts` in shared — one subject, two failure modes

The phone and this module read the same stdout, so the parsing lives once, in `packages/shared`.
That file reached the 900-line lint cap, and the seam it split along is the one its two halves
already had. `repohealth.ts` is the SHAPES and the WORDS: the paths both ends name
(`REPOHEALTH_TOOL`, `REPOHEALTH_SERIES`, `REPOHEALTH_MD`, `REPOHEALTH_HTML`), the types a status, a
measure and a plot arrive as, and one sentence per state that has nothing to draw
(`repoHealthUnavailableText`, `repoHealthPlotUnavailableText`). `repohealthread.ts` is everything
that turns one run into those shapes: `lastJsonObject`, `parseRepoHealthStatus`,
`parseRepoHealthMeasure`, `parseRepoHealthPlot`, `parseRepoHealthProgress`, `parseUpdateSummary`,
`recutCommandOf`, `secondsToMs` and `classifyExit`. They fail differently and that is the argument
for the line between them: a wrong sentence is read by a person and reported, a dropped field is
read by nobody.

**The standing bug lives in the second file.** Every parser there rebuilds its result out of the
fields it NAMES, so a field nobody named is dropped in silence — the tool emits it, the host relays
it, the phone reads `undefined`, and nothing anywhere fails. That has now happened three times on
one wire: `longest`, then `rank`, then `context.areasAbsent` and an area's own `reason` together.
The last pair is the loudest, because it was not one number going missing: `context` was rebuilt
from `areas` and `absent` alone, so every repo on this desktop without a `<router>-*` convention —
four unrelated projects — arrived as `areas: {}` with no
sentence anywhere, and the phone's per-area panel returned `null` and drew nothing at all. Naming
the field is therefore no longer the whole fix: `packages/shared/test/repohealth.test.mjs` runs the
REAL engine (`plot --fixture`, read-only, over the committed fixture), walks every key path in the
document it prints, and asserts the parsed object still carries each one, with a `DROPPED`
allow-list that is empty and costs a sentence per entry. Two more documents come from the engine's
own `buildPlot` over rows crafted to force the absence branches, which are the only branches this
repo's own history can never produce — it HAS the router convention the missing sentences are
about. Add a field to the tool and that test is red until it is named in the parser.

**The reading crosses the wire already computed, and that is the point.** Each series carries its
points *and* the tool's own verdict on them: the percentile rank, the slope's sign, how many
readings that rank was taken over, the day its window starts, and — when there is no rank — the
reason there is not. None of that is expensive to recompute; it is dangerous to recompute. What a
rank MEANS is `tools/repohealth/constants.mjs`: the trailing window in day-rows, the minimum number
of points below which there is no rank at all, the slope's definition. Those constants are
pre-registered and `fixture.json` re-derives every number from them, so changing one is a commit
that shows the history moving. A second implementation on the phone would sit outside that fixture:
the definition would change, the tool's narrative and the phone's plot would disagree, and both
would look right. `narrate.mjs` already carries the scar — its own injected `readRank` disagreed
with `series.mjs`'s and produced zero rank events for the life of the series, which is why there is
now one `reading()` and a fallback that catches a second opinion. The tool states, the phone draws,
and the phone's `detail` sentence is the tool's sentence.

### The health score, kept current by `healthwatch.ts`

`shared/healthindex.ts` turns the series into ONE number per week, 0 to 100, against fixed good values
(`HEALTH_GOOD`: line-weighted mean file 500, longest file 1,000, rework 0.15, unexplained hatches 2 per
kLOC, untested share 0.2, context the repo's warn line): an entry scores `100 · min(1, good / value)`.
The headline is `min(geometric mean of the five, worst entry + 30)`; the trend (week and month moves) is
read off that score and said second. The one layer that takes a side, owner-approved 2026-10-15, and
reworked 2026-10-17, each reason measured:

- **Why absolute.** The first version chained ratios from 100 at a repo's first full week, so it measured
  a repo against itself. picture-app was already bad at its own baseline (a 4,764-line file in
  2026-05-25) and by October that file was 8,397 lines, yet the headline read 95. A number that calls the
  worst file on the desktop "about as healthy as ever" is not a health number.
- **Why the cap.** Averaging five buried the giant file: before the cap picture-app scored 66 and this
  repo 63, so the repo with the 8,397-line file looked the healthier. No score now sits more than 30
  above its worst entry, and `cappedBy` names that entry so the reader is told what holds it down.
- **Size reads the giant files.** Size is the geometric blend of the line-weighted mean file length
  (`lineMean`) and the longest file (`max`), not the p95, which is blind to a single huge file.
- **Alerts.** An entry (or size sub-reading) under 50 is a `warn`, under 25 `severe`, one sentence each
  worded in shared so phone and VS Code say it alike; the longest-file alert names the path.
- **The good values are provisional**: chosen by the owner from the repos on this desktop, `retouch` least
  certain. A repo overrides the value it is compared with via `central`, never the constants.
- **Context's good line is the warn line, not half of it** (2026-10-17). `HEALTH_CONTEXT_GOOD_SHARE` was 0.5,
  so the index said "good: under 8,000" while the setup sheet (`contextweight.ts`) calibrated its 16,000 warn
  line so a well-organised repo is NOT flagged: this repo read lean at 12.4k in one and warn in the other. Two
  instruments disagreed about one number. Now 1.0 (warn at 32k, severe at 64k); the monorepo's 25,957 scores
  62, the index 73 uncapped. `maxSkills` went 12 → 30 in the same pass: descriptions are already counted in
  `maxChars`, so the count only trips a listing that is itself a page, and a router-plus-sub-skills split is the
  shape the chars rule asks for.

`healthwatch.ts` is the plumbing, and only that:

- **An hourly sweep** (unref'd; `WATERPLANE_HEALTH_SWEEP_MS`) runs `refreshRepoHealth` for repos
  whose last host refresh is over 7 days old (absent = due), **one repo at a time** and never two
  engines at once. A failed run waits 6 h. `WATERPLANE_HEALTH_WEEKLY=0` stops the refresh and the push,
  not the reading.
- **A repo with no series is measured by the sweep** (owner 2026-11-23; until then the first measurement
  was a tap, so 18 of the 37 repos on this desktop had no series and no Health chip, and nothing said why). It
  runs `update` alone, and keeps doing so weekly (`auto` in the state file) until a person taps refresh:
  `narrate` and `html` write into the outbox and raise its badge. Where the state dir is not ignored, a
  line in `.git/info/exclude` comes first (`stateignore.ts`) and the repo is skipped if that did not take. A declined
  `repo-health` offer is respected. The first reading stores its marks and pushes nothing. Measured on
  clones: 0.1 to 1.2 s for small repos, 13.6 s for 351 commits. A repo lacking one reading (no tests, no
  source) has a series and still no score, so still no chip.
- **Boot computes without refreshing**, so the chip has a value at once; a manual
  `POST …/repohealth/refresh` that succeeds stamps `lastRefresh` and recomputes.
- **`/api/repos` reads the cache only** (`RepoTarget.healthIndex`); unknown is absent, never 0.
  `GET /api/repos/:id/healthindex` answers `HealthIndexResponse` (`{series, move, words, lastRefresh,
  reason?}`) from the file on demand, a pure read.
- **One push per repo per week:** kind `health`, tag `health:<repoId>`, title prefixed with the repo name.
  `(week, kind)` last notified is written BEFORE the push to `<STATE_DIR>/healthindex.json` (with
  `lastRefresh`), so a restart loses a push rather than repeating one. Errors log once and push nothing.
- **A new severe alert pushes once more** (owner 2026-10-17): when the latest scored week has a severe
  alert subject the previous scored week did not, one push `<repo>: severe health warning`, body the alert
  sentences worst first, same tag `health:<repoId>`. A move and a severe alert in the SAME sweep are ONE push (the
  later would silently replace the earlier): severe title, severe texts, then the move's body. Never on a gap week
  (`last.gap`: a definition change is not news about the repo). A series whose rows have no `size.lineMean` (older
  engine) answers with a reason naming the re-measure command. Key
  `(week, "alert:"+subject)` is written BEFORE the push. Silent on the first scored week and for a repo
  severe all along: the previous point is computed from the same rows, so a re-measured history (prereg
  bump) or the first refresh after this shipped reads no repo as news. Same `WATERPLANE_HEALTH_WEEKLY`
  switch and notify gate as the move push; it only informs.

**One derivation for every surface: `healthindexresponse.ts` in shared** (2026-10-17). The route's
whole answer — parse the series file (`parseHealthRows`, a torn line one missing reading), score it,
call the move, word it, attach the per-commit series, or say why there is no score — is
`healthIndexResponseOf`. `healthwatch.ts` `respond()` adds only what it alone knows (`lastRefresh`
from its weekly clock; the route adds `spend` off the token ledger), and the extension's `healthindexdoc.ts` calls
the same function on the series its Health view read. The extension used to carry its own copy, and it had
already drifted: no `commits` (so the x-axis row could never offer per-commit), and no older-engine
reason (a series from before `lineMean` read as "no scored week yet", which names no fix). The
older-engine sentence stays the caller's, because the remedy differs: a command on the desktop, a
re-measure in the extension, which never quotes the desktop's `rm`.

**Coverage and gates — `coverage.ts` (2026-11-09).** picture-app (391 of 537 source files Dart)
read 100: the Dart pack has no test rule and no escape-hatch patterns, so `untested` skipped every
Dart file while the share was divided by all 537, and hatches counted TODOs over most of the code.
The engine now writes `reach` on every row (`tools/repohealth/reach.mjs`: per active source pack,
its file count at HEAD and which index dimensions it reads, by the same tests the metrics apply).
`coverage.ts` calls a per-language entry UNKNOWN when packs that cannot read it hold over a fifth
of the source files; an unknown entry leaves the mean, the worst cap and the alerts, and the
headline is at most `100 · measured / applicable` — an unread dimension is credited with nothing,
because the score over the read part is an upper bound and showing it claims the rest is perfect
(a range was rejected: its low end is near 0 under the worst cap and says nothing). A repo's own
reading may carry `gate: { fails, at }` (`own.mjs` refuses one that fails on the side `better`
calls better); a failing gate holds the headline at 49, one under the warn line, and a gate with no
reading is unknown, never passed. `HEALTH_DIMENSIONS` names the entries later packages add
(dups, dead exports, cycles, co-change, fix-after-change, tests-with-code, analyzer, vulnerable
deps) with `scored: false` until they join the index. `healthHeadlineWords` is the one wording of
every cap, the coverage line and the gates, for the phone card, the chip title and VS Code.

## Moved out of skill `host-machine` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

Measurements and design prose cut from the skill's bullets, verbatim.

### `transportsurvey.ts`, `sysstat.ts` — figures

(7.5 GB over 14 repos was
  the measurement)

(23 `claude` processes holding 11.7 GB is
  the answer; 23 rows is not)

### `dictate.ts` — why local, why WAV

Local because it was MEASURED first (28.6 s of German in 0.95 s, `large-v3-turbo`, Metal; 5.6 s CPU-only), not because it is cheap — the paid APIs are pennies a month at this volume and still lose on latency and on a prompt full of source code leaving the machine.

**The phone writes 16 kHz mono WAV so the host needs NO transcoder** (ffmpeg was broken here while everything else worked).

### `contextlimits.ts` — attribution history

**The quoted number is ATTRIBUTED** — the row used to say "the 16k you asked to be warned at" about
  a default nobody was offered.

### `repohealth.ts` — status, plot, own and central readings

**`status` carries what a phone needs before a repo has ever been measured** — commit count,
  engine version, active language packs, derived source groups, the exact re-cut command — parsed
  LENIENTLY, because a repo carrying an older copy of the tool prints none of them.

**Staleness in COMMITS, never
  wall-clock** — the series is per commit, and a repo is not worked on every day.

A
  status is what the series IS (every caller needs it, drawing or not); a plot is what it LOOKS
  like, and it carries the TOOL'S OWN reading of each series — rank, slope, n, window start, reason
  — plus its detail sentence, because that definition lives once beside the pre-registered
  constants and the fixture that re-derives them, and a second copy on the phone would drift
  silently.

(`.waterplane-shared/health.json`, `tools/repohealth/own.mjs`,
  the trust paragraph in this module's header)

### Second trim pass: measurements and incident prose, verbatim

Cut from the skill's bullets in the review pass; the rule each belonged to stayed in the skill.

- , because the row is what a person TAPS to open that sweep and two sources would make the row and the sheet disagree
- , which is what identifies `tokenstats.json` as the one with none
- (the sweep sends rows because rows ARE the decision; nobody chooses which thumbnails to keep)
- — "answered, holding nothing" and "nobody answered" are opposite facts
- because the events are load/evict (`keep_alive` 5 min) and memory pressure
- (many `claude` processes holding one big number is the answer; N rows is not)
- (4096 Intel / 16384 Apple silicon — a 4× error on half the fleet)
- — an absence a person cannot explain reads as a bug
- (the executor still needs the env after a restart)
- ; a package-less module beside a named one is a root `apply false` line or a template and is dropped
- The one asymmetric question in the download path: one host, many devices, and an install that happens with the app closed.
- , or every handshake broadcasts the whole log for no news
- — two ABI splits are bytes apart
- — the next build rewrites its output in place and a link puts those bytes inside the PREVIOUS build's collected copy
- — this runs on a phone's frame in the process pumping every PTY
- not disk — an emitted frame is one an agent may pay for on every later turn — and with
- Local because latency and a prompt full of source code not leaving the machine beat the paid APIs.
- `doctor.ts`'s line is always `ok` for `checkDictate`'s reason.
- because a build is a CONFIGURED command in a PTY with guessed artifacts and this is three FIXED subcommands with known output paths — and because it must be
- , the tool is idempotent by construction, and a refresh delivered an hour late measures a tree nobody is looking at
- , and a non-2xx collapses the tool's own remedy line into the phone's generic error state
- status carries what a phone needs before a repo has ever been measured, parsed LENIENTLY
- , because `setupwatch.ts` inspects repos nobody has opened
- , and freezing all three would hide a later change to a shipped default

### `ocrlocal.ts`

The whole picture's words, read ON THIS DESKTOP (`POST /api/host/ocr`) — the "send the text, not the photo" path of the annotator. Opposite by design to the highlighter's Gemini reader it outlived: a PHOTO of another screen may have a face or a room in it, and the picture must not leave the house. macOS: Apple Vision through a Swift helper compiled once with `swiftc` into the state dir (the interpreted script recompiled every call, ~29 s on a 1.4 MB photo). Windows: `Windows.Media.Ocr` through `powershell.exe`; elsewhere `tesseract`; none: a sentence naming what to install, as a 200. Decides nothing, writes only a `tmpdir()` file removed in a `finally`, never logs the words.

### `repohealthscopes.ts`

Which subtrees of a repo get their own health readings. Stored, not derived: the engine can measure any directory and offers candidates, but every scope is its own backfill, so a person picks (nothing applies itself). Kept in the repo's own state dir beside the series files it selects — a central file keyed by repo id would outlive a renamed repo — and not in the committed tree.

### `worktreeleftover.ts` and `worktreeowner.ts`

A worktree nobody is using, and whether it can go. They pile up because the orchestrating session that ran `git worktree add` died (a limit, a closed tab) before its cleanup. Removal is offered only when nothing lives only there; the remove re-derives the check and uses `git worktree remove` without `--force` and `git branch -d`. `worktreeowner.ts` names which live session made an agent worktree from `<project dir>/<conversation>/subagents/agent-<id>.meta.json`'s `worktreePath`, so the launcher can draw it under that session.

### `gitlog.ts`

What the git sheet's up-N down-M shows: the commits this worktree has that its upstream does not (outgoing) and the reverse (incoming), against the upstream as of now, so the one write it makes is a fetch (`FETCH_HEAD`'s mtime is the "last fetched" answer, absent if it never has). Each list is capped with its true total beside it.

**Why `fetchedAt` rides with every `behind` (2026-11-03).** git's `## a...b [behind N]` header counts against the remote-tracking ref, and only a fetch moves that ref. Nothing on the host fetched on its own, so the owner's checkout sat 30 commits behind for four weeks (and the dev checkout 825) while the launcher badge and the git sheet read ↓0 — a wrong number, which CLAUDE.md says a reading must never degrade to; and the history view, the one place that did fetch, is opened by tapping a ↓N that is only drawn when that stale number is already nonzero. The fix is one number, read once: `lastFetch` (FETCH_HEAD's mtime, exported from here) now rides as `fetchedAt` on `GitStatus` and on the launcher's `RepoTarget` counts (`git.ts` `countStatus`/`gitStatus`, `routes/apihost.ts`), and the phone cuts staleness off THAT, never off the count (`web/gitCounts.ts` `incomingReading`: a count older than `BEHIND_STALE_MS`, a day, or never taken reads ↓? when zero and stays as a floor when nonzero, with the age in words). The git sheet also fetches once when it opens, as the history view already did, so the number a thumb reaches is as of now; the launcher list does not fetch — a fetch of every repo under the root on a `/mnt/c` mount is what the budgeted status reads were built to avoid. Pinned: `web/gitCounts.test.mjs` (the cut), `host/test/gitupstreamcount.test.mjs` (absent before a fetch, the mtime after, one reading for badge and sheet). R-git-032.

### `tailnetpeers.ts`

Read-only discovery of other waterplane hosts on the tailnet for peer pairing: asks at most `DISCOVER_MAX_PEERS` (40) devices, never writes or pairs anything; a device that answers 401 with `authRequired` is listed as `gated` (a waterplane host, just not one this device may read).

## `localcistatus.ts` — the `local-ci` status after a phone push in PR mode

Where a repo's rules require a `local-ci` status check (`branchrules.ts`, mode `pr-checks`), the only thing that can satisfy it is a commit status, and GitHub Actions is off. With the opt-in "Report local checks to GitHub" on (`git config --local waterplane.localCiStatus true`; the card is offered only when the rules require `local-ci`, do not pin it to a GitHub App — `BranchRules.pinnedChecks` — and a runnable pre-push hook exists), `prpush.ts` calls `reportLocalCi` right after a successful PR-mode push, before `gh pr create`, and posts `success` / context `local-ci` for the sha the push REPORTED (porcelain `newAbbrev` checked against `refs/remotes/origin/<branch>`; `fromDefault` passes the tip it pushed). The post is `gh api -X POST repos/<slug>/statuses/<sha>`, 8 s, one retry after 2 s; the description names no host, user or path. `gitPush`'s plain path never reads the switch.

What it proves: the pre-push hook ran on this desktop and did not fail the push. It is the honor system — nobody verifies the tests ran. What it does not cover: a push an agent or a terminal makes. For those, an optional hook snippet can post the same status: a detached `post-push.sh` started by the pre-push hook that polls `git ls-remote origin <branch>` for the sha (up to 10 min, because the sha is not on GitHub until the push lands) and then runs the same `gh api` call. Nothing is posted for `=` refs, tags, other refs, or a failed hook (`failure`/`pending` are never posted). A post failure is a sentence on the receipt, never `ok: false`. Pinned by `packages/host/test/prpush.test.mjs`, `optins.test.mjs`, `shared/test/branchmode.test.mjs`. The fix id `local-ci-status` is confirm-gated and a core fix id.


### `agentbuild.ts`

`GET /api/agent/builds?dir=` and `POST /api/agent/builds/run` (R-apk-020) — an agent runs one of its repo's build BUTTONS exactly as a tap would (`BuildManager.run`), so the output is collected into the outbox, recorded and auto-downloaded; an APK built in the agent's own shell never reaches the phone. Buttons only: an id not in `builds.json` is refused, so the route runs nothing the person cannot see. `key` is required and becomes the intent id (`agent-build-<key>`), so a retried curl is the same run. Same loopback-only, not-a-browser gate as the other agent routes. `optionsCmd` options are not listed (they run only behind the person's approval).

## Modules given an owner (2026-11-27)

These were named by no sub-skill until the host's every-module-has-an-owner check; their headers hold the detail.

- **Notifications.** `notifytypes.ts`: the one shape a notification takes on its way into the feed; a sender declares `notify: Notify`. `attentionstore.ts`: the attention half of the feed, kept on disk until the person taps done, unlike the in-memory information feed. `pushsend.ts`: one Web Push delivery on `node:crypto` alone (VAPID, RFC 8291 payload encryption); what to do with a refusal is `webpush.ts`'s. `apnspush.ts`: the iOS shell's own push, APNs over `node:http2` with an ES256 provider token (reused up to 50 min, never re-minted inside 20 min, which APNs refuses); `PushManager.notify` fans every notify to it, so every place that pushes reaches an iPhone. The key is the desktop's (`WATERPLANE_APNS_KEY_FILE` + key id, team id, topic): any knob missing or unusable turns the sender off with one log line, never a crash, and neither the key nor a whole device token is ever logged. Registrations (`POST /api/push/apns`, `<state dir>/apns-subs.json`, deduped by token, capped at 20) carry the phone's own id for this desktop so a tap's target is `host:<id>|…`, the string Android's background link hands over. A dead token (410, `BadDeviceToken`, `DeviceTokenNotForTopic`) is dropped; a key or topic problem is said once and the phone kept; nothing is retried inside a notify. `agentwatch.ts`: one `agent` push the first time a running subagent's window passes the person's line. `diskwatch.ts`: one `disk` push under `WATERPLANE_DISK_WARN_GB` (default 10 GB free) and one more under the critical line, because low disk made macOS end Tailscale (2026-10-21). `linkback.ts`: a push when this desktop's Tailscale link (`Self.Online`, polled every 60 s) is up again.
- **Preflight helpers.** `doctorclaude.ts`: the claude half (binary, version, signed in; the sign-in read is cached in `claudeSignInState` for request paths). `doctormac.ts`: the macOS rows for an account that cannot install things itself, the same facts as the installer's preflight. `doctorproc.ts`: the two process helpers the halves share, a short-leash run that never throws and a `command -v`. `tailscaleguard.ts`: the `tailscale-watchdog` checklist row and its LaunchAgent fix. `dictatesetup.ts`: local dictation set up on a tap (whisper.cpp via brew, one model checked against a pinned sha256). Only the POST starts it, and a failure is a sentence that is never retried.
- **Exposure watch.** `exposurewatch.ts`: the target list (`<state dir>/exposure/targets.json`) the daily runner reads, matched by realpath. `exposurerun.ts`: re-check one worktree's target from the phone with the model-free collector, so no paid call. `exposurepush.ts`: stores, sweeps and sends one push per new finding (`pushed.json`); the shared module of the same name decides. `eraseen.ts`: the `era-seen` fix, which runs the daily runner's own command.
- **Git state.** `gitfetchfail.ts`: why a `git fetch` failed, and whether the cause is the network (it passes by itself) or something a person fixes. `landedbase.ts`: the one owner of "the base this branch is measured against" when the question is local and must stay offline-safe (it was guessed three different ways before). `pushlanded.ts`: a push refused only because the ref already moved is DONE when the remote holds exactly what it sent. `pushreach.ts`: whether a branch's work reached its remote, read off local refs, never a fetch. `prmergestore.ts`: merges asked for on the PR card whose outcome is not settled yet, kept across restarts.
- `setupshare.ts`: the desktop half of the setup block. It gives the repo's identity as the origin URL as written, and writes the exported block into `.claude/outbox/`, never into git.

## Auto-compact settings (`compactsettings.ts`)

The sheet beside `/compact` on the phone's context sheet changes `autoCompactWindow` for one repo or
for every repo, and shows idle compaction. Claude Code moves these knobs between releases, so a knob
is offered only with a proof (`COMPACT_WINDOW_PROOF`, `IDLE_COMPACTION_PROOF` in shared
`compactsettings.ts`), and the window's proof is re-run rather than remembered.

- **The probe.** `claude -p "/context" --no-session-persistence --output-format json --tools ""`,
  in the repo, with the session's model. It sends no request (`total_cost_usd: 0`, ~1.5 s, measured
  2026-12-21 on 2.1.353) and prints the window in force (`Tokens: 20k / 400k`). It drops
  `runSummaryTask`'s `--setting-sources user` on purpose: the repo's own settings are the question.
  Cached per (cwd, model, CLI binary and its mtime, the three settings files' mtimes, the env var);
  never while halted; a CLI version whose reply ever carries a cost is never probed again.
- **What it found.** A settings file's window counts only as a JSON number of at least 100000.
  `"400k"`, `"300000"`, `"auto"` as text and numbers under 100k are ignored without a word, and the
  next layer decides; the env var still takes `300k`. The checklist's fix had been writing `"400k"`,
  so 17 repos on this desktop held a value the CLI skipped (Haiku and Sonnet stayed on 1M). The
  resolver (`autocompact.ts`) now skips text the way the CLI does and lists it in `ignored`, which
  makes the checklist row warn; every write is a number. On auto, Fable 5.2, Sonnet 5.5 and Haiku 5.5
  all ran up to 1M. `CLAUDE_AUTOCOMPACT_PCT_OVERRIDE=50` moved nothing, so it is not offered.
  Precedence measured with numbers: local > project > user; a file's per-model value beats its own
  top-level one; a repo's top-level value beats the user file's per-model one.
- **Writes** go to the file that decides at that scope: the repo's `settings.local.json` when it
  already holds the key, else `settings.json` (committed, so every checkout gets it); the user's
  `settings.json`, whose own per-model windows are overwritten too (otherwise the button would
  visibly do nothing for that model). Containment as `writeAutoCompact`. The reply is the whole
  document read again with a fresh probe, so its alarms ARE the check.
- **Detectors** (`compactAlarms`): an ignored value; the probe reporting another window than the
  settings give; the daemon's `CLAUDE_CODE_AUTO_COMPACT_WINDOW` beating every file; a window-full
  compaction past the window in a conversation BEGUN after the deciding file last changed (its model's
  own window, top-level logs only: subagents do not follow the setting); an idle compaction after
  `idleCompaction: false`, same rule. The logs are the newest 30 top-level `.jsonl` of the repo, each
  under 40 MB, cached by (mtime, size); the cause is `compactcause.ts`'s silence rule.
- **Idle compaction** fires ~54 minutes after the last message, so no quick probe exists; a 5-minute
  cache TTL (`CLAUDE_CODE_PROMPT_CACHE_TTL=5m`) did not move it. Its switch stays off the phone until
  a live run shows `"idleCompaction": false` stopping one (R-token-stats-015).

## The reach guard

`reachguardscript.ts` + `reachguard.ts`, installed by `tailscaleguard.ts`' `tailscale-watchdog` fix (same fix id, same LaunchAgent label, R-connection-045..048).

**Why (2026-12-13).** An agent ran a ~30 GB model pair beside Ollama (21 GB resident); swap reached 32 of 33 GB, the Mac thrashed and the phone lost the desktop for most of an hour. Tailscale never stopped (the app and its network extension had run since 7 December), so the watchdog of 2026-10-21, which acts only on *stopped AND app gone*, never fired, and nothing said why the desktop had gone. "Tailscale breaks" has at least four causes on this desktop: low disk (macOS's `cache_delete` ends the app), memory thrash, the evening and morning internet drops (`ENOTFOUND`, the powerline link), and Tailscale itself losing its control plane. A guard that cannot tell them apart would restart Tailscale for an internet outage it cannot fix.

**Shape.** A Node script every 30 s, run by launchd, independent of the daemon: when the daemon is stuck the guard still runs. `reach-guard.sh` runs the old shell rule first (unchanged, `watchdogScript`), then `reach-guard.mjs` through the first node that exists (brew's stable link before the Cellar path, which moves on upgrade). `ProcessType Interactive`: a background agent is the first thing macOS starves under pressure. The script holds every rule in one exported pure function (`decide(state, readings, now, cfg)`); `reachguard.test.mjs` writes the GENERATED script to a scratch file and imports it, so the tested rules are the installed ones. `--dry-run` reads the real machine and acts on nothing; `--fixture <file>` reads readings from a file; both print the decision and write nothing. No test fills memory, cuts the network or runs `tailscale down`.

**Memory.** Acts on memory pressure critical (`kern.memorystatus_vm_pressure_level` 4), or warning (2) with swap under 4 GB free. Not on "swap free < 4 GB" alone: macOS grows swap on demand, so free swap sits near 1 GB at rest, and hours after the thrash swap was still 30.3 of 31.7 GB used at normal pressure. That rule alone would unload models with nothing at risk. The act: `ollama ps`, `ollama stop <model>` for each; `lms unload --all` when LM Studio's CLI exists; SIGTERM to every process on the named-runner list (`pickRunners`: llama.cpp, MLX, vLLM, koboldcpp, LocalAI by program name or command-line marker, plus the person's own words from `<config dir>/reach-guard-runners.json`, 4+ characters); the top 10 processes by RSS into the log; a poke to the daemon. At most once per 5 min, logged every run; low swap at normal pressure is logged at most once an hour. Never SIGKILL, never a process off the list, never a shell, editor or pager whose command line merely names a runner, never the guard itself. Version 1 stopped nothing but Ollama; the owner widened it the same day because the thrash came from a model pair run BESIDE Ollama, which unloading Ollama alone would not have ended. That pair was a Python script, which no built-in rule can recognise, hence the person's own list.

**Tailscale self-heal.** Backend `Running` (the person wants it on) with `Self.Online` false or a control/DERP health message, while a raw TCP connect to 1.1.1.1 or 8.8.8.8 answers, three checks in a row: `tailscale down && tailscale up`, at most once per 10 min. Internet down: logged, nothing touched (no network interface is ever cycled). Backend `Stopped` with the app running is the person's own off and never undone; the one exception is an `up` that failed right after the guard's OWN `down`, retried for 10 min, and counted as a Tailscale outage until it is back.

**The outage log.** `<state dir>/reach-guard.jsonl`, one line per outage, written when it ends (start, end, cause, deciding readings, action); `reach-guard-state.json` is the heartbeat and the open outage. Memory opens an outage at once; any other cause after two runs in a row. Cause order: memory, internet, then a Tailscale problem as `disk` when under 5 GB free, else `tailscale`. A heartbeat gap over 3 min is written afterwards: `sleep` when `pmset -g log` shows a Sleep or Shutdown inside it, `unresponsive` when the machine was awake (with the memory reading from just before), `unknown` when the log could not be read. `kern.sleeptime` is 0 on this Mac, hence pmset; its log is ~17 MB and takes ~2 s, so it is read only after a gap. The file is cut back to 1000 lines past 2000.

**The daemon's half.** `GET /api/host/outages` reads the tail and the state file (`supported: false` off macOS). `POST /api/host/reach-guard/poke` is local-process-only and not-a-browser (`agentCallerRefusal`) and reads no body: the daemon re-reads the guard's own state file and pushes a fresh act once — a memory act as `memory`, a Tailscale restart as `tailscale`, both attention so they are pushed by default (ids per kind in `reach-guard-pushed.json`; an act over 15 min old is history) — and resolves each once the guard's outage of that cause has ended. So a local caller can make the daemon re-read a file, nothing more. On Windows and Linux there is no guard, no row and no section: those desktops stay unguarded against all four causes.

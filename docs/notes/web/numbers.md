# Web notes — numbers

_Moved verbatim out of [web.md](../../web.md) (context, tokens, cost, budget and health as screens). Old deep links: see the index there._

- `webUpdate.ts` / `AppUpdate.tsx` — **the Android shell updates its own web bundle**, so a web change reaches the phone without a new APK; only a change to `packages/app` itself (Java, manifest, icons) needs one. Inert everywhere else — the PWA already updates through its service worker. Almost all of the work is here rather than in Java on purpose: the version check, the transfer, the hashing and the retry policy are worth reading and changing without an Android toolchain in the way, and they reuse the app's own host handling; the native plugin does only what a WebView cannot (write files, choose a serving directory, survive a restart). **Which build am I running?** is answered by fetching `/build-id.txt` — a file that ships INSIDE every bundle and is not one of the two paths the shell re-aims at the host, so it reports the running bundle whether that came from the APK or a download, with no bookkeeping that can drift. Every file is sha256-checked against the manifest and a mismatch aborts the WHOLE update: a bundle mixed from two builds is worse than no update. A finished download is **staged**, not applied — this is a remote control for live sessions, and reloading the page mid-turn for an update nobody asked for is worse than waiting; "restart into it" is a button, and a cold start picks it up anyway. **What "a cold start" means on a phone is the part that was quietly missing**: nobody restarts an Android app deliberately, so a staged build sat there for days while the only control that would take it was a button on a settings screen there is no reason to open — checking and downloading were automatic and the last step was not, which is the same as the whole thing being manual. So the restart is automatic too (`autoApply`, on by default, `auto-restart` in the section) and it is timed off **visibility**, which is the only signal that says whether anyone is looking: hidden for 20 s ⇒ reload off screen, so the app is simply new when it is picked up; or, for the phone that froze our timers the moment the screen went off, hidden for two minutes and then shown ⇒ reload on the way IN, where it reads as the app launching rather than as the screen being pulled away. The stated rule does not change — nothing is applied under a screen someone is reading — it is just no longer waiting for a restart that never comes. The failure it has to survive is a bundle that stages and then does not serve: `markHealthy()` clears a per-build attempt counter when the staged id IS the running id, and without that match a build gets `APPLY_MAX_TRIES` (2) auto-restarts and no more, or every pocketing of the phone would reload the app forever. That is the failure the native boot watchdog cannot see (it counts launches that never render, not launches that render the wrong build); the manual button is never gated by the counter. The origin is `http://localhost` either way, so localStorage/IndexedDB (send queue, drafts, paired host, cached transcripts) survive an update. `markHealthy()` fires from `main.tsx` after the first render and is what clears the native boot-failure counter — three launches that never get there and the shell falls back to the bundle inside the APK, which is never deleted. **Three launches was too slow and the revert did not stick** (a white screen, twice, on the owner's phone): reopening a blank app from recents resumes it and counts nothing, and once the counter did fire, the APK's own bundle downloaded the SAME build and auto-restarted into it on the next pocketing. So the shell also gives every page load from a downloaded bundle 15 s of ON-SCREEN time to call `markHealthy` and falls back in-process when it does not (`ShellUpdatePlugin.armBootWatch`), and it REMEMBERS the build it fell back from: `stage`/`applyNow` refuse that id with code `BAD_BUILD` unless `force` is passed, `check()` turns it into phase `held` without downloading, and only the person's own tap (*try build … again* → `download(true)`) retries it. The next different build is taken as usual. A fallback is said once, as a toast, keyed on the native `lastRecoveryAt`. Settings → App version (`AppUpdate.tsx`) shows the ids, the progress, and the manual revert.
- `hostUrl.ts` / `HostSetup.tsx` — **where the host is, when the app is not served by it.** Inert in the browser (`hostBase()` null, `abs()` returns its argument, nothing patched, every request stays same-origin exactly as before) — it only wakes up inside the Android shell, where the UI is loaded out of the APK at `http://localhost` and the daemon is a different origin. Rules live in `shared/src/hosturl.ts` (node-runnable, so `packages/shared/test/hosturl.test.mjs` pins them); this is the runtime half. **The three transports are patched rather than the call sites**: the client has ~60 root-relative URLs across a dozen files and new ones land constantly, so a rule that only holds where someone remembered a helper is a rule that breaks silently in the APK weeks later — `fetch`, `XMLHttpRequest.open` and `sendBeacon` are wrapped once at boot and a `fetch("/api/…")` written next month is correct the day it is written. A native `shouldInterceptRequest` proxy was the alternative and cannot work: it never sees request bodies, so every upload and POST would break. Only the URLs that never pass through a transport call `abs()` by hand — `api.artifactUrl`/`inboxUrl` (they become `<img src>`) and `pull.ts`'s Background Fetch URL. **`/ws` is the one thing a fetch patch cannot cover** (a handshake isn't a fetch), so `makeConnection()` reads `wsUrl()`. Capacitor is detected off the global it injects, never imported — `packages/web` stays dependency-identical for the browser build. `HostSetup.tsx` is the pairing screen `main.tsx` renders *instead of* `App` until an address is stored (it has to sit above `App`, which opens the socket in a `useRef` initializer on its first render); its probe of `/api/health` before saving exists because every failure mode of a wrong address degrades into the app's NORMAL offline behaviour — reconnect banner, filling queue, sends that never ack — which is precisely the state the user opened the screen to escape. Settings → **Paired host** reopens it via a `app:host-setup` event; Settings → Connection is hidden in the shell, because every button there NAVIGATES to another origin, which in the APK means abandoning the bundled shell for the network.
- More sheets, same pattern (full-screen overlay, `track()`ed entry point): `ScheduleSheet.tsx` (screen gone, now the Backlog's "Repeats" and "Starts by itself"; **scheduled prompts** — the list of wall-clock rules plus their editor, off the repos header next to the fan-out, off the compose bar's fourth send mode (**Later**: send → queue → when-idle → later, one ladder of "how long until this runs"; it seeds the editor with the compose text aimed at the REPO's backlog, never at the open session, because session ids are per-boot and the run may be days out — and it deliberately does NOT clear the box, since nothing is scheduled until the editor is saved), and off the fan-out sheet's own **later** button, which hands the composed sweep over seeded (`seed`) and opens straight into the editor: the repo picker and the prompt box over there are already the whole sweep, so the only other way to say "this, but on Thursday" would be retyping both, and landing on an empty list after that tap would read as the tap having done nothing. The editor keeps the ANCHOR and the LEAD apart as separate controls, because a moved usage reset should be one field to change rather than a subtraction the user redoes in their head, and it names the anchor's zone explicitly — the device's own zone by default, since "Thursday 18:00" means the user's Thursday. The whole editor body sits in one `.sheet-scroll` — `.sheet` is a fixed-height flex column, so a form taller than the phone simply overflowed with nothing to scroll, and the repo list's own `overflow: auto` inside that unconstrained parent made it two nested scrollers where neither could be reached. The next-fire preview under the form calls `nextFireAt` from `@waterplane/shared`, the same function the host ticks on, so the sheet cannot promise a time the daemon disagrees with. Saving is queued through `queueOp` on a per-schedule lane (upsert on a client-minted id ⇒ a replay overwrites instead of adding a second weekly sweep), while disabling and deleting are live socket messages for the same reason the limit sheet's controls are: they are decisions about a run that may be minutes away, and one delivered an hour late is about a situation that has already resolved itself), `BranchPicker.tsx` (open a session on another branch/worktree), `HistorySheet.tsx` (this session's recorded prompts → resend / pin / copy), `SearchSheet.tsx` (`session.search`, one session or all), `OutlineSheet.tsx` (**the outline as a sheet** — the turn-by-turn table of contents was a drawer inside `TranscriptView` only, so "where am I in this session?" was answerable exclusively in reader view and could not be pinned to the header at all; it is a `TOOLBAR_ITEMS` action now, so it works from the CLI too and tapping a turn switches to the reader and scrolls there (`TranscriptView`'s `jumpTo` prop, keyed per tap so the same turn twice still jumps). It fetches the same `/api/transcript` doc and seeds from the same IndexedDB cache, so it renders offline like the reader's own outline. The ROWS are one component (`OutlineRows`, exported here and used by the reader's drawer) and the watermark/turn helpers live in `transcriptUtil.ts` — a second copy of "which turn is new" would drift from the reader's unread marks within one edit), `SecretSheet.tsx` (write-only secret setter), `SetupSheet.tsx` (**`Repo readings`** — the compliance checklist and its fixes in region 1, the repo-health series as charts in region 2, split by their comparator; see its own section), `QuestionsSheet.tsx` (**every pending question, answerable offline** — the approve bar taken off the session. A parked session's question reached the phone in whatever seconds of tunnel there were, and then the only route to it was that session's TERMINAL, which means knowing which of eleven sessions is waiting: the thing the launcher only shows while it is live. This lists them from the same `waterplane.snap.sessions` snapshot the launcher paints from — reached from the "N waiting" chip, which is a button now — and offers the same one-tap options, saying out loud how old what you are reading is. Fetches nothing, so it renders identically online and off; a dialog `prompt.ts` could not parse into options is listed honestly with an "open the CLI" button rather than a guessed keystroke. Answering calls back into `core/queue/send.ts`'s `answerPrompt`, never the socket — there is deliberately ONE way to answer, so the fingerprint guard and the lane rules cannot drift between the two entry points. A third group lists the sessions whose TURN ENDED ON A QUESTION asked in prose (`SessionInfo.asking`, host `question.ts`): no box, so there is no keystroke that means anything and the only honest control is "open and reply" — but it is the same sentence this sheet exists for, and until it was published that row read `done` with a "Turn finished" ping behind it. `sessionFacts.sessionStatus` buckets it as `wait` — one ladder, so the launcher badge, the per-repo roll-up and the status filter move together — and the pill says **asked you** rather than "waiting", because unlike the other two waits there is nothing on screen to go and look at: the composer is empty and the ask has scrolled up, so the tooltip carries the question itself), `features/limits/BlockedSheet.tsx`, once `LimitSheet.tsx` (deleted 181980cb4, 2026-11-02; **who resumes first when the limit lifts** — the steering half of the host's resume queue. A plan limit is an account fact, so sessions block as a GROUP and the launcher honestly showed five rows all reading `limit · auto 12:02`, with nothing to do about it: the only controls were a global switch and a per-session toggle buried in one session's toolbar, so "these three, in this order, and not that one" could not be said at all. Rows are rendered in the host's own `queuePos` order and never re-sorted here — a second implementation of "who goes first" would drift from the one that decides, leaving the number on the row as decoration. Fetches nothing (same `SessionInfo` snapshot the launcher paints from), so it renders offline, but its controls are DISABLED with no link rather than queued: unlike a prompt, "resume this one first" delivered twenty minutes late is an instruction about a situation that has resolved itself — the same reason `session.kill` and the backlog mutations are not durable. The sheet also carries the queue's RELEASE MODE — resume one at a time / one per repo / all at once, cycled from one button in `.sheet-actions` and stored on the HOST, because how many agents may run at once is a fact about the desktop's work rather than about the phone that set it. The row text and the section hint are written from the mode (`MODE_TEXT`), so "#3 in line" says what it is actually waiting for; a line about the probe appears whenever the mode is not sequential, since "all at once" that visibly starts one session would otherwise read as broken. Reached from the launcher's "N blocked" chip — it was "N at limit" until the sheet grew to every wall outside a session (2026-11-02: signed out, network retry, spend, usage limit, grouped in that order with the sign-in card first); the chip and the sheet now take ONE cut, `attentionCut` in `attention.ts`, because the old chip counted visible running sessions while the sheet listed every session, exited ones too), `SnippetSheet.tsx` (saved reusable text the compose box appends), `StartSheet.tsx` (**absorbed and deleted (139109cff, 2026-09-04) by the send-surface unification below** — kept here as the offline-first way into a repo that section's `SendSeed`/`repair` replaced; **start a session with its first prompts** — the offline-first way into a repo, reached from the repo row's notebook button AND from an ordinary repo tap while the socket is down: tapping a repo normally drops you at an empty composer, which is useless with no tunnel because an unborn session has no id a queued `session.input` could name — and queuing a bare "open a CLI here" for later is worth nothing on its own, since the work meant to run in it was the point. The first prompt is written first and rides inside `session.create`; attached images are parked in the same lane ahead of it; **"another prompt" adds further steps**, each queued behind the create as a `pendingCreate` entry with `holdUntilIdle`, so a chain written on a train ("read the failing test" → "fix it" → "commit") is delivered one turn at a time instead of concatenated into the composer. The whole chain is one sheet draft (`\f`-separated, a character no phone keyboard can type) so an interrupted plan survives a reload. **Attached IMAGES open in the annotator**, exactly like a compose attach and routed by the file's own type rather than by which button was tapped (`isAnnotatable`, in `media.ts` so the two sheets cannot drift) — this is the entry point where the picture is most often the entire brief, and it used to send the raw bytes, so what to look at had to be described in words. The round trip goes through the sheet's DRAFT, not component state: the annotator REPLACES this sheet (one overlay at a time), so `appendStartDraft` writes the marked copy's path into the first prompt — the one that rides inside `session.create`, with the image parked ahead of it in the same `create:<cwd>` lane — and reopens the sheet, which re-reads the draft. For the same reason `updatePrompts` saves synchronously instead of only in an effect: the effect belongs to a component that unmounts in that very commit, so a path appended just before annotating would never reach the draft.) **Start is never disabled by an attach in flight** — it was, and a canvas re-encode that never called back (the `<img>` decode / `canvas.toBlob` of a half-supported codec resolve neither callback) left the sheet's one control permanently grey with an "adding…" label as the only explanation; the button now WAITS for the pending attach instead, so the image paths are still appended before the prompt goes, and `scaleForUpload` bounds both browser callbacks and falls back to the original bytes, `features/plugins/DecisionLogSheet.tsx` (the **decision log** — usage-limit auto-continues and plugin suggestions/answers, formerly the oracle's log), `SentLogSheet.tsx` (the **sent-command log** — one row per command the app typed into a session, with its source, whether the app or the user decided it, the exact text and the delivery verdict, and a link into the session so the row can be checked against the terminal rather than believed; reached from the launcher's `sent` button for everything and from the `sent` toolbar item for the active session), `BuildSheet.tsx` (**and its “set up” button** — the empty state used to be a sentence telling you to type `./gradlew assembleRelease` into a phone, which is the exact keyboard work this app exists to avoid, and the repo already knows the answer: package.json scripts, a gradlew task, a CI workflow. The header's `set up` opens a session in that repo with a predefined prompt (`SETUP_PROMPT`, exported from the sheet so it lives next to the UI that fires it) through the ordinary `startSessionWithPrompt` durable path — nothing bespoke, so a tap on a dead tunnel is kept and the session opens on reconnect. The agent writes `.waterplane/builds.json` ITSELF, the same file `builds.ts` reads, rather than reporting a list back over some new message the sheet would have to parse; the buttons appear the next time the sheet is opened, since `openBuildFor` re-asks `build.list` on every open. The prompt's constraints are the load-bearing part, not the detection: what it writes is later run with NO session and NO one watching, so non-interactive, no TTY, and nothing that pushes, deploys, publishes or tags — and it is told not to RUN the builds while deciding. The empty state also says to do this while Claude still has tokens, because this sheet is the thing you fall back to when it doesn't. **The EDITOR has the other half of that answer, and it costs nothing.** Adding one more command — the same release build for the other flavour — should not have to spend an agent turn, and it cannot when the reason you are here is that there are no tokens left; so opening the editor fires `build.scan` and the three blank fields arrive with the repo's own answer under them: every command this project already describes, off its manifests, its CI and its scripts (`host/buildscan.ts` walks, `shared/buildscan.ts` decides — see host.md). Tapping a row FILLS THE FIELDS and does nothing else: Save is still a tap, the command is still editable, and nothing suggested has run — which is what lets the list be generous about what it offers. The query is the fields you already typed (`filterCandidates` over name, command, dir and source, word-wise, so "release apk" and "apk release" are one question), and only while the build is NEW: an edit arrives with its own command in the boxes, which would filter the list down to itself. The suggest panel is open on a new build and shut on an edit for the same reason. The count on the control is the count of what a tap opens — the FILTERED list — so the number and the list cannot disagree. Its three empty states are three different claims and are worded apart: nobody has answered yet (`candidates === null`, "reading the repo…"), the repo describes no build at all, and this repo's N known commands match none of the words in the Name box — only the last is undone by clearing a field, and only the middle says anything about the repo. Candidates are deliberately NOT cached to disk the way `buildCfgs` is: that cache exists because an empty build list is a CLAIM a phone must not make with the link down, while this one is a convenience while typing, on a screen that needs the desktop anyway (`build.save` is live-only), so a stale copy would buy nothing and could offer a script the repo dropped last week. A suggested command that reads like it publishes carries its caution verbatim on the row, in `--warn`, because a build button runs later with nobody watching. **One scroll region, because a build log is unbounded and the controls are not.** The build list, the runs list and the log pane were three siblings of the sheet's flex column: `.list` is `flex: 1` (basis 0) while `.build-run` was `flex: 1 1 auto`, i.e. its basis was the log's own height — so the first build that printed a few hundred lines of gradle output squeezed BOTH lists to zero, and the sheet became a header, a hint and a wall of text. One build could be started and then every control for starting another was gone, the row that starts it included. Everything under the hint now lives in a scrolling `.build-body` whose lists size to their content, and the log keeps its own inner scroll at a bounded height. The head wraps for the same class of reason: `.brand` is `flex: 0 0 auto` globally, so a long repo name kept its full width and pushed `set up` and `new` off the right edge with nothing to scroll — it shrinks here, and the head wraps when even that is not enough. Artifact rows say which KIND they are: a run that wrote nothing still lists the APK that is already there (see host.md), labelled "unchanged by this run", and a done run with no artifact at all says so instead of showing an empty space. **And every row says WHEN** (`when` in `format.ts`): a run carried its duration and nothing else, so five runs of the same command read as five identical rows — "Debug APK · done · 17s · 2 artifacts", four times over — whose only distinction was a sort order the reader had to take on trust, and the artifact listed underneath carried a date of its own that nothing on screen revealed. The run stamp is the run's END while it has one (the instant those files came to exist) and its START while it is still running; the artifact stamp is the file's own `mtime`, which the host has always sent. That second one is load-bearing for the stale case in particular: "unchanged by this run" says the bytes predate the run without saying by how much, which is exactly the question a 227 MB APK sitting next to an identically-sized one raises), `UsageSheet.tsx`, `SpeedTestSheet.tsx`.
- `FanoutSheet.tsx` — fan-out UI, entered from the "Repos & worktrees" section head ("fan out"). Prompt box + presets (`/init`, `/cost`, deps/health sweeps), a repo checklist (primaries by default, worktrees behind a toggle; a selected worktree stays selected while filtered out, so hiding a row can't silently drop it from the run), and the live run list — one row per repo with its status, tapping it opens that session. Each run also carries a **follow-up composer** ("follow up in N sessions"): a second instruction into the sessions that run already spawned, with a per-target tick box (defaulting to all of them) rendered as a trailing `row-act` so tapping the row still means "open that session". Past follow-ups are listed under the run's prompt. Selection + draft are sticky in localStorage (`waterplane.fanout.sel` / `waterplane.fanout.text`): a sweep is usually the same repo set twice.
- the log reading (was `netlog.ts`) / `NetHealthSheet.tsx` — the phone's half of the same telemetry, and the sheet that reads both halves (Settings → Tools → connection health). The host cannot observe anything that decides whether the app FEELS broken, because it all happens on this side: round trip (timed off the ws heartbeat's ping/pong, which was already being sent for liveness and never measured), how much of the window had no socket at all, how often the watchdog gave up and hard-reloaded the page, and how long a message actually sat in the queue before it was confirmed. Two properties are load-bearing. It is a **window, not a log** — events aggregate on the spot into counters plus two bounded sample arrays, because localStorage is shared with the send outbox, the one store that must never be evicted, and a telemetry buffer that grew with usage would eventually cost a prompt: the exact failure it exists to measure. And it **survives a reload**, because the reload IS a data point (`noteReload` writes through synchronously, since a debounced write would not survive the navigation it describes) — a counter living only in memory would reset itself precisely when the link is at its worst and report a perfect score. Roll-ups POST to `/api/netstats` on a minute timer and via `sendBeacon` on hide, deliberately with raw `fetch` rather than the `api.ts` helpers so a background flush never blinks the `NetActivity` bar. `rttP95()` is also what sizes the op receipt window in `core/queue/send.ts` (`ackWindow`) — a fixed 20 s is wrong in both directions on a real phone. The sheet leads with a **verdict sentence**, because "prompts go missing sometimes" has four different causes and the counters below separate them: text never leaving the phone, receipts not coming back, deliveries the host could not confirm, or the app being reloaded out from under the queue.
- **Every reading on the strip is a tap target, and each opens its own section** (`NetPulseBar` segments → `app:open-nethealth` with a `focus` → `NetHealthSheet` scrolls to that section and flashes it once). The strip now carries four separate facts in 22 px — round trip, unanswered pings, how current the screen is, how much data has moved — and at that size each can only be a shape and a number. "54 lost" and "2.0 MB" both provoke *of what?*, and the old behaviour answered by opening a five-section sheet at the top and leaving the reader to hunt. Segments also carry their own `data-hint` (`net.pulse.graph` / `.loss` / `.when` / `.data`), so a long press explains that one reading rather than the strip as a whole; the strip keeps `net.pulse` for itself. The focus is deliberately NOT part of the route — it is where to look on open, not a screen, and restoring it from a URL would re-flash a section nobody tapped. The dot, graph and ms are ONE target: three neighbouring ones at 22 px are not separable by a thumb. Each segment gets vertical padding with a negative margin so the touch slop exceeds the 11 px of text without changing the strip's height. `NetHealthSheet` grew a **Link right now** section to be the destination for the first two — last and median ping, how many probes the window holds, how many went unanswered — since those numbers previously existed only as a drawing.
### `TokenStatsSheet.tsx` — several ledgers, never one number

> **Moved (2026-10):** the screen is the `token-stats` extension now, `packages/extensions/token-stats/web/` (split by region; layout in [token-stats-architecture.md](../token-stats-architecture.md)). `statsPlot.ts`, `TokenComposition.tsx` and `useBoxWidth.ts` live in `packages/web/src/kit/chart/`. The rules below are unchanged; only the paths moved.

The sheet called itself *every token this desktop has used* while another CLI's tokens — 179M of
them, on this desktop — were invisible to it. The fix is a SOURCE PICKER, not a wider total.

**Never merged, structurally**: no combined hero, no "all sources" chip, no summed row, and the
docs never meet in one reducer — each other ledger is its own component tree over its own DTO,
drawn by the extension that knows its shape (a `LedgerViewDef`: `ledgers.views()` in the SDK,
`guests.ts` in the sheet), so `tokenTotal` cannot silently drop a kind claude's four do not have.
Ledgers are different accounting for the same word: cache tiers mean different things, the
read/write multipliers behind `sessioncost.ts` are claude's, and an account usage limit exists for
one and not the other. A single merged number would be the most convincing wrong number this app
could print.

The chips are a **source picker and not a filter, so no counts ride on them** — a count on a control
is a filter, and a count here would be a lie about what the chip does. A contributed chip is drawn
only when its view's `hasData` says the host answered with something in it (the `showBackendPicker`
rule: one source is furniture implying a decision nobody has), so a desktop with no such ledger, or
no such extension, renders the sheet pixel-identical to before. Never greyed — absent means absent.
Resets to Claude on each open. The sheet LENDS the view its own widgets (`LedgerViewParts`:
`DayChart`, `ScopeCard`, `ScopeTag` — an extension cannot import another) and its one chart/values
switch; the view's "All backends" card is its `summary` (kinds apart), totalled and split by the
sheet, so a guest card cannot print a total without its split either. **No price the sheet cannot
source**: `pricing.ts` is claude's table and is never lent to another vendor's models.

### `ContextLimits.tsx` — arguing with the threshold

The `context-weight` row is the one finding on the repo-setup checklist that is a COMPARISON rather
than a fact: every other row says something is or is not true of the repo, this one says a number is
over a line. Which makes the line part of the finding, and until now it was unreachable — three env
vars on the desktop, host-wide, needing a restart. The row's own sentence gave it away: *"over the
16k you asked to be warned at"*, said on every desktop that had never exported a knob, about a
shipped default the phone could neither see nor move.

The cost of that is not the wording. Two repos need different lines for opposite reasons — a scratch
project where 16k of instructions is already absurd, and one whose invariants are genuinely
load-bearing, which will sit amber for ever. The second is the dangerous one: an amber that cannot be
answered is an amber the user learns to skip, and then the check that catches a `CLAUDE.md` growing
by a clause a week is a check nobody reads. The row already refuses to auto-patch because the trim is
a judgement; the threshold is a judgement too, and it is one the app CAN take.

So the row grew a third affordance, next to `fix` (host patch) and the remedy prompt (agent work):
the thresholds themselves. Four things it does deliberately:

- **It opens on the STORED override, not on the effective number.** Those differ whenever the host's
  env is doing the work, and a form pre-filled from `effective` would convert *inheriting 20k from the
  host* into *pinned at 20k for ever* the first time anybody pressed Save — silently, and in the one
  direction nobody would notice. `ContextLimitsView` therefore carries `repo` and `env` apart from
  `effective`, and the placeholder — not the value — shows what is being inherited.
- **A blank field is “inherit”, not zero.** One knob moves without freezing the other two at
  whatever today's defaults happen to be.
- **Every number states its source**: *default* / *set on this host* / *set for this repo*. That is
  what makes the sentence above it trustworthy again, and it is why "back to the host's line" and
  "back to the default" are worded from `env` rather than being one label.
- **Nothing is greyed out and nothing is repaired.** An out-of-range value gets a sentence; the host
  runs the same rule from `@waterplane/shared` and is the one that decides, so this form is speed, never the
  gate. The host answers with the RE-RUN report, so the paragraph upstairs restates itself against
  the line just set instead of asking the reader to re-check and believe it.

The store, the resolution order and why the override is a host file rather than one written into the
repo are in [host.md](../host/machine.md#context-weight--what-a-repo-costs-to-have-open).

### Always-on context: three doors, and why all-sessions shows one number

`CarriedSection.tsx` (context sheet, after the skills section) says what every turn of THIS log carried;
`AlwaysOnRows.tsx` (Repo readings, under the `context-weight` row) lists what the repo and this desktop
add. Each links to the other through `nav.openContext` / `nav.openSetup`, and the tokens sheet carries
the same two doors (`AlwaysOnDoors.tsx`, closing the sheet first). These are links only; nothing is
computed in the door. The all-sessions view deliberately shows just one measured figure, the first
request's tokens on each costliest conversation (`TokenConvo.firstTok`): no estimates and no
per-desktop average, because repos differ and an average would be a number with no object.

### `ContextSheet.tsx` — the context window as a shape

- `ContextSheet.tsx` + `ContextGraph.tsx` + `contextPlot.ts` — **how full the window has been, over
  time, with the compactions and the walls on it.** "Context 43% free" is a badge, and a badge can
  only say where you are. The three questions a person actually has are about the shape: is this
  climbing fast enough that it will compact before the task is done, did the last compaction happen
  where the previous ones did, and was that four-hour gap a usage wall or just me not typing. The
  data is the host's `ctxlog.ts` (the CLI's own conversation log, which is dated); the split here is
  the usual one — `contextPlot.ts` is pure geometry and every sentence, node-tested by
  `contextPlot.test.mjs`; `ContextGraph.tsx` emits SVG and owns nothing but the visual contract;
  `ContextSheet.tsx` is the read, the states and the table twin.

  **One control grammar, shared with the all-sessions screen.** The chart/values switch used to be an
  icon-only button in `.sheet-head`, beside refresh — the one control on either sheet that answered
  *what am I looking at* from outside the thing being looked at, at the far end of a phone-wide bar
  from the first row it changed. It is a labelled `show as · chart | values` chip row at the top of
  the body now, identical markup on both screens. The four rules it settles, written as a comment
  above each sheet's return so a fifth spelling cannot quietly appear:

  1. `.sheet-head` holds chrome only — the way back, and verbs about the DOCUMENT. Nothing in the
     head changes what the body shows.
  2. A choice that changes the body is a `.ts-filter` row of labelled `.key` chips, lit
     `.key.active`, directly above the first thing it changes. Where a screen can also keep the
     other half of that rule — below everything it does NOT change — it does; `ContextSheet` cannot,
     because the cost panel, the compaction ledger and the expired-cache panel are invariant and
     INTERLEAVED with what the switch changes, each sitting under the chart it reads. Where the two
     rules collide, *under its subject* wins: moving a panel to satisfy a control's placement is
     arranging the facts around the furniture.
  3. A choice that changes one section's reading is `.ts-seg-chips` inside that `.section-head`.
  4. A verb that cannot run is not drawn and its reason is a sentence; a verb that is RUNNING says so
     in its own glyph. Never `disabled`.

  **`.key.on` was a dead class, and that is how three lit states went missing.** The only `.key.on`
  rule in `styles.css` is scoped to `.bl-modal-seg`, so the head toggle and this sheet's *stack by*
  chips had never once shown which side they were on — a filter that cannot say what it is filtering,
  invisible in review because the markup reads correctly. `.key.active` is the one lit spelling on
  both sheets. `.ctx-panel` was the same failure in the same week (a panel with no rule at all,
  rendering as a bare `div`); the general shape is that a class name is a CLAIM about `styles.css`
  and nothing checks it.

  **The values view is a half of the sheet, not a mode of the chart.** It is split in two around the
  invariant panels so every panel still sits under its subject in BOTH views — a section added to one
  half has to be added to the other at the same position, or the rule silently breaks in the view
  nobody opens. It also means a caption may no longer describe a MARK: the dashed line and the ⁄⁄
  gap marks are chart-only and are withheld there, while the gap FACT is re-worded for the readings
  it separates. `axisNote` stays in both — the scale is what every reading is a percentage of.

  **Long method prose folds; an absence never does.** `compactionMethodText()`'s disclosure is the
  pattern — four blocks on this sheet and eight on the all-sessions one are `details.hint-more` now.
  What may NOT fold is a sentence explaining something that is not on the screen: a mean that is not
  drawn, a form chip that is not offered, a section that cannot be answered, an outlined box standing
  for *nobody measured this*. That is `Unavailable.tsx`'s rule applied to prose, and it is what
  decided every keep/fold call. Restatements, pointers and reassurances were cut outright — including
  *"Nothing on this panel stops you"*, which is the app's standing rule and not this panel's claim.

  **The shape comes first, and each prose panel sits under the chart it is about.** The sheet is
  called *Context window* and the question it exists for is about the shape; it opened instead on
  three lines of methodology, then the cost panel, then the compaction ledger — about thirty lines
  of argument on a phone before a single pixel of chart, reported from one. The order is now
  **summary → the context chart and its legends → the cost panel → the compaction ledger → the spend
  chart → the agent bars → the token split**, which puts the cost reading directly under the curve it
  is reading and the ledger directly under the ticks it explains. Two consequences worth naming: the
  `{!table && …}` fragment is SPLIT in two (the panels sit between its halves, and both are still
  outside the switch, which is the rule they already had), and the intro paragraph is now a caption
  at the foot beside `axisNote` — the top line keeps only the session's own name, because that is the
  one thing on it that changes.

  **Why the geometry is a separate, tested module.** A chart is the one kind of view where being
  slightly wrong is invisible: a row rendering the wrong verdict is caught by anyone reading it, a
  curve whose axis silently excludes the ceiling it is drawn against looks exactly like a correct
  chart. Three bugs found by rendering it and looking, each now pinned:

  - the domain was rounded to a nice ceiling and the ticks were computed over that ceiling
    separately, so a 250k domain carried a tick labelled 300k — and since a value is clamped into
    the domain before it is drawn, that label sat at the top of a plot nothing could reach. Every
    reading was a third lower than the axis said. `yScale`/`pctScale` now return the top AND the
    ticks, and the top IS the last tick.
  - the area path dropped the line's leading `M` instead of replacing it with an `L`, so `M40,200`
    butted against `40,113` parsed as `M40,20040` — the fill entered from off the top of the world
    and stuck a wedge out of the left of the plot.
  - `nearestSample` compared `|s.t - best.t|` against `|s.t - t|` — a candidate against itself —
    which happens to give the right answer on an evenly spaced series and the wrong one everywhere
    else.

  **One y axis for every graph: 0 to 100% of the model's window.** Two sessions' charts are only
  worth putting side by side if "half full" means the same on both, and an axis fitted to each
  series' own peak makes a 40k conversation and a 900k one draw the identical shape. The window
  comes from `@waterplane/shared`'s `resolveContextWindow`, whose answer is a MEASUREMENT rather than a
  table — the CLI's log records the base model id even for a 1M conversation, so an id-keyed table
  was five-fold wrong for the models actually in use ([host.md](../host/ledgers.md#ctxwindowts) has the
  numbers). The sheet names the source, because "assumed from the id" and "this model has been seen
  to hold it" are different claims and only one is defensible. The axis is NOT re-fitted to the data (a
  curve hugging the floor IS the answer to "how full is it"), and it grows past 100% only in whole
  25% steps, so two charts' gridlines stay the same heights. When the model is unrecognised the axis
  falls back to tokens **and the sheet says so** — a chart silently 5× off is worse than one that
  admits it does not know. The same axis is used by the launcher row's `ContextSparkline`, which is
  the entire reason a curve on a list row is worth anything.

  **The time axis is piecewise.** This app exists for sessions that hit a wall in the evening and
  resume the next morning, so a strictly proportional axis is not a neutral choice here: measured on
  a real session — one wall on Wednesday, forty minutes of work on Friday — every reading landed in
  the right-hand 2% of the plot. `timeScale` compresses any stretch with no readings longer than
  `GAP_BREAK_MS`, draws the discontinuity (the ⁄⁄ mark, the strip painted out in the surface
  colour) rather than hiding it, and the sheet names how much time each break holds. Only the
  READINGS anchor the axis — a wall that kept its full proportional width would take the plot over,
  being the longest thing that happens here — and `tx` is a real inverse, so hit-testing works
  across a break. x-axis ticks are placed by PIXEL and read back through `tx`; dividing the time span
  instead put the middle label inside the break, on top of the first one.

  **The colours were validated, not chosen.** Series `#3987e5`, compaction `#c98500`, usage limit
  `#d03b3b` on `--panel`: worst all-pairs CVD ΔE 10.2 (≥8), worst normal-vision ΔE 16.9 (≥15), all
  three ≥3:1 against the surface. Orange-for-compaction was the first draft and failed — `#d95926`
  against the limit red measures 6.8 to normal vision, i.e. two event kinds nobody could tell apart.
  Events carry a SHAPE and a word as well (▼ compaction, ■ wall), the legend is always present, axis
  text wears ink tokens rather than the data colour, and there is a table twin so no value is
  reachable only through the crosshair.

  **What those tokens WERE — and why it took a second screen to notice it was missing.** The spend
  chart under the curve answered "how much": *16M spent so far*. On its own that is the number
  `shared/tokens.ts` opens by calling this app's most misleading — measured across this desktop's
  9,444 logs, **96% of every token was a cache read**, fresh input was 1.0M against 13.15B. A
  reader who takes a session's spend figure for what they typed is out by two orders of magnitude,
  and the all-sessions screen had refused to print a total without its split since the day it was
  written. The per-session screen printed exactly that bare figure, because the strip that would
  have fixed it was a private function inside `TokenStatsSheet.tsx` — twice, once per ledger.

  So the same four kinds, per session: `ContextSeriesDoc.split` (this conversation's requests) and
  `agentSplit` (its subagents'), both plain `TokenTotals`, both accumulated by host `ctxlog.ts` in
  the SAME pass and behind the SAME guards as `usageTok` — `tokenTotal(split)` IS `usageTok`, which
  is a host test and not a hope. A second tally with its own dedupe would drift by a few percent
  and be unarguable. `contextPlot.ts`'s `spendSplit`/`splitSummary`/`splitNote` are the pure half;
  the strip itself is `TokenComposition.tsx`, shared with the all-sessions screen so a kind cannot
  pick up a different hue or a different word on the way between the two.

  Three things the wording has to get right, all pinned:

  - **`split.turns` counts REQUESTS, not prompts.** A turn that ran thirteen tools sent fourteen of
    them. `ContextSeriesDoc.turns` is the outline's count and stays what it was; `cacheReading`
    divides context by turns on BOTH screens, and `tokenstats.ts` counts a request there — a
    per-turn figure meaning tool calls on one screen and prompts on the other makes one
    conversation read two ways depending which you opened.
  - **The bar folds the agents IN, and says how much of it they are.** (It used to add "the chart
    above can only draw them as a gap because their logs carry no clock" — false: agent logs are
    dated, and the spend chart now stacks them as a grey band from `agentCum`.)
  - **`cacheReading(totals, "session")`** — the scope changes two sentences and no arithmetic. The
    corpus wording's escape hatch is *go and read the per-session reading on the context screen*,
    which on this screen points at itself, and its advice would repeat the cost panel six lines
    above that has the actual buttons. So the session scope re-words the mean's caveat and offers no
    advice at all.

  Absent, never zeros: a host one version behind sends no split and the section does not exist; a
  tally of zeros beside an absent total would read as "the agents spent nothing".

  **What compacting saved, and what it cost** (`CompactionPanel`). The chart has always drawn a tick
  at every compaction, and a tick is the one thing about a compaction nobody has to be told — *what
  it did* is the question, and the log can answer it. Two rows, split by trigger (*you typed
  `/compact` 3×* / *the CLI compacted 2×*), each carrying tokens AND money on both sides, because the
  two sides are a cache read and a cache write and their token counts differ by up to twenty times in
  price — a ratio of the counts is a number that means nothing. The arithmetic is the host's
  (`ctxlog.ts`, in the pass that already prices the conversation) and every sentence is
  `shared/sessioncost.ts`'s, so a second surface growing this later cannot word it differently.

  Four rules, all of them the repo's existing ones landing on a new figure:

  - **The saving is money that was never spent**, and the sentence says so. Every other number on
    this screen is spend; read as one more of them, this is the most convincing wrong figure the
    sheet could print. The cost is the opposite — real cache writes, already inside the session's
    own total — so a reader must not add them either.
  - **`saved 0` is the token spelling of `$0`.** A compaction with no turn after it has saved
    nothing YET, which is a different claim from "compacting saved nothing"; the row reads *nothing
    back yet* and the zero side is dropped, never drawn (`compactionRowFacts`).
  - **Past the model's window the saving stops being a saving.** An uncompacted window of 2.6M is
    not an expensive conversation, it is a refused request, and `compactionWindowText` says that
    directly under the multiple — a bare *382× what it cost* with the qualifier two paragraphs down
    is a benchmark nobody can hit. That sentence is also about the turns SINCE, so it is withheld
    where there are none.
  - **A boundary the log could not describe is never called "the CLI's own."** It has its own
    sentence outside the figures, `unpricedTok`'s posture applied to a count.

  Outside the chart/table switch, deliberately: it is words and numbers in both views, and a fact
  reachable only by tapping a chart toggle is what the values view exists to prevent.

  **`compactionMethodText()` folds.** It is four sentences on how both figures were arrived at, and
  it is the third paragraph in a row of prose on a panel whose two numbers are already on the rows
  above. It is not deleted — it is the reason the ratio can be trusted in the direction it will be
  used in (both estimates are biased AGAINST compacting looking worthwhile), and a reader arguing
  with the multiple needs it — so it is a `hint-more` disclosure, the same one `PullSheet` uses.

  Read through `useRemoteResource` with the IndexedDB copy (`ctxseries`, v10) seeded first, because
  this is opened at exactly the moment the link is the thing misbehaving. `e2e-ctxgraph.mjs`;
  the host half is [host.md](../host/ledgers.md#ctxlogts).

### `TokenComposition.tsx` — the one strip, everywhere a total is printed

> **Moved (2026-10):** `TokenComposition.tsx`, `statsPlot.ts` and `useBoxWidth.ts` live in `packages/web/src/kit/chart/` (shared by the context, repo-health and token screens); the token statistics screen itself is the `token-stats` extension, `packages/extensions/token-stats/web/` (layout in [token-stats-architecture.md](../token-stats-architecture.md)). The rules below are unchanged; only the paths moved.

- `TokenComposition.tsx` — `KindBar` (the 100%-wide band plus its labelled legend) and
  `CacheVerdict` (the sentences `shared/tokens.ts` writes about the share), extracted from
  `TokenStatsSheet.tsx` the moment a third screen needed them. It holds the validated four-slot
  palette (`SLOT`, and `SERIES` for a single series) and **decides no numbers**: the bag, the
  denominator and the formatter all come from the caller, because the two ledgers count differently
  and one of them has no prices at all. The caller-supplied `whole` is not always the sum of the
  bag — opencode's ledger has a fifth kind the palette has no hue for, and its shares must be
  against everything counted rather than everything painted, which is what `children` (a legend
  entry with no swatch) is for. The point of sharing it is not the saved lines: a reader who has
  learnt to read the band on one screen has learnt to read it on all three.

### The session-cost reminder — what a turn here costs, against a fresh one

- `@waterplane/shared`'s `sessioncost.ts` + `sessionFacts.tsx`'s `sessionCostPill` + `core/sessions/tags.tsx`'s `costTag`
  and its one toast + `ContextSheet`'s top panel.

  **The measurement that produced it.** Across a fortnight of this desktop's own conversation logs:
  9.96B tokens, 94.7% of them cache reads. **124 conversations out of 8,968 grew past 200k of
  context, and those 124 accounted for 76% of every token spent.** Turns at index 80 and beyond were
  54% of the total, at an average of 312k carried per turn. The top ten conversations alone were 28%.
  And in that whole fortnight there were **five compactions** — a 1M window never resets itself, so
  the longest conversation measured ran 454 turns over 88 hours to a 755k peak and was never once
  cut back. None of those sessions was doing anything unusual. They were long, and nothing anywhere
  said what that cost.

  **Why the existing badge could not say it.** `contextPill` is "43% free", which is a statement
  about *when the CLI will compact*. The price of the next turn is a different fact on the same
  axis: every turn re-sends the whole conversation, so what it costs is the size of what is already
  there, not the size of what you are about to ask. A session at 40% of a 1M window is comfortable by
  the first measure and the most expensive thing on the desktop by the second. Folding the two into
  one badge would hide precisely that case, so they sit side by side.

  **The denominator is measured, never assumed.** A fresh session's per-turn cost is dominated by the
  project's own `CLAUDE.md` and tool surface, which varies by an order of magnitude across one
  desktop — measured, median first-turn context ran from 43k in one repo to 100k in another, and in
  this one ~35k of it is `CLAUDE.md` alone. So the baseline is *this session's own first reading*,
  and when the log was truncated there is **no baseline and no claim** rather than a constant that
  would be wrong for most repos. The direction matters: understating is allowed, calling an expensive
  session cheap is not.

  **`breakEvenTurns` is the number worth showing.** Derived from `pricing.ts`'s cache multipliers
  rather than guessed — continuing costs `n · tok · R`, a fresh session pays `base · W` once and
  `base · R` after, so `n = base(W − R) / (R(tok − base))`. At a 71k baseline that is ~13 turns at
  2.5×, ~5 at 5×, ~3 at 9×, which is the band the three thresholds came from. It is also why the
  advice ends *a quick question is still cheaper here*: the write premium is real, and a rule of
  thumb that said "always start fresh" would be wrong about the most common case. The whole point of
  computing this per session is to stop having a rule of thumb.

  **`W` was the 5-minute tier until it was measured, and those numbers were 8 / 3 / 1.** Across all
  13,397 conversation logs on this desktop, 8,160 of 8,160 main-conversation cache writes are at the
  **1-hour** tier (2× input, not 1.25×) — every CLI version sampled, every entry point, every model
  — and the 5-minute tier appears only in the 571 subagent logs, which makes the tier a harness
  policy per request kind rather than a fact about a machine. Reading it at 1.25 understated every
  break-even by about 65%, i.e. it was nudging people out of warm sessions a third of the way early:
  the one number in the module that was wrong rather than absent. `breakEvenTurns` now defaults to
  the 1-hour multiplier and takes an override for a caller that has measured its own.

  **And the advice is wrong in the other direction once the cache has expired.** *A quick question
  is still cheaper here* is a claim about a window that can be re-READ at 0.1× — on one nobody has
  touched for hours it has to be re-WRITTEN first, and the question is then an order of magnitude
  dearer than the same question in a new session. `cacheLikelyCold` is the guard, and everything
  about how it is worded is a consequence of what is actually knowable: the cache is server-side and
  unobservable, its entry refreshes on every hit and expires an hour after the last request's
  START, while the log stamps a turn when generation ENDED.

  **Measuring that from the logs has two traps, and both manufacture fake WARM readings.** A
  compaction inside the gap drops the window to a tenth, so the request after it writes a small
  number that looks nothing like a re-write — those gaps must be excluded, not counted warm. And
  `cache_creation > cache_read` is the wrong discriminator: every cold resume still reads the
  tools-and-system preamble, a separate entry kept warm by sibling sessions in the same repo and
  measured at 32.5k-36.8k here, so a 60k conversation coming back cold reads 36.8k and writes 30.6k
  — write < read, stone cold. The test is whether the read covers the conversation's OWN previous
  context. With both corrected, the cold fraction by gap is 0.2% under 30 minutes, 0% at 30-50, 36%
  in the 58-62 band, 89% at 62-70, 96% at 90-120, **100% (48 of 48) between two and four hours** and
  99% past four. So the threshold is the TTL plus half an hour, and there is no countdown anywhere:
  printing minutes would put a number on the one band where the answer is a coin toss.
  Nor is there a dollar figure, because 55% of cold resumes still read 5-23k of tools-and-system
  preamble kept warm by sibling sessions in the same repo, which makes the real multiple anywhere
  from 5× to 20× (and 80× on a model with its own published cache-read rate). One sentence, worded
  as a likelihood, and the clock is read on the PHONE at render: a warm/cold flag computed on the
  host is stale on arrival, and a device that slept for three hours has to recompute it.

  Three mechanisms make "past the TTL" less than certain, all of them in this repo's own workflow: a
  `--fork-session` continues the same prefix in a DIFFERENT log, an auto-resurrect `--continue`
  after a limit exit does too, and a request that hit the usage wall leaves a record with no usage
  at all and still warmed the cache. What they amount to is ONE warm reading in 118 past four hours,
  and one in 71 between 90 minutes and four. An earlier draft of this rule put that residue at 5%
  and waited two hours because of it; that 5% was the two measurement traps above, not forks. The
  margin is what the generation-END stamp costs, and the residue is why the sentence still says
  *very likely* rather than naming an instant.

  **It is a reminder, and a reminder that can stop you is not one.** Nothing here returns a boolean
  (a unit test asserts that literally, so nobody can add a `blocked` flag later and have it look
  natural); nothing intercepts a send; no button is disabled — the repo's own rule, `Unavailable.tsx`
  and [no dim disabled buttons]. The chip is **absent** until there is something to say, and stays
  absent for the first `MIN_TURNS` readings, because a session reading the files it was pointed at
  climbs steeply off its own baseline and *that is the fresh session*, mid-warm-up. Colour is two
  weights of `--warn` and never `--dead` or `--limit`: both of those already mean broken or stopped
  in this app, and an expensive session is neither.

  **The toast exists because the chip is not enough.** A chip is what you look at when you are
  already suspicious, and the measurement says the expensive sessions are exactly the ones nobody was
  suspicious of — they got there one ordinary turn at a time. So the step up is announced, once per
  session per level, only for the session on screen (a notice about a conversation you are not in is
  one you cannot act on), keyed in `waterplane.costNoticed` and deliberately not synced: it records that a
  toast appeared on *this* screen. A long afternoon in one session yields at most three of them.

  **The sheet's panel renders at every level, including "still cheap"** — unlike the row badge. On a
  row that sentence is furniture; on the screen somebody opened to find out, it is the answer. Its
  buttons are there because an argument with no door beside it is a lecture.

  **Two doors, and `/compact` leads.** The panel shipped with one — *new session in this repo* — and
  directly underneath it the compaction ledger was printing *you typed `/compact` · saved 77M ·
  $38.71 · cost 23k · $0.23*, i.e. **168× what it cost**, measured, on that very session. Two panels
  on one screen arguing opposite things, neither mentioning the other, and the one with the button
  was the one with no figure. They are not the same offer: `/compact` keeps the conversation and
  re-reads a summary of it, a fresh session keeps nothing — so the common case this screen is opened
  for (this work still needs what is already here) is answered by the first and not at all by the
  second. `/compact` is `.key.primary` and first; *new session in this repo* stays beside it; and the
  clause naming what each one keeps is `costDoorsText`'s, not the component's, for the reason every
  other sentence in this module is shared's.

  **The `/compact` button is withheld where `/compact` is not a word** — `sessionCan(subject,
  "slash")`, exactly [`headerCmds.ts`](#headercmdsts)'s bug, which was a `/compact` chip two rows
  above a strip saying this backend has no slash commands: tapped, it asked the binary in English to
  compact itself. Absent with its reason in text (`Unavailable`), never the dimmed twin of the live
  button beside it — and `costDoorsText(false)` is **null**, because a sentence naming a door that
  is not on the screen is the same lie in prose. It sends through `submitInput` on the outbox with an
  ackId, like `runHeaderCmd`, and it is aimed at the sheet's SUBJECT rather than the attached
  session: a launcher row's cost tile opens this graph without attaching, and `/compact` typed into
  the conversation behind the list is the one failure this button could have.

  **The total beside the reading — what the session has USED.** The chip answers *what does the next
  turn price at*; it could not answer *what has this cost so far*, and on a fan-out session those are
  not the same order of magnitude. Measured against one real session in this repo: the launcher row
  said **267k**, and the session had used **368M tokens — 355M of it in 19 subagents**. So the row's
  sparkline pair now carries a second figure behind a `Sigma` glyph, the terminal header says
  `· used 1.4M` on the same line as the context reading, and both are one wording
  (`usageText`): *This session has used 1.4M tokens so far — 900k of it in subagents.* Always "so
  far", because both halves are floors (a tail-capped log, an agent log that was cleaned up).

  Three rules it keeps. **Never a bare second number** — two figures in the same units meaning
  different things on one line is a readout nobody can use, hence the glyph and the word *used*.
  **The agent share is named only when there is one** — "0 of it in subagents" is a sentence about
  nothing. And **absent, never zero, never derived**: the host sends the total or it does not
  (`ContextSpark.usageTok`/`agentTok`, `ContextSeriesDoc` likewise), an older daemon simply shows the
  app as it was, and nothing on this side reconstructs a total out of `spentTok` — that figure leaves
  out the output side and every agent, which is exactly the plausible wrong number. The header's
  readout is gated with the rest of its button on `contextSeries` and **not** on `contextMeter`: this
  one is read off the conversation LOG, not the TUI gauge, so a backend with a readable record and no
  on-screen meter can still say what it spent. The host half is [host.md](../host/ledgers.md#ctxlogts).

  One derivation, two resolutions: `seriesCostFields` lives in `@waterplane/shared` and is called by the
  host filling a `ContextSpark` and by the sheet holding the full document. They must not each decide
  what a baseline is — `pts` is downsampled keeping each bucket's max and min in time order, so on a
  conversation that compacted early `pts[0]` is that bucket's *peak*, not the first turn. Reading the
  baseline there would inflate it and quietly understate every multiple in the app.
  `sessioncost.test.mjs`, `ctxlog.test.mjs`, `e2e-ctxgraph.mjs`.

  **The four readings are ONE tile on the row.** They arrived one at a time and ended up arranged by
  the order they were written rather than by what they say: the curve, the reading it ends at and the
  `Σ` total were right-aligned on the meta line, while the multiple — the one figure derived from the
  other three — wrapped onto the badge line at the far LEFT of the row, two lines and two edges away
  from them. Nothing was wrong with any of them; reading them together took two glances. They are now
  a single `.row-spark` group, `nowrap`, in the order the argument runs: **curve → reading → total →
  multiple**. The multiple goes last because it is the only chip on the line wearing a colour and the
  only one that is a judgement rather than a measurement, and the end of a right-aligned group is
  where nothing can read it as part of a number. It keeps its amber weights, tightened to the meta
  line's type so the group reads as one readout and not as a badge parked beside a chart. The
  terminal header groups the same four the same way, for the same reason.

  **`contextTag`'s percentage deliberately stays on the badge line.** It is the question
  `sessionCostPill`'s header separates out — how much window is LEFT, i.e. when the CLI will compact —
  and it is colour-coded like a status because it behaves like one. Folding it into the cost tile
  would put two readings of different questions in one group and leave the badge line saying nothing
  about the state of the session.

  **The spend chart — what it COST to get where the curve says it is.** `ContextSample` now carries
  `used`: the running total at the moment of each request, written by the same counter that produces
  `usageTok` (host `ctxlog.ts`) rather than folded out of the readings afterwards — a cumsum over
  `samples` would end a few percent below the total the same parse prints, and two totals that nearly
  agree is the most convincing wrong number this pair could produce. `contextPlot.ts` gets `USED`,
  `spendFacts`, `spendSummary` and `spendNote`; `ContextGraph.tsx` gets `SpendChart`; the sheet draws
  it under the context chart, on the same piecewise x axis, at half the height.

  Why a second chart and not a second line: the two series share a unit and nothing else. `tok` is a
  LEVEL and falls by two thirds at a compaction; `used` is a TOTAL and cannot fall at all. On one pair
  of axes the cumulative curve is a wall the sawtooth hides behind (they differ by orders of magnitude
  within an afternoon); on two y axes it is the dual-axis chart that makes any two quantities look
  correlated. Stacked, sharing only the time axis, a compaction becomes the instant one curve drops
  and the other does not — which is the whole claim. It wears the SAME series blue: "this
  conversation's tokens" on both charts, told apart by the shape, rather than a fifth hue the palette
  validator would have to clear again in two themes.

  **The subagent share is a grey band ON TOP of the curve.** The agents' logs are dated: host
  `agentCumOf` merges them into one running total (`agentCum`, last point = `agentTok`), and
  `agentSpendBand` stacks it on the parent's line, STEP-held at the agents' own timestamps, its top
  edge ending on the dashed grand total. An older host sends no `agentCum`, and then the GAP between
  the curve and the dashed line is the share, as before. The
  axis is fitted to include that line (`refs`), because on a fan-out session the share is most of the
  bill and an axis fitted to the curve would draw the total off the top of the chart. A total that
  comes back BELOW the curve is dropped rather than drawn under it. Three ticks, not five — at 110 px
  five labels sit on top of each other and of the dashed line. The values view carries the same figure
  per row (`… spent`), so nothing is gated behind the chart. `contextPlot.test.mjs`.

  **The same pair on a launcher row — two miniatures, and the row's text wrapped around them.**
  `ContextSpark` carries `usedPts` now: the cumulative spend at each of the same sixteen sampled
  readings, ~100 bytes more on a payload that rides every `SessionInfo`. It buys the one thing the
  `Σ` chip could never say — a session that spent 38M in a single fan-out turn and one that crept
  there over two days printed the identical figure, and the curve is the difference. `spendSparkGeom`
  is its geometry and `spendSparkTitle` its one sentence (`contextPlot.ts`, node-tested);
  `SpendSparkline` draws it; a host that sends no `usedPts` draws no second miniature and keeps the
  `Σ` chip beside the first, so an older daemon's rows are pixel-identical.

  **…and the chip beside that curve is MONEY, not a token count.** `Σ 38M` and `Σ 18M` sit next to
  each other on the launcher saying nothing about which conversation was the expensive one: the
  answer is the model each ran and how much of the traffic was cache reads at a tenth of the rate,
  neither of which is in the figure. `Σ $4.21` is the same fact with the arithmetic already done, and
  it is the ONE unit both screens speak — the all-sessions statistics screen has printed list-price
  dollars since it was written, and a launcher row that reported the same sessions in tokens made the
  two incomparable by construction. The tokens are not lost: they move into the title, and the curve
  is still drawn in them (a second y axis in dollars would be the same shape twice).

  The ladder is a fall-through and every rung is ABSENT rather than zero: `costChip(spark.costUsd) ??
  usageChip(spark.usageTok) ?? fmtTokensFine(g.end)`. A host one version behind, a backend that
  records no usage, or a model missing from the rate table each land on exactly the row that shipped
  before this existed — and a `$0` chip, which reads as "this was free", is unreachable. The same
  ladder runs in `ContextSparkline`'s fallback chip, so a row with a spend curve and a row without
  one never print the same session in two different units.

  **The figure is a counterfactual, and every surface says so.** `costText` (shared, one wording) is
  in both miniatures' titles and under the sheet's spend chart: what the API would have charged at
  published rates, priced per request on the model that ran it — not what anybody paid, and nothing
  to do with what a subscription costs. Tokens that ran on a model with no published rate are NAMED
  there rather than charged at zero, because that is the one way the number goes silently low. The
  sheet's headline leads with the same money and keeps the tokens immediately after
  (`$4.21 at list prices · 400k spent so far`): a sheet opened from a row that said `$4.21` and
  headed `400k spent` is two readings of one conversation with nothing to say which to believe.

  Its axis is the row's OWN, which is the opposite of the context miniature's whole argument and is
  said in the title. There is no ceiling to share: no model, plan or window states what a session may
  spend, and any constant picked here would draw nine rows in ten as a flat line on the floor. The
  magnitude is carried by the figure beside the curve, which has to be read anyway; the shape carries
  the pace. The subagent share stays a dashed reference above the curve's end, drawn only where there
  ARE agents — with none, the total IS the end of the curve and a dash lying on the end dot reads as a
  threshold nobody set — and a host total that comes back below the curve is dropped, the same guard
  `spendFacts` applies.

  **The two areas STACK, and the third chart is the fan-out.**

  The single curve answers *how much* and the composition strip at the foot of the sheet answers *of
  what* — but the strip answers it about the whole conversation at once, and the two questions people
  bring to this screen are *when did that change* and *what changed it*. A session that re-read a
  300k window eighty times and one that wrote a fresh 300k cache eighty times print an identical
  strip and were completely different afternoons; a session that moved from opus to sonnet half-way
  has a curve with no seam in it. Stacked, both are one look. `stackBands` is the geometry (over the
  sheet's own piecewise axis), `kindSeries`/`modelSeries` the two splits, and one chip row over the
  charts switches between them and `nothing` — three states, because the flat fill really is the best
  reading of a one-model session whose mix never moves, and a reader who wants the plain shape back
  should not have to work out which split is least busy. Synced (`waterplane.ctx.stack`): which reading you
  find useful is a property of the person, not of the device.

  Four rules, each a way a stack looks finished and is wrong:

  - **The line stays, and the stack's top edge IS it.** A reader who learnt the shape is not asked to
    learn a second one, and the bands reaching something other than the line is a chart disagreeing
    with itself in the one way nobody checks.
  - **The context chart stacks the three kinds that ARE context.** Output is not in the window until
    the turn after, so a stack containing it would not add up to the line it sits inside.
  - **The spend chart stacks the CUMULATIVE tuple** (`ContextSample.cum`), never a running sum of the
    per-request one: the series is thinned, and a client-side cumsum would end below the total
    printed above it.
  - **Bands come out in the palette's own order, bottom first, always** — and accumulated in VALUE
    space, converted once, so rounding cannot open a hairline between two bands that are meant to be
    touching. The same two rules `statsPlot.ts`'s `stacks` states.

  **Four validated slots and no fifth** (`TokenComposition.tsx`), and a model's slot is FIXED by
  its family for the whole app (`modelHue.ts`: opus 1, sonnet 2, haiku 3, fable 4; a second model of
  one family, a non-Claude model and an unattributed record fold into one GREY band, `REST_SLOT`).
  It used to go to the biggest models of the conversation, decided once per screen — which kept two
  charts on one screen agreeing but painted opus blue in a session it led and red in one where a
  sonnet fan-out out-spent it; a person reads colour across screens, so it is one table now. The
  reader's per-turn split is a DONUT beside the figures rather than a full-width bar row. A band
  with nothing in it is dropped and so is its legend entry: the table spans the conversation AND its
  agents, so a fan-out that ran opus workers under a sonnet parent would otherwise put an `opus-5 0
  0%` entry under a chart with no opus band on it (measured here). The *stack by model* chip is
  offered off the BANDS the charts will draw, never off the table, for the same reason.

  **The third chart is the subagents**, on that same axis: one bar per time bucket, height the number
  of agents STARTED in it, stacked by the model each ran. Bars rather than an area because this is a
  count of EVENTS — between two fan-outs there is no number of agents, there is nothing — and on the
  shared axis because "the bill stepped at 09:27" and "six agents started at 09:27" are one fact, and
  two charts on one axis is the only way to show it without the prose asserting the causation. A
  count, not a slice of tokens: a session that ran one agent for an hour and one that ran twenty for
  three minutes have the same `agentTok` and nothing else in common. An agent whose log carried no
  timestamp is in the totals and off this chart — it was spend, it is not a moment — and the section
  is not rendered at all for a session that never fanned out.

  **The tile FLOATS and the prompt runs around it.** It used to sit on the meta line above, pushed
  right by `margin-left: auto`, which spent a whole line of a phone screen on three short readouts and
  put the gist — the part you read to pick a row — one line further down. Now `.row-gist` is one block
  holding both, `.row-spark` floats right in it, and the readings occupy slack at the right of text
  that was never going to fill the width: a row with a two-word prompt came out SHORTER than before,
  not longer. The wrapper is a real block, not a flex child (`float` is ignored on flex items), and its
  `overflow: hidden` does two jobs — the BFC that contains the float, so a row with no gist is the
  height of the tile rather than letting it hang into the row below, and the clip for the clamp.
  `-webkit-line-clamp` was kept only after checking that a `-webkit-box`'s lines DO wrap around a
  float in this engine: they do, and the third line still ends in the ellipsis a height clamp cannot
  draw. The wash under both curves is a downward gradient rather than a flat fill, so the LINE stays
  what the eye lands on — one validated colour at two alphas, nothing new for the palette validator.

  **The multiple LEADS the tile.** It was last, under both curves, on the argument that the only
  coloured chip should sit where nothing can read it as part of a number. It is also the only reading
  in the tile that is a JUDGEMENT rather than a measurement — the one that answers "should this go in
  a fresh session", which is the decision the tile exists to inform — and at the bottom it read as a
  footnote to the figures instead of what they add up to. At the top it still cannot be misread as
  part of a number, because there is nothing above it.

  **The tile OPENS the chart it is a miniature of.** Four readings whose full picture is one sheet
  away sat inside the row's own `<button>`, so a tap on the curve opened the TERMINAL — the one screen
  that is not the numbers — and nothing on screen said why. It is a control now: `.row-spark` carries
  `role="button"` with the same stopPropagation PAIR the image badge on the badge line uses, the click
  and the `pointerdown` that arms the row drag (without the second, a press-and-hold on the tile drags
  the row it sits in). A real `<button>` is not available here and never will be — the row is one, and
  a nested one is invalid markup — which is why `ContextSparkline` still draws nothing interactive
  itself and the tap belongs to whoever composes the tile.

  The affordance is the tile's own EDGE — a hairline well — and not the dotted underline every other
  tappable readout in the launcher wears: that mark is for a line of text, and under a stack of two
  SVGs it draws a rule across the row. Not a `title` and not a cursor, for the reason the dimmed-button
  rule gives: neither exists on a phone. The press state is `:active` rather than a hover, because a
  touch screen's only moment to say "yes, that" is while the finger is down. The padding grows the
  FLOAT box, so the left margin drops by the 4px it adds and the gist wraps at the column it did before.

  **It opens the sheet for THAT session, and does not attach it.** `ContextSheet` reads its series by
  id over HTTP (`api.contextSeries`), so it never needed the session attached — it was scoped to
  `active` only because the session header's chip was the one door in. A second door needs a subject:
  `ctxSid` is it, null meaning "the attached one", which is what every existing caller means, cleared
  on close and by the header chip so the sheet can never re-open on a session you left. An id that no
  longer names a row — closed while the sheet was up, or a restored route carrying a stale one — falls
  back to the attached session rather than painting an empty sheet about nothing. Opening a row's
  numbers therefore spawns no PTY and leaves the list where it was; entering the conversation is the
  rest of the row, which is most of it.

### The session budget — a cap on one conversation, drawn and never decided here

*(Asked 2026-10-01; the decisions: [host.md](../host/ledgers.md#sessionbudgetts--a-sessions-own-budget). The verdict,
the calibration and every sentence are `shared/sessionbudget.ts`'s and the host's; the phone reads
`SessionInfo.budget` and draws it.)*

- **Spend is the session's own total**, subagents inside it, the figure the reply footer already
  prints. A percent unit is those dollars at the window's measured dollars-per-point, so it is an
  estimate and is worded "≈"; **unknown never trips and never holds** — `budget ? — <why>` on the chip,
  a sentence ending "nothing is held" in the sheet.
- **One chip, text not colour** (`core/sessions/tags.tsx` `budgetTag`, over `budgetTagFacts`): ok
  `$0.31 / $0.50`, over `budget hit · $0.52 / $0.50 · sends held`, unknown `budget ? — <why>`.
  A DOOR into the sheet (span + the stopPropagation pair, like `shellsTag`) in the header and on the
  launcher row; absent without a budget and on a session that is not running.
- **The queue holds the lane** (`core/queue`): `budgetHeldLaneSet` (shared's `sessionBudgetHeld`, the
  one predicate) feeds `selectSendable`'s `budgetHeldLanes`; an explicit armed send, an answer and an
  upload still go, and the over → ok edge flushes (`budgetReleased`, `busy → free`'s sibling). The
  reason a held row waits is `SendBlockReason` `sessionBudget`, in text on the row.
- **The field is one component** (`BudgetField.tsx` + `budgetInput.ts`, top-level because the Send
  sheet, the launch ask and the context panel are not the feature and may not import it): unit chips,
  a number, the interrupt switch, a refusal as a sentence. `parseBudgetInput` takes `500k`, `2m`,
  `$2`, `2,50`, `2%` and refuses everything else in words; **blank is no budget, not zero**.
- **At launch the cap rides the target** (`SendTarget.repo/repos.budget`), never `LaunchOpts`: a
  `budget…` chip in the Send sheet's *To* row, restated on the button (`· budget ≤ $2.00`), carried by
  `session.create`, `backlog.add`, `fanout.run`, `schedule.save` and `intent.post`. The launch ask
  starts on the caller's cap and its answer wins (`AskedBudget`: a cap, `null` = asked and none,
  `undefined` = nobody asked). **A re-time that changes a waiting row's cap is refused in words** —
  `IntentPatch` carries none, and dropping it silently is the one thing this app may not do.
- **The toast** is once per session per crossing, for the session on screen only (`shouldNoticeBudget`
  in `core/session/useCostNotices.ts`; leaving over re-arms). In memory on purpose: a reload that finds
  it still over is worth saying once more.
- **Not persisted as a route**: `sessionBudget`'s subject is held in memory (`sessionBudgetDoor.ts`).


### `TokenStatsSheet.tsx` — every token this desktop has used

- `TokenStatsSheet.tsx` + `statsPlot.ts` — the statistics screen behind Settings → Usage, and the
  answer to "how much have I used, cumulative, across everything". Data is `host/tokenstats.ts`;
  the split is the usual one — `statsPlot.ts` is pure geometry (node-tested by `statsPlot.test.mjs`),
  the `.tsx` emits SVG, and every derived figure and its wording comes from `@waterplane/shared`'s
  `tokens.ts` rather than being re-invented here.

  **The control grammar is `ContextSheet.tsx`'s, stated there and obeyed here** — head is chrome,
  `show as · chart | values` is a labelled chip row in the body under an *In detail* heading (not
  *History*: the tiles under it are corpus KPIs and the model and repo bars are all-time, so only the
  four middle charts are history). The tokens/cost switch moved to the TOP of the list and gained the
  label `count in`: `money` decides the hero figure and the shading of the heat grids, both of which
  sat above the control that scoped them. `LimitWindows`' refresh carries the WORD *re-read*, because
  it wore the same `RefreshCw` glyph as the head's rescan while meaning something else, told apart
  only by a `title` — invisible on a phone. The range chips and `WeekNav` are built once as
  `rangeRow` and rendered in both halves; two copies of one control is how the two halves drift.

  **`res.inflight`, never `state === "loading"`.** Both sheets' refresh buttons spent a release
  claiming a running state they could never enter: `loading` is set only by the first read and by a
  NON-quiet `reload`, and every refresh in this app re-reads quietly or by moving the key, because
  blanking a document somebody is looking at to prove a request went out is worse than the wait. So
  the flag was false from the first paint onward — first as a `disabled` attribute that never
  disabled, then as a spinner that never spun. `useRemoteResource` exposes a real `inflight` now,
  counted rather than a boolean (a key change starts the next read before the cancelled one unwinds)
  and decremented in a `finally` even for an answer nobody wants any more. **A button that cannot
  tell whether it is running is the same defect whether it spends that on a spinner or on a grey.**

  **The table twin takes the WINDOW CUT** (`TableView`'s `cut`). The sentence under the scope chips
  says the cut reaches "down to the model bars", and until this it did not in the values view: that
  half printed the ALL-TIME model and repo lists under a live-window heading, while the chart half
  correctly refused *By repo* because an hour bucket carries the model and not the repo. One of the
  two was lying, and it was the twin — which is the half that exists so no fact is reachable only
  through a chart.

  **The thing the screen must not do** is show one enormous number and let it be read as money.
  13.6 billion tokens, 96% of them cache reads. So the hero never appears without the composition
  strip under it, and the caveat naming cache reads is a first-class part of the readout rather than
  a footnote.

  This screen shipped with **no prices anywhere**, on the grounds that cost depends on the plan, the
  model and the cache tier, and a dollar figure derived from a table in the client would be the most
  convincing wrong number on it. Two of those three turned out to be answerable from the logs — the
  model is on every turn and the cache tier is in the usage block — so the position moved rather than
  softened: compute it, and be precise about the one thing genuinely unknown by not claiming to know
  it. `shared/pricing.ts` is the table and the whole argument; the figure is a COUNTERFACTUAL (what
  the API would have charged) and every surface that prints it says so, an unknown model prices to
  null and is counted as unpriced rather than charged zero, and `PRICES_AS_OF` rides to the UI so a
  stale rate is visible instead of silently authoritative.

  **A cached rate table is a number that rots, and it did.** Sonnet 5 was carried as an
  *introductory* $2/$10 "until 2026-08-31" over a $3/$15 base; the published list has one rate for
  it and it is $2/$10, so from 1 September every sonnet reading on both screens was half again too
  dear until the table was re-read against claude.com/pricing#api (2026-09-19). Two more things came
  out of that read and are why `Rate` is not just a pair: **Fable 5.1 reads the cache at $0.25/MTok
  against a $10 input rate** — 0.025×, where every other model is the flat 0.1× rule — and since
  cache reads are 96% of this app's tokens, the rule alone makes its dominant line four times too
  big. So `PriceEntry.cacheRead` is an override read off the list, and the entries that HAVE no such
  line keep the rule. Fast mode is the deliberate gap: Opus 5 at `speed: "fast"` bills $10/$50 and
  the conversation log does not record which speed a turn ran at, so it prices at the standard rate
  — the conservative direction, and inside what "list-price estimate" already claims.

  Form by form, each picked for its data's job rather than for variety:

  - **Hero figure** for the one number the screen is for, proportional figures (at display size
    `tabular-nums` makes "13.6B" look loose).
  - **One 100%-wide composition strip** for the four kinds — the only honest way to show a
    96/3.4/0.2/0.007 split. `compose()` gives every non-zero kind a visible sliver and pays for it
    out of the segments that can afford it, keeping the TRUE percentage beside the distorted width;
    a part-to-whole that silently omits a part is not one. Segments are absolutely positioned rather
    than flexed, because flex rounds a 1.5% sliver away again.
  - **KPI tiles**, each a number plus what it is — turns, active days, cache hit rate, the subagent
    slice, the busiest day, output.
  - **Cumulative area** — the question that was actually asked. One series, so no legend box.
  - **Per-day columns** — deliberately NOT stacked by kind: 96% of every column would be one colour
    and the other three would be slivers pretending to be information.
  - **Horizontal bars** by model and by repo, because the categories are long names and rotating the
    layout beats rotating the labels. Scaled to the LARGEST row, never the total — with this tail,
    scaling to the total makes every bar but the first a stub and the chart compares nothing.
  - **A table twin**, so no value is reachable only through a crosshair.

  Two geometry decisions worth keeping: the day axis is **linear over the calendar**, the opposite of
  `contextPlot`'s piecewise one — there a long silence is dead time worth compressing, here a quiet
  fortnight is the fact being shown; and a column is **floored at a hairline**, because with a
  hundred days in a phone's width the slot is under two pixels and a column rounded to zero is a day
  that silently did not happen. The palette is the validated four-slot set on `--panel` (worst
  adjacent CVD ΔE 8.4, normal-vision 19.8, all four ≥3:1); at four series the skill's own ladder
  makes direct labels mandatory, which the legend's exact values supply.

  **The mix stacks by MODEL as well as by kind, and the repo bars always do.** One more chip beside
  the form switch, and it changes a reading rather than the data: "96% of this was cache reads" is a
  fact about the traffic and "two thirds of it was opus" is a fact about where the money went, and
  neither can be read off the other. In the SHARE view the by-model stack is the only chart a
  migration is visible in — two bands crossing over, which in a total is nothing at all. The series
  descriptor (`MixSeries`) grew a value ACCESSOR so `stacks`/`stackAreas` are one implementation over
  both splits and over the subagent counts; the readout and the legend under the chart follow the
  split, because a chart stacked by model under a legend naming token kinds is four correct bands
  wearing four wrong names, which is the kind of wrong that looks completely finished. The chip row
  SCROLLS rather than wraps: at three decisions the last chip dropped onto a line of its own and the
  divider that tells them apart landed at the wrap.

  **The by-repo bars are split by model, in both the token and the cost view.** The bar says usmc is
  42% of the tokens and cannot say why its share of the money is different, and the answer is never
  in the total — opus is 2.5× sonnet per token and 5× haiku. The segments are laid inside the bar's
  own length, so the bar still means what it meant and the split is a second reading laid over the
  first. Folded by ALIAS (`normalizeModel`), like every other model band in the app, so a dated
  snapshot is not a second model. One `ModelLegend`, shared by the day chart, the subagent chart and
  the bars, because they already share the slot assignment and a legend rebuilt per chart is how that
  guarantee gets quietly broken.

  **And a chart for the fan-out itself** (`AgentDayChart`): subagents started per day, stacked by
  model. Its own section rather than a fourth `dayView`, because its y axis counts WHOLE AGENTS while
  every other chart here counts tokens or dollars — a fourth view whose axis is neither would make
  the tokens/cost switch above it mean nothing on one of its states. Bars always, never an area: a
  count of events must not be interpolated across the days none started on.

  **The live windows sit above the history** (`LimitWindows`). The screen is now what every usage
  readout in the app leads to — the launcher topbar chip, the session header's inline `sess % · wk %`
  and (then) the oracle's chip in Settings all `setOverlay("tokens")` instead of firing a bare
  `usage.refresh`, which was a tap whose only visible effect was a toast. The reason the panel is
  first, and outside `Empty`: everything below it is history read out of the conversation logs — true,
  cumulative, and unable to say whether the next prompt will run — while these two percentages are the
  only thing on the screen with a clock on it, and a desktop with no logs at all must still answer
  *when do my limits reset*. Both windows are stated, each with its RESET INSTANT beside the number,
  for `usageTitle`'s reason: 90% of the five-hour window with ten minutes left is a coffee and the same
  number against a week resetting Thursday is a plan change. `resetWhen` names the weekday once the
  instant is not today or tomorrow — a bare `09:00` four days out is exactly the wrong-day mistake
  `host/usage.ts` refuses to make upstream — and a window whose reset the screen never named prints
  that sentence rather than a guessed day. A percentage that did not parse is an em dash. Opening on a
  reading older than the host's own cache TTL re-scrapes ONCE, quietly (nobody tapped, so nobody is
  owed a receipt); the head's button is the hand-tapped one and goes through `liveAsk`, which is what
  says the desktop could not be asked at all. Past 80% the bar and the figure take `--limit` — the one
  at-limit colour, never a fifth red.

  **A week is a window you STEP through, not a fourth filter chip.** The three ranges the screen
  shipped with — 30 days, 90 days, all time — all END AT TODAY, so every one of them answers *how
  much lately* and not one of them can answer *what did last week look like*, which is the question
  with the obvious shape: seven columns, Monday to Sunday. `week` is a fourth range whose extent
  comes from `weekAt` rather than from a day count, and `WeekNav` moves it. Everything it needs is
  already on the phone — the scan ships every active day — so nothing was added to the wire or to
  the host.

  Five rules, each of them a way the same screen could have been plausibly wrong:

  - **A week view FILLS its gaps** (`weekDays` returns seven entries, `present` saying which were
    measured), which is the exact opposite of the rule everywhere else in `statsPlot.ts`. Over three
    months a missing day is a gap because a quiet fortnight is the fact being shown; inside ONE week
    the seven columns ARE the axis, and a Wednesday that is not there is a day off — a reading, not
    an absence. So the per-day chart draws a faint slot behind every day and labels each with its
    weekday name, and an empty column is visibly empty rather than missing.
  - **A running total is only drawn over days that have HAPPENED.** The frame runs to Sunday whether
    or not the week is over, but carrying the cumulative line flat across Thursday to Sunday states
    that nothing was used on them, which is a claim about the future. It stops at today, and the
    summary says *so far* and compares itself to *the whole week before, with this one still
    running*.
  - **Every date walk goes through `Date#setDate`, never `+ 7 * DAY_MS`.** Adding a fixed number of
    milliseconds across a DST switch lands at 23:00 of the previous day, so the window would open an
    hour before Monday and swallow Sunday's last turns into the wrong week. `statsPlot.test.mjs`
    pins it on both switches.
  - **The arrows come and go rather than grey out**, `Unavailable.tsx`'s rule: an arrow with nowhere
    to go is not rendered at all and the note under the row says why, with the space held open so the
    label does not jump as you cross an edge. The bound is the DATA behind (past the first recorded
    day every further step is an empty week, which reads as a broken screen rather than as the end of
    the record) and THIS WEEK ahead — always reachable, because *nothing yet this week* is an answer
    and a Monday morning is when it is the true one.
  - **A change from a week that recorded nothing is ABSENT** (`weekDelta` → null), not infinity and
    not "+100%": a percentage change from zero is a division by zero with a face on it.

  Two smaller ones the static render caught. `weekLabel` went through `Intl.DateTimeFormat`'s
  `formatRange`, which collapses the shared month in the reader's own order — building the range by
  hand printed `7 – Sep 13`, which is no locale's idea of a date. (Since a8c503943, 2026-11-26, it prints both ends in the person's own date format and no longer collapses the month: a custom pattern has no range form.) And the area chart draws a DOT when
  it has one point: a line with no length and an area with no width came out blank, on the Monday
  that is exactly when a week view gets opened. The week label always carries both the ISO number and
  the dates — "Week 37" alone needs a calendar on the desk, "8–14 Sep" alone cannot be said to
  someone who thinks in week numbers — and the note states that this is a CALENDAR week in the
  device's own zone, which is not the account's rolling week in the panel above it.

  **The live windows now have a history under them** (`UsageSpark`). A percentage with a clock on it
  answers *can I run something now*; it cannot answer *am I burning this faster than usual*, and
  that is the question a person asks about one second later. `host/usagelog.ts` keeps the readings
  the daemon already takes — nothing on this screen causes a scrape for the sake of a line — so the
  series is irregular by construction and everything here is built so that cannot be mistaken for a
  feed: past 45 minutes without a reading the line is CUT and the hole left visible, a window
  rollover cuts it too (the reset instant the screen named changed, so the drop is a new window and
  not usage coming back) and the break is drawn as a dashed rule, and a reading the screen did not
  print is dropped rather than plotted at 0%. The y axis is **fixed at 0–100**, never fitted to its
  own peak: a window 15% full and a window full look identical on a rescaled axis, which is the one
  confusion a limit gauge cannot afford. The burn rate and the "full around HH:MM" projection follow
  this file's rule for every heuristic and degrade to ABSENT — no rate without two readings twenty
  minutes apart inside the CURRENT window, and none when the figure fell. Fewer than two readings
  prints a sentence, because an empty chart box reads as a broken chart.

  **It stopped being a sparkline** (2026-09-24). Forty pixels of unlabelled shape was read as
  exactly what it was: *"these charts are not useful that way. I can't read anything, I have no
  tooltips, I don't know what the gaps mean"*. Three separate faults, and only one of them was size.
  The axis was fixed at 0–100 and said so nowhere, which is indistinguishable from a fitted one, so
  it is LABELLED now at floor, half and full; a strip a day wide had no time on it at all, so there
  is a time axis, with the weekday printed only where the axis crosses midnight (printed on every
  label, the first two ran together into one unreadable word on a 390px phone); and the only way to a
  past reading's figure is now the crosshair, whose answer is a text line UNDER the chart on
  `RepoHealthTiles.tsx`'s rules — always present so the gesture announces itself, keyed on the
  reading's own TIMESTAMP because this series grows at its end and an index survives that by
  accident, cleared on leave for a mouse only, and restored on `pointercancel` so scrolling past a
  chart does not silently pick a reading in it.

  **And the marks meant nothing because most of them were noise.** The rollover rule compared the
  scraped reset instant with `!==`. That instant is a wall-clock MINUTE off a TUI which the CLI
  recomputes as the window slides, so one window is scraped as `10:59` and then as `11:00` and back:
  the real log for 24 September holds dozens of those flips, each of which cut the line and drew a
  dashed rule at a window that never ended. A mark that fires on noise teaches its reader to ignore
  it, which is the state the screenshot caught. So the comparison has a tolerance (`RESET_EPS_MS`,
  three minutes — far above a minute of rounding, far below five hours or a week), and, because the
  tolerance alone then MISSED every real rollover — the reading taken as a window rolls is `0%` with
  no reset named, there being no window in force to name, so the instants either side are only ever
  compared against an unknown — there is a second signal that needs no reset at all: inside one
  window the count only goes up, so a fall past `DROP_EPS_PCT` IS a new window. The drop is where the
  cut belongs anyway, and the segment forgets the old instant as it starts, or the first reading to
  finally name the new window would cut the line a second time. `usageMarksText` then names each mark
  ONLY on a chart that drew it: a sentence about a dashed rule where there is none sends a reader
  hunting for it.

  **The projection answers in whichever unit the window HAS an answer in** (`usageOutlook`). It used
  to be one branch: a time when the window filled before its reset, silence otherwise, on the
  argument that "full in 117 hours" about a five-hour window would alarm for no reason. True of the
  date — and it left the ordinary case, the one where the honest answer is *this window sees itself
  out*, with nothing on screen at all, which reads as a projection that could not be made. The other
  branch is a LEVEL: *on track for ~13% by the reset at that rate*. Same arithmetic, so neither half
  is more of a guess than the other, and the absences are unchanged plus one: a reading whose reset
  has already passed describes a window that ENDED and nothing may be projected from it, which is the
  rule `budget.ts` keeps about the same reading. The instant, where there is one, goes through
  `resetWhen` and never a bare wall-clock time — the weekly window's projection lands days out, and
  `15:25` for tomorrow is exactly the wrong-day reading the parse refuses to make upstream — and it
  carries the distance beside it, because a date only becomes an answer once the reader has done the
  subtraction. The read is uncached on purpose: a stale sparkline under a live
  percentage is two different instants drawn as one reading.

  **Three more time series, each answering something the first two cannot.**

  - **`mix` and `share` on the per-day chart.** The per-day columns are one series because 96% of
    every column is cache reads — that argument is about HEIGHT, and it still holds for `mix`, the
    absolute stack, which is kept beside the others with its sliver problem STATED rather than
    floor-inflated (a chart whose subject is proportion must not distort one). `share` rescales every
    column to 100% and stops being about volume at all, which is the only reading on the screen that
    can move while the total does not: cache writes climbing 3% → 12% is a week the session shape
    changed, and in the cost view that is the biggest lever there is — 3% of the tokens, 38% of the
    money. Bands keep the kinds' own order in every column, because across columns is the only
    direction anyone reads a stack. The chips live ON the section header they scope, never in the
    range row above, which scopes something else.
  - **The 7-day mean** over the per-day columns, dashed and thinner so it reads as a reading OF the
    data rather than a second series. Two rules: it is a mean over CALENDAR days, not over points —
    with weekends missing, a seven-POINT mean averages nine real days in one place and seven in
    another and nothing says which — and it is computed over the WHOLE day series then clipped to the
    window, so the line entering from the left edge carries the real average of the week before
    instead of ramping up out of the left margin. It starts seven days into the record and is absent
    before that: a partial window divided by a full one draws a trend that is an artefact of the
    edge.
  - **Per hour, and the clock face.** `host/tokenstats.ts` buckets by hour now (the day is the hour
    key's first ten characters, so the fold cannot disagree), which makes a burst at 14:00 visible
    for the first time. The intraday chart is the SAME chart an hour at a time — `makeDayPlot` takes
    a `stepMs` rather than a second module existing, because two time axes is two ways of rounding
    one. The clock face is deliberately NOT that axis: `clockColumns` is categorical, every slot the
    same width, because hour 23 sits beside hour 0 of the next day on a time axis and beside hour 22
    on a clock. All 24 slots are drawn including the empty ones — *I have never once started before
    9* is a reading, and it only exists if the hours nobody worked are visible as hours nobody
    worked. The host ships hours for a bounded recent window only and `hoursFrom` states where it
    begins, so the chart says what it cannot show rather than drawing a fortnight as the whole
    record.

  **Whether 96% cache reads is good** is the question the composition strip provokes and could not
  answer (`cacheReading` in `shared/tokens.ts`, drawn by `CacheVerdict`). A reader who sees one kind
  at 96% of the tokens and 55% of the money is asking one of two different questions — *is the cache
  carrying everything* or *is the same bloated conversation being re-read for ever* — and the share
  cannot tell them apart, so it is never asked to: a cache read bills at a tenth of the input rate,
  so a high share is the CHEAP shape of the same traffic and the only way to lower it is to re-send
  that context at full price. There is no number of cache reads that is too many in itself. Two
  ratios under it do carry a verdict, both arithmetic over counts already on the wire. **Reuse** —
  reads per written token — against what a write must earn back, which is derived from the tier mix
  actually written (`mult / (1 - CACHE_READ_MULT)`: ~1.4 reads at the 5-minute rate, ~2.2 at the
  1-hour one) rather than picked; below it the caching is losing against simply sending the tokens
  fresh, and that is sessions ending before their prefix is read back, a different failure from a
  window that is too big and worded as one. And **context per turn**, which is the pollution number:
  the measurement in `sessioncost.ts`'s header found the conversations past ~200k carrying 76% of
  every token on this desktop, so what makes a turn expensive is the size of the window and not the
  share of it served from cache. The mean is always said to be a mean — that distribution was 1.4% of
  conversations holding 76% of the tokens, and a reader who takes 190k for "my turns are 190k" has
  read a ceiling off an average; `sessionCost` is the per-conversation reading and the only one that
  can name a monster. Sentences and never a gate, same as everything else derived from this data.

  `TokenStatsBody` is exported apart from the read, so the charts can be rendered to a static page
  and looked at — the dataviz procedure's last step, and the only one that caught the "15000M" axis,
  the `Other (1 models)` label, the hand-built date range and the blank one-point area. It takes
  `initialRange` for that render alone, since a static page cannot tap a filter chip and an unviewed
  chart is an unchecked one. Cached in IndexedDB (`tokenstats`, v11) and seeded first, because
  a cold rebuild on the host is seconds and a dead link should still show the last figures with their
  age on them. [host.md](../host/ledgers.md#tokenstatsts) has the scanner.

  **The two time series can be drawn as areas** (`fillSeries` / `fillMix` / `areaRuns` /
  `stackAreas`, the `bars`/`area` chips on *Per day* and *Per hour*). Columns are the exact form —
  one bucket, one mark — and they are right while a column still has a width. They stop having one
  quickly: at `all time` on a phone a day's slot is under two pixels and an hour's is a twentieth of
  that, so a per-day chart is already a picket fence and the per-hour one is a grey band with spikes
  in it. A stacked bar chart at two pixels a bar IS an area chart drawn badly — the eye reads the
  envelope either way and the gaps between the bars are noise it has to read through — so the area
  is the same reading in the form the data has already taken, and the `total`/`mix`/`share` chips
  keep saying WHICH reading it is. The two controls are deliberately separate: form and question are
  different decisions, and switching from `share` back to `mix` must not silently change the shape.

  What makes it drawable at all is that **this is the one series on the screen whose holes are
  zeros.** Everywhere else in `statsPlot.ts` a gap is cut and left visible — `usageSegments` will not
  join two readings across an hour nobody observed, and the day axis keeps a quiet fortnight a
  fortnight wide — because those holes are unmeasured. The day and hour series are the opposite
  case: the scan walks every conversation log on the desktop, so a day missing from `days` is a day
  with no turns in it, which is a measurement. `fillSeries` draws those buckets in as zeros, between
  the first and last point and never beyond, and the band sits on the floor they make. Unfilled, the
  same area slopes gently across a fortnight off as if the work had tapered — the one lie an area
  chart tells that a column chart cannot.

  Three rules fall out of that, each pinned in `statsPlot.test.mjs`:

  - **The normalized stack is CUT at an empty bucket** (`areaRuns`). A day with no tokens has no mix
    to rescale, and stretching 100% of nothing across the gap would invent a split and hold it
    steady. The absolute stack joins everything, zeros included, because there the zero is the
    floor and the floor is the reading.
  - **A run of one bucket is widened to its slot.** An area through a single point has no width and
    renders as nothing — the same blank-on-a-Monday the cumulative chart's dot already fixed.
  - **A window too wide to fill is NULL, and the *area* chip is then ABSENT rather than dimmed**
    (`Unavailable.tsx`'s rule), with the sentence under the chart saying why. Half a filled series
    is a chart whose right-hand end quietly means something else.

  The day walk goes through `Date#setDate` for the week code's reason, and the hour comparison
  carries half a step of slack so a DST switch cannot drop the last bucket of the day. Bands keep
  `TOKEN_KINDS` order bottom-first so a colour holds its place across the whole width, and nothing
  is floor-inflated: at this scale the three small kinds are hairlines, which is the honest picture
  of a 96/3/0.2 split and the reason `share` exists beside `mix`.

### `WeekCard.tsx` + `RepoHourChart.tsx` + `weekBands.ts` — where the week went

`extensions/token-stats/web/`. Added 2026-10-09 after a weekly figure of 32% thirteen hours past its
reset that the screen could not explain (about $470 at list price: one ~36-repo architect-review
fan-out ≈48%, two garmin-monorepo sessions ≈41%, subagents 73%). Host half:
[host.md](../host/ledgers.md#costwindowts); wire `shared/wire/costwindow.ts`.

- **The cost view opens on the week since the reset** (all time when that cannot be cut), and the
  Totals box's "By repo" follows ANY window: it is the host's cost window over the cut's span, ranked
  by `rankRepos`, where it used to refuse under a live window. While the read is out, offline, or
  answered 404 by an older host, one sentence says which. The body reads the week's window ONCE
  (`weekcost:`) and the card, the repo split and the points all use that document; the usage-log read
  moved up from `LimitWindows` into the body so the limit charts and the calibration read one log.
- **`weekCut` is the one bucketing function** (`shared/costwindow.ts`): the figure on an hour and
  the list that hour opens are the same predicate over `CostConvo.byHour`, so the count and the cut
  cannot drift (a count on a control is a filter). The list says "n of N" and has a clear button.
  Rows group by repo or by launch (`foldLaunches`: a fan-out is ONE row), each expanding to its
  sessions with title, money, points, subagent share and `agentModelInsight`'s sentence.
- **Repo colours are identity, not rank.** `repoSlots` gives the top four repos the four validated
  hues (`SLOT`, never a generated fifth) and a repo that still qualifies KEEPS its slot when another
  overtakes it, so a colour does not hop between two repos on a re-read; the rest is one grey
  "other repos" band.
- **The percentage axis is fixed and labelled 0 to 100.** An unlabelled fixed axis reads as a fitted
  one. The line goes through `usageSegments` (the kit rule, now `shared/burn.ts`), so it is cut at
  every rollover and gap, never joined; the x domain is the week's own, so an hour nothing ran in is a
  gap and not a zero bar.
- **Points are one calibration per screen** (`ptsCalibration`, made in the body from the week's
  readings against its ledger). It REFUSES, in its own sentence per reason, when it has too few
  readings, stretches under 6 h or a climb under 5 points, when stretches disagree past 35%, or when
  it disagrees past 40% with the per-reading level calibration (`weekUsdPerPct`), so the two estimates
  can never print different point figures beside one dollar figure.
- **The demo answers `/api/costwindow`** by folding the SAME synthetic records as its ledger
  (`demo/host/ledger.ts` `demoCostWindow`), so a week is a cut of the fortnight; it skips the cap
  (no `rest`), launches and live rows. **Known gap**: a window's cut starts on the hour NEAREST its reset
  (`windowStartHour`), so a 5-hour live window can read up to 10% wide or narrow, said in words.
- **The fan-out hint** (`features/fanout/FanoutCostHint.tsx`, words in `logic.ts`'s `fanoutCostWords`):
  one sentence above Run, "last similar run (36 repos): $218.00, 66% subagents". `pickSimilarRun`
  (same prompt first, else the latest finished) then the cost window over that run's span, folded by
  launch with the run's id. Words only, never a gate; absent offline, on an older host or when the
  run's sessions are not in the logs. The "of week" clause is left out: the rate lives in
  `features/tokens` and `local/feature-boundary` forbids one feature importing another, and an absent
  clause beats a duplicated rate.

### `TokenInsights.tsx` + `statsInsights.ts` — the boxes, the findings, the dearest conversations

**One span, 2026-10-15 (R-usage-025, `span.ts`).** The boxes below fixed which control moved which
chart, and still left about eight time frames on one screen: a fixed seven-day headline, Totals'
live-window chips, Over time's calendar chips and calendar-week stepper, a 7-vs-7 per-request table,
an all-time costliest list and clock. Each was honest; together they could not be read against each
other, and the owner said so. Now one sticky bar picks the span for EVERY box — a live window
(stepped back by Totals' stepper and the heat grids), calendar days (calendar, not the last n
active rows, which the old slice was), or all time — and the boxes keep their borders and lose their
chips. The limit bars and the week's hour chart are the one exception, compact above the bar:
they are always now. Where a section cannot be cut (the hour record starts later, the host folds
repos over at most 35 days, insights are corpus findings), it says so instead of quietly showing all
time under the span's name. The calendar week stepper is gone from the phone; the VS Code panel
keeps its own chips through `OverTimeCard`'s `chips`/`lead`.

The paragraphs below are the history that led here.

**Why the screen is boxes now.** The all-sessions screen was one long list, and each chip row
scoped "everything below it until something else" — the live-window chips sat under the hero and
moved the hero, the tiles and the model bars but not the charts between them; the calendar chips sat
under *Cumulative* and moved three charts and a fourth only in week mode; the per-hour chart said in
a caption that the chips above did not narrow it. Which data a chip moved had to be learned by
tapping it, and that was the complaint. So a filter is now the HEAD of a bordered box
(`ScopeCard`) and everything it changes is inside the border: **Totals** (live-window chips → hero,
split, verdict, tiles, by model, by repo, and the past-window heat grids, whose tap is the same
scope) and **Over time** (calendar chips → cumulative, per day, subagents, per hour — the hours now
follow the chips). Every section repeats its span in its own head (`ScopeTag`), and the sections no
filter touches say *all time · no filter*. The two switches that reach everything — `count in` and
`show as` — are one sticky row above all of it. The values view is split the same way
(`TableView`'s `part`), so switching form never moves a table out of the box whose chips scope it.

**The charts were 24px too wide.** `useBoxWidth` measured `clientWidth`, which includes the
`.ctx-box` padding, so every chart overflowed its box and lost its right edge (the newest days —
the part anybody opens the screen to read). It measures the content box now. The screen opens on
*30 days*: all time drew four months of which the first two-thirds were an empty baseline.

**Insights** (`statsInsights.ts`, pure, `statsInsights.test.mjs`): a finding is a measured sentence
plus a *Try:* line, in lever order — cache writes' share of money against their share of tokens,
the premium paid re-caching after breaks, the subagents' share, how concentrated the spend is in the
top conversations, per-REQUEST cost against the week before (volume follows how much you worked;
the price of a request is what a habit moves), and the model whose money outruns its tokens. Each
is ABSENT unless measurable and above a floor; nothing applies itself.

**Costliest conversations** come from host `tokenstats.ts`'s `top`: each top-level log with its
`subagents/` transcripts folded in (the agents are the conversation's spend — one measured session
held 271k in its window and spent 355M in 19 agents), ranked by money, drawn in money whatever the
metric (a "costliest" list printing token counts that do not descend reads as a sorting bug), five
then *show all*. Each row offers *explain the cost* — `explainCost.ts`'s prompt, the same one the
context sheet's door sends, in a new session in that repo that measures the log and implements
nothing — and *context & cost* only when a live session holds that conversation id. The same pass
fixed the by-repo list: agent worktrees (`<repo>/.claude/worktrees/<name>`) had been counted as repos
named `agent-<id>`; `repoOfWorktree` folds them into their repo.

### `PerRequestSection.tsx` + `perRequest.ts` — what one request costs, over time and by repo

The *a request costs n% less than the week before* insight compared two numbers; asked for as a
series, it is a section in the **Over time** box (so the calendar chips scope it) with the same
rows in the values half. The host adds `TokenDay.byRepo` — requests, PRICED requests and dollars per
repo per day — off the cross key the aggregate already reads, so no rescan; it is deliberately not a
`TokenTotals` per repo, because day × repo × four kinds multiplies the document for a question that
is only ever a ratio.

- **A ratio of sums, never a mean of ratios.** Each point is the trailing 7 CALENDAR days' dollars
  over their requests. A day of three requests at $2 beside a day of three hundred at $0.05 averages
  to a price nothing had.
- **Cut, never joined**, where a window holds under `PER_REQ_MIN` (20) priced requests, and nothing
  before a whole week lies inside the record — a price off a handful is a wrong number, not a noisy
  one. Rolled over the whole record, clipped to the window afterwards (the day chart's mean rule).
- **Unpriced requests leave the denominator** (a model with no rate would read as a cheap one) and
  are COUNTED in a sentence.
- **By repo**: last 7 days, the 7 before, change, all time; ordered by this week's money. A dash is a
  week under the floor; a repo that never reached it is not listed and is counted. A row is a
  BUTTON that draws that repo's line beside the total in the second validated slot — one at a time,
  so the chart never needs a fifth colour. Eight rows, then *show all*; a drawn repo is never hidden.
- The axis is plotted in tenths of a cent and labelled in dollars: `yScale` steps in whole units.
- The file is `PerRequestSection.tsx`, not `PerRequest.tsx`: on a case-insensitive disk that
  collides with `perRequest.ts` and tsc refuses the pair.

### `usageCut.ts` — what "50% used" is 50% of

`LimitWindows` leads this screen with two percentages and a clock. They are the only numbers on it
that can say whether a prompt sent in the next minute will run, and neither of them can say what it
is a percentage OF: how many tokens went into the window, which models carried them, what the same
traffic would have cost at list prices. Every one of those answers was already on the screen, six
scroll-lengths below, **for all time** — 18.3B tokens and $15.52 since May, against a five-hour
window at 1%. The two readings never met.

So the live windows became a SCOPE for the readouts: hero, composition strip, cache verdict, tiles
and the by-model bars restate for the window, and one chip takes you back to all time.

**Two scope controls now, deliberately.** The existing `RANGES` row scopes the two TIME CHARTS and
is left exactly as it was: those are calendar windows ending at today, and the totals above them
stay all-time because "cumulative over all sessions" is the point. The new row under the hero is
the other kind of window entirely — a rolling five hours, and a week that resets on a Thursday
evening. Two decisions, two controls, each labelled with what it moves; folding them into one chip
row would mean six chips of which two rewrote the hero and four did not.

**Why the HOURS.** Neither window is a calendar day, so `TokenDay` cannot express either. `TokenHour`
can: the host keeps a bounded recent record of them (`hoursFrom`, 14 days), each with a cost — and
now with a model split, which is the one field this change added to the wire. It is the same
`hour × model` cross the host already computes to price anything at all, so it is a projection and
not a second pass.

**The edge is MOVED and NAMED, never fudged.** An hour bucket is the finest thing on record, so a
window that opened at 01:59 cannot be cut at 01:59. Rounding the edge either way produces a number
that is approximately right about the window and silent about it — on a five-hour window the edge
bucket is up to a fifth of the whole span. Instead the cut starts at the TOP of the hour the window
opened in and `cutSpan` says so in the sentence under the chips: *"the window itself opened at
01:59; the finest bucket on record is an hour, so the cut starts at the top of that hour and covers
59 minutes more than the window."* Exact about a span it states, rather than approximate about a
span it names.

**Three refusals, three sentences, and never a zero** (`cutRefusalText`):

- **no reset instant** — the `/usage` screen did not name one, so there is no instant to count from;
- **rolled** — the last reading's reset is in the past, so the window it described is not the one
  running. This is the dangerous case, because the scrape is real and its numbers are real and the
  five hours it describes are the *previous* five. A cut taken from it would be a confident answer
  about the wrong window;
- **short** — the hour record does not reach back to the start of the window, worded apart from "no
  hourly detail at all", which is the same field saying something different.

A window that cannot be cut has **no chip** — the reason is a sentence in the limit block above, and
a dead chip is the greyed control this app does not draw.

**What the cut cannot answer, it says so about.** An hour bucket carries which model ran in it and
not which repo, and it holds no conversation to count. So under a window *By repo* is ABSENT with
its reason and a pointer back to **All time** rather than an all-time list sitting under a window
heading; the hero counts TURNS where all-time counts conversations; and the unpriced-tokens and
fast-mode caveats — both whole-corpus measurements — are withheld rather than restated about a span
nobody measured them over. `modelSplit` false (an older host) is a sentence too, and **one EMPTY
split inside the cut is a quiet hour, not an old daemon** — the test is that SOME hour carries the
field.

`WindowTiles` is its own four tiles rather than `Tiles` with a filter: four of those six — active
days, busiest day, dearest day, per-active-day, the subagent slice — are facts about the corpus, and
a row keeping them under a five-hour heading would be six numbers of which four were about something
else. *Hours counted* replaces them, because 3 of 5 hours at 1% and 5 of 5 at 1% are a quiet morning
and a quiet window.

**One `windowCut` call feeds both surfaces.** The line under each limit bar (`WindowUsed`) and the
cut the chip takes come from the same map computed once in the body, with `Date.now()` read once
inside it so both windows are tested against one instant. That line is a full-width BUTTON — a
figure on a control is a filter, so tapping *9.1B tokens* scopes the readouts to exactly those
tokens instead of leaving the reader to re-derive them. Its lit state is a tint and an accent left
edge rather than `.key.active`'s accent fill: it is a sentence-wide line of running text, and a
solid fill behind one reads as a banner rather than as a control that is on.

### The windows BEFORE this one — two grids, one box per window

The scope above answers "what is in the window running now". The obvious next question — *was that a
lot?* — had no answer anywhere on the screen: 3% of a five-hour window is a number with nothing to
compare it against, and the only history either window had was `UsageSpark`, a 24-hour strip of
SCRAPED PERCENTAGES that says nothing about tokens, money or models.

So every past window is now a box, shaded by what went through it, in two grids: one per window
kind. Tapping a box scopes every readout above to that window — the same `{id, back}` the stepper
beside the chips writes, so there is exactly one idea on this screen of what is selected.

**Why the host folds them.** `TokenStatsDoc` ships a bounded fortnight of hour buckets, because the
hours are ~24× the rows of the days and a phone caches the whole document. That is enough to cut the
window running now and nothing older — a weekly window from July is four months back in a record the
wire does not carry. The store, though, keeps every hour it ever saw. So `GET /api/tokenwindows`
folds on that side and sends one small row per window that had anything in it: measured on this
desktop, 103 KB and 26 ms warm for 117 five-hour windows and 8 weeks, against the megabytes shipping
the buckets would have cost.

**The grid is the phone's, and it goes UP.** `anchor` is the reset instant off `/usage` and `lenMs`
is `LIVE_WINDOWS`', so the two windows' semantics stay in the one table at the top of `usageCut.ts`
and the host asserts nothing about what it is folding — it answers "fold these hours into this
grid". The instants are not carried per row either: cell `k` is
`[anchor − (k+1)·lenMs, anchor − k·lenMs)`, derived on both ends, so a row cannot disagree with the
grid it is in.

**The hour rule is shared, not re-decided.** Every window edge — the live cut, each grid cell, the
week card's and the Totals box's `/api/costwindow` `from` — is `windowStartHour` (shared
`costwindow.ts`): the hour boundary NEAREST the instant, so a cell is
`[windowStartHour(opened), windowStartHour(reset))` — exactly what `cutSpan` states on screen for the
live window — and neighbours tile, every hour in one box. It used to be the FLOOR of the opening
hour, which put that hour in two cells and, measured, 59 minutes of last week into a week resetting
Thu 18:59: the week card read $512 ≈ 39 pts against a 35% meter, the extra hour ≈ 4 pts. Rounding
bounds the error at 30 minutes either way, and the sentence says which way (`leadClause`: the first
hour counted whole, or the first minutes left out). Giving the grid a rule of its own would have made
cell 0 and the line under the limit bar two different numbers about the same five hours, which is
the one failure this screen cannot have.

**Only windows that RAN something are sent.** A window with no row ran nothing, which is a reading
and is drawn as a real empty box; a window the record does not reach back to is UNKNOWN and is drawn
as an outline with no fill. `oldestHour` is what tells them apart, and the grid ENDS at the record
rather than drawing unknown boxes back to the epoch. Measured here: 563 five-hour boxes of which 446
ran nothing — which is itself the answer to a question nobody could ask before.

**Each grid carries its own scale.** A weekly window holds about thirty-four five-hour ones, so a
shared maximum would paint every five-hour box at the bottom of the ramp. Each legend names its own
busiest box. The ramp is square-rooted (`heatFrac`) because the distribution is what it is — one
all-nighter is twenty times a quiet window, and on a linear ramp that single box is the only one
with any colour in it — and the caption says the scale is not linear rather than leaving a reader to
infer proportions that are not there. `heatStep` never draws a real reading as the empty box: one
token is step 1, not step 0.

**The ramp is one hue at five alphas, from `--accent-rgb`.** A sequential scale is one hue light to
dark; the four validated `--chart-*` slots mean IDENTITY and would read as four kinds of window.
Every value is a token, so the light theme re-picks the hue with everything else (`#4c9aff` in dark,
`#1564cc` in light) instead of being the dark ramp on white.

**Both ends of the stepper are sentences.** At `back: 0` there is nothing newer because it has not
happened; past the record there is nothing older because nobody has a ledger for it. Two different
facts, and a greyed arrow states neither — `Unavailable.tsx`'s rule. The stepper reads how far back
the record goes off the SAME grid the boxes are drawn from, so it can never offer a window the
heatmap does not draw.

**A past window is the same `WindowCut`**, so every readout under it is drawn by the components that
were already there. Two sentences had to learn the difference: `cutSpan` counts to the window's own
reset rather than "to now", and the tiles swap *Resets in* for *Ran until* and *Hours counted* — a
tile this side cannot fill for a window the host folded — for *Ran … for 7 days*. A host too old to
know the route answers nothing, `grids` is empty, and the screen is pixel-identical to what it was.

### `costNotice.ts` — when the cost toast is allowed to fire

Extracted from the effect in `App.tsx` that watches the attached session's cost reading, for the
reason the repo keeps making: the decision is the only real logic in that effect, and inside a
`useEffect` there is no layer that can test it. The web unit layer is node type-stripping, so the
module carries type-only imports and nothing that pulls in DOM or JSX.

The rule, and why each half of it is there:

- **Once per session per level STEP UP.** `active` is a fresh object on every frame the session list
  moves, so the effect runs constantly while an expensive session is on screen. Without the rank
  compare it would toast per frame.
- **Never downward.** A conversation that compacts genuinely returns to `lean`, and announcing that
  is noise — the chip already says it.
- **Bounded at 60, oldest evicted first.** It records that a toast appeared on *this* screen, and
  sessions are per boot; an unbounded record of them is the same slow leak
  [the store sweep](../host/core.md#the-per-session-stores-and-the-sweep-that-bounds-them) exists to stop.

`costNotice.test.mjs` pins all four branches plus the eviction order and that the input map is not
mutated — the last one matters because the caller holds the same object in a ref across renders.

### A large RUNNING subagent — the second notice, and `useCostNotices.ts`

Measured: one subagent ran 819 requests averaging 484k of context and peaked at 967k of a 1M window
— about a quarter of a week's usage in one agent — and nothing on the phone said so while it ran.
The row's `agentEnv` shows the history faintly; it does not say *now*. So the host puts the largest
CURRENT window among the agents still writing on the spark (`ContextSpark.liveAgentTok`, host
`ctxlog.ts`'s `liveAgentOf`: each agent's NEWEST request, not its peak — an agent that compacted is
re-reading what it holds now), and the phone says one sentence (`liveAgentText`, from
`AGENT_LARGE_TOK` = 500k) in three places: the `liveAgentTag` chip beside `costTag`, a panel on the
context sheet, and one toast.

- **Running means a record within `AGENT_LIVE_MS` (10 min)**, asked twice: by the host when it builds
  the spark, and by the phone against its own clock via `liveAgentAt`. The spark is rebuilt only
  when a log moves, so a finished agent's spark would otherwise say "running" until the next turn.
- **One toast per session per CROSSING** (`costNotice.ts`'s `shouldNoticeAgent`), not per level:
  the record is the agent id announced, a reading under the line CLEARS it (re-arming the next
  crossing), and a different agent crossing while one is recorded is a new crossing.
- The chip's own words carry the fact (`agent re-reads 720k`); the sentence is on the sheet the chip
  sits beside, never only in a `title`. `--warn` weight, and it refuses nothing.

Both toast effects live in `core/session/useCostNotices.ts`, one hook App calls once — lifted out
of `App.tsx` together so the file could shrink rather than grow by the second effect.

### `setupRemedy.ts` — the finding that no patch can close

The repo-setup sheet had exactly one verb: `fix`, a POST to `compliance.ts` that writes a small,
additive, idempotent edit — a `.gitignore` line, a `CLAUDE.md` section, a helper script. That is the
only kind of remedy a daemon can write blind, and it covers a minority of the checks. Everything
else shipped as a sentence with nothing under it.

**What that looked like on a real repo.** One screen, seven rows, six green and one amber: *Secrets
(.env) gitignored — tracked & not ignored: …*. `fix: null`, no preset, so the sheet drew no button
anywhere on it, not even the "Fix all" one, whose count is over fix IDs. A checklist that finds a
problem and offers nothing is a checklist that gets re-read and re-ignored; worse, the remedy here
is genuinely not a patch — untracking is `git rm --cached` plus a judgement about whether the file
was ever a real credential, and one of the two flagged files might be a template that must not be
touched at all.

So the row's second answer is the one `context-weight` already had, generalised: **the finding
becomes words for the agent that owns the repo**, sent through `SendSheet` with the repo pre-chosen.
`CHECK_REMEDY` still wins where a preset exists — that is the user's own text, and editing the
preset edits the remedy — but its absence no longer means silence.

- `agentFindings()` is the cut: not passing, no `fix`, and `scope !== "host"`. The host scope is
  excluded for the reason `summarize()` excludes it — the Gemini key is one fact about the daemon, so
  handing it to a repo's agent asks every repo on the machine to fix the same thing and none of them
  can.
- `remedyPrompt()` **quotes each check's own `detail`** rather than paraphrasing it. The detail is
  where the file names and the measured numbers are; a paraphrase of a checklist is how an agent ends
  up fixing a finding nobody made. Beside each quoted row is one line of `GUIDANCE`, keyed by check
  id, saying what closing it looks like — including the part that is a judgement. One copy of those
  words, so the bulk prompt and the single-row prompt cannot drift.
- The prompt ends by making disagreement an answer: *a finding you decide is WRONG about this repo is
  an answer, not a failure*. Without that line the agent's only way to comply with "fix this" is to
  edit something.

**One tap for everything open.** The bulk button patches what the host can patch and then hands what
is LEFT to the agent — read off the **re-run report the fix returns**, not off the list as it was
before, so nothing is described to the agent as broken after it has just been fixed. A failed patch
stops there rather than composing a prompt over the top of its error. `bulkLabel`/`bulkNote` are
pure, because the button changes meaning with what is on the list and a footnote only appears when
one tap is about to do two different things.

Nothing here sends anything: `onRemedy` opens the composer, and WHEN it runs stays a decision made
with the words on screen. `setupRemedy.test.mjs`.

**And the finding that started it was half a bug.** `compliance.ts` exempted template dotenvs with
`/^\.env\.(example|sample|template|dist)$/` — anchored on the whole name, so `.env.example` passed
and `.env.production.example` was reported as a committed secret. A template is named by its LAST
segment. That warn could not be closed by any remedy, because every remedy was the wrong thing to do
to a file that is meant to be committed. `e2e-setup.mjs` now pins both the per-environment template
and a real tracked `.env`, including that the real one still carries no `fix`.

### `repoHealthPlot.ts` — geometry that cannot compute a reading

`contextPlot.ts` already argues why a chart's scales and paths belong in a testable module with no
DOM in it: a chart is the one kind of view where being *slightly* wrong is invisible. This module
carries a second rule that matters more.

**Every reading is the tool's.** A value is read exactly two ways — its percentile rank inside its
own trailing window, and the sign of that window's slope — and both are defined once, in
`tools/repohealth/series.mjs`, beside a frozen constants block whose changes are made loud by a
committed fixture and a two-part commit. A percentile, a median, an OLS fit or a "since when"
computed on the phone would be a second definition of "is this getting worse" living outside that
mechanism: it would agree on the day it was written and drift silently the first time
`RANK_WINDOW_DAYS` moved, with every past day re-read and nothing saying so.

So `repoHealthPlot.test.mjs` asserts it **by text** — strip the comments, then check the code cannot
name a percentile, a rank, a slope, a median, a regression, or call `.sort()`. That is the same
shape of guard `tools/repohealth.test.mjs` uses to keep `judge.mjs` off the free path, and for the
same reason: a rule that is only prose fails silently, weeks later, in a diff nobody reads as a
change. If a chart wants a number the wire does not carry, the number is added to the tool.

The module has **no imports at all**, so `node --test` runs it straight over the TypeScript, and its
inputs are structural (`(number | null)[]` and small records) rather than the wire DTOs — the same
choice `repoHealthWords.ts` makes. `RepoHealthTiles.tsx` is the one seam where `@waterplane/shared`'s
`RepoHealthPlot*` meets it, so a shape change is a type error at one call site rather than a second
copy of the model.

Four rules the geometry encodes:

- **x is the reading index, never the calendar.** This repo's history has a 57-day hole in it; a
  calendar axis leaves two thirds of every 32px tile empty and squashes the readings into a smudge.
  The caption says so out loud (`plotAxisWords`), because a reader assumes a date axis otherwise.
- **A null cuts the line.** Never interpolated (a line through a measurement nobody took) and never
  drawn at zero (a collapse that never happened) — both are wrong in the direction a reader would
  act on. A reading with holes on either side has nothing to join to and is drawn as a dot rather
  than dropped, and a lone column of a *stack* is drawn as a hairline for the same reason: in a
  gappy history, "an empty polygon" is most of the chart silently disappearing.
- **A flat series draws at mid-height.** `(v - lo) / (hi - lo)` is 0/0 for a series that never
  moved, which renders as `NaN` in a path attribute and paints nothing at all — a measurement
  vanishing rather than reading as the measurement it is.
- **Each series is fitted to its own low and high.** The six tiles carry lines, chars, a
  dimensionless rate and a count; one shared axis across them would be a claim they are comparable.
  The stack and the dumbbell are the exceptions and are **zero-based**, because those quantities
  *are* magnitudes and a fitted floor would cut the bottom band off.

Stacks accumulate **in value space** and convert once — adding pixel heights lets each band round
independently and opens hairline gaps between bands meant to touch, which the reader sees as
missing data (`contextPlot.ts`'s `stackBands` and `statsPlot.ts`'s `stacks` state the same rule).
And a stack column where *any* band is absent is a hole in *every* band: the top edge of a stack is
a total, and a total short by an unknown amount is the one mark a reader takes as the sum.

`foldParts` is the categorical-palette guard in geometry form: four validated slots, and anything
past the fourth entity folds into one band with **no hue of its own**, drawn in ink and named in
the legend. Slots follow the caller's order — the tool sorts its packages by name — so a package
that grows past another never swaps colours with it.

#### The axes, and the thing a finger lands on

The tiles shipped without either. The user's words were "the x axis needs ticks so I know that the
time scale is… Y axis also needs labels and I need tooltips", and each of the three had a trap in
it that the obvious implementation walks into.

- **`indexTicks` places labels by POSITION and reads the day back.** Not by dividing the date span:
  x is reading order, so "half way along" is the middle READING. On this history the middle reading
  is 6 Sep and the middle of the span is around 4 Aug, and date arithmetic would print a caption
  under a place on the axis that day never occupied. It takes `want` with **no default** — how many
  labels fit is a fact about the box and the font, which belongs to the caller; a default here is
  this module holding a visual decision and a second copy of it at the call site. It dedupes by
  index, so a two-reading series gets two ticks rather than the same day twice at the same x.
- **`hiY`/`loY` (and the stack's `topY`/`zeroY`) exist so a label lands ON the line it names.** They
  are `py(hi)` and `py(lo)` — the same function the curve is drawn with, not a second copy of the
  half-pixel inset. A flat series returns both at mid-height, which is the caller's cue to print
  ONE label: two identical numbers on two edges read as a span.
- **`pts` carries the INDEX back, and holes are not in it.** A crosshair that could stop between
  readings would have to print something for a day nobody measured, and the only honest something
  is a blank. Snapping to the nearest reading means the readout always names a day that was read.
  The index rather than a copy of the point is what keeps this module free of the wire's shape — a
  readout can print a field this file has never heard of.
- **`nearestPlotted` has no cut-off distance.** A finger anywhere over the box picks something,
  because a crosshair that goes blank between points reads as a broken control rather than as a
  gap.

### `RepoHealthTiles.tsx` — the visual contract, and the hue that would have claimed the wrong thing

Paint only: geometry is `repoHealthPlot.ts`, every sentence is `repoHealthWords.ts`, and there is
**no charting library**. A library brings its own axis conventions, its own palette and its own idea
of what a missing point means, and "what a missing point means" is the one thing these charts must
not delegate.

- **Six stat tiles** — `size.p95`, `retouch.rate`, `hatches.perKloc`, `context.claudeMdChars`,
  `context.descChars`, `untested.count` — because the dataviz form table gives *a current value plus
  a trend* a stat tile and not a chart. The **value** is the answer, the sparkline is the context,
  and a tile whose series cannot be drawn still prints its number: a curve alone says "rising" and
  never "rising to what". `retouch.rate` carries its denominator in the same tile, from the tool's
  own `detail` — a rate never travels alone, and 1.000 over 6 touches and 0.69 over 216 are
  different claims the bare proportion cannot tell apart.
- **The curve is ink at 0.55 opacity; the end dot is `--accent` ringed in `var(--panel)`.**
  Deliberately **not** `--ctx-series`: that blue means *this conversation's tokens* on the launcher
  rows, the context sheet and the all-sessions screen, and wearing it here would claim these curves
  are about the same entity.
- **The crosshair is an INDEX in state, and the pixels are derived at every render.** Held as
  coordinates it survives a width change — the phone rotating, the sheet resizing — and then the
  ring is painted at the previous geometry's x while the readout still names the previous day: the
  two halves of one chart describing two different points, with nothing on screen saying so.
  `ContextChart` stores the *sample* and calls `p.px(...)` at paint for the same reason, and
  `repoHealthPlot.test.mjs` pins the arithmetic that makes it matter (the same reading is x=75 in a
  100-wide box and x=225 in a 300-wide one).
- **Lifting a finger does not clear the readout; moving a mouse away does.** `pointerleave` fires
  when a touch pointer is *destroyed*, i.e. the instant you lift — so one handler for both wipes
  the answer exactly when the finger stops covering it and the reader finally looks. A mouse has
  hover, so leaving the box genuinely means "not pointing at anything"; a touch has none, so the
  last thing touched IS the selection. `clearsOnLeave` is that one-line distinction. **The three
  older crosshairs in this app (`ContextChart`, and two in `TokenStatsSheet.tsx`) still clear on
  leave regardless of pointer type and therefore still have this bug on a phone.**
- **A gesture the browser takes back must not land as a choice.** A vertical scroll beginning over a
  tile fires `pointerdown` — which picks — and then `pointercancel` once the pan is claimed. Without
  restoring the pick that existed before the gesture, scrolling past six charts silently re-picks
  all six. A second touch on the reading already chosen clears it, which is the only way back out on
  a device with no hover.
- **The readout is a line of text under the chart, never a floating box.** `ContextChart`'s rule: an
  SVG tooltip cannot wrap, and on a phone a box that follows the finger is under the finger. It
  prints the day, the value and the **sha7** — every point on these curves is one commit, and a
  reading a person can check out is a reading they can argue with. Unlike the context chart there is
  no values table beside it, so this line is the only route to a past day's figure; that is why it
  is always present and says how to use it.
- **No status colour anywhere in region 2.** No `--warn`, no `--dead`, no band, no zone, no grade.
  The slope is a lucide glyph in `currentColor` with its word beside it, because **rising LOC and
  rising escape hatches are opposite news** and a hue would choose for the reader.
- **Always-on weight as two stacked bands** in the validated `SLOT` colours from
  `TokenComposition.tsx`, top edge = the total, two-entry legend plus a line swatch for the total
  itself. This is the one chart here that prints a total, **so it prints it as a split in the same
  mark** — the rule `TokenComposition.tsx` exists to enforce one screen over.
- **A per-area `expected → ceiling` dumbbell**, latest reading only, one x scale across the rows
  because the comparison is *between* areas. Two shades of one hue, the near end hollow. A dumbbell
  and not two bars: two bars invite reading the gap as a stack, and a bar of the difference hides
  the magnitude both ends are a fraction of. An area with no sub-skills (`shared`, `subs: 0`) has
  one number, not two, and the readout says so rather than drawing a zero-length bar.
- **The magnitudes, in the open.** They were behind a `<details>` once, on the argument that a
  sense of magnitude is acquired once and then carried. That was wrong twice over: a percentile is
  unreadable without the magnitude it is a percentile *of*, so the thing that makes the six tiles
  mean anything was the one thing a reader had to press for — and the LOC tape is *why this series
  exists*, the picture that gives a feel for how much there is to handle. Lines by package is now a
  **stack over time** (top edge = the whole tree) rather than a single-day bar; source files and
  production dependencies are curves with **no rank and no slope beside them**, because nothing
  compares them to anything and a tile's clothes would invite a reading nobody took. **p95 and the
  longest file are printed as words, not drawn as rules**: a dashed line means a threshold on every
  other chart in this app, and nobody chose either number.
- **`RepoHealthTable.tsx` — the same figures as text**, last 14 readings, oldest first so a row and
  the pixels above it run the same direction. Two of the four band hues are under 3:1 on a light
  surface, so the split has to be readable without the colour; and a crosshair answers for **one**
  day, which is no help when the question is how two days differ. Its packages are folded by the
  same `foldPartSeries` the stack uses — a table quietly keeping a fifth package the chart had
  merged would be two answers to "what is in this repo".
- **There is no *open the drawn page* button any more.** `tools/repohealth.mjs html` still writes
  `.claude/outbox/repohealth.html`, and it is still the better read on a desktop, but every card on
  it — the tape, the file count, the dependencies, the per-package split, and that numbers table,
  which was the last one missing — is now on this sheet. A control that sends a reader to a second
  surface to see what they are already looking at is a control that reads as *there is more over
  there*. The file is named in a sentence instead (`drawnPageWords`), in full, as this repo's
  transport-path rule requires.
- **Every metric carries a `?`** (`HintChip.tsx`), keyed `repohealth.<series key>` into the shared
  hint catalog, so the card, the text and the long-press route are the ones `hints.ts` already had —
  never a second copy of the words. A long press is the right affordance on a toolbar, where an icon
  you cannot guess is an icon you will probe, and the wrong one on a screen of **terms**: nothing
  about "p95" or "the re-touch rate" suggests an explanation exists to hold down for. A chip whose
  id has no entry renders nothing rather than a dead tap, which is why two checks exist —
  `tools/repohealth.test.mjs` fails if a series the tool emits has no entry (a text match: the tool
  is `.mjs`, the catalog is TypeScript, and a build step would let a stale `dist` answer a question
  about source), and `packages/shared/test/hints.test.mjs` learned to scan `<HintChip id="…">` and the `hint="…"`
  prop a component hands down to one, since both are invisible to a `data-hint=` scan.
- **Every SVG takes a measured width**, like `ContextChart` — never a fixed viewBox stretched with
  `preserveAspectRatio="none"`, which distorts the stroke and the text along with the curve on the
  one device that rotates. `SeriesRegion` measures one box through a **callback ref**, not
  `useRef` + a mount effect: the box lives inside a conditional and the series arrives
  asynchronously, so on the first commit there is no node to observe and a `[]`-deps effect never
  looks again (`ContextSheet.tsx` shipped exactly that, and both its charts rendered nothing).

**What is deliberately not plotted**, said at the foot with its reason rather than left as an
apparent oversight: the tripwires (events on one day, not a series), the path lists (co-change
hotspots, duplicate pairs, untested modules, dead exports, re-touch offenders — their top three
already ride in the `detail` sentence under the reading they belong to, the rest are in the
narrative), and `dups.pairsPerKloc` and `cochange`, which the tool reads **without a rank**: a
sparkline under them would invite the reader to supply the reading nothing measured.

### `RepoHealthLongest.tsx` — the longest file leads, and says when it changed hands

The longest-files tape used to sit at the foot of region 2, under every tile and every stack. It is
the single clearest sign of a tree whose changes keep landing in one file, so it moved to the TOP,
and gained a curve: the length of the longest file at every reading.

A length alone cannot tell "App.tsx grew 400 lines" from "a different file took the top spot" — the
second is what a split looks like, and it can leave the number almost unchanged. So the tool now
emits `longest.paths`, the holder's path index for index with `longest.points` (parsed optional,
and dropped whole if its length differs: a list one short pins every later name on the wrong day).
`holderGeom` in `repoHealthPlot.ts` cuts the curve into one run per holder:

- **Slots go to the newest holders.** Today's file is slot 0 on every repo; past four holders the
  OLDEST fold into ink, never a generated fifth hue.
- **A handover is marked only between two NAMED readings.** A reading with no name next to one with
  a name is not evidence the file changed, so it is an ink run and never a ring.
- The handover is a solid ring in the new holder's hue plus a thin ink step from the old holder's
  last point — solid because dashes mean a threshold on this sheet.
- No `paths` on the wire (older engine) ⇒ one ink run, and the caption says a new holder cannot be
  told from growth rather than drawing one colour as if it were one file.

The crosshair line names day · length · FILE · commit; the legend lists each holder with how many
readings it held. The tape (today's distribution) sits directly under the curve.

### `repoHealthWords.ts` — every sentence, under a test that bans verdicts

The tool's own test fails the build if "good", "bad", "healthy", "grade" or "should" appears in what
it writes. A phone screen is where that discipline is easiest to lose, and none of the ways to lose
it would fail a test living in `tools/`: an amber band, a chip reading "stale", a caption saying
"getting worse". So the phone's half of the wording is a module the phone's own test holds to the
same ban — extended with "worse", "better", "improve" and "regress", the comparatives a screen
reaches for that prose does not — and the sheet is left with no string literals to slip one into.
A second assertion checks the module's source never names `--warn`, `--dead`, `--limit` or `--ok`:
region 2 has no status to carry.

Region 2 added these, and three are worth recording:

- **`rankSentence` is the ONE conversion from a rank fraction to a percentile on this side of the
  wire.** `events.mjs` keeps its own `pct` to a single call site and its header says what two of
  them cost: every percentile in production printed `0th` for months because a second conversion
  existed and the tests exercised the copy production did not use. The wire therefore carries the
  rank as a fraction in [0,1] and this is the only place the phone turns one into a number a person
  reads. **A null rank returns the tool's own `reason` and never a `0th percentile`** — those are
  opposite claims: too little history to place the value, versus the lowest value ever recorded.
- **`tileAbsentWords` is four sentences, not one blank box.** The family read nothing on the latest
  day (the metric's own reason, quoted), the series holds no reading at all, the history is too
  short to draw a curve, and the value stands alone. Their next actions differ.
- **Absences that are sentences, one per case**: no tool in this repo and a desktop too old to say
  (both `@waterplane/shared`'s, beside the availability helper, because they are facts about the wire);
  `plot` absent versus `plot: null` versus an object, resolved through `repoHealthPlotAvailability`
  — **three states, and the third is not a shrug**, exactly as `hasRepoHealth` already worked; a
  family absent; fewer than two readings; behind HEAD in **commits, never days**; and a mixed
  `PREREG_VERSION`, where the charts are **still drawn** over the rows on disk with
  `mixedPlotWords` saying so. Refusing to draw a mixed series would remove the only view of the
  problem the band above it describes.
- **`engineLineWords` says "nothing was recognised here" in words, and reads it off the COUNTS.**
  It had a branch for an empty pack list that cannot happen — the always-on `common` pack is in
  every census — so what a repo with no recognised language actually printed was `packs common 0`,
  a figure a reader has to decode, while the tiles beside it said it properly ("no active pack
  reads this tree's source"). The state is now detected without the phone holding a copy of which
  pack is the always-on one: a pack with extensions activates only on files ending in one, so an
  active pack the census counted at **0** claims no extension at all, and every active pack at 0
  is a tree this engine read nothing of. The pack is still named — a reader has to see what WAS
  active — and the census legend goes with the figures it explained. Verified against
  `node tools/repohealth.mjs --root=~/code/smoke status`, which is exactly one pack at zero.
- **`areaRowWords` prefers the area's OWN reason to its own guess.** Two ways to have no
  `expected` were printing as one sentence: an area nobody has committed to yet (true, and one
  commit fixes it) and an area whose router description names no source group, where no commit can
  EVER be attributed and "no commit has touched this area yet" is false and invites waiting. The
  metric states which (`RepoHealthArea.reason`); the phone only ever sees the nulls. The numbers
  the area DOES have still print beside it — `ceiling` is a real reading of the tree even where
  nothing can be attributed.
- **A band in the stack is a source GROUP, not a package.** `packageStackWords` said "package"
  four times, from when the only tree this engine could read was this one and every band was a
  workspace. The bands are the engine's source groups — the top-level boundaries it derives at
  HEAD — and on this repo they include `tools`, `deploy` and `.`; on a Flutter or Kotlin tree not
  one of them is a package. The wire field is still called `packages` and that is not worth a
  migration; the card's title and its caption are what a reader is told they are looking at, and
  that has to be true.
- **The per-area panel has three states and two of them used to draw nothing.** `AreaSpread`
  returns `null` on an empty `areas` map, so a repo with no `<router>-*` convention — which is
  most repos on this desktop — got no chart, no chip and no sentence. The family unread on the
  latest day is one caption (`context.absent`); a family that WAS read and yielded no areas is a
  different one, and the tool states which in `context.areasAbsent`. Where even that is absent the
  panel still says there are no per-area readings and that the weight above is unaffected: a chart
  that is simply not there reads as a chart that failed.

### `setupRemedy.ts` grew the other region's verb: a reading is a question, never a brief

*Hand it to the agent* keeps its scope — setup findings only. A series row gets a different verb,
*ask the agent about this…*, through the same `onRemedy` path into the same send sheet, seeded by
`seriesRemedyPrompt`.

It is a different prompt because it answers a different kind of statement. A finding has a line
behind it, so "close it" is a coherent instruction. A reading has none, so the prompt **asks for an
explanation and a proposal and authorises no change**: *change no file, run no fix, commit nothing*,
and "this is an artefact of how it is measured" is named as a valid answer. A reading that arrives
on a phone and quietly starts an edit is the "nothing applies itself" failure one step further out
than the setup half — there is not even a finding to justify it.

The tool's **rank sentence and `detail` are quoted verbatim**, for the reason `remedyPrompt` quotes
a check's own `detail`: the window size, the day it opens, the denominator and the file names are
the only part that says what is actually being claimed, and a paraphrase of a measurement is a
measurement with the evidence removed. The sentence is passed *in* rather than rebuilt, so "quotes
it verbatim" is a property the test checks against an arbitrary string rather than two wordings
kept in step by hand. Nothing is sent by the tap.

## Moved out of skill `web-numbers` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

Same convention as above: *full original* is the skill's prior wording, verbatim.

### `ContextSheet.tsx` + `ContextGraph.tsx` + `contextPlot.ts` — the context window as a shape (full original)

- `ContextSheet.tsx` + `ContextGraph.tsx` + `contextPlot.ts` — the context window as a SHAPE, geometry
  and sentences pure and node-tested. **One y axis for every graph: 0 to 100% of the model's window**,
  never re-fitted to the data, falling back to tokens **while saying so**. Row spark: top =
  `autoCompactSetTok`. The TIME axis is piecewise
  and the break is DRAWN. Colours are VALIDATED, not chosen; there is a table twin.
  **ONE CONTROL GRAMMAR, shared with the all-sessions screen and written above both returns**: the
  head holds chrome only (back, re-read) · a body-changing choice is a `.ts-filter` row of LABELLED
  `.key` chips lit `.key.active`, directly above the first thing it changes · a
  section-scoped choice is `.ts-seg-chips` in that `.section-head` · a running verb says so in its own
  glyph, never `disabled`.
  **The context sheet has NO `show as` / `stack by` rows**: one
  chart view, areas ALWAYS stacked by token kind (flat only where the host sends no kinds), subagent
  lanes and the agents' spend band unchanged. The by-model stack lives on the all-sessions screen.
  **Long method prose FOLDS into `details.hint-more`; an ABSENCE never does** — a mean that is not
  drawn, a chip that is not offered, a section that cannot be answered, an outlined box standing for
  *nobody measured this*: `Unavailable.tsx`'s rule applied to prose. Restatements and reassurances are
  cut. `axisNote` is the
  caption, one per `windowFrom`: **`"config"` is ATTRIBUTED, never presented as a measurement** — it
  is what the backend's configuration STATES, not something anybody watched, and a local runner may
  hold less. The sheet is gated on derived `contextSeries`, not on the live gauge.
  *(2026-12-31: the charts below are now the cards of `packages/web/src/sessionCharts/`, in dollars, on one zoomable axis. A stacked
  fill by kind was dropped from both: 96% of either is cache reads, so the stack drew one colour, and the picked moment says the split in words.)*
  **CHARTS TOGETHER, then panels, then captions** — name → spend chart → context chart + summary + legends →
  agent lanes + readout + legend →
  composition strip → cost panel (one door) → expired cache → compactions → captions (truncated,
  `axisNote`, gaps, *where these numbers come from*). The three charts share one `makePlot` x axis,
  so a step in the grey band lines up with the agent bar that caused it; the
  panels used to be interleaved under "their" chart, which put prose between charts read together.
  Charts are NAMED (`.ctx-chart-title`).
  Every sheet prose `.empty` also carries
  `.ctx-note` — `.empty` sets no size, so a bare one rendered at the body's 15px between 12px lines.
  **`/compact` is ONE door, on the context chart's name**: it keeps the conversation
  and re-reads a summary of it, a fresh session keeps nothing, and the ledger six lines below already
  prices the last one at 168× what it cost. Drawn ONLY where `sessionCan(subject, "slash")` —
  `headerCmds.ts`'s bug verbatim — absent with its reason in TEXT, and **`costDoorsText(false)` is
  NULL**: a sentence naming a door that is not on the screen is the same lie in prose. Sent through
  `submitInput` with an ackId, aimed at the SUBJECT and never at the attached session.
  **TWO doors, one subject** (`ctxSid`; null = the attached session, cleared on close and by the
  header chip): a launcher row's cost tile is a CONTROL — `role="button"` + the stopPropagation
  PAIR (click AND the `pointerdown` that arms the row drag; a nested `<button>` is invalid inside
  the row) — and opens the graph for THAT row **without attaching it**, the series being read by id
  over HTTP. Its affordance is the tile's own EDGE: never the dotted underline (that mark is for a
  line of text, not a stack of two SVGs) and never a `title`.
  **A TOTAL IS NEVER PRINTED WITHOUT ITS SPLIT** — 96% of every token here is a cache read, so
  "16M spent" alone is out by two orders of magnitude on what somebody typed. `ContextSeriesDoc`'s
  `split`/`agentSplit` are `TokenTotals` from host `ctxlog.ts`'s SAME pass (`tokenTotal(split)` IS
  `usageTok`, tested — never a second tally), drawn by the SHARED `TokenComposition.tsx` so a kind
  cannot change hue between this screen and the all-sessions one. **`split.turns` is REQUESTS, not
  prompts** (the outline's `turns` stays what it is): `cacheReading` divides by it on both screens.
  The bar folds the agents IN and says how much (`splitNote().lead`). Absent, never
  zeros. `cacheReading(t, "session")` re-words the mean's caveat and drops the advice — the corpus
  wording points at this very screen, and the cost panel above already has the buttons.
  **The all-sessions screen stacks by model too, and its repo bars always do.** `MixSeries` grew a
  value ACCESSOR so `stacks`/`stackAreas` serve kinds, models and agent COUNTS from one
  implementation; **the readout and the legend follow the split** (a model stack under a kind legend
  is four correct bands wearing four wrong names). Repo bars carry their model split inside their own
  length — the answer to why equal-token repos differ in cost. One `ModelLegend` for all three, and
  the chip row SCROLLS rather than wraps.
  **The row's spend chip is MONEY, the sheet's headline leads with the same figure** (why, and
  `costChip`/`costText`'s rules: `shared`'s `sessioncost.ts`): the chip is
  `costChip(spark.costUsd) ?? usageChip(spark.usageTok) ?? fmtTokensFine(end)`, every rung ABSENT
  rather than zero, so an unpriced model or an older host lands on the row that shipped before.
  Tokens move into the title with `costText`. The curve stays in tokens — a second axis in dollars is the same shape twice.
  **The two areas STACK by token kind, and a third chart counts the fan-out.** `stackBands` is the
  geometry, and four rules hold it: the LINE stays and the stack's top edge IS it · the context chart stacks only the three
  kinds that ARE context (output is not in the window until the turn after) · the spend chart stacks
  `cum`, never a cumsum of `kinds` over THINNED samples · bands in palette order, bottom first,
  accumulated in VALUE space. **A model's hue is FIXED app-wide by family** (`modelHue.ts`; the tail
  is ONE grey band), never a volume rank. **A band with nothing in it is dropped, and so is its legend entry**
  (the table spans the conversation AND its agents). **Subagents are SWIM LANES on the same axis**
  (`agentLanes`): one bar per agent from `at` to `endAt`, first-fit packed in PIXELS (the axis is
  piecewise) into the fewest lanes, coloured by `modelSlots`, dearest outlined in ink and the PICKED bar ringed in `--accent`
  (two ink outlines read as two dearest), a tap answering in a
  TEXT line under the strip (`agentReadout`). A `running` agent (host: the live session's own
  running-agent list, never the log's last write) runs to the right edge and FADES there, is out of
  the median, and is concurrent with everything after it. Their SPEND is the grey band on the spend chart
  (`agentSpendBand` over the host's `agentCum`, step-held, top edge = the dashed total; absent ⇒ the
  gap as before), and the row spark draws `agentEnv` as a faint area BEHIND the line, clamped at the
  axis top. An undated agent is in the totals and off the chart, and `agentUndatedText` SAYS so in
  the open. **Prose splits `{lead, more}`** (`spendNote`, `splitNote`): the lead is only absences
  and where-the-agents-are; method folds.
  **The `Expired cache` panel is what the GAPS cost** — beside the compaction panel because the two
  are the same kind of fact (money no prompt asked for) and easy to confuse: compacting rebuilds a
  window somebody threw away, this rebuilds one that went cold. One sentence from
  `shared/sessioncost.ts`, drawn only when it happened (there is no zero row — "you never left this
  session overnight" is not news), and the same wording appears on the all-sessions screen under the
  whole-corpus cut ONLY, beside the unpriced and fast-mode clauses. **A rebuild is not drawn on any
  chart** (the window does not move, and the two event colours are a validated pair) — in the values
  view it wears the INK dot, never the usage-limit red, which would claim the account refused a
  request.
  **`CompactionPanel` is what the ticks DID** — two rows split by trigger, tokens AND money on each
  side (a cache read against a cache write differ up to 20× in price, so the counts alone are not a
  ratio). **`compactionMethodText()` FOLDS** into a `hint-more` disclosure — four sentences of method
  under two numbers already on the rows — kept, never deleted: it is why the ratio errs against
  compacting. The sentences' own rules (never-spent saving, `saved 0` refused, `compactionWindowText`,
  `unmeasured`) are `shared`'s `sessioncost.ts`; here `compactionWindowText` sits DIRECTLY under the
  multiple.

### `RepoHealthTiles.tsx` + `RepoHealthLongest.tsx` + `repoHealthPlot.ts` + `repoHealthWords.ts` — the series as charts (full original)

- `RepoHealthTiles.tsx` + `RepoHealthLongest.tsx` + `RepoHealthTable.tsx` + `repoHealthPlot.ts` + `repoHealthWords.ts` — **the repo-health series as
  charts, in `SetupSheet.tsx`'s region 2** (the sheet itself ⇒ `web-work`). Hand-rolled SVG on
  the `ContextGraph`/`contextPlot` pattern, **no charting library**: geometry pure in the `.ts`,
  paint in the `.tsx`, every sentence in the words module. **The TOOL states, you draw** —
  `repoHealthPlot.ts` has NO imports and `repoHealthPlot.test.mjs` asserts BY TEXT that it cannot
  name a percentile, rank, slope, median, regression or `.sort()` (the guard shape
  `tools/repohealth.test.mjs` uses on `judge.mjs`); a number a chart wants is added to the TOOL.
  **Six stat tiles** (`size.p95`, `retouch.rate` **with its denominator beside it**,
  `hatches.perKloc`, `context.claudeMdChars`, `context.descChars`, `untested.count`) — so the VALUE is the answer and a tile whose curve cannot
  be drawn still prints its number. Full-width ~32px sparkline, **ink at reduced opacity, end dot in
  `--accent` ringed in `var(--panel)` — never `--ctx-series`**, which means "this conversation's
  tokens" everywhere else and would claim the wrong entity. **x is the READING INDEX, not the
  calendar** (a 57-day hole would empty two thirds of every tile) and the caption says so — the
  **day ticks are the days AT three positions in reading order** (`indexTicks`, `want` with NO
  default: how many labels fit is the caller's fact), so the middle label is the middle READING and
  not the middle of the span; **a null
  CUTS the line** — never interpolated, never at zero — a lone reading is a dot and a lone stack
  column a hairline; **a flat series draws at MID-height**, because `(v-lo)/(hi-lo)` is 0/0 and
  paints `NaN`; **y is fitted per series** (six units, no shared axis) except the stack and the
  dumbbell, which are zero-based magnitudes — and **both fitted bounds are PRINTED up the left**
  (`hiY`/`loY` = `py(hi)`/`py(lo)`, so a label lands on the line it names; one label for a flat
  series, since two identical numbers on two edges read as a span), because an unlabelled fitted
  axis reads as a zero-based one and every rise on it looks like a doubling. **Crosshair: the
  INDEX is state and the pixels are derived each render** — held as coordinates it outlives a
  rotation and the ring then marks a different point than the words name; it snaps only to drawn
  readings (holes are not in `pts`), and **its answer is a TEXT LINE under the chart** carrying day
  · value · `sha7`, never a floating box. **On touch, lifting does not clear it** (`pointerleave`
  fires when a touch pointer is destroyed, so one handler for both wipes the answer as the finger
  moves off it) — `clearsOnLeave` is mouse-only, `pointercancel` RESTORES the pick the gesture
  began with (a vertical scroll over a tile fires down-then-cancel and would otherwise re-pick
  every chart it passed), and a second touch on the chosen reading lets go. This line is the ONLY
  route to a past day's figure here — there is no values table as `ContextChart` has — so it is
  always present and says how to use it. **Always-on weight = two stacked bands** in
  `TokenComposition.tsx`'s validated `SLOT`, top edge = the total, two-entry legend: the one chart
  here that prints a total, so it prints the split in the same mark; bands accumulate in VALUE space
  and a column any band is missing is a hole in EVERY band. **Per-area `expected → ceiling`
  dumbbell**, latest reading, ONE x scale (the comparison is between areas); `subs: 0` is one
  number, not a zero-length bar. **Magnitudes in the OPEN, never behind a fold** — lines by package
  as a STACK over time (top edge = the whole tree), source files and production deps as curves with
  **no rank and no slope beside them** (nothing compares them to anything, and a tile's clothes
  invite a reading nobody took), the longest-files tape as columns in the tool's order; **p95 and
  the longest file are WORDS, not rules**, since a dash means a threshold on every other chart
  here. `RepoHealthTable.tsx` prints the same figures as TEXT — last 14 readings, oldest first so a
  row runs the direction the pixels above it do, packages folded by the same `foldPartSeries` the
  stack uses — because two band hues are under 3:1 on light and a crosshair answers for ONE day.
  **No *open the drawn page* button**: `.claude/outbox/repohealth.html` is still written and still
  the better read on a desktop, but every card on it is on this sheet, so it is a SENTENCE naming
  the full path (`drawnPageWords`) and not a control offering a second surface. **Every metric
  carries a `?`** (`HintChip.tsx` → `showHint`, ids `repohealth.<series key>` in the shared
  catalog): one explanation per subject, reachable by chip and by long press, never a second copy of
  the words — and a missing entry is a failing test in `tools/repohealth.test.mjs` (text match) plus
  a scan for `<HintChip id="…">` / `hint="…"` in `packages/shared/test/hints.test.mjs`, because a chip with no def
  renders NOTHING and five explained tiles beside a bare sixth read as "that one is obvious". **No
  coloured band, zone, grade or red region anywhere, and no `--warn`/`--dead`**: the slope is a
  glyph in `currentColor` with its word beside it, because rising LOC and rising hatches are
  opposite news. Four validated slots, **never a generated fifth** — `foldParts` folds the tail into
  one hueless band, and a slot follows the ENTITY, not its size today. **Measured width prop**, like
  `ContextChart`, via a CALLBACK ref (the box is conditional and the read async, so a `[]`-deps
  effect leaves width at 0 for the life of the sheet). **Not plotted, and said so with the reason**:
  tripwires (events, not series), the path lists (top three ride in the row's `detail`), and
  `dups.pairsPerKloc`/`cochange`, which the tool reads with NO rank — a curve would invite one.
  **The longest file LEADS the region** (`RepoHealthLongest.tsx`): its length over the series with
  the tool's per-reading `longest.paths`, one run per HOLDER via `holderGeom` — **slots go to the
  NEWEST holders** (today's file is always slot 0; past four the oldest fold to ink), a hole cuts a
  run, and a handover is a solid ring in the new hue plus a thin ink step, **only between two NAMED
  readings** (a missing name is not the file changing). No `paths` on the wire ⇒ one ink run and the
  caption says a new holder cannot be told from growth. Today's tape sits under it.
  `repoHealthWords.ts` is under a test banning verdict words AND status tokens: **`rankSentence` is
  the ONE fraction→percentile conversion on this side** and **a null rank returns the tool's own reason, never a `0th`**; absences are a sentence
  each — a family absent, under 2 readings, `plot` absent vs `null` vs an object
  (`repoHealthPlotAvailability`, three states), and a mixed `PREREG_VERSION`, where the charts are
  **still drawn** over the rows on disk while saying so, because refusing removes the only view of
  the problem. **Every reading says WHOSE it is, once per group as a heading, never a badge per
  tile**: the engine's (`source: "central"`, worded with `BRAND.displayName`) and the repo's own
  (`plot.own`, `RepoHealthOwn.tsx`, `ownShow`'s three states): the repo's `means` on its tile, its
  direction ATTRIBUTED to the repo, never the sheet's verdict; no `own` block on the wire says
  nothing (absent ≠ declares none); a repo declaring nothing gets ONE line naming the file.

### `TokenStatsSheet.tsx` + `usageCut.ts` — the token ledger screen (full original)

- `TokenStatsSheet.tsx` + `TokenInsights.tsx` + `statsInsights.ts` + `statsPlot.ts` + `usageCut.ts` + `guests.ts` — **now `extensions/token-stats/web/`** (token-stats-architecture.md; plot + strip in `kit/chart/`). **SEVERAL ledgers, never one number.** A SOURCE PICKER (not a
  filter ⇒ **no counts on the chips**): Claude's, plus one chip per CONTRIBUTED ledger view — an
  extension's `ledgerViews` (`LedgerViewDef`, `@waterplane/sdk`; `guests.ts`), each drawn only when
  its `hasData` says the host answered with something in it, else pixel-identical; never greyed;
  resets each open. The sheet reads `/api/tokenstats/<id>`, caches it under the id, and LENDS the
  view its widgets (`LedgerViewParts`); the guest's "All backends" card is its `summary`, totalled
  and split HERE. **The docs never meet in one reducer** — different accounting, so a merged total
  is the most convincing wrong number here.
  **ONE STICKY SPAN for every box** (`span.ts`, R-usage-025, web.md); only the compact NOW block
  above it is unfiltered. Calendar spans are CALENDAR days; what cannot be cut says so. Charts
  measure the CONTENT box.
  Insights (`statsInsights.ts`) are ABSENT unless measured and large, never a control; costliest
  conversations are drawn IN MONEY. `LimitWindows`' refresh carries the WORD *re-read*. **`TableView` takes the
  window CUT** — the twin once printed ALL-TIME lists under a live-window heading.
  A contributed view owns its document's rules (its README); the sheet's rule it inherits is **no
  price it cannot source** — `pricing.ts` is claude's table. The limit windows carry a CHART of the kept readings (`UsageSpark`) —
  not a sparkline: 40px of unlabelled shape was read as one, its breaks meaningless. So the 0–100 axis is **fixed,
  never fitted** AND **labelled on all three rules** (an unlabelled fixed axis reads as a fitted
  one), there is a **time axis** under it (weekday only where it crosses midnight, or the labels
  collide), and the reading under your finger is a **text line under the chart** on
  `RepoHealthTiles.tsx`'s crosshair rules — the selection is the reading's own TIMESTAMP, since this
  series grows at its end. **A gap is CUT, a rollover is CUT and drawn, and `usageMarksText` names
  each mark ONLY where it was drawn.** A rollover is two signals, never the scraped reset alone:
  the instant moved past `RESET_EPS_MS` (now `shared/burn.ts`; the CLI prints a wall-clock MINUTE and recomputes it as the
  window slides, so `!==` marked dozens of rollovers that never happened), **or the figure FELL past
  `DROP_EPS_PCT`** — the reading taken as a window rolls names no reset at all, so the instants
  either side are compared against an unknown, and inside one window the count only goes up. The
  burn rate / "full around" projection is **absent** rather than approximate. The per-day chart has
  `total` / `mix` / `share` — `share` is the only reading that moves when the total does not — plus a
  **7-day mean over CALENDAR days, computed over the whole series then clipped**. The time series
  are **columns or an area** (separate chips): an area is drawn only over the GAP-FILLED series
  (`fillSeries`/`fillMix`; measured zeros), a normalized stack stays **cut** at an empty bucket, and a
  window too wide loses the chip rather than dimming it (web.md). `Per hour` is the
  same chart with `stepMs`; the clock face is **categorical, all 24 slots drawn**. `LimitWindows` leads because only those two percentages have a CLOCK on them.
  **The hero never appears without the split.** Prices exist on the CLAUDE view
  ONLY and always as a labelled COUNTERFACTUAL off one dated table. A week is a WINDOW you step
  through; inside one week gaps are FILLED, and the cumulative line stops at TODAY.
  **Two KINDS of span, one control**: a live rate-limit window or calendar days. `usageCut.ts` is
  the live cut, pure and
  node-tested: a window is `resetAt − len`, and because the finest bucket on record is a `TokenHour`
  the cut **starts at the NEAREST hour to the instant the window opened (`windowStartHour`, shared —
  ONE helper for every window edge, host fold and phone alike) and SAYS which way it errs** (`cutSpan`,
  `leadClause`: first hour counted whole / first minutes left out) — exact about a stated span, never
  approximate about the window. The floor it replaced counted 59 min of last week into a Thu 18:59
  week (≈ 4 pts on a 35% meter).
  **Three refusals, three sentences, never a zero** (`cutRefusalText`): no reset instant · the
  reading's window ALREADY RESET (a real scrape describing the previous five hours is the dangerous
  one) · the hour record does not reach back. A refused window has **no chip**. The cut carries
  tokens, cost and a model split (host `TokenHour.byModel`, `modelSplit` false on an older host ⇒ a
  sentence, and **one EMPTY split is a quiet hour, not an old daemon**); it carries **no repos and no
  conversation count** — an hour bucket has neither — so under a window *By repo* is the host's cost
  window (a sentence while unread or 404) and the hero counts TURNS. `WindowTiles` is its own four tiles, not `Tiles` filtered: four of
  those six are facts about the corpus. **One `windowCut` call feeds both** the figure under the
  limit bar (`WindowUsed`, a full-width button — a figure on a control is a filter) and the chip's
  cut.
  **And every window BEFORE this one is a BOX** (`WindowHeats`/`WindowHeat`/`WindowStep`,
  `usageCut.ts`'s `windowSpecs`/`windowGrid`/`seriesCut`/`heatFrac`/`heatStep`, host
  `GET /api/tokenwindows`): 3% of a window has nothing to compare it against; the
  only history was a 24-hour strip of scraped PERCENTAGES. **The host folds them**
  — the document ships a fortnight of hours, so this side can cut the window running now and nothing
  older — but **the GRID goes UP** (`anchor` is the scraped reset, `lenMs` is `LIVE_WINDOWS`'), so the
  two windows' semantics stay in one table here. **The hour rule is repeated, never re-decided**: a
  cell is `[windowStartHour(opened), windowStartHour(reset))`, so cell 0 and the line under the limit
  bar cannot be two numbers about one five hours, and neighbours TILE — every hour in one box. **A window that ran nothing is a real empty box; one the
  record does not reach is an OUTLINE** (`oldestHour` tells them apart, and the grid ENDS at the
  record rather than drawing unknowns back to the epoch). **TWO grids, never one scale** (a week holds
  ~34 five-hour windows), each legend naming its own busiest box; the ramp is **one hue at five
  alphas off `--accent-rgb`**, never the categorical `--chart-*` slots (those mean identity), and
  **square-rooted** with the caption saying so. A tap is the same `{id, back}` the stepper writes —
  ONE idea of what is selected — and **both ends of the stepper are SENTENCES** (nothing newer has
  happened · the record stops here), never a dimmed arrow. A past window is the SAME `WindowCut`, so
  `cutSpan` counts to its own reset rather than "to now" and the tiles swap *Resets in* for *Ran
  until*; **`hours` is OPTIONAL on a cut now** (absent = the host folded it, never "there were none")
  and `isCut` keys on `openedAt`. An older host answers nothing and the screen is pixel-identical.

### `RepoHealthMags.tsx` + `RepoHealthOwn.tsx` — magnitudes and the repo's own readings

`RepoHealthMags.tsx` was split out of `RepoHealthTiles.tsx` past the 900-line cap along the line the sheet draws: the tiles are
READINGS (a value against its own past, with a percentile and a slope), the magnitudes are not (a size, a split of a whole,
a distribution of one day). Captions split the same way, `repoHealthWords.ts` and `repoHealthStackWords.ts`. The geometry is
still `repoHealthPlot.ts` and the stack is still the tiles' `StackChart`: two implementations of "a stack whose top edge is the
total" would disagree about a hole in a band. `RepoHealthOwn.tsx` draws a repo's OWN readings under the engine's, with the
provenance said once in the heading (`ownShow`'s three states), using the same `SeriesTile`.

`RepoHealthTiles.tsx` was split again: `RepoHealthChartKit.tsx` holds the shared marks (curve ink, `XAxis`, `Crosshair`, `gutterFor`, `plotX`; the tiles re-export them), `RepoHealthStack.tsx` the one `StackChart` and `WeightStack` (a stack whose top edge is the total), and `RepoHealthWeight.tsx` the per-area `AreaSpread` dumbbell and the `WeightCard`.

### `HealthIndexChart.tsx` + `HealthIndexSection.tsx` + `healthIndexWords.ts` — the health score on the phone

One weekly number out of 100 against fixed good values (`shared/healthindex.ts` is the one layer that takes a side and owns
the arithmetic, the cap and the alerts), its trend, its line over weeks and the picked week's five entry scores with what
each added — always in the open. `healthIndexWords.ts` is pure (`healthIndexWords.test.mjs`): it rounds what the wire carries,
turns it into pixels and words it; it computes no index, move or percentile. `HealthIndexChart.tsx` paints a handed
`HealthIndexResponse` and reaches no socket (the phone fetches it in `HealthIndexSection.tsx`, the VS Code panel derives it
from the series file). Ink curve, accent end dot ringed in the panel colour, fixed 0-100 axis labelled on every rule; the one
colour is the alerts' (`--dead` severe, `--warn` warn) with icon and level in words. `onAsk` is a slot for the week's subject,
not a send path. Absent `healthIndex` on a RepoTarget draws NO chip, never `Health 0`.

### `TurnCostCard.tsx` + `TermCostStrip.tsx` + `lastTurnCost.ts` + `turnMix.ts` + `NextTurnCost.tsx` — per-turn cost

`TurnCostCard.tsx` is ONE component for both views: `CostFold` (one-line head, which prompt, chevron, the card under it) and
`TurnCost` (the card). The reader draws a fold under every turn; `TermCostStrip.tsx` draws the newest turn WITH figures under
the terminal in exactly two fixed heights (a resize repaints the whole PTY screen), found once stays found for the session,
and it reads the same IndexedDB transcript copy the reader seeds from, refreshed by the turn-end `prefetchTranscript`, never
per PTY byte. `lastTurnCost.ts` (pure) picks which turn the strip speaks for and says which prompt; a turn has FIGURES when
there is a price, a context reading, a token split or a model, else the strip is absent, never a row of zeros. `turnMix.ts`
makes the model donut and subagent chips as data; a model's hue is FIXED app-wide (`modelHue.ts`: four family slots and one
grey tail). `NextTurnCost.tsx` (the next turn against a fresh session: a reading, never a gate) is shared with the VS Code
session view; a shell with no doors passes `noDoors`.

### `BudgetField.tsx` + `SessionBudgetSheet.tsx` + `budgetInput.ts` — the session budget

`budgetInput.ts` (pure, `budgetInput.test.mjs`) is top-level because three screens that are not the feature draw the field
(Send sheet, launch ask, context sheet panel) and a top-level module may not import a feature. It owns only what the host
cannot say: how a typed string becomes a cap (four units, dollars first, with presets) and the calibration as a sentence;
every verdict figure is `@waterplane/shared`'s (`sessionBudgetText`, `sessionBudgetChip`, `sessionBudgetLabel`,
`sessionBudgetUnknownText`). `features/sessionBudget/SessionBudgetSheet.tsx` sets, changes or clears ONE session's cap in the
Settings screen's layout: with no valid cap typed the set button is ABSENT and a sentence stands in its place, clear is a
`ConfirmButton`, and "Set" is said only when the desktop answers with the cap (`budgetConfirmed`).

### `kit/chart/chartWords.ts` — one line under every scrubbable chart

The text under a chart before a finger is on it. It was spelled three ways on screens read one after another ("touch the chart
for the reading under your finger", "drag across the curve for a day's reading", "drag across the chart to read a value"),
which reads as three gestures for one; `SCRUB_HINT` is now the one wording. Pure and import-free so the repo-health words can
re-export it under `node --test`, and an extension reaches it through `@waterplane/kit`.

## Modules the `web-work` skill names that this file never covered (2026-10-17)

### `backlogFilter/runAgain.ts` — the `run it again` verb and `requeuedWords`

> Now `runAgainState` in `backlogFilter.ts` ([what lives where](../backlog-architecture.md)). Kept for the reasons.

Part of the `backlogFilter.ts` barrel (pure, `.ts` specifiers so `node --test` loads it off the source). It holds the
`runAgain*` family (`runAgainState`, `runAgainEligible`, `runAgainIds`, the label/note/toast words) and `requeuedWords`.
A backlog has two kinds of dead row: a one-off stuck on its CLOCK (*drop the clock* takes the instant off) and a row that
simply FAILED, which is terminal and has no clock; `run it again` is the second verb. The full rules are in the
*`drop the clock` and `run it again`* section above.

### `shared/schedule/schedfire.ts` + `schedhorizon.ts` — fire instant and horizon buckets

Slices of the shared `schedule.ts` barrel (import the barrel, never a slice). `schedfire.ts`: `nextFireAt` (the next instant
a rule fires, strictly after `after`, null when it never will again; the weekly search walks candidate anchor days, not fire
days, because a negative offset lands the fire on the previous evening) and `isStandingSchedule` / `SPENT_ONCE_TEXT`.
`schedhorizon.ts`: `horizonBucket` / `horizonLead` / `HORIZON_LABEL`, the schedules chip's count bucketed by how far out it
is ("7 scheduled" means opposite things whether all seven fire tonight or the next is a fortnight away); the chip and the
sheet's list call the same function so the tap opens what the number counted.


## Modules described for the skill grooming (2026-10-29)

The 2026-10-29 fact-check of the `web-*` skills named these modules for the first time. Each
skill line points here; the module's own header holds the rest.

- `annAutoRead.ts` (annotator) — reading a finished mark's words ON THE PHONE, the DOM half
  (the plan is `annReadPlan.ts`). Only when an enabled text-in-marks extension offers a reader:
  the area is cut from the CLEAN picture with every blur already applied (a redacted word is never
  read back), and the answer lands only while the mark's words are not yet the person's — typed
  words always win (R-images-015). No host or cloud call reads a band.
- `annOcr.ts` (annotator) — "Text only": the whole picture read on the DESKTOP
  (`POST /api/host/ocr`, host `ocrlocal.ts`), shown for editing, and only the words sent — for a
  photo where the error message must travel and the face must not.
- `useAutoPlace.ts` (annotator) — where an `auto` toolbar goes for a picture: it measures the
  body (bar + picture, the same box on either side, so the choice cannot feed its own input)
  against the canvas's own size.
- `collageName.ts` — the combined image's file name carries the column count
  (`combined-N-screens-Kacross.jpg`), because the upload width cap is per SCREEN and must scale
  with the columns: four screenshots across at 1080 px left each panel ~260 px (2026-10-25). The
  name is the one fact that survives the annotator into the upload path, so renaming the file
  silently re-caps the collage. `collageName.test.mjs`.
- `screenSweep.ts` (`core/term/`) — the offline terminal of every session, not only the attached
  one: `ptyTail.ts` saves the on-screen session live and this sweep the rest, so a session started
  at the desk is not "nothing cached" in a dead zone.
- `bgFresh.ts` (`core/term/`) — what the open terminal does while the app is HIDDEN: a per-device,
  never-synced dial (`live`, every N ms re-attach-and-save, `off`). Streaming every redraw to a
  hidden page was most of a phone's battery; the dial trades that against R-offline-002 (the last
  screen readable offline is the last one saved). Pure half; wiring in `useTermFeed.ts`/`ws.ts`.
- `useCachedTranscript.ts` (`core/session/`) — when this phone last saved a session's transcript:
  the terminal's offline card offers the reader instead of "nothing cached" for a session this
  phone never attached. Asked only while offline with an empty grid.
- `nextFire.ts` (`backlogFilter/`) — what backlog auto starts next: ONE predicate behind the
  backlog's `▶ next` mark and the Automation sheet's "N rows will start when free", so the two
  screens never hold two copies of the edge. `useBacklogCuts.ts` computes `nextFireIds` from it.
- `calledOff.ts` (`backlogFilter/`) — a row CALLED OFF is not a row that FAILED. The wire keeps a
  cancelled intent at `failed` for older phones with `BacklogItem.calledOff`; read raw, every
  call-off drew as a red failure, counted as work needing you, and offered run-again. `isFailedRow`,
  `statusBucket` (call-offs count with `done`) and `refireOffered` are the one edge.
- `CliHealthSettings.tsx` (`features/cliHealth/`) — the Tools rack's first door: the CLI health
  board, toned by the rollup so a broken heuristic is visible from Settings too.
- `PrCard.tsx` — the PR card in `GitView` for a repo in PR mode: above history, push reads
  *Push & open PR*, and Merge is never greyed — the host's `blockedBy` sentence shows on tap.
  Every forge call is the host's (`prs.ts`, `forge/`).
- `alwaysOnPlot.ts` — the always-on strip's geometry and words under the setup sheet's
  `context-weight` row: where the characters carried on every turn go, coloured by what the
  threshold does with them (counted, listed beside, or this desktop's own). It takes the SAME
  scopes the chip filter shows. `AlwaysOnRows.tsx` paints it; `alwaysOnPlot.test.mjs`.
- `firstBars.ts` (extension `token-stats/web/`) — the first-request strip on the
  costliest-conversations rows: every bar on ONE scale (the largest measured first request is
  full width) so rows compare by eye; never against a conversation's own total (millions with
  cache reads would make it a hairline); absent or zero draws nothing.
- `repoHealthWeeks.ts` — the region's "weeks" x axis: one point per ISO week, that week's LAST
  day, the same rule as the health index's `healthWeeks`, so a week reads the same on the score
  and every tile.
- `repoHealthTileGeom.ts` — the tiles grid's two pure decisions: which tile is open, and the area
  wash under a tile's curve (kept out of the import-free `repoHealthPlot.ts`).
- `repoHealthTileWords.ts` — the tiles grid's own words (fold verb, toggle name, per-area
  absences), under the same verdict-word ban as `repoHealthWords.ts`.

### The Apps screen as three steps per app — `appSteps.ts`, `AppsSheet.tsx`, `AppsHistory.tsx`, `useInstallCaps.ts` (2026-11-01)

> **Replaced on 2026-12-28** by one list and one page per app: [android-apps-architecture.md](../android-apps-architecture.md#0-the-screen-today-one-list-one-page-per-app-2026-12-28). Kept for the reasoning; the files named here are gone.

> **Since the android-apps extension (2026-11-01):** the Apps screen, its install log and the readiness view live in `packages/extensions/android-apps` ([android-apps-architecture.md](../android-apps-architecture.md)); core keeps only the `appsDoor` and the download side. The extension owns the log over plugin methods (no core `install.*` messages, no core log store); the rules below carry over to it.

The owner, who wrote every piece of it, could not tell from the Apps screen whether an app updates itself, and a driven repo's agent told them it could not (R-apk-020, R-apk-021). The chain — a build button whose APK is collected into the outbox, the repo's auto-download rule, install access, the per-app switch, the first install having come from waterplane — was spread over the Build sheet, Downloads › rules, four tabs here (*ready*, *apps*, *setup*, *installed*) and the repo's setup sheet, and one thing went by a dozen names (build, artifact, output, file, download, pull, fetch, auto-install, quietly, ready, setup).

So the screen is one card per app, in three steps a person asks in order: does the desktop **build** it, does it **download** to this phone by itself, does it **install** by itself. `appSteps.ts` words `appReady.ts`'s checklist as those steps, the headline and the one fix for the first step that stops; the card puts that fix on a button — including turning the repo's download rule on in place, which used to need Downloads › rules. The switch is one button with one name (*install by itself*), and turning it on also turns the repo's downloads on when they are known off: two settings that only ever make sense together, set by one tap that says both. The rule write merges onto the rule the phone READ (`pull.get`) and refuses to write defaults over an unread one — its patterns are typed words.

Removed: the *setup* tab (it IS the card now), the *ready* tab (a filter chip, *waiting to install · N*, whose number and rows are one `appsCut`), the fold-away list of quiet-install rules (each card states the ones that apply to it), and the row tap that flipped the switch without saying so. The install log is the *history* tab, moved whole into `AppsHistory.tsx`. The native-shell reads (`installStatus`, `installSources`) moved into `useInstallCaps.ts`: they ask the phone, not the host, and the hand-rolled-read ratchet (`webshapemarkup.test.mjs`) counts files that call the host.

## A repo shown under another name — `RepoShownAs.tsx`, `reponames.ts` (2026-11-04)

The product is called waterplane and its folder kept an older name, so the phone — tabs, launcher, *Start …* — said the old name everywhere. Moving the folder is the riskier fix (discovery would list both, every stored path and vault entry names it), so a repo gets a **display name** instead: `RepoTarget.displayName`, absent = the folder's.

**Where it is set.** In that repo's own "⋯" menu, *shown as…* (`core/launcher/RepoShownAs.tsx`) — per repo, so not in Settings. The field starts as the stored name (never seeded), only *save* writes (`PUT /api/repodisplayname`), a refused name (too long, a line break) is said in words and the typed words stay, and words typed but not saved are kept per repo for the life of the page (`DRAFTS`: a closed menu must not delete the last copy). *use "<folder>"* puts the folder name back. The write is the clone's PRIMARY checkout only; every worktree of the clone carries the same name, set in `repos.ts`' scan from `host/reponames.ts` (`<state dir>/repo-names.json`, keyed by realpath).

**What it changes — words only.** `repoLabel` (folder name, `· where` for a twin) stays the KEY: launcher groups, folds, focus, filters, `?repo=`, the repo colour (a hash of the folder name) and the tab's `repo` all still read it. `repoShown` / `withShownName` / `m.shownOf` / `sessionTabs.shownRepo` are the only wordings to print. A stored session title leads with the folder name (`usmc · main`) and is never rewritten: it is reworded when DRAWN (`shownTitleOf`, `shownTitleIn`) — the session header, the tab whose label is the repo, the Start sheet — and when a push is SENT (`shownTitleForCwd`, off the last scan). `createOp`'s title stays the folder's.

**Search finds either name**: the launcher's quick filter and `askRepoRows` match the folder name and the display name (`repoNameMatches`).

**Not done by anything but a tap.** No migration, no default and no "looks like the product's name" guess writes a name; a new desktop has none. Passive tokens are refused the route by default (`passive.ts`). Stats screens that label by the ledger's own repo label (token stats) still say the folder name: their label is the ledger's key.

## The strip's readings over time — `linkSeries.ts`, `linkSeriesStore.ts`, `NetHealthCharts.tsx` (2026-11-06)

The owner's rule: everything the connection strip shows small has meaningfully more behind its tap.
The link store could not serve that, because it keeps 90 pings and running totals, so "when, how long,
on what" had no data. `linkSeriesStore.ts` keeps one row a minute in IDB `linkseries` for 30 days;
IndexedDB because localStorage is shared with the send outbox. It has no timer: a row rolls when
something is noted and is written when the minute turns or the page goes out of sight. A minute with
no row is NOT MEASURED, a phone in a pocket, drawn as its own mark and never as zero or offline.
Drops are runs of adjacent minutes holding a no-socket probe, so one is never stretched across a
pocket. Bytes carry their source (`noteTraffic`'s third argument) because a total without a split
cannot answer "on what". The sheet's landing is taken twice: the charts arrive after the first scroll
and push the target down.

## What opens over a started session — `core/launch/afterStart.ts` (2026-11-23)

A repo's set-up page opens over the session a person just started, and the start must stay exactly the start it was. So `openRepoWith` and `openCwd` hand a wish over AFTER the op is queued and the pending screen asked for; a deferred start (launch ask, hosted notice) carries it in its own resumption and a cancelled one drops it. The wish waits on the pending screen and is judged on the first other screen: the session that create became, with no sheet over it, or nothing (`afterStartStep`). Opened on the pending screen instead it flashed and vanished, because the create's ack focuses the session and `attach` closes any sheet; it would also cover a refusal. Core decides WHEN, the feature decides WHETHER (`offerRepoSetup`: not in the demo, not on a child's device, with a link, once per page load).

# Web notes — chrome

_Moved verbatim out of [web.md](../../web.md) (theme, routing and Back, link store, header and session tabs, update banner, launcher, close sheet). Old deep links: see the index there._

- **The header collapse toggle is gone (2026-10-07).** `headerCollapsed` (the right-most
  `ChevronsDownUp` button, folding the header to one row) was removed at the owner's ask: the
  terminal corner group's full-screen button does the same job better — it hides the whole chrome,
  keeps the special-key row, and is drawn on both surfaces. Mentions of `headerCollapsed` above are
  history. A stale `waterplane.headerCollapsed = "1"` on a phone is simply no longer read.
- **The `?` chip asks once, then may go (2026-10-07).** `HintToggle` is on the launcher BAR
  (it was inside the nav menu); in a session, explain mode is the ☰ menu's Help line (2027-01-01). The first time explain mode is LEFT,
  `HintLayer` asks *keep the ? button?* — asked on leaving because only then does the person know
  what it does. "remove it" sets `hintChip = "hidden"` and the one component renders nothing in both
  headers; the backdrop answers nothing (asked again, like a hint card). Settings has the switch back
  (`hints-chip`) and **`ui-reset`**: deletes `UI_RESET_KEYS` (device look only — theme, sizes,
  zooms, strips, tabs, layout switches, the chip; never words or a synced choice, pinned by
  `storage.test.mjs`) and reloads, behind `askConfirm`.
- `giveups.ts` — **deleted.** It was a named ledger of the sends that gave up, built because a count
  of dead prompts pointed at nothing. A `failed` queue row is now kept in full and triaged in Activity;
  why, and how the old ledger is migrated once, is under *`giveups.ts`, deleted* and *The queue stopped
  owning the work (stage 6)* below. What still holds of that round is the counter and the host side:
  **The number was wrong in both directions.** `me.failed + me.expired`: `noteSendExpired()` runs in the expiry sweep and then `failOutbox()` runs `noteSendFailed()` on the very same entry, so every aged-out send was counted twice — `expired` is a BREAKDOWN of `failed`, not a second population. Meanwhile four other paths flip a row to `failed` without any counter at all: the cascade that fails prompts queued behind a create that never opened, a prompt whose upload died (`failDependentUploads`), a cap eviction, and an orphaned chain step at boot. Over-counting the loud case and under-counting four quiet ones is the worst of both: the headline is inflated and the interesting failures are invisible.
  **And the rows should mostly stop appearing.** Nearly every give-up in the screenshot that prompted this said `session not available` or `queued too long`, which are the same failure told twice: a session exits, `goneLanes` blocks every prompt queued for it, nothing ever un-blocks them, and the TTL expires the lot half an hour later. The HOST closes it: given a `cwd`, a stranded prompt is sent, and `deliverInput` writes the words to that repo's work items and answers `rescued` (the client-side `rescuableEntries` that used to do this on a 45-second phone-clock grace is deleted — and was in fact unreachable, since the queue blocked the message before it could be sent). This section is the last resort behind that, not the mechanism.
  **"35 lost".** The connection strip's loss reading sat one line above the red give-up sentence, and *lost* did the work of both: a count of lost PINGS reads as a count of lost prompts, which is the one thing it never means. Now "35 pings lost", with the hint and the tooltip saying so outright. Cheap fix, and it was the half of the screenshot that had nothing wrong with the code.
- **Live-session row order** (`core/launcher/useLauncherModel.ts`, over `model.ts`): strictly `createdAt` ascending — oldest on top, new sessions append at the bottom. Status/starred/repo NEVER enter the sort key: the old attention-priority ordering (waiting → coding → done, grouped per repo) reshuffled the overview whenever a session flipped state, which is disorienting and causes mis-taps. A per-device manual override (`waterplane.sessionOrder` in localStorage, list of session ids) is applied on top: **press and hold a row ~400 ms, then drag** (`armRowDrag` → `dragSid` → window-level pointermove + non-passive `touchmove` preventDefault so the list doesn't scroll under the finger; `dragRef` swallows the click a drag ends with, so a plain tap still opens the session). Ids unknown to the stored order fall back to createdAt at the end; "reset order" in the section head clears it. **A final pass keeps same-repo rows contiguous** (repo positioned by its oldest session, still status-free): the list renders one repo group header per run of same-repo rows and a row's own title is only its branch, so an interleaved order emitted the SAME header repeatedly — visibly a list of duplicated `usmc (18)` / `garmin-monorepo (10)` rows, especially with groups collapsed (header stands in for the hidden rows). Dragging is therefore confined to within a repo group. **A collapsed group still shows attention — and now the whole status roll-up:** `attentionByRepo` buckets every row of the group into `limit` / `wait` / `coding` / `done` / `exited`, using the SAME precedence as `statusTags` and mutually exclusively, so the header's chips always sum to its row count and can never disagree with the badges of the rows it hides. Only `waiting` pulses (it is the one that wants you); the rest are quiet coloured counts, and a zero bucket renders nothing. `waiting` and `coding` totals are repeated in the "Live sessions" section head. The header's toggle half `flex-wrap`s: name + count + worktrees + five status chips does not fit next to the action buttons on a phone, and wrapping to a second row beats ellipsizing the repo name away — the counts are the entire point of a collapsed group.
## Chrome that changes itself says so

A first-time reader could not find how to start a session: the repo header's `+` was one bare
icon among five. The fix was a word, `+ new`, shown only while the host has never run a session
(`neverRanSession`, the same reading the first-run card uses). That fix had a fault of its own,
pointed out at once: the word **goes away by itself**, and a button that changes its look
without warning reads as a bug or a lost control. That is exactly the habit the first-time aid
was supposed to build.

The header `?` had already solved this. The first time explain mode is left, it ASKS whether it
may go, and its toast names where it comes back. The first-use hint card says *"Explained once.
The next tap on this button just does it."* Both tell the person at the moment of the change.
The `+ new` now does the same: the tap that opens the first session toasts `NEW_LABEL_RETIRES`.

Superseded 2026-10-13: the header's start verbs are now always worded — `+ now` and `+ later`
under the repo name (`RepoGroup.tsx`, `.repo-start`) — so there is no label left to retire and
`NEW_LABEL_RETIRES` is gone. The rule it illustrates stands.

The general rule (skill `ux`, §1): self-changing chrome says so when it changes, says what it
becomes or where it comes back, keys the aid and the notice off one predicate, and **asks** when
it removes a control but **tells** when it only drops a word. It is a skill and not a paragraph
per component because three components had each worked it out separately, and the fourth got it
wrong.

## A strip above the prompt bar folds, it never closes (`Stowable.tsx` + `stow.ts`)

The session screen grows cards between the terminal and the prompt bar — a shell's link card
(`ShellLinksBar`), the sign-in card (`BlockBar`), the next prompt (`NextPrompt`) — and every one
of them takes its height FROM the terminal. On a phone the shell link card alone was a third of
the output area, and it stayed up as long as the link was on screen. The owner asked for a way to
put such cards away that does not throw them away: the link is still the link and the code still
the code, so the answer must still be one tap off.

The queue strip joined them on 2026-11-03 (owner, from a phone on a dead link: "not everything can
be folded away yet"): `QueueBars`' standing strip and the reconnect question. Its content key is one
fact per row drawn (`queueFoldKey`), so a row moving from queued to sending keeps the fold, while a
new row (the only receipt a send gets with the strip folded) and a failure bring it back. The
short `sent` linger is not foldable, it is gone by itself.

So it is a FOLD, and it is written once:

- **`Stowable`** wraps the strip; `<StowButton />` goes at the end of its head, the same face on
  every strip (2026-11-01, owner: some strips had a ×, some a "fold" in a different face — make
  them identical). Folded, the strip renders nothing and is listed (its own icon and title, plus an
  optional live `detail` — the device code, the download's percent) behind **`StowCorner`**: one
  counted button in the terminal's floating corner group, there only while something is folded. It
  used to be chips in the session status line (`StowTray`); the owner asked for one findable place
  in the floating menu, and the corner group, unlike the status line, stays on screen in typing
  room and full screen.
- **Folding happens only where the corner is** (`StowHome`, the session screen). The download strip
  also shows on the launcher, which has no corner group; there it draws unfolded with no fold
  control, because a fold with no way back on that screen is a close.
- **A fold is keyed by CONTENT**, not by the strip: slot + `stowKey`. A new link, a new code, the
  CLI starting to wait for a code, the next queued entry — each is a new thing to read and comes
  back up by itself. A fold keyed by slot alone would hide exactly the change that needed seeing.
- **The key is a SET of facts, one per line, and news that breaks a fold drops it** (2026-10-19).
  An exact-string key looped on a shell: folding the link card grows the pane, the host's re-read
  of the taller screen published a different link set, the card came back, the pane shrank, the old
  set returned — and matched the old mark, so it folded again, forever. Now a fold holds while no
  fact on screen is new (a link lost or reordered is not news), and once a new fact unfolds it,
  `Stowable` drops that mark so the old content returning cannot re-fold it.
- **Marks persist per device** (`LS.stowed`, a week, 60 marks) because every OTA update is a
  reload, and a fold that came undone on each one would be a fold nobody trusts.
- **A fold is SEEN going somewhere** (`flyToCorner` in `Stowable.tsx`, 2026-12-03): a ghost of the strip flies
  into the corner button, which pulses as it lands — a strip that just vanished read as gone. The
  first fold on a device then explains once, in a one-answer dialog (`askNotice`,
  `LS.stowExplained`), where hidden strips wait and how they come back — skill `ux` §1: a control
  that vanishes names the way back. It replaced a first-fold toast that went by unread.

The global bars (update banner, agent-count strip) keep their own ×: they show on every screen,
the launcher and sheets included, where the corner does not exist.

## A "Recently closed" row says what it was and why it ended

The row used to be the folder title, the launch label and "reopen · closed 3h ago" — every row from one repo looked the same, and a session the host had closed ON ITS OWN (close-when-done after its item finished, or reaped early to free a slot for a waiting item) was indistinguishable from one you closed. The host now records the facts on `ClosedSession` (`shared/closed.ts`, all optional, absent = unknown); the words are `core/launcher/closedRowWords.ts`, pure and node-tested (named so, not `closedRows.ts`, because macOS's case-insensitive filesystem makes that the same file as `ClosedRows.tsx` and `tsc` refuses it).

- **Headline** is the item it ran, else its ≤4-word tab name, else the folder title; the folder title then follows as a small line, and only when it is not already the headline.
- **Auto-closed rows** carry a bordered pill on its own line under the headline — the `Bot` icon plus *closed automatically — work finished* / *closed automatically to make room for a waiting item*. Icon and words, never colour alone. A chip *closed automatically · N* above the list cuts to exactly those (`isAutoClosed` counts it and cuts it), with "n of N shown — show all" while the cut is on. A second pill and chip, *stopped unexpectedly · N*, hold the sessions nobody closed (`isCutOff`: *stopped by a desktop restart* / *ended while the desktop was not watching*). Two more, *starred · N* and *flagged · N*, hold what the person marked; the row carries both toggles, the star only when the host says `starred` at all (an older one would ignore the tap). Each chip is drawn only when its N > 0: a standing "· 0" on every launcher is noise, and the cut falls back to everything if its rows go.
- **Kind chip** (by hand / backlog / scheduled / agent / fan-out / fork / reopened after limit), **reason** ("closed by you" small; "ended on its own (exit N)" only when non-zero; "stopped at usage limit — reopened" once `resumedAs` exists), the item's **outcome** with its detail, the **gist** (summary, else last prompt) clamped to two lines, and the **small print**: open-for duration, last active, "N prompts sent from here" (a FLOOR — desk-typed prompts are not counted, so the words say *from here*), model.
- **An old row draws exactly what it drew before** — every function answers nothing for an absent field. The reopen tap is unchanged.

## The close sheet: facets that combine, replacing five single-cut buttons

`CloseAllPicker.tsx` (deleted) was a small `bl-modal` of five buttons, each its
own hand-cut sweep: *All*, *only inactive > 1h*, *only never started*, *only
started*, a typed custom hour cutoff on one of two clocks. They could not
combine — clearing "today's leftovers AND anything nobody ever typed into"
needed two taps and the second one re-swept the first's leftovers too — the
dialog counted a NUMBER, not a reviewable list, so nothing on screen said
which nine sessions "All (9)" meant before the tap; and it was blind to
agents, background shells, drafts and queued prompts, so a close could orphan
a shell mid-build with nothing on the dialog to say so.

`core/launcher/CloseSheet.tsx` + the pure `closeModel.ts` replace it with a
full `Sheet` (`useBackStep` gives it its own Back/gesture step, the way
`RetimeBar.tsx` layers its own editor over a list) and seven FACETS — state,
idle-for, open-for, underneath (agents/shells), words at stake (an unsent
draft or a queued prompt), conversation (never started/started), and repo
(scope `"*"` only). Facets AND together, the options inside one OR — tick
"waiting for your answer" and "at the limit" and a row matching either stays
in; add "idle > 1d" and now only rows matching BOTH stay. Every chip's
own number is read with THAT facet's own picks set aside and every OTHER
facet's current selection applied (`facetCounts`'s `withoutFacet`) — the same
self-exclusion `backlogFilter.ts`'s age/status cross-count uses, generalised
from two axes to seven, so ticking a second option in one facet reads as
"adds these rows", never "recount everything already on screen". Each facet
is its label with kit `FilterChip`s beside it, one per option some row answers
(plus any 0 option that is itself ticked — un-selecting it must stay
possible); every option left off the strip is said once, in one lower-case
line ("none: waiting for your answer, exited"), never missing with nothing on
screen to say so — and never inside `.section`, whose uppercase shouted it
(2026-10-12).

The list under the facets is the ACTUAL rows (`SessionFacts`, the same
component the launcher row and the search sheet already share), each with a
"keep" toggle (`ShieldCheck`) — a person can narrow to "idle > 1d" and still
spare the one row they recognise, without a second dialog. `underneathOf`
reads `shellList` when it has arrived (`unknown` counts as `shellsLive`, never
`shellsQuiet` — the shared rule that a shell seen once with nothing yet to
compare against is not proof of quiet) and falls back to the OLD host's
`shells` boolean as `shellsLive` when it has not — a `shellList` that arrived
EMPTY is still "nothing running", never the stale boolean. The foot sends
`session.remove` once per row still in (cut minus kept) — marking each id
first (`features/shells`' `notePendingClose`, see below) — and says what it is
ABOUT to stop: `close N · stops M background shells` — CLAUDE.md's "closing a
session stops its shells, fully" said as a count on the one button that does
it, not discovered afterward. `N = 0` is `Unavailable.tsx`'s rule applied to
the whole sheet: no button, a sentence why (either "nothing here to close" or
every match is a kept/starred row). One toast for the one tap, naming stars
spared only when nonzero, and shells "stopping" — never "stopped" — since
nothing has actually been killed yet at the moment of the tap (`closeToast`);
the definitive count, `shellsStopped`/`shellsLeft`, is a second, later toast
off `session.closed` (below).

The old dialog's two settings — the custom cutoff number and which clock it
measured — are retired (`lsDel`'d once from `useLauncherModel.ts`): fixed
`> 1h / > 6h / > 1d / > 3d` edges are now two INDEPENDENT facets (idle-for,
open-for) that combine instead of a number behind a switch that picked one.
`closeScope`/`starredSpared` (`model.ts`) are the one piece of the old file
kept as-is — sparing the starred sessions is a SCOPE decision, made before any
facet, exactly as it was.

**`session.closed` is a broadcast, and only the asker gets its toast.** The
host sends it to every open phone once the shells are actually confirmed
stopped (or refused), not only to whichever phone sent `session.remove` — so
`features/shells` (`logic.ts`) keeps a plain in-memory set of ids THIS phone
is waiting on (`notePendingClose`, called right beside every `session.remove`
this app sends — `CloseSheet.tsx`'s foot and the per-row × in
`useSessionVerbs.ts`) and `onSessionClosed` only toasts when `takePendingClose`
proves the id is one of them. The toast itself now says what actually
happened, `shellsLeft` included ("stopped 2 background shells … · 1 did not
stop") — the tap's own `closeToast` only ever claims the softer, immediate
fact ("stopping"). The same fact — a session has background shells worth
saying something about — is drawn exactly ONCE per row: `shellsTag`
(`core/sessions/tags.tsx`) is the one chip; `statusPill` (`sessionFacts.tsx`)
went back to plain "done"/"coding" wording after carrying the same words a
second time. Inside the shells sheet itself (`features/shells/ShellsSheet.tsx`),
a `foreground` shell — the running turn's OWN command, not a background shell
at all — gets its words (`shellWords`'s "a command this turn is running") and
no stop button, never a greyed one.

### `toolbar.ts` / `routing.ts` / `format.ts` / `localState.ts`

- `toolbar.ts` / `routing.ts` / `format.ts` / `localState.ts` — slices lifted OUT of `App.tsx`: the
  button catalog + its per-device config, the hash route (`Overlay`, and which overlays are
  reload-stable — a transient one restored from a URL paints empty), the pure display formatters, and
  the `localStorage` preferences + boot snapshots. Extracted because they had no dependency on App at
  all, and because a button added or a formatter tweaked used to rewrite the file every other feature
  lives in. More of App belongs out here; these are the ones that came free.

  **`convoStart` — the bulk-close dialog's second axis.** Every cut that dialog offered was a clock,
  and a clock is the wrong instrument for the commonest piece of junk on a hundred-session list: a
  shell opened to look at a repo and never typed into. It was opened five minutes ago, so every
  "quiet for over an hour" cut steps around it, and the only button that reaches it is *All* — which
  also kills the session that is mid-turn. So the dialog grew *Only never started (N)* and *Only
  started (N)*, counts that ARE their cuts.

  It has `inactivityKnown`'s shape — THREE answers, not two — and for a sharper version of the same
  reason. `started` is any positive record (a turn in flight, a dated turn in the CLI's own log, a
  prompt in the host's history, a context reading). `fresh` needs that absence to be a MEASUREMENT,
  which is what a known conversation id buys: a fresh claude session is launched with `--session-id`,
  so the id exists before the log does. Everything else is `unknown` — and that is exactly what a
  `--continue` or `pick` resume looks like until the daemon matches a log to it. Folded into `fresh`,
  a button reading "nothing was ever typed into these" would have closed a fortnight of work; folded
  into `started`, a brand-new opencode session would sit behind a confirm it does not need. Neither
  cut holds them, and the dialog says so under both buttons rather than letting two counts quietly
  fail to add up to the scope. *Only started* is the one control here that is a `ConfirmButton`: it is
  the only cut whose whole definition is "the ones with work in them".

  **The star is a SCOPE in that dialog, not a third cut** (`LS.closeKeepStar`, default on). A star is
  the one mark in this app a person set by hand to mean *come back to this*, so it lives in
  `closeScope` (`core/launcher/model.ts`) — the single list every count and every close in the dialog reads — and not in one
  button's handler: a star that protects a session from *Only inactive > 1h* and loses it to *All*
  one tap further down is worse than no protection, because it was believed. Sparing them is the
  default and it is STICKY, since a sweep that has to be re-taught the rule on every open is one
  nobody trusts with *All*. Closing them is a real answer — clearing a finished shortlist is what a
  star is for at the end — so it is a toggle, never a guard that refuses, and the pair is drawn only
  where something in scope is actually starred. What was SPARED is said twice, because it is the half
  of a sweep nobody can see by looking at what is gone: in the scope sentence, and in the receipt.
  And *All* becomes a sentence when the scope is empty for this reason — an `All (0)` is a button
  lying about what it does, where "every session here is starred" is the fact somebody needs.
  **Back is a history STACK, not a URL diff** (`routeKey` + App's routing effects): a sheet the hash
  cannot restore serializes to the same hash as the screen under it, so comparing URLs pushed no
  entry for it and Android's Back left the app from the first sheet. Each screen pushes one entry
  keyed on `history.state` (route + depth), and landing on a screen already in the stack UNWINDS to
  it (`history.go`) instead of stacking a copy. It searches the WHOLE stack, not the entry
  underneath: a sheet reached from another sheet closes two levels down (Settings → Downloads →
  close lands on the launcher), the one-entry check missed that, pushed a duplicate of a screen
  already in the stack, and stranded the sheet's own key one level down — from which the next tap
  that opened that sheet read as "the entry below us is this very screen", unwound into it, and
  popstate re-derived a null overlay from a hash that never carried one. The sheet mounted and
  vanished on the next frame: the "clicking download just flashes the screen open and hides it
  again" report. Unwinding to the real entry keeps the stack a path of DISTINCT screens, which is
  what makes the comparison sound at all. **Superseded for a CLOSE (2026-09-28): closing a sheet is
  exactly ONE Back** (`routeStep`, pure, node-tested) — the arrow and the Android gesture must land in
  the same place, and the gesture pops one entry. "Settings → Downloads → close lands on the
  launcher" was the in-app arrow skipping the sheet the person came from, while the swipe returned to
  it; so a close (same session and focus, no sheet) whose entry below is on the same session and
  focus now goes to THAT entry, sheet and all. A bare screen already in the stack is still unwound to; a SHEET
  is never unwound to, it is pushed again (a door opens over the screen it was tapped on, so
  Back returns there; the lower copy stays a plain step). **Steps inside a sheet are history too
  (`backStep.ts`, `useBackStep(open, close)`).** The file browser held an opened file in `useState`
  and pushed nothing, so the swipe from a file popped the whole browser to the main view — "open a
  file, swipe back, I'm on the main view instead of the folder". Eight sheets had that shape (files,
  git diff, gallery viewer, the build editor, snippet editor, fan-out presets, the host
  switcher). A step pushes one entry (`stepKey`, the screen's key plus `#stepN`, so `overlayFromKey`
  still reads its sheet) and Back closes it; a close by any other route marks the slot `VACANT` and a
  microtask pops it — unless the same commit's routing effect already unwound past it or pushed over
  it, which is why that effect moves the depth SYNCHRONOUSLY before `history.go`. A pop landing on a
  dead step keeps going. A close that leaves the condition true RE-ARMS, which is how one call walks a
  folder tree up a level per Back. The depth and keys live in `backStep.ts`'s `routeStack`, shared by
  both hooks, because the Android shell is told ONE depth. `tools/backstep.test.mjs` fails a file
  that draws two sheet heads closing differently without `useBackStep`; one whose arrow DISCARDS typed
  words would be listed there as exempt, for a swipe must never delete them.
  **What is drawn OVER the screen is a step too (`useDialogStep(open, dismiss)`).** A confirm, an ask
  dialog, a hint card, explain mode, the session's popovers: their hosts sit beside `App`, so Back moved
  the screen underneath and left the question up, and on the repo list it left the app. Back is the
  backdrop's answer. The entry is retired differently from a sub-view's: an answer runs on in promise
  continuations that may move the route, and the retiring `history.go(-1)` is async, so started first it
  stepped off the screen the answer had just pushed. The entry goes `VACANT` at once and is popped 50 ms
  later; a Back in between passes it (`landPop`). While that pop is in flight `landRoute` parks its landing (`isRetiring`, `whenRetired`) and the pop itself is housekeeping (`retireLanded`), so a route that moves in that moment is not undone by it. One retire traversal runs at a time (a second waits: the first's popstate would release the parked
  landings while it still ran), and a step opened while one runs, or while a Back of ours passes dead entries (`passOn`), takes its entry after it. A screen that is finished under such a step (a Send
  sheet whose Start went through a hint card) cannot be replaced from above, so the push marks it vacant as
  well (`Landing`'s `vacate`). A pending session that starts under an open picker is renamed instead
  (`renameUnder`): the stack and the entry on top say the session at once, the entries below say it when a pop
  reaches them (`mendRenamed`), so the picker stays open and Back closes it alone. `landPop` passes a
  dead entry ONCE (`pass.depth`): a landing whose hash differs fires popstate and hashchange, and answering
  both sent two Backs, which is how Back from a session picked in the open-tabs list left the app. A Back
  that STARTS on dead entries (several dialogs just answered) closed nothing by passing them, so it goes on to
  leave the screen under them (`pass.owed`). After a reload the stack knows no key below the entry booted
  on, so the entry's own key says it is a step (`popStepsTo`'s `entryKey`), and a sheet the URL cannot
  bring back is passed too: it would draw the screen under it a second time. A
  dialog holding typed words (`AskText`) stays, saying so. Before `App` mounts nobody listens for pops
  (`setRouted`), so a dialog there takes no step.
  **A pop is one pure decision** (`routeFromPop`, node-tested), and **it reads the
  overlay off the KEY, never off the hash** (`overlayFromKey`): the hash is allowed to forget a transient overlay — that is what
  `PERSISTED_OVERLAYS` is for — but the entry for that screen still exists, so unwinding INTO one and
  then re-deriving from the URL read "no overlay" for a screen that plainly had one. That is the
  annotator's return from the Send sheet: `setOverlay("send")` finds that screen already in the
  stack, `history.go`s to it, and popstate then dropped the user on the launcher with the typed
  prompt stranded in a draft nothing opens. The key is only trusted for an entry THIS document
  pushed (`routeStack` in `backStep.ts`, rebuilt by `seedRouteStack` after a reload) — a key that merely survived
  in `history.state` has no in-memory state behind it, which is the case the persisted list exists to
  refuse — and an entry carrying no key of ours at all is somebody else's navigation, where the URL is
  the only honest answer. **An entry with no `history.state` at all — a hand-edited hash typed into a
  running app — is instead ADOPTED**: `routeFromPop` treats it as a new screen one depth above where
  we were (`from + 1`) under the key its own URL names, and `useRoute`'s popstate handler stamps it
  there with `replaceState`, so the routing effect finds it already known instead of pushing a
  stamped twin the sheet's Back then unwinds onto. It is a pure function because this decision had been wrong twice in a way
  no test could see: it lived inline in an effect beside four `set…` calls, and the only way to
  exercise it was a phone and a gesture. `routing.test.mjs` pins it. **A document that BOOTS deep seeds its own ancestors**
  (`seedRouteStack`): a notification cold-tap, a restored hash, a `?repo=` link starts on a session
  with nothing of ours below it, and adopting that entry at depth 0 is the app saying "the next Back
  is not mine" — the shell disables its callback AHEAD of the gesture, so the swipe took the whole
  app away from a screen that plainly had one behind it. Launcher → focus → session → sheet are
  pushed as real entries, so Back lands inside our own document and never in a retired OTA bundle.
  The depth is what `window.shellBack()` answers the APK's
  back dispatcher with — depth 0 ⇒ "not mine", which is the only way the app closes — and it is also
  **PUSHED** to the shell (`ShellAndroidInterface.setBackDepth`, from the routing effect *and*
  the popstate handler, initial branch included): Android 13+ asks at the START of a predictive-back
  swipe, before it commits, and there is no `evaluateJavascript` round trip available then, which is
  why the gesture used to behave differently from the button. **Repo focus is part of that
  route** (`?repo=`, in `routeKey`): on the desktop the ↗ button opens a second WINDOW, but the
  Capacitor WebView has multiple windows off, so `window.open("_blank")` there no-ops or punts the
  URL to the phone's browser where it resolves against Capacitor's own local server and loads
  nothing — in the APK focus is a SCREEN, set in place, unwound by Back.
  `localState.ts` also holds the **pending stars**, the one place it shadows HOST state: `session.star`
  is a fire-and-forget frame, so a press with no link queued in the socket's memory, painted nothing
  (the star stayed hollow — it read as ignored) and died with the watchdog's reload. Now the intent is
  written per session id, `applyPendingMarks` (`pendingMarks.ts`) merges it over the host list ONCE (so rows, the session
  header and `BlockedSheet`'s resume order all agree), the reconnect re-sends it — idempotent set-state
  needs no ackId and no queue entry — and `reconcileStars` retires it the moment a LIVE row shows the
  host holding the same value, which is also how a star set on another device wins.
  It also caches the two host lists that are READ with no socket — a repo's **build commands**
  (`loadBuildsSnap`, per worktree, capped, each with the instant the host last confirmed it) and the
  **schedules** (`loadSchedulesSnap`, minus the transient `running`). Both were socket-fed state only,
  so offline they rendered EMPTY, and an empty list is a claim: the build sheet — the escape hatch you
  open precisely when the link is bad — told a repo with five commands it had none and offered to
  spend tokens working them out again. Only the READING is cached; running a build and arming a
  schedule still go through the durable queue. The sheets say how old the copy is, and their empty
  state branches on `online`, because "the host says there are none" and "this device has never seen
  the list" are different facts. `ScheduleSheet` additionally draws the un-acked `schedule.save` ops
  straight out of the send queue as rows marked *queued* (upserting on the id, so an offline edit
  replaces the row it edits) — the save was always durable, but it landed in a list that then showed
  nothing at the one moment you had just scheduled something; such a row offers only *edit*, since
  running, disarming or deleting a schedule the host does not hold yet all mean nothing.
  `packages/web/src/offlineLists.test.mjs`.

### `resumeRoute.ts` — the one restart that loses the route

A reload keeps the hash, which is the whole reason the route lives in one (`routing.ts`): the
watchdog's reload, a crash recovery, a pull-to-refresh all land back on the screen they left. The
Android shell's own update is the exception, and it is not ours to fix in JavaScript. Capacitor
swaps bundles with `Bridge.setServerBasePath`, whose last line is `webView.post(() ->
webView.loadUrl(appUrl))` — the bare start URL, no search, no hash. The cold launch after a build has
merely been STAGED is the same: `MainActivity` boots the WebView at `appUrl` and nothing carries the
route across. So the restart that is most likely to happen while you are mid-task — the one the app
performs on itself, unasked, once the phone is put down — was also the only one that dropped you back
on the launcher.

So the route is remembered on this device as it changes (App's routing effect, one small JSON write
per screen) and put back in `main.tsx` before React mounts, because `App` reads the hash in a
`useRef` initializer on its first render. `history.replaceState`, not a navigation: the entry
`seedRouteStack` then seeds its ancestors under has to be this one, or Back leaves the app from a
screen that plainly had one behind it.

Three rules, each of them a way "put me back" goes wrong:

- **Only when a version change was expected.** The arm is set wherever a bundle is staged, applied or
  reverted (`webUpdate.ts` — staged as well as applied, because the cold launch days later is the
  second half of the same case) and CONSUMED on the next boot. An ordinary launch therefore still
  opens the launcher — being dropped into yesterday's sheet every morning is not the feature — and a
  bundle that crashes on the restored screen cannot restore it a second time, which matters because
  the native boot watchdog needs three clean-ish launches to decide a bundle is bad.
- **Only onto a bare URL.** A document that booted with a route of its own — a notification cold-tap
  carrying `dlPath`/`imgPath`, a `?repo=` link — has already been told where to go, and that beats
  where this phone happened to be.
- **Only a URL we could have written.** Same-document, no `//`, no backslash, no control character,
  under 2 KB, and carrying something to restore (a bare `/` is the launcher, which is where a fresh
  document already is). This runs before React mounts, with no screen to report a bad navigation on.

What is stored is `routeToUrl`'s output, never `location.href`: the hash a notification cold-tap
arrives on names a file, and replaying it on the next restart would re-open a viewer, or start a
download, nobody asked for twice. The decision is pure and node-tested (`resumeRoute.test.mjs`); the
two lines that touch storage sit at the bottom of the module. A restored session id that no longer
exists degrades to the launcher by construction — `active` is a `find` over the session list — and
the keys are swept by `BootGuard`'s hard reset like every other piece of view state.

### Updates: checked often enough to matter, and said where you are looking

Two halves, and the second is the one that was actually broken.

**How often.** The shell asked the desktop what bundle it was serving every **30 minutes**, and only
on that timer — which is a long time to run last week's UI when the desktop has served the new one
since breakfast, and worse than it sounds: a backgrounded APK is FROZEN (`shellLink.ts`), so the
timer does not run at all while the phone is away. The floor is 5 minutes now, but the floor is not
the mechanism: the two triggers beside it are picking the phone up (`visibilitychange`/`focus`,
rate-limited to one ask a minute) and the socket coming back (`SHELL_NUDGE_EVENT`) — the two moments
a person is present and the two moments a stale bundle is about to be used. `check()`'s own doc
already said it was "cheap enough to run on every reconnect"; nothing was calling it there.

**Saying so.** Everything up to the last step was automatic — check, download, verify, stage — and
then the new bundle sat there, complete and unused, because the only way to apply it was a button on
a settings page nobody opens. `watchAutoApply()` had closed half of that (it restarts once the phone
is put down); `UpdateBanner.tsx` closes the other half, for the case where you are holding it and
would rather have the new one now.

It is mounted in `main.tsx` beside `HintLayer`, `ToastLayer` and `ConfirmHost` — the fourth
subsystem to need the same fix for the same reason: **`App` returns early once per overlay**, so a
banner rendered inside it would vanish the moment anybody opened a sheet. It renders for the
`staged` phase and no other: `downloading` is progress nobody asked to watch, `error` belongs on the
settings screen with the retry beside it, and a bar that says "up to date" is a bar that trains
people to ignore bars. It never applies anything on its own — a restart discards whatever is being
composed in memory, which is `ws.ts`'s `reloadGuard` argument exactly — and its dismissal is keyed to
the BUILD, so waving away this one cannot hide the next.

**"Not now" had one duration, and it was wrong for the phone that gets reloaded.** The × is
in-memory on purpose — a reload is exactly when being told again is useful, since a reload is what
takes the build — but not every reload is a decision anybody made: the wake watchdog reloads on a
bad resume, a cold start reloads, a navigation in the APK reloads. A phone in the middle of
something is then asked the same question a dozen times, and the answer it is being asked to give
costs whatever is half-written in a box. So there is a second, durable answer beside it: **snooze,
per build, for a span you pick** (`updateSnooze.ts`, pure and node-tested). One fixed window was the
first version and it was wrong in both directions — four hours is far too long for "give me two
minutes to finish this message", and too short for "not today" — and the short end is the one that
was actually missing, since the reason this bar gets waved away is almost always a sentence
half-typed. So the clock opens four spans in the bar itself: **5m · 1h · 4h · 1d**, shortest first,
under the thumb that just tapped it.

**Chips in the bar, not a dialog.** `askConfirm` is destructive-only by construction (its primary is
danger-red), and this is a preference; a modal to answer "not for five minutes" also costs more taps
than the thing it is postponing. While the spans are out the sentence becomes the question, *Restart
into it* is not offered beside them, and the clock stays put and takes the choice back — so the way
out of the question is never the × that hides the bar. The bar wraps rather than squeezing the text.

Spans end, none of them is forever, for the same reason the insecure-origin banner is snoozed a week
rather than dismissed — a build that is verified, staged and never taken is the old build still
running. Keyed on the build id like the dismissal, so a newer bundle is a new question; and a stored
`until` further out than the LONGEST span on offer reads as NOT snoozed, which is what a phone that
corrected its clock or changed timezone looks like. It hides a bar and nothing else: `watchAutoApply()`
still restarts once the phone is put down, snoozed or not.

**The APK itself is a different question and is not answered yet.** The web layer updates over the
air; the shell around it does not, and nothing knew what version of the shell it was running.
`ShellUpdatePlugin.info()` now reports `versionName`/`versionCode`, read from the package manager
rather than from a constant in the bundle — `shellLink.ts`'s `PROTOCOL_VERSION` argument, since the
bundle updates while the binary does not and a constant shipped in it would drift away from the APK
it claims to describe. That is groundwork with no consumer: comparing it against *something* needs a
decision about where a new APK comes from, which the README's "sideloaded by design" does not settle.

### Typing room — the chrome the keyboard costs

While the on-screen keyboard is up, the session screen's chrome is bigger than what is left of the
terminal. Measured on a phone with the keyboard open: net-pulse strip, header, status line,
special-key row, the new-images strip and the download strip together left the terminal **two
visible lines** — so the output you are typing *about* is precisely the part not on screen while you
type, and a prompt that refers to what the agent just said has to be written from memory.

`typingMode` (`chromeMode.ts`, via `core/session/useSessionChrome.ts`) is `typingRoom && composeFocused && !cliMode`, and `.screen.typing` in
`styles.css` hides all of it. Rules worth keeping:

- **The signal is FOCUS, not a keyboard measurement.** `visualViewport` shrinks under the keyboard on
  iOS but Android Chrome shrinks the layout viewport with it, so `innerHeight - vv.height` is ~0
  there; a max-height-seen heuristic gets the first reading wrong when the app opens with the
  keyboard already up. The caret being in the box is the fact that actually matters, and it needs no
  measurement. The DEFAULT splits on `(pointer: coarse)` — a desktop keyboard costs no screen, so
  there is nothing to give back there — read ONCE at mount and never re-derived, since a flag that
  flipped on a resize would silently undo a choice made by hand.
- **Leaving is measured RELATIVELY** (`trackKeyboard`, `chromeMode.ts`). Android's back gesture
  hides the keyboard and KEEPS the caret, so focus alone left typing room up with no keyboard: key
  row gone, header gone — a broken-looking full screen — and the next corner-button tap blurred the
  box, brought the chrome back and moved the button before its click landed ("reader view exits full
  screen and stays in the CLI"). While focused, the viewport AT FOCUS is the baseline; the box is
  blurred only once the keyboard has provably opened (a drop of `KEYBOARD_GONE_PX` below it) and
  the viewport is back at the baseline, held still for `KEYBOARD_SETTLE_MS`. The first version
  blurred on "grew back from the shortest seen", which the opening animation's overshoot satisfies
  — it shut the keyboard as it opened and nothing could be typed. A width change restarts the tracker
  (rotation); a hardware keyboard never shrinks anything. The reader switch carries `keepFocus` too.
- **CLI mode is excluded.** There the box IS the keyboard and the special-key row is the rest of it —
  the first thing typing room hides would be the row you are typing with.
- **What survives is the output and TWO buttons** (`.hdr-typing-keep`), their own controls rather
  than pinned toolbar actions, which can be unpinned. Both carry `keepFocus`, without which their
  own pointerdown blurs the box, ends typing mode, and unmounts the button before the click lands.
  - **outline** — "where am I in this session?", the question you ask mid-prompt. It does ONLY the
    outline. It used to clear `composeFocused` on the way, which brought the entire chrome back with
    it: a button labelled outline that also un-hides the header is doing the other button's job.
  - **menu** — everything typing room hid, back, WITHOUT giving up the caret or the keyboard
    (`typingPeek`). Blurring cannot be the way to see the header again: the box is already focused,
    so tapping it fires no focus event and the chrome would stay up until you deliberately blurred
    and re-focused. The peek is transient — it resets when the caret leaves the box and on a session
    change, so the next focus starts hidden — and its way back is a `.hdr-typing-hide` chip on the
    header, which in the peek is the thing covering the output.
- **The header leaves the flow.** Holding one button it was still a row of mostly-empty panel above
  the output — the exact thing this exists to give back — so in typing mode it is absolute against
  `.screen` (made `position: relative` in this mode ALONE, so no other screen changes its containing
  block) and costs zero rows. Not `position: fixed`: under an on-screen keyboard that resolves
  against a viewport `useViewport` has already re-anchored. It buys the row at the price of the
  output's top-right corner, which is the `conn-banner` trade made once more, and for the same
  reason — a corner for as long as the caret is in the box.
- **The reader has two rows of its own** and they go too: `.tr-bar` when it is only the unread jump,
  and `.tr-status.tr-live` (the busy/idle readout). An OPEN find field keeps its box
  (`.tr-bar-find`) — a query still narrowing the document with its own field hidden is a screen
  misrepresenting what it shows — and the bare `.tr-status` below it, the cached-copy notice, stays
  up in every mode, being an honesty marker rather than a readout.
- **Not hidden, deliberately:** the approve bar (a question is why you would be typing at all), the
  send-queue bars (they carry Restore/Manage — a receipt you cannot see is what `giveups.ts` existed
  for) and the insecure/update banners. Only `PullBar` goes, being progress with nothing to decide,
  which is why it now carries its own `pull-bar` class next to the `outbox-recover` it shares.
- **The pulse strip needs a document-level signal** (`html[data-typing="1"]`): it is mounted in
  `main.tsx` outside this tree, and `--ui-pulse-h` is set INLINE on `<html>`, which no stylesheet
  rule can outbid — so the strip and the padding every screen reserves for it are hidden separately.
- **The way out is a tap on the terminal.** A blur ends it; an overlay opening resets
  `composeFocused` by effect, since an unmounted textarea fires no blur and the chrome would
  otherwise stay hidden on a screen with no caret in it.

Nothing here is persisted per session and nothing is destroyed: it lasts exactly as long as the
caret is in the box. The switch itself is `waterplane.typingRoom`, per device (Settings → Compose).

#### Full screen — the same room, without the keyboard

Typing room's layout is a side effect of composing, and it was being asked for on its own: *"a full
screen mode button that does the same as when I put the cursor into the text box, except that it
should not open the keyboard."* Putting the caret in the box to see more output gives back six rows
of chrome and immediately spends half the screen on a keyboard, which is the wrong trade when what
you are doing is READING.

`fullScreen` is a plain piece of state and the conjunction that turns it, `typingRoom` and the peek
into a layout is `chromeMode.ts` — pure and node-tested, because every bug this has had was a bug in
the conjunction and not in a pixel. `chromeHidden` is what the class and the `data-typing` attribute
key on — **the same class**, so there is one hidden-chrome layout and not two that drift apart. The
three rules it adds:

- **`!typingMode`**, because with the caret in the box typing room is already doing this and owns the
  way back. One mode at a time, one exit.
- **The exit is drawn wherever the mode can be entered.** It was gated on `!readMode` while the corner
  group was the terminal's alone — a mode whose only exit lives on a surface the mode can hide is a
  trap. The reader has the group now, so the gate went rather than the rule.
- **The special-key row STAYS** (`.screen.typing.fullscreen .keys`). Typing room hides it because the
  keyboard has replaced it; here there is no keyboard, so Esc / Tab / the arrows are the only way to
  answer a choice box or interrupt a turn, and hiding them would make the mode read-only. Reported
  exactly that way: *"in CLI mode they are required."* **In the READER it is not drawn at all** — see
  below — so full screen there needs no exception, and the CSS rule that used to carve one out is
  gone.

### `theme.ts` + `termTheme.ts` — light or dark, as a setting

The app was dark-only, and that was not a stylesheet fact: it was two hundred literal colours spread
across `styles.css`, four different ambers, `var(--accent, #58a6ff)` beside `var(--accent, #6ea8fe)`
beside a bare `#4c9aff`, plus a dozen more in `.tsx` inline styles. A light mode is not a filter you
put over that — it is a *second value for every token*, and a colour that is not a token has no
second value. So the port was mostly a tokenisation: `styles.css` now opens with the whole palette
stated twice and contains no literal colour anywhere below it, and `packages/web/src/theme.test.mjs`
parses the file on every `npm run test:unit` to keep it that way.

**Three values, not two.** `system` is the default and it is the only answer that can be right on
two devices at once — the phone follows a schedule the desktop does not — which matters because
`waterplane.theme` **syncs** (`shared/settings.ts`). "I read light" is a fact about a person, not about a
link or a screen, so it does not belong with `waterplane.netPulse` in the per-device half; the
device-specific case is not missing, it is the default.

**What is not CSS.** The resolved theme goes on `<html data-theme>` and every colour follows from
there, but three consumers cannot read a stylesheet and are pushed from `applyTheme()`:

  - the `theme-color` meta the browser paints its own chrome with;
  - **xterm's palette** (`termTheme.ts`). Dark keeps xterm's own sixteen ANSI defaults, exactly as it
    always has — re-specifying them would be a redesign wearing a theme port's clothes. Light *has*
    to state all sixteen, because those defaults are a disaster on white: default yellow is
    `#ffff00` and default bright-white is `#ffffff`, and the CLI uses both. The set used is GitHub's
    light ANSI palette, which exists for exactly this problem. `--term-bg` and the palette's
    `background` are the same colour on purpose: `.term-wrap` paints the padding round the grid, and
    a one-shade mismatch draws a frame that reads as a rendering fault;
  - **the Android window's system bars**, which are window attributes no stylesheet reaches.
    `ShellAndroidInterface.setTheme(theme, bg)` → `MainActivity.setWebTheme` →
    `applyBarAppearance()`. A PUSH rather than a pull, for `setBackDepth`'s reason: the activity
    re-asserts bar appearance on resume from the recents snapshot, before the WebView has run a line
    of script, so the answer has to be already known. Optional in the same way, too — the UI updates
    over the air and the shell does not, so a bundle that never calls it leaves the app dark end to
    end, which is what it was.

**The flash.** `index.html` carries three inline lines that set the attribute off the same
localStorage key before one byte of the bundle is parsed. Deliberately duplicated rather than
imported: anything importable arrives a fetch and a parse too late, which on a light-mode phone is a
full frame of near-black on every cold start — most visible in the APK, where the document is read
off disk fast enough for that frame to land.

**Light is not dark inverted.** Three things had to be re-decided rather than flipped:

  1. *The hues.* `--accent: #4c9aff` is 2.4:1 on white — unreadable as text and unable to carry white
     as a fill. Every light hue is picked to clear 4.5:1 against both `--panel` and `--bg` and to
     carry its `--on-*` ink at 4.5:1.
  2. *The depth order.* In dark a field is DARKER than the panel it sits on; in light the panel is
     the lightest thing and the page around it is grey. `--well` is not "`--bg` again" here, and
     `--raise` — the pressed state — goes down in lightness rather than up.
  3. *The overlays.* Everything built from white-at-low-alpha becomes black-at-low-alpha. A pressed
     row lit with `rgba(255,255,255,.06)` over a white panel is a control with no pressed state.

**What the test pins**, because all four rot silently: the two blocks must declare the same token set
(a token added to dark and forgotten in light does not throw — it inherits, and shows up as a
near-black chip on a white card on whichever screen nobody opened during the port); every text hue
clears 4.5:1 on `--panel`, `--bg` and `--well`; the two chart sets clear 3:1 against the surface a
chart actually sits on (`.sheet` is `--bg`, not `--panel`) and stay separable under simulated
protan/deutan/tritan; and all 360 repo hues clear 4.5:1 — `format.ts` returns a HUE now, with
`--repo-sat`/`--repo-lit` per theme, because 60% lightness is a value picked for a near-black page
and the worst hue on white (yellow, 60°) needed 28%. **Dark's own measured numbers are the floor**,
so the ratchet only turns one way and the port could not quietly redesign a screen nobody asked to
change.

The one thing that is *not* a colour swap is at the bottom of `styles.css` under LIGHT-ONLY
CORRECTIONS: a disabled control fades to `opacity: .4`, which on a dark page dims a filled button
towards the background while its white label stays the brightest thing in it, and on a white page
drags the label down with the fill until the words cannot be read. In light a disabled filled button
gives up its FILL and keeps its INK. That is a stopgap for a pattern the app is already moving away
from — see `.act-cants` and `Unavailable.tsx`, where a blocked verb is a sentence and not a dimmed
button. Convert a call site rather than extending that list.

### `Markdown.tsx` and the media helpers

- `Markdown.tsx` (React nodes only, never `dangerouslySetInnerHTML`; **an anchor only for an
  absolute `http(s)`/`mailto:` href** — `target="_blank"` in the Capacitor WebView is a SAME-FRAME
  navigation with multiple windows off, so a relative href resolved against the local asset server,
  found nothing, and silently replaced the whole app with a blank 404 on one tap. Repo paths render
  as file references or as the label plus the path in a code span) · `fileRefs.ts` ·
  `media.ts`/`uploadScale.ts` (thumbnails down, re-encode up; both degrade to the original) ·
  `fileMtime.ts` (**an un-versioned thumb URL is cacheable by nobody** — the path→mtime map, learned
  from listings and upload receipts, else one `stat=1`, that lets a transcript mention / backlog
  image / viewer build the SAME versioned URL the gallery does, and share its cache entry;
  localStorage because the render that builds the `<img>` needs it synchronously) ·
  `thumbSrc.ts` (`useThumbSrc()` — the ONE cache-first resolution, grid and reader alike) ·
  `ZoomableImage.tsx` (clamped pan, GPU-derived scale ceiling, `will-change` only during a gesture —
  three separate causes of a black screen) · `NetActivity.tsx` (background polls must NOT register).

### `link.ts` — the link, as one store

`netpulse.ts`, `nettraffic.ts`, `netsync.ts`, `netlog.ts` and `netstate.ts` are **gone**; the file is
`link.ts`. The four sections below are still the reasoning for the four READINGS — they are worth
reading and nothing in them is retracted — but the modules they name no longer exist, and the reason
they were merged is itself the point.

Six modules, five persistence keys, four bespoke subscribe/emit systems, three copies of the
`pagehide` write-through handler, and — the part that actually cost bugs — **four independent
derivations of "am I online"**: the socket's `readyState`, `netsync`'s `connectedSince`,
`netpulse`'s `status`, and each caller's own `conn.status !== "open"`. Two readouts disagreeing
about the link is a whole bug class, and it lived here: a strip whose dot was green beside a sheet
saying *last connected 14m ago* is not a cosmetic defect, it is the app being unable to answer the
one question a bad tunnel makes people ask.

So: **one status, one document, one emit.**

- `noteLinkStatus()` is the ONLY writer of online-ness. Edge-triggered and idempotent, which is what
  lets the transport keep calling it from every place it already did — open, close, and the status
  emit — without any of them double-counting a reconnect.
- One persisted document with four sections (`pulse` / `sync` / `traffic` / `log`), one debounced
  writer, one `pagehide` flush. It survives a reload because **the reload IS a data point**: the
  `ws.ts` watchdog hard-reloads the page exactly when the link is at its worst, so a counter living
  only in memory would reset itself at the one moment it matters and report a perfect score.
- One `subscribeLink`. Sections keep their object identity while they have not changed, so a
  consumer that only watches `ops` does not repaint when a ping lands — and the once-a-second clock
  the "14m ago" labels need is OPT-IN (`live`) rather than something an always-mounted strip imposes
  on every screen.

What did NOT merge, deliberately: the probe samples still do not feed the `log` reservoir. Same
measurement, one store now, still two populations — `rttP95()` sizes the send queue's receipt
deadlines, so probing every 3 s rather than every 12 s would silently change how long a prompt waits
before being retried, as a side effect of a bar being switched on. A readout must not move the
machinery.

### the pulse reading (was `netpulse.ts`) + `NetPulseBar.tsx`

- **The permanent connection strip** (`NetPulseBar.tsx`) (`waterplane.netPulse`, off by
  default, per device). Every other link readout here is retrospective — the banner appears once the
  socket is gone, `NetActivity` once a request is already slow, `NetHealthSheet` only when opened —
  and none answers "is it bad RIGHT NOW". A 22 px bar fixed above every screen: state dot, the last
  ~30 probes as a sparkline, the current ms. **Misses are drawn, never averaged** (steady 250 ms and
  30 ms losing one ping in four read alike as a mean, and only the second eats prompts). It
  **observes and never steers** — `ws.ts`'s `probe()` resolves `null` on timeout and does nothing
  else, and probe samples deliberately do NOT feed `netlog`'s reservoir, which sizes the send queue's
  receipt deadlines. Probes only while the page is visible. Screens make room via `--ui-pulse-h` on
  `.screen`/`.sheet`, so a sheet written later is clear of it without knowing it exists.
  **Every reading on it is its own tap target and its own hint**: four facts share 22 px, so the
  strip can only carry a shape and a number, and a tap opens `NetHealthSheet` AT THAT SECTION
  (`app:open-nethealth` carries a `focus`; the sheet scrolls to it and flashes it once). Dropping
  the reader at the top of a five-section sheet to answer "54 lost — of what?" is a hunt, not an
  answer. Adding a reading means adding its section, its `data-hint` and its focus, together.

### the traffic reading (was `nettraffic.ts`)

- **How much, next to how good**: the strip's right half, and a section in
  `NetHealthSheet`. Latency cannot tell an idle socket from one saturated by a 20 MB download, and a
  metered SIM asks the other question. Down/up RATES appear only while bytes move (a readout that
  never reads zero cannot say "nothing is happening"); the two TOTALS stand, persisted, because a
  reload — which the `ws.ts` watchdog performs on exactly the worst link — must not flatter the
  number. Measured by **patching the transports, never by call sites** (`fetch`/XHR wrapped in
  `main.tsx` AFTER `installHostRouting`, socket frames through `ws.ts`'s `wire()`), plus a
  Resource Timing observer for what the BROWSER fetches — every `<img>` in the gallery, which is
  most of what comes down and has no call site to wrap. Requests count `content-length` (gzip
  already off it), page loads count what left the network (a cached thumb correctly costs nothing),
  socket frames count payload BEFORE permessage-deflate (over-states a busy PTY); Background Fetch
  is outside the page and not in it. Counting is an integer add into half-second buckets — a busy
  session is thousands of frames a minute, so a per-frame encode or re-render would make the readout
  the cost. Cross-origin Resource Timing reports zero bytes without `timing-allow-origin`, which is
  why `origin.ts` now reflects one — in the APK every image is cross-origin.

### the sync reading (was `netsync.ts`)

- **Is what I am looking at still true?** The strip's middle slot and a `NetHealthSheet`
  section. Two facts kept apart: **last connected** is the newest INBOUND FRAME (`ws.ts`'s
  `noteHostSeen`), never `readyState` — a tunnel dies under a socket that still reads open — and
  **last full sync** is the OLDER of the session list (socket, after `hello`) and the repo listing
  (a separate HTTP call that can be stale while the socket is fine), because the older half is when
  the whole screen was last current. A part counts only if it landed AFTER the current connection
  came up; until both have, the strip says which one it is still waiting for. Persisted, because the
  `ws.ts` watchdog reloads on the worst link and "last connected: just now" would be a lie told at
  the only moment it matters. The app renders from snapshots when the host is unreachable — this is
  the readout that stops that from being silent.

### `giveups.ts`, deleted

- **`giveups.ts` — DELETED, and this is the entry that says why.** It was the sends that gave up BY
  NAME: a bounded localStorage ledger, cap 200, prompt text clipped to a 200-character head, kept
  for a day. It existed because the ROW did not — a message expired at thirty minutes, its failed row
  retired an hour later, and by the time anybody read the counter there was nothing left to point
  at. Its three jobs are all Activity's now, and each is strictly better as a row than as a copy of
  one: *show me what never ran* (a `failed` queue row, never dropped, never clipped, never pointing
  at a pad note another device deleted), *the button* (the row's own re-fire, posting the FULL words
  as a work item in the `cwd` the row has always carried), and *have I dealt with this* 
  (`activityDismiss.ts`, which files a row without deleting it). `noteStuckSends` — the strip's one
  red reading — is pushed by App from those rows instead, which also fixed what the ledger got
  wrong: it kept counting a row for a day after the user had dealt with it, because a dismissal is
  not something a separate store can see. **The localStorage key is deliberately NOT deleted**:
  `migrateGiveUps` in `core/queue/migrate.ts` converts every un-retried row into a `failed` queue row exactly once
  (`waterplane.giveups.migrated`), using the pad note's full text where the note survives and a FRESH
  ackId always — the ledger's id may still hold a verdict in the host's ledger, and a retry carrying
  it would be re-acked with that verdict and never delivered — and leaves the source value alone, so
  a conversion that got something wrong has not also destroyed its input.

### `repoColors.ts` + `RepoColorSheet.tsx` + `shared/repocolor.ts` — which repo is which colour

The per-repo colour is not decoration. It is what tells two group headers apart mid-scroll, what a
session row carries as a left stripe, and — since the tab strip — what identifies a tab at ~85 px,
where the label is one word and an ellipsis. Three things were wrong with the version that shipped.

**1. The hues were not spread.** `repoHue` was `hash * 137.508 % 360`: a golden-angle spread, which
spreads CONSECUTIVE inputs and does nothing whatever for arbitrary ones. Two repo names hash to two
arbitrary numbers, and two arbitrary numbers land 3° apart about as often as 100°. Measured on this
desktop, two of sixteen repos came out 9° apart — one colour, twice, in a strip 30 px tall. A
PALETTE removes that by construction: twelve hues at 28°–38° spacing, indexed by the same hash, so
two repos are either the same colour or a clearly different one. "The same" is a state the UI can
see and offer to fix; "nearly the same" is one it cannot.

**2. Which repo is the blue one is not a thing a stylesheet can know.** Everything else in
`styles.css` is validated against a contrast floor and picked once. This one is a person's own
association, so it is the one part of the palette that can be overruled — a hue pinned per repo,
and a choice of RING to draw the unpinned ones from (`spectrum`, `cool`, `warm`, and a
colour-blind-safe six).

**3. The colours did not match the tab strip.** See the strip's own note below: one token, one
surface.

The split is the usual one. `shared/repocolor.ts` is pure and node-tested — the rings, the hash, the
override resolution, the clash report, and `spreadRepoColors`. `repoColors.ts` is the store half:
one value, ONE writer, and a subscription. `format.ts`'s `repoHue` reads the config as a MODULE
value rather than through a hook, because there are ~30 `repoAccentStyle(...)` call sites and every
one of them is a `style=` in the middle of a list render; what a component needs from a change is
the RE-RENDER, not the value, and two components subscribe for exactly that (`App` and the strip,
which is mounted beside it and would otherwise keep the old colours until the next session list
arrived).

Rules the sheet holds, all of them the repo's own:

- **A count on a control is a filter.** *12 repos share a colour* is a button, and it opens exactly
  those twelve.
- **Nothing applies itself.** *Give them separate colours* is a tap. It says what it will do first,
  it moves only the repos that actually collide (one already alone on its hue keeps it, so the ones
  you recognise stay recognisable), and it **never moves a hue somebody pinned** — a tidy-up that
  silently un-chooses a choice is the draft-clobber rule wearing a different hat.
- **A blocked verb is a sentence.** With more repos than the ring has hues, some must share whatever
  the button does; the note says so and names the two ways past it, rather than grey out the tap.
- **A pinned colour survives a change of ring.** The alternative reading — "slot 4 of whatever ring
  is current" — moves a colour a person chose, without them asking.
- **Synced** (`waterplane.repoColors`), unlike `waterplane.theme` beside it in the allow-list. The theme is a
  fact about the DEVICE; which colour `usmc` is, is a fact about the person, and a repo recognised
  by one colour on the phone and another on the desktop is not recognised at all.

The contrast promise is kept where it always was: only the HUE is a fact about the repo, and
`--repo-sat` / `--repo-lit` per theme are swept over all 360 hues by `theme.test.mjs` — so nothing
that can be picked here can make a name unreadable. The colour-blind ring is measured there too,
under the same CIEDE2000-after-simulation code the chart palettes are held to, because a hue GAP
cannot say anything about CVD: 12° and 40° of hue are the same colour to a deuteranope.

### The session header is two rows, and the break is stated

**Since 2027-01-01** row one is the name over repo · model with `.hdr-ctl` (bell, ×, ☰) beside it, and
`.hdr-row2` is `.hdr-view` (tabs, still) plus the scrolling `.hdr-cmds`. The story below is why a row is
a child of its own; where it says the controls share the SECOND row, they now share the first.
`core/session/statusFacts.ts` is what the status line reads: the context number (the CLI's gauge, else the
curve's last reading, else none), and whether the reader's own strip already names the shells, asked of
`liveReading` itself so the two cannot drift. `core/session/ZoomPop.tsx` is the popover behind `Aa`: it
stays open while the two sizes are tapped, and both the scrim and Back close it.

The session screen's header was four rows of chrome over the output you came to read: the title,
the derived name under it, the chip strip, and the five icon buttons that could not fit beside the
chips. The last of those is the one worth understanding, because it was not a sizing accident that
a smaller basis would have fixed — a wrapping flex row breaks on BASE sizes before it shrinks
anything, so a chip list measuring wider than the row pushes the controls onto a line of their own
however well the chips themselves scroll.

So the break is a child now (`.hdr-row2`) holding both of the things that share the second row, at a
100% basis that can only ever start a line, with `.hdr-cmds` at a basis of ZERO inside it so a long
chip list eats its own row rather than anybody else's. `.hdr-ctl` groups the icon buttons so the row
can break between the chips and the controls and never between the controls themselves. The typing
-room keeps stay DIRECT children of the header, deliberately: the rule that hides everything else in
that mode is `.screen.typing .topbar > *:not(.hdr-typing-keep)`, and a keep nested in the group
would be hidden along with it.

Two more things came off the same pass. A header button is smaller than a button in a sheet
(40 px against `.key`'s 46×44) — the fingertip is right to spend in a menu or on a form, and in a
bar that already wraps every 4 px of it is measured against a whole ROW of the screen. And the
derived session name flows INLINE beside the branch rather than claiming a line of its own: it still
wraps and is still never clipped, which is what four words are for, but a short name now costs
nothing.

The header also wears the repo's hue as a 3 px left edge — exactly `.row-wrap`'s stripe, and exactly
the colour of the tab you got here from. In typing room the stripe goes with the rest of the bar: a
coloured edge down the side of the screen is a bar drawing itself where the bar is gone.

### `SessionTabsBar.tsx` + `sessionTabs.ts` — the sessions you have open, as a strip

The third always-on bar, and the third time the same argument about where a layer may live decides
the shape: `App` returns early once per overlay, so a bar that must be on every screen is mounted
beside it in `main.tsx` (`NetPulseBar`, `LocalRtBar`, then this). That means it can read neither
`App`'s session list nor its setters — hence a store module with ONE writer (`noteSessionTabs`, fed
by the data `App` is already rendering), one subscribe/emit, and taps that leave as events `App`
listens for (`TAB_ATTACH_EVENT` / `TAB_CLOSE_EVENT`). The two verbs are then `App`'s own `attach`
and `closeSession`, unchanged: the strip adds no send path and decides nothing about what a session
is.

**What it is for.** Everywhere else in this app the sessions are a COLUMN grouped by repo — right
for surveying twenty of them, three gestures deep when you are bouncing between two: Back to the
launcher, find the row, tap it. This is the one surface where they sit side by side, one tap from
wherever you are.

- **The colour is the repo's own** — `format.ts`'s `repoHue`, the same ring and the same pinned
  answers the launcher headers and every row stripe use, so a tab is recognised before it is read.
  It is a TINT under `--fg` text and not coloured text: a repo-hued label on a repo-hued ground is
  the one pairing the palette cannot hold at 4.5:1 across all 360 hues, which is what
  `theme.test.mjs` sweeps the circle for. The selected tab is a stronger mix of the SAME hue plus a
  cap of it on its top edge — never the accent blue, which would take the repo identity off the one
  tab you are looking at.
- **The tint is the launcher's own token, over the launcher's own surface.** `--repo-fill` is the
  hue at `--repo-veil` as an ALPHA, `--repo-fill-on` the same at `--repo-veil-on`, and the strip's
  ground is `--bg` — which is the LIST's ground, not the `--panel` a bar in this app usually wears.
  That is what makes a tab and its repo's group header the same COLOUR rather than the same hue in
  two mixes: they were `--tab-veil` over `--panel` against `--repo-veil` over `--bg`, two numbers
  tuned apart at different times, which is what "the colours nearly match" was.
  Those three shapes (`--repo-fill`, `--repo-fill-on`, `--repo-edge`) are declared on the ELEMENTS
  that carry `--repo-accent`, never at `:root`: a custom property's `var()` references are resolved
  on the element that declares it, so a `--repo-fill` written at the root resolves its accent to the
  fallback, computes to a flat transparent and inherits that down to every tab. The symptom is a
  strip of colourless blocks and nothing in the stylesheet that looks wrong.
- **Light mode fills harder than dark** (`--repo-veil-on` 46% against 40%), while the WASH goes the
  other way (10% against 18%) and stays exactly where it shipped. The light accent is a 28%-lightness colour over a white surface, so
  the mix that reads as a solid tab on near-black washes out to grey here — which is what "the tabs
  have no colour in light mode" turned out to mean; the wash stays low because it sits behind TEXT
  of its own hue on the group header — the one pairing already near the floor — and every point of it
  spends some of that. 46% is the most the fill can take and
  still carry `--fg` at 4.5:1 over all 360 hues, which `theme.test.mjs` measures rather than
  assumes.
- **The shape says which tab is the front one.** Rounded at the top only, standing on the strip as a
  rail; the open one is three pixels taller and capped in its own hue. Height rather than brightness
  alone, because "brightest" is also what a repo with a vivid hue looks like. `TAB_STRIP_H` and
  `.sess-tabs`'s `height` are one number in two files and `sessionTabs.test.mjs` holds them
  together: drift and every screen in the app either pads clear of a bar that is shorter than it
  thinks or floats one over its own first row.
- **What a tab is DOING is the launcher's answer, not the strip's.** The tab carries
  `sessionFacts.tsx`'s `SessionStatus` — the same `sessionStatus()` call the row badge, the per-repo
  roll-up and the status filter make — and wears those badges' own five colours: `--accent` working,
  `--dead` waiting on you, `--limit` at the usage limit, `--muted` idle, `--dead` exited. It used to
  hold two booleans of its own (`running`, plus a bare `turnActive`), which is a fourth copy of a
  ladder three surfaces already share, and it drifted in exactly the way that predicts: a session
  blocked on a question and a session at the usage limit both drew as the same quiet grey dot as one
  with nothing left to do, and so did a session whose main loop had stopped while two background
  agents kept working — the case `sessionStatus` exists to get right. The tooltip's words are
  `STATUS_LABEL`'s for the same reason.
- **A running turn SPINS, and only a running turn.** The glyph slot is a dot for the four states that
  are not going anywhere and the launcher's own `Loader` for the one that is — the same icon
  `statusPill` puts beside the word *coding*, so the strip and the row say "working" in one picture.
  The argument against it was real and is written into this file's own history: the strip is 34 px of
  EVERY screen and an animation there is one you cannot leave. What overturned it is that a colour is
  not motion — a green dot sat among four other coloured dots and read as a state, so "is it still
  going?" stayed a question you answered by opening the session, which is the gesture the strip
  exists to save. The mitigations are what make it payable: it runs only while a turn is actually
  running, only on the tabs running one, it stops itself the instant the turn ends, and
  `prefers-reduced-motion` stills it. Stilled, it is still a spoked RING where the others have a dot
  — a busy mark that degrades to "looks idle" would be worse than never animating.
- **How many fit is a setting, and it is not a limit.** `--stab-n` sizes each tab to `1/N` of the
  strip so exactly N fill it; everything past N is still there and the strip scrolls sideways, with
  the active tab scrolled into view when it changes. What the number decides is how WIDE a tab is,
  and therefore how much of its name you can read — which is why it is per device with the other two
  strips' argument: three tabs is a measurement of the screen in your hand. **Three and not four is
  the default** because the names are up to FOUR words: a quarter of a 360 px phone is ~85 px, which
  is one word and an ellipsis, so the default is set by legibility and the capacity is one tap away.
- **Three orders, three different things to want.** `open` is the sequence they were started in and
  never moves, so a tab's position is learnable. `frequent` puts the ones you open most under the
  thumb — a HABIT. `recent` puts the one you were last in first, which is what "where was I"
  actually asks, and is the only order that MOVES under you (the tab you just left walks to the
  front) — a choice, never the default. **The tie-break is always the open sequence**, under all
  three: two sessions with the same count, or the same unknown instant, would otherwise swap places
  on every publish depending on nothing but object order, and a tab that moves when nothing changed
  defeats the whole strip.
- **The open store keeps two facts and migrates the one it used to keep.** `{n, at}` per session —
  the count orders `frequent`, the instant orders `recent` — written by the same tap, so there is
  one store to prune rather than two to keep in step. `migrateOpens` converts the old bare count
  rather than dropping it (a count takes weeks of use to re-earn, an instant takes one tap), and a
  migrated row has no instant until it is next opened, which `orderTabs` reads as longest-ago — true
  of a session nobody has touched since the upgrade, and never "just now".
- **The open counts are per device and pruned on publish** (`pruneOpens`), never against an EMPTY
  session list — a cold start and every dead tunnel look exactly like "no sessions", and deleting a
  device's ordering history because the socket has not answered yet is a loss with no way back. The
  count is bumped in `App`'s `attach`, not in the strip: every route into a session goes through
  that function, and a count that only saw taps on the strip would rank the sessions you reach from
  the launcher last.
- **The × asks** (`Confirm.tsx`, never `window.confirm` — a native modal blocks the WebView's event
  loop). Ending a running CLI process is not something a 22 px target beside the label a thumb is
  aiming at may do on its own, and the question names the session and says the conversation is kept
  either way — it ends in `closeSession`, which is an archive, not a delete.
- **It renders nothing with no sessions**, and its published height goes to zero with it. A strip
  that is permanently empty is furniture — `LocalRtBar`'s reason for being off by default, one step
  further.
- **The label is `tabLabel`'s decision**: the host's ≤4-word `tabTitle` when it has derived one, the
  session's own title otherwise, with the repo prefix cut off the fallback (the tab is already
  coloured by that repo, so `usmc · main` in 90 px spends half the label restating its own stripe).
  Never blank and never invented.
- **The tab is not the only place those words are read.** The session screen's header shows the
  derived name IN FULL (`.brand-name`, wrapping rather than clipping, `Sparkles`
  because it is the machine's title and not one anybody typed) — which is what makes four words
  worth deriving: the strip abbreviates, and this is where the name is read whole. Absent rather
  than blank when nothing has been derived, and dropped with the model subtext in a collapsed
  header, because both are context and the collapse exists to give the rows to the output.

### The logo at the top left (`HomeButton.tsx`)

On a phone the start page was reached by the back arrow of whatever was open, once per screen, and the count
of open tabs was a small number at the right end of the machine strip that did not look like a button. The
owner asked (2026-12-28) for one place that is the same on every screen: today's logo, with its number, at the
top left, leading to the start page.

- **Mounted beside `App`, like the strips.** So it cannot call `App`'s setters. A tap only counts (`homeAsked` in `core/route/home.ts`),
  `useRoute` answers it with the two setters every close uses. There is no second writer of the route, and the
  start page can read the same count to know it was asked for by hand.
- **It is a picture, not an icon** (`LogoScene`, `brand/corner*.svg`). The framed tile, on a second card, with a pill for the
  number, was three outlines in a cell of 56 x 44 and looked pasted on (owner, 2026-12-29). The plane over the water fills
  the cell instead and the number stands on the water, with no outline of its own.
- **It lands on the start page itself.** A close is one Back and the header arrow returns to the sheet a session was
  started from (`routeStep`). Both would stop on the way here: from Settings over Connection the button would have
  shown Connection. `routeStep`'s `home` skips those two rules and searches for the bare launcher, which is what the arrow
  does wherever no sheet lies under the session, so Back afterwards is the same in both cases.
- **One height for the strips and the button, `--ui-bars-h`.** Eleven rules added the two strips up by themselves. With
  a third thing of a least height beside them that sum is a `max()`, and one place that forgot it would lie under the
  logo. Each strip takes what the sum leaves it: 22 px each with both on, the whole 40 with one, so no
  empty half-line stands beside the logo.
- **What the connection strip gave up.** It is 56 px narrower. The graph is cut at its old end and the words after
  a check, a count, a volume or the delay go. While bytes move on a narrow phone, their rate stands in for that direction's
  total, which the health sheet still has (`09-strips.css`).
- **The open-tabs list keeps Ctrl+E, the main menu's line and the tab strip's button.** The machine strip holds a
  button only on a wide window with the tab strip off, where it is the one way left.

### The Agents view (`core/launcher/AgentsView.tsx`, `agentsWords.ts`)

- **One array per list.** `agentLists` buckets by `sessionStatus`; the sentence counts those arrays, so it cannot disagree with the cards.
- **A list's order never follows activity** (working: newest session first), or a card moves under the finger.
- **The CPU is "at its limit" after six readings of 90 % in a row**, not for one: a build's spike is not news. A gap in the readings breaks the row.
- **"Busiest session" is only about sessions.** `procs.bySession` leaves out programs outside every session, so the line says *busiest session*, never *what uses the CPU*, and says nothing under one whole core.
- **It holds the desktop's watch lease while it is up**, so the tiles fill with the strip switched off.
- **`LocalRtSheet` draws one subject when it was opened at one** (`subjectOf`, `cut`): the same parts, minus `why(…)`. The whole screen is the sheet without a focus.

### The start page's views (`core/launcher/startView.ts`, `SessionsView.tsx`)

The page of repos answers every question at once, and a person who only wants to start something reads all of it first
(owner, 2026-12-28). So the start page opens on **Sessions**: `core/start/`'s box and the open tabs. **Cockpit** is the
page of repos, whole; nothing was taken out of it, because all of it is in use.

- **One pure rule** (`startViewOf`): a repo focus is always Cockpit (only it can show one repo), then the view used last,
  then the default (phone Sessions, wide Cockpit). The demo's first cue counts as a default: it points at a repo's button.
  A forced view is not remembered; a tap and the logo are.
- **The two views are two files over one model** (`useLauncherModel`), and what both draw is `LauncherHead.tsx`: the menu,
  the usage chip, the offline card, the standing rows. The strip is at one place and one height on both, so a tap on it
  moves nothing under the finger. A mark that is there only sometimes takes a second line of the header.
- **The rows are the open-tabs list itself** (`core/sessions/TabList.tsx`, `page`), not a second list. On the page it takes
  no caret and highlights nothing until something is typed: a highlight says "Return opens this", which is false there.
- **Each view keeps its own scroll** (`useKeptScroll.ts`), and the filter typed over the tabs is kept with it.
- **The view is read from storage when drawn, not as the bundle loads**, so the demo's own storage is asked.

### The launcher list

- **The launcher is ONE list** (`repoGroups`, from `repoGroupsOf` in `core/launcher/model.ts`): a repo group header per repo, whether or
  not it has a live session, its sessions under it and its worktrees as start-point rows. There used
  to be a second section below the recent lists — "Repos & worktrees" — and between them a repo's
  verbs were split by an accident: the group header carried files/new/focus/build, the repo row
  carried camera/first-prompt/branch/hide, and WHICH half you were offered depended on whether that
  repo happened to have a session open, so closing the last session moved half a repo's affordances
  a screenful down the page under two lists whose length nobody controls — and the same repo drew
  two headers, two accents, two counts. Order is sessions-first in the live list's own order (the
  drag order owns it), then the remaining repos alphabetically; a status filter drops the sessionless
  repos, since a repo with nothing running cannot be "waiting".
- **A session row is titled by what it is ABOUT, not by `main`.** The row's first line used to be
  the branch — the repo is on the header above it, so the branch is the part the header lacks. On a
  desktop where every primary sits on `main` that made the first word of every row the same word,
  and it was the widest thing on the line: the derived name, the status tags and the age were what
  got pushed off the end. Now the branch is `shared/naming.ts`'s `branchLabel` — absent when it is
  git's own default AND the target is the primary worktree — and the space it frees goes to
  `SessionInfo.tabTitle`, the desktop's own ≤4-word name for the conversation (`.row-name`, muted
  and lighter than `.row-title`, `Sparkles`-marked because it is a machine's reading and not a name
  anybody typed). A row is never left blank: no branch and no derived name falls back to the repo.
  The name is CLIPPED here and wraps only in the session header — a list is scanned, a header is
  read. **A worktree keeps its branch even when it is called `main`**, because there its branch is
  the only thing telling it from its siblings, and `GitView`/`BranchPicker` keep theirs because a
  branch is the subject of those screens rather than a label on them. Titles already PERSISTED as
  `usmc · main` lose the word at draw time (`trimDefaultBranch`, in the session header, the reopen
  rows and `tabLabel`) — no stored title is rewritten, least of all one somebody typed.
- **The group header is DOCKED** (`position: sticky; top: 0` on `.repo-group`, `.list` being the
  scroller). A repo with twelve sessions is taller than the screen, and scrolling into its rows
  scrolled its name off the top — after which every row is titled by its own BRANCH, so three
  `main · done · 3h ago` lines in a row say nothing about which repo you are reading. The header
  stays until the next repo's header pushes it out, which is also what makes the left stripe do its
  job: the stripe means "same repo as the header", and that only reads while the header is on
  screen. Two background layers, not one — the single `transparent 70%` gradient let row text show
  straight through a pinned header, so the `--bg` it always sat on is now stated as the base layer
  under it, and a 1px `--line` bottom rule keeps the pinned header from reading as one block with
  the first row. Sticky, never fixed: fixed would outlive the launcher on every other screen.
  `.repo-group.idle` is put back to `static` — it has no rows under it to keep a name above, and
  `background: none` (deliberate, the tint is for a group that has rows) would pin it transparent.
- **What fits beside a name.** Header acts are files, untracked, `+`, **build** and close-all, with
  camera / first-prompt / focus / branch / hide behind `⋯`. Seven always-on 42px buttons need ~300px
  of a 390px row: the strip broke onto a line of its own under every header and each repo came out
  three lines tall. Build stays out front — it is the rate-limit escape hatch, the thing you reach
  for when a session cannot run, and it may not be a tap deeper. The buttons are 38px for the same
  arithmetic.
- **A repo with nothing running is ONE ROW** (`.repo-group.idle`): same markup, same accent, same
  verbs, but the chips come back onto the name line (`order`, not `flex-basis: 100%`), the tinted
  band is dropped (it is for a group that HAS rows under it) and the row carries its own divider,
  since a run of idle repos has no session rows between them. Given the full header treatment,
  sixteen idle repos were a wall in which the repo with twelve sessions read exactly like the
  fourteen with none. The chevron becomes an aligned `.repo-group-nub` — which is a `<span>`, so
  `.repo-group-toggle > span:first-of-type` (written for the NAME, since the chevron beside it is an
  `<svg>`) landed on the nub and started every idle name 98px into its own header until the nub
  claimed that selector back.
- **The local/external switch lives in the menu.** It used to be a full-width segmented bar directly
  under the topbar: two 46px buttons plus their padding, ~62px of permanent vertical space on every
  launcher paint, for a choice almost nobody makes twice a week — and on a phone that was the
  difference between the first repo group being on screen and being below the fold. It is a VIEW
  selector, so it sits with the other nine view entries behind `menu` (`.more-act`, the active one
  marked `.more-act.on`, both carrying their counts). What has to stay visible is not the choice but
  which side of it you are ON, because `external` is the one launcher state that shows none of your
  repos and "everything vanished" must not be the only clue: the closed menu button grows a
  `.nav-tab` chip for the non-default tab, and the external list's head carries a `.tab-back` pill,
  so leaving does not mean finding the menu again. The connection readout that sat above it went at
  the same time — a permanent green `open · 100.x.y.z` restating what the net-pulse strip shows live
  and what `conn-banner` says the moment it stops being true; the address is still in the Settings
  head and in the offline card's "last known host". `.segmented`/`.seg` stay in the stylesheet:
  `SendSheet` is built from them.
- **A session row opens into the READER, not only into the terminal** (`openReader` in `core/term/useTermFeed.ts`,
  the `List` button in `.row-acts`). "Where did this one get to?" is the commonest reason to tap a
  row and the most expensive way to ask it: attach, wait for a full scrollback replay to paint an
  xterm, flip to the reader, open the outline, go back — five actions, three paints, per session, and
  it is asked of six sessions in a row. The tap sets read mode BEFORE the attach (`readModeRef` is
  only re-assigned on the next render, so the ref moves by hand, or the transcript is fetched twice:
  once by `attach`'s prefetch, once by the reader) and fires the outline verb after it. That verb is
  `readerCmd`, which outlives the session it was fired in while `TranscriptView` is keyed on the
  session id — so `attach` now CLEARS it on the way in. Un-cleared, a find bar opened in one session
  re-opened itself over the next one the moment its reader mounted. The button is **absent** for a
  backend that keeps no conversation log, exactly where the header's reader toggle is absent, and
  tracked as `session.read` rather than `session.attach`: opened-to-look and opened-to-work are
  different uses of the same list, and the counters should not merge them.
- The set-level verbs (fan out, schedules, rescan) and the repo listing's AGE moved onto the one
  section head, whose label now takes a **`flex: 1 1 12em` base**: a flex line breaks on base sizes
  before it shrinks anything, so a head that cannot fit its icon row beside the text drops the ICONS
  to their own line instead of squeezing the text into a one-word-per-line column — which is what
  "Sessions & repos · 35 live in 15 repos" did once the head carried the repo verbs too.

### `vite.config.ts` — chunking is an update boundary, not a load-time tweak

`manualChunks` looks like a page-speed setting and is not one here. `webbundle.ts` ships the phone
only the files whose sha256 moved since the bundle it already has, so the chunk layout decides how
much goes over the roaming Tailscale link when anything changes.

With one monolithic chunk that mechanism did nothing: a one-line UI edit re-sent the whole ~1 MB,
every time, to every device. Split react / xterm / icons / sheets / app, an ordinary edit re-ships
~247 KB.

Nothing is lazily loaded, and that is deliberate — this only changes which file a module is packaged
in, never when it is fetched. The app shell has to be complete on first paint because the common case
is a phone opening it with the tunnel already bad.

**`boot` is a chunk for order, not for size.** `hostBoot.ts` moves the keys of a desktop switch before any store reads one,
and is `main.tsx`'s first import for that. Chunks run in the order they need each other, though: packaged with `features`,
it ran after `ext-vault` had read some 40 per-desktop keys. Traced 2026-12-28 in the built demo, whose own
storage is swapped in at the same moment: the journey that reloads with words in the box found an empty one. By the same
order, a switch in the app would show the other desktop's typed words and auto-send setting until the next reload, and the
first change would write them over this one's (read from the code, not seen on a phone). The group takes `storage.ts` along, so any chunk that reads a
key loads this one first.

### `updateBar.ts` — the × that did nothing, and the two bars named the same thing

Two unrelated things on this phone are called an "update bar", and both bugs here came from that.

**The dead ×.** `core/Banners.tsx`'s `CliUpdateBanner` is the DESKTOP CLI strip: `claude 2.1.236 →
2.1.267 available`, the `brew upgrade` button, the brew log under it. Its dismiss was checked as
`update.available && !running && !recentResult && dismissed === sig`, with `sig` the version pair —
so a dismissal only counted while an upgrade was still *available* and no result was fresh. The two
bars people actually want gone are the ones that fail both halves: `Updated: updated to 2.1.267`
(`available` is false by then, `recentResult` is true) and a standing `lastError`. On those, the ×
was a button that recorded a string and changed nothing on screen; the bar left when its 30 seconds
ran out, which reads as the tap having worked once and not the next time.

The version pair could not have fixed it either: after an upgrade `current` and `latest` are equal
and stay equal, so "the available bar" and "the bar reporting what happened" have the same
signature. `updateBarView` names every reason the bar can be up — version pair, `lastResult.at`, and
`lastError` — and hides exactly the bar that was waved off. A newer release, a fresh `brew upgrade`
result or a new error is a different signature and comes back on its own, which is the property the
old per-version rule was reaching for. An upgrade in flight is never hidden (the × is disabled while
it runs, and the log under the bar is the only place that upgrade is visible), and `RESULT_FRESH_MS`
is now one constant rather than `30000` written three times in the same function.
`updateBar.test.mjs` pins each of those, including the reported case.

**The CSS collision.** `UpdateBanner.tsx` — the staged-WEB-BUILD bar, a different component on a
different subject — also styled itself `.update-bar`, and its rule is `position: fixed; bottom:
…; z-index: 60`, defined far below the other `.update-bar` block. So the desktop-CLI strip and the
plain-HTTP warning, both written as INLINE bars directly under the header, were silently torn out of
the flow and dropped on top of the composer, while the `<pre class="update-log">` inside the same
`.update-bar-wrap` stayed behind at the top: one bar, split across the screen, covering the send
row. It also inherited `flex-wrap: wrap`, which put the × on a line of its own.

The floating one is `.staged-bar*` now, and both blocks carry a comment saying the other exists. A
shared class name between two components is not a shortcut here — nothing in the build warns, and
the loser is whichever block the bundler emits first.

## Back lands where the list was (`scrollKeep.ts`)

The owner's report (2026-11-26): start a session from a row far down the waiting-work list, swipe back, and
the list is at its top again. The route came back (the right sheet, its cut) but the place in it did not.
`App.tsx` draws one overlay at a time, so the sheet under a session or another sheet UNMOUNTS, and its
scroll container is new when Back draws it again. The launcher had solved this for itself alone
(`launcherScroll`), so every other sheet showed the bug.

The fix is one module rather than a ref per sheet, because "no matter where in the app" is the promise and
a per-sheet fix is forgotten by the next sheet:

- **Recorded as the person scrolls**: one capture-phase `scroll` listener on the document files the offset
  of any scroller inside a `.sheet` under the Back-stack entry on screen (`routeStack` depth and key). The
  element is named by its path below the sheet: each step's tag and first class, with an index, so a state
  class that comes and goes does not lose it.
- **Restored only on a RETURN**: `landRoute.ts` calls `scrollLanded` next to `routeLanded`, with the same
  verb. A push or a fresh open forgets that depth and everything above it, so opening a sheet anew still
  starts at its top; only the pop that comes back to an entry gets its offsets.
- **Waits for the list**: a list read from the host may be short for a moment, and setting `scrollTop`
  then clamps it. So an offset is set only once the element can hold it, tried every frame for up to
  three seconds, and recording is paused meanwhile, so the clamp is never filed as the position. A touch,
  a wheel or a key ends the wait: the person has taken over.
- **The screen leaving is not the screen landing**: for the first 300 ms a `.sheet` node already in the
  document at the moment of Back is skipped, so an offset is not written into the sheet being closed.
- The terminal and the reader are not sheets and keep their own rules; the launcher keeps its own,
  which also scrolls the row just visited into view.

The journey `back-keeps-scroll` scrolls the waiting-work list, opens the add sheet over it and takes Back
both ways; without the module it lands at 0.

## Moved out of skill `web-chrome` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

Prose cut from `.claude/skills/web-chrome/SKILL.md` when it was groomed. Verbatim; the rules stay in the skill.

### `link.ts` — it was six modules

It was six modules with four independent derivations of "am I online". (`link.ts` is now a facade over `link/`; the store is `link/linkStatus.ts`.)

### `giveups.ts` — the tombstone

**`giveups.ts` — DELETED**, its localStorage key deliberately NOT: `migrateGiveUps` converts every
  un-retried row into a `failed` queue row exactly once, with a **FRESH ackId always**. Its three jobs
  are Activity's now, "have I dealt with this" included (`activityDismiss.ts` files a row without
  deleting it).

The queue's one-shot migrations (`migrateGiveUps` among them) are `core/queue/migrate.ts`; the rule's owner is `web-send`.

### `SessionTabsBar.tsx` — the design-iteration prose

`SessionTabsBar.tsx` + `sessionTabs.ts` — **the open sessions as a strip**, the THIRD always-on bar
  and `link.ts`'s shape again: one store, ONE writer (`noteSessionTabs`, fed by `App`'s own render
  data), taps leaving as EVENTS because the bar is mounted beside `App` and cannot call its setters —
  the two verbs are `attach` and `closeSession`, unchanged, and **no new send path**. **The colour is
  the repo's own** (`repoHue`) as a TINT under `--fg`, never repo-hued text on a repo-hued ground
  (the one pairing the palette cannot hold at 4.5:1 across 360 hues); the selected tab is a STRONGER
  MIX OF THE SAME HUE plus a cap of it on its top edge and three more pixels of HEIGHT (brightness
  alone cannot say "front tab" — a vivid repo looks that way anyway), never the accent. **The tint is
  the LAUNCHER's token over the LAUNCHER's surface** — `--repo-fill`/`--repo-fill-on` as ALPHAS, the
  strip's ground `--bg` not `--panel` — so a tab and its group header are the same COLOUR, not the
  same hue in two mixes tuned apart (`--tab-veil`/`--repo-veil`, which is what "the colours nearly
  match" was). **Those three shapes are declared on the ELEMENTS carrying `--repo-accent`, NEVER at
  `:root`**: a custom property resolves its `var()`s where it is DECLARED, so a root `--repo-fill`
  computes to flat transparent and inherits colourlessness into every tab, with nothing in the
  stylesheet looking wrong. **Light FILLS harder and WASHES lighter than dark** (46/10 against
  40/18, the wash exactly where it shipped — it sits behind text of its own hue), the fill's ceiling measured in `theme.test.mjs`, never chosen. **`TAB_STRIP_H` and
  `.sess-tabs`'s height are one number in two files**, pinned by `sessionTabs.test.mjs`.
  **What a tab is DOING is `sessionStatus()`**, never booleans of the strip's own — the same five
  buckets and the same five colours (`--accent`/`--dead`/`--limit`/`--muted`/`--dead`) the row badge,
  the roll-up and the filter share, words from `STATUS_LABEL`; the two booleans it replaced drew
  *waiting on you* and *at the limit* as the same grey dot as *nothing left to do*. **A running turn
  SPINS** — `statusPill`'s own `Loader`, only while a turn runs, only on tabs running one, stilled by
  `prefers-reduced-motion` into a spoked RING that is still not a dot.
  **How many fit is a setting and NOT a limit** (`--stab-n` is a tab's floor, `1/N`; fewer open, a tab is as wide as its name; the rest scroll,
  the active one is scrolled into view) — per device with `netPulse`'s argument, because three tabs
  is a measurement of THIS screen; **default 3 because the names are up to FOUR words**. **How many
  are DRAWN is a second setting that IS a limit** (`tabsLimit`, default 10, `limitTabs` pure/tested):
  the open session is always drawn, and the cut is COUNTED at the strip's end (`+N`, words not a
  control). **THREE orders** (`open` / `frequent` = the habit / `recent` = where was I, the only one
  that MOVES under you — and the DEFAULT, by the owner's ask), and **the tie-break is always the open sequence** or tabs swap places on a publish that
  changed nothing. The store is `{n, at}` per session, ONE store for both orders, `migrateOpens`
  converting the old bare count rather than dropping it (**no instant reads as longest-ago, never as
  just-now**); bumped when a session COMES ON SCREEN (`openOwed`, off the published active id — Back, hash, `session.focus` and a create all skip `attach`), **pruned on publish but NEVER
  against an empty session list** (a cold start and a dead tunnel look identical). **The × asks**
  (`Confirm.tsx`) and archives. **Nothing to show ⇒ nothing drawn**, height
  published as 0. `tabLabel` is the one label rule: the host's ≤4-word `tabTitle`, else the title with
  the repo prefix cut, never blank and never invented — and the SESSION HEADER draws that name in
  FULL (`.brand-name`, wrapping, `Sparkles`), INLINE beside the branch, which is what four words are
  for.

### `repoColors.ts` — the golden-angle history

`repoColors.ts` + `RepoColorSheet.tsx` (+ `shared/repocolor.ts`) — **which repo is which colour, as
  a decision a person may take.** The hue was `hash * 137.508 % 360`, a golden-angle spread that
  spreads CONSECUTIVE inputs and nothing else: two of sixteen repos here measured 9° apart — one
  colour, twice. Now a RING of hues ≥24° apart indexed by the same hash, four rings to choose from
  (one measured under simulated CVD in `theme.test.mjs`, because a hue GAP says nothing about that),
  and **a hue a person may pin per repo — which SURVIVES a change of ring** (you chose a colour, not
  a slot). **`format.ts`'s `repoHue` reads a MODULE value**, never a hook: ~30 call sites are a
  `style=` mid-render and what a change needs is the RE-RENDER — `App` and the strip subscribe for
  exactly that. **The count IS the filter** (*12 repos share a colour* opens those twelve);
  **nothing applies itself** — *give them separate colours* moves only what collides, keeps a repo
  already alone on its hue, and **NEVER moves a pinned one**; more repos than hues is a SENTENCE,
  never a dimmed button. **Synced** (`waterplane.repoColors`) where `waterplane.theme` is not: the theme is a
  fact about the device, which colour `waterplane` is, is a fact about the person. Only the HUE is ever
  decided here — `--repo-sat`/`--repo-lit` per theme are swept over all 360 hues, so nothing
  pickable can make a name unreadable.

### The session header — the four-row history

**The session header is TWO rows and the break is STATED** (`.hdr-row2`). It was four — title,
  derived name, chips, and the five icon buttons that could not fit beside the chips — and that last
  one is not a sizing accident: **a wrapping flex row breaks on BASE sizes before it shrinks
  anything**, so a chip list wider than the row pushes the controls onto their own line however well
  it scrolls. One child at a 100% basis can only ever start a line; `.hdr-cmds` sits at basis ZERO
  inside it so a long list eats its OWN row; `.hdr-ctl` groups the buttons so the break never lands
  between two of them. **The typing keeps stay DIRECT children** — `.screen.typing .topbar >
  *:not(.hdr-typing-keep)` hides a nested one with its group. A header button is 40px, not `.key`'s
  46×44: in a bar that already wraps, 4px is measured against a whole ROW. The header wears the
  repo's hue as `.row-wrap`'s own 3px stripe — and drops it in typing room, where the bar is gone.

### Typing room and the corner group — measurements and bug stories

**Typing room** (`chromeMode.ts`, `uiScaleSteps.ts`) — while the caret is in the compose box the chrome ABOVE it is hidden and the
  terminal keeps the rows (measured: all of it together left TWO lines). **The signal is FOCUS, not a
  keyboard measurement** — but LEAVING is: Android's back gesture keeps the caret, so `trackKeyboard` blurs the box only when the viewport returns to its height AT FOCUS after provably dropping a keyboard's worth, held still `KEYBOARD_SETTLE_MS` ("grew back from the shortest" fired on the opening animation and shut the keyboard). CLI mode is excluded. What survives is the output and two buttons —
  **outline** (which does not end typing mode) and **menu** (`typingPeek`, which brings the chrome back
  without giving up the caret). The strip is absolute, never `fixed`. **Full screen is the same layout
  asked for BY HAND** (`fullMode`, the terminal's own corner button, not persisted): same class so the
  two never drift, drawn on BOTH surfaces (the exit must exist wherever the mode can be entered), and
  the **special-key row STAYS** — with no keyboard those keys are the only way to answer the CLI.
  **`chromeMode.ts` is the whole conjunction, pure and node-tested** — every bug here was a bug in
  the conjunction. Three rules: **`onSessionScreen` gates BOTH hiders** (the strips it hides —
  `.net-pulse`, `.localrt-bar` — are mounted OUTSIDE `App` and hidden by an attribute on `<html>`, so
  an ungated mode took them off the launcher and every sheet; `composeFocused` survives the back
  button, no blur fires on unmount) · **`fullScreen` resets on leaving the session** (a hidden header
  you never asked for is the state bug, not its symptom) · **the peek suspends full screen too**, or
  the ☰ asks one hider to let go while the other holds on and reads as dead. The corner button
  carries `keepFocus`: without it the pointerdown blurs the box and the button moves out from under
  the finger before its own click lands.
- **The corner group** (`.term-zoom`, top right of the TERMINAL *and* the READER, floating for the
  `conn-banner` reason — a strip in flow refits the grid and SIGWINCHes the PTY): the **reader/CLI
  switch** (moved OFF the header — full screen hides that row, and this is the control you want most
  in the layout you read a long turn in), the zoom pair, then **full screen LAST** — the group is
  anchored RIGHT and grows leftward, so the right-most button is the only one that never moves when a
  zoom button drops off its ladder. **It draws and toggles what is ON SCREEN (`chromeHidden`), never either switch**: drawn from `fullMode` it said *enter* while typing room hid the chrome; drawn from `fullScreen` it said *leave* over a header the ☰ peek had brought back — a dead tap both times. `fullScreenTap` (pure, tested) asks for the opposite of what is visible and moves BOTH the switch and the peek to agree. **Two stored zooms, one per surface** (`waterplane.termZoom` / `waterplane.readerZoom`): the
  terminal is told to xterm as PIXELS, the reader is ONE `--ui-font` override on its subtree
  (`readerScale`, clamped as a PRODUCT), wrapper `display: contents` so `.tr`'s height still resolves
  (`uiScaleSteps.ts`'s `termFontPx`/`nextTermZoom`, a multiplier ON the text size — smaller font is a
  BIGGER grid, and the refit's report is what resizes the PTY). **No px readout** over live output;
  at an end of the ladder that button is ABSENT with the end named, never dimmed.

- **The corner group leaves the terminal box** (2026-11-24, R-toolbar-012; geometry `cornerPlace.ts`, the drag `useCornerDrag.ts`). `.term-area` clips on purpose and
  paints below the compose box, so the group is a portal on `.screen` and an empty `.term-zoom-anchor` stays
  in the box for CSS to move (typing room, banner) or hide (box under 96px). Dropped wholly over the terminal
  it is an offset from that anchor, kept in the box; dropped anywhere else it is a gap to the screen's right
  edge and its nearer top or bottom, so it rides up with the keyboard. The clamp is redone on every layout and
  never stored. Inside `.screen`'s padding only: the always-on strips live there and paint above the group.

### Second trim pass: measured numbers and incident stories cut from the skill (verbatim)

- theme.test.mjs checks token parity, 4.5:1 text, 3:1 charts, CVD separability and all 360 repo hues.
- routing.ts: unwinding INTO a transient overlay (hash) landed on the screen underneath (the annotator's return from `SendSheet`, prompt stranded in its draft); depth is pushed because Android 13+ asks at the START of a predictive-back swipe.
- resumeRoute.ts: Every ordinary reload keeps the hash; the APK's update does not — Capacitor's `setServerBasePath` ends in `loadUrl(appUrl)`, the bare start URL, and so does the cold launch after a merely STAGED build.
- resumeRoute.ts: storing `location.href` would carry a `dlPath` and re-open a download on the next restart.
- Bundle chunking: one monolithic chunk re-sent ~1 MB for a one-line change.
- Markdown.tsx: a relative href in the WebView replaces the whole app with a blank 404.
- SessionTabsBar: repo-hued text on a repo-hued ground is a pairing the palette cannot hold at 4.5:1 across 360 hues; the selected tab also gets three more pixels of height.
- SessionTabsBar: a root `--repo-fill` computed to flat transparent and inherited colourlessness into every tab with nothing in the stylesheet looking wrong.
- SessionTabsBar: sessionStatus has five buckets and colours; the spinner is `statusPill`'s `Loader`, a spoked ring under `prefers-reduced-motion`.
- Header: a chip list wider than the row pushes the controls onto their own line however well it scrolls; one child at a 100% basis can only ever start a line.
- Header: in a bar that already wraps, 4px is measured against a whole ROW.
- Typing room: every bug here was a bug in the conjunction.
- Typing room: an ungated mode took `.net-pulse` and `.localrt-bar` off the launcher and every sheet.
- Corner group: drawn from `fullMode` or `fullScreen` it said the wrong verb whenever typing room or the ☰ peek had changed what is visible — a dead tap.
- LauncherScreen: with a second section below, WHICH half of a repo's verbs you got depended on whether it happened to have a session open.
- Corner group zooms: the terminal is told to xterm as PIXELS, the reader is ONE `--ui-font` override on its subtree (`readerScale`, clamped as a PRODUCT), wrapper `display: contents` so `.tr`'s height still resolves.
- ZoomableImage.tsx: clamped pan, GPU-derived scale ceiling, `will-change` only during a gesture.
- themeOverlay.ts: the overlay style is cached and injected pre-bundle by `index.html` like the theme attribute.
- ArchiveSheet.tsx: `session.kill` leaves the row `exited`, which then suppresses the "Recently closed" entry.
- ArchiveSheet.tsx: its entry point is deliberately not the section header, which disappears when the shortlist empties.
- repoColors.ts: `--repo-sat`/`--repo-lit` per theme are swept over all 360 hues.
- headerCmds.ts: a `/compact` chip rendered beside "no slash commands" typed Claude's vocabulary at a backend that reads it as PROSE.
- SessionTabsBar.tsx (full original bullet): - `SessionTabsBar.tsx` + `sessionTabs.ts` — **the open sessions as a strip**, the third always-on bar, in the link store's shape:   one store, ONE writer (`noteSessionTabs`, fed by `App`'s render data); taps leave as EVENTS (the bar is   mounted beside `App` and cannot call its setters) — `attach` and `closeSession`, **no new send path**.   **The colour is the repo's own** (`repoHue`) as a TINT under `--fg`, never repo-hued text on a repo-hued   ground; the selected tab is a stronger mix of the same hue plus a cap of it on its top edge, never the accent.   **The tint is the LAUNCHER's token over the LAUNCHER's surface** (`--repo-fill`/`--repo-fill-on` as   alphas, the strip's ground `--bg`), so a tab and its group header are the same colour.   **Declare those shapes on the ELEMENTS carrying `--repo-accent`, NEVER at `:root`**: a custom property   resolves its `var()`s where it is DECLARED, so a root `--repo-fill` computes to flat transparent. **Light FILLS   harder and WASHES lighter than dark** (ceiling measured in `theme.test.mjs`).   **`TAB_STRIP_H` and `.sess-tabs`'s height are one number in two files**, pinned by `sessionTabs.test.mjs`.   **What a tab is DOING is `sessionStatus()`** (`sessionFacts.tsx`), never booleans of the strip's own — the   row badge, the roll-up and the filter share it; words from `STATUS_LABEL`; a running turn SPINS (still under `prefers-reduced-motion`).   **How many FIT is a setting, not a limit** (`--stab-n`, per device, default 3); **how many are DRAWN is a limit** (`tabsLimit`, default 10, `limitTabs` pure/tested): the open   session is always drawn, the cut is COUNTED at the strip's end (`+N`, words not a control). **THREE   orders** (`open` / `frequent` / `recent` — the DEFAULT and the only one that MOVES under you), and   **the tie-break is always the open sequence**. The store is `{n, at}` per session; `migrateOpens` converts   the old bare count (**no instant reads as longest-ago**); bumped when a session COMES ON SCREEN   (`openOwed`, off the published active id), **pruned on publish but NEVER against an empty session list**   (a cold start and a dead tunnel look identical). **The × asks** (`Confirm.tsx`) and archives. **Nothing   to show ⇒ nothing drawn**, height published as 0. `tabLabel` is the one label rule: the host's ≤4-word   `tabTitle`, else the title with the repo prefix cut, never blank and never invented; the session header   draws that name in full.
- Typing room (full original bullet): - **Typing room** (`chromeMode.ts`, `uiScaleSteps.ts`;   state in `core/session/useSessionChrome.ts`) — while the caret is in the compose box the chrome ABOVE it is hidden and the   terminal keeps the rows. **The signal is FOCUS, not a   keyboard measurement** — but LEAVING is: Android's back gesture keeps the caret, so `trackKeyboard` blurs the box only when the viewport returns to its height AT FOCUS after provably dropping a keyboard's worth, held still `KEYBOARD_SETTLE_MS`. CLI mode is excluded. What survives is the output and two buttons —   **outline** (which does not end typing mode) and **menu** (`typingPeek`, which brings the chrome back   without giving up the caret). The strip is absolute, never `fixed`. **Full screen is the same layout   asked for BY HAND** (`fullMode`, the terminal's own corner button, not persisted): same class so the   two never drift, drawn on BOTH surfaces (the exit must exist wherever the mode can be entered), and   the **special-key row STAYS** — with no keyboard those keys are the only way to answer the CLI.   **`chromeMode.ts` is the whole conjunction, pure and node-tested** . Three rules: **`onSessionScreen` gates BOTH hiders** (the strips it hides —   `.net-pulse`, `.localrt-bar` — are mounted OUTSIDE `App`, hidden by an attribute on `<html>`; `composeFocused` survives the back   button, no blur fires on unmount) · **`fullScreen` resets on leaving the session** (a hidden header you never asked for) · **the peek suspends full screen too**, or   the ☰ reads as dead. The corner button   carries `keepFocus`: without it the pointerdown blurs the box and the button moves out from under   the finger before its own click lands.
- Corner group (full original bullet): - **The corner group** (drawn by the terminal area, web-term's `core/session/` file; `.term-zoom`, top right of the TERMINAL *and* the READER, floating for the   `conn-banner` reason — a strip in flow refits the grid and SIGWINCHes the PTY): the **reader/CLI   switch** (moved OFF the header — full screen hides that row), the zoom pair, then **full screen LAST** — anchored RIGHT, growing leftward, so the right-most button never moves. **It draws and toggles what is ON SCREEN (`chromeHidden`), never either switch**. `fullScreenTap` (pure, tested) asks for the opposite of what is visible and moves BOTH the switch and the peek to agree. **Two stored zooms, one per surface** (`waterplane.termZoom` / `waterplane.readerZoom`): (`uiScaleSteps.ts`'s `termFontPx`/`nextTermZoom`, a multiplier ON the text size — smaller font is a   BIGGER grid, and the refit's report is what resizes the PTY). **No px readout** over live output;   at an end of the ladder that button is ABSENT with the end named, never dimmed.
- LauncherScreen.tsx (full original bullet): - `LauncherScreen.tsx` (`core/launcher/`) — **the launcher is ONE list**   (`repoGroups`, a memo in `useLauncherModel.ts` over `repoGroupsOf` in `model.ts`): a repo group header per repo whether or not it has a   live session, its sessions under it and its worktrees as start-point rows . A repo with nothing running is ONE ROW. **Launcher state is module stores: the screen unmounts under every sheet**, and a filter must survive the round trip. Session rows sort strictly by `createdAt` (status never enters the key), with a manual per-device   order, same-repo rows kept contiguous and a companion shell glued under its session (`glueCompanions`, applied in `model.ts`). The local/external switch is a menu entry, not   a segmented bar, but WHICH view is showing stays on screen. **A row opens into the READER too**   (`openReader`): read mode set BEFORE the attach (the ref moves by hand or the transcript is fetched   twice), outline fired after — and `attach` CLEARS `readerCmd`, or a verb fired in one session   re-fires over the next reader that mounts. (the reader ref moves by hand or the transcript is fetched twice)
- CloseSheet.tsx (full original bullet): - **`CloseSheet.tsx` + `closeModel.ts`** (`core/launcher`, replacing the old single-cut close dialog) — the bulk   close as seven combinable FACETS (state, idle-for, open-for, underneath, words at stake, conversation,   repo) instead of five single-cut buttons: facets AND, options within one OR, every chip cross-counted   against the OTHER active facets (`facetCounts`'s `withoutFacet`, as `backlogFilter.ts`'s age/status pair). A full `Sheet` reached via `useBackStep`, never a route of   its own. The list under the chips is the actual rows (`SessionFacts`) with a per-row "keep" toggle; the   foot sends `session.remove` once per row still in and says `close N · stops M background shells`   before it stops them — "closing a session stops its shells, fully" (web.md; not in CLAUDE.md). `N = 0` is a sentence,   never a dimmed button. A session a TIMED prompt is aimed at starts KEPT (`isKept`) and `timedKeptNote` says so — never silently spared. Reasoning: [web.md](#the-close-sheet-facets-that-combine-replacing-five-single-cut-buttons).

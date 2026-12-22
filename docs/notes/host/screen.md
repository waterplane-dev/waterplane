# Host: reading the claude screen

_Split out of `docs/notes/host.md` (index: [host.md](../host.md)); headings and text moved verbatim, relative links one directory deeper. Notes index: [docs/notes/README.md](../README.md)._

### `prompt.ts`

- `prompt.ts` — two-stage prompt detector: lenient scan of a stripped byte window produces a
  *candidate*, re-detected STRICTLY against `screenText()`. Needs a selection cursor or dialog
  footer, capped labels, indices 1..N with a bounded gap (`AskUserQuestion` wraps descriptions).
  Checkbox rows ⇒ `multi` (a digit toggles). Unparsable dialog ⇒ `awaitingInput`. **Both stages must
  survive a screen they can only half-read**, because every failure here is one silent nothing: the
  cheap gate matches the footer with its spaces REMOVED too (`hasDialogFooter` — a repaint erases a
  cell and steps over it rather than rewriting the space, so a byte window reads `Entertoselect`)
  and scans `PROMPT_GATE_BYTES`, several repaints wide, since the footer is not the last thing
  drawn; an option row tolerates any ONE-character marker before the index (only `❯` is *proof* of a
  cursor — a marker we don't recognise must cost us the cursor, not the whole box); and a label is
  cut before the preview pane the newer box draws to the RIGHT of the options, on the same rows.
  `packages/host/test/prompt.test.mjs`. **Output never retires a prompt** — the TUI repaints its working line under
  a live box, and clearing on data + re-detecting only after 600 ms of quiet made the answer panel
  blink in and out about once a second (unreadable, untappable). Only the strict verifier clears it;
  the check is a debounce with a CEILING (`PROMPT_MAX_STALE_MS`) so a repaint storm delays it by a
  bounded amount instead of starving it, real input re-verifies within 250 ms, and a turn starting
  (`UserPromptSubmit`) or the PTY exiting clears it outright. And a strict parse that FAILS while a
  dialog footer is still on screen is a half-drawn repaint, not a box that left: the published box is
  kept for `PROMPT_MISS_MAX` such misses (each re-arming its own next check, since a box answered at
  the desk leaves a quiet screen) before degrading to `awaitingInput`. `e2e-promptlive.mjs`.
  **A box may be TALLER than the terminal**, so the strict pass no longer anchors on index 1: the
  visible run is published with the indices it has plus `truncated`, and only the lenient gate keeps
  the anchor (it has no footer or cursor to lean on, and prose numbered from 2 under a busy session's
  working line would otherwise read as a box). Not a gap but an OSCILLATOR — the approve panel takes
  its height from the terminal, so publishing null unmounted it, the terminal grew, the PTY resized,
  claude repainted a box that now fit, and the panel came back, about once a second. The cheap gate
  is the same rule: with a box published a gate miss falls through to the render (a frame wider than
  `PROMPT_GATE_BYTES` pushes the footer out of a window the box is plainly still on screen in) —
  only the strict verifier clears a prompt, which was always the stated rule and had one exit around
  it.
  **A repaint WE asked for is not evidence the box is gone** (`RESIZE_REPAINT_MS`, `lastResizeAt`).
  The oscillator above was described and half-cured: the panel takes its height from the terminal, so
  it was made to stop GROWING without limit. What was left is that it still changes the height ONCE,
  each way — and a resize is a SIGWINCH, and a SIGWINCH makes this TUI clear and repaint the whole
  screen. Every capture taken across that repaint is half-drawn *by construction*, and they were
  being counted against `PROMPT_MISS_MAX`: three of them at `PROMPT_CHECK_MS` retired a box that had
  never moved, the panel unmounted, the grid grew back, another SIGWINCH, the box parsed again, the
  panel returned — measured from a phone at about 2 Hz, which is a live question nobody can answer.
  Every part of it was individually correct. So the miss budget, which exists for a screen we
  happened to catch mid-repaint, is not spent on one we KNOW is mid-repaint because we asked for it;
  `dialogStillUp` still gates it, so a box genuinely closed during a resize is retired on that same
  pass with no budget at all. Pinned in `packages/host/test/prompt.test.mjs` from the phone's own
  wrapped-footer screen, which parses cleanly at both widths — the screen was never the problem.
  The web half is the other bound: `.approve-opts` is height-capped on BOTH branches now (only the
  `rich` column had it, and the reported box was a six-option chip grid), and Submit/Esc moved OUT of
  that scroller — capping a list with the commit button inside it puts the only control that answers
  a multi-select below the fold.

  **A geometry too small to draw a composer in is not a viewport** (`shared/ptysize.ts`,
  `sessions.resize`/`create`, web `Terminal.report`). Both ends used to accept any size above two
  rows, which is how a session ran three rows tall for forty minutes. Nothing failed loudly: the
  phone's terminal container was laid out with (almost) no height — a sheet over it, the reader view,
  a WebView mid-layout — `FitAddon` divided that container by the cell size exactly as it is supposed
  to, and reported `54x3`. As arithmetic it is right; as a viewport it is nothing. The consequence is
  not cosmetic, because the claude TUI cannot draw its composer box in three rows: text typed into
  that session appears NOWHERE on the rendered screen, and the rendered screen is the only thing
  `deliver.ts` has to confirm a delivery with. So every send answered `unconfirmed`, every `absent`
  verdict correctly authorised a re-send that also could not be read back, and the composer stacked
  five copies of one prompt that nobody could see — twenty-eight consecutive `deliver.echo` misses
  filed against a heuristic that was working perfectly. A layout bug wearing a delivery bug's
  clothes, and it presented to the user as "sending from the app is broken".
  Two guards, because the two ends have different jobs. The CLIENT does not REPORT a fit it measured
  on a collapsed container (`drawableViewport`), and deliberately does not update its
  last-reported geometry when it withholds one, so the report that follows the collapse is not
  skipped as a no-change; withholding costs nothing, since the layout change that ends the collapse
  fires another fit and `session.attach` re-states the geometry on reconnect. The HOST clamps rather
  than refuses (`ptySize`), on `resize` AND on `create` — a client reporting a small grid still has a
  session open, and a PTY bigger than the viewport is a scrolled view, which is survivable, while one
  too small to read back is not. The floor is 12 rows and 20 cols: under any real phone in portrait
  (≈24-40 rows), so it can only ever catch a measurement nobody was looking at. Clamping on `resize`
  is also what HEALS a session already stuck at three rows — the next report differs from the stored
  size, so it is applied rather than skipped. `packages/shared/test/ptysize.test.mjs`.

  **A box that has scrolled UP is a box that was answered** (`isComposerRow`, `dialogStillUp`). The
  detector scans upward and had no bottom anchor at all, which was sound while the reasoning was
  "an alt screen is repainted, so what is on it is what is up". This CLI does not use an alt screen:
  it scrolls, and the strict pass reads the last 60 rendered LINES — so a box answered thirty
  seconds ago is still in that window, still carries its `❯` and its footer, and was re-detected on
  every check until the conversation pushed it out. Reported from the phone as *"these dialogues are
  stale and block sight to the consoles"*, and it is three faults at once: an approve bar for a
  question nobody is being asked, eating the terminal's height in front of a live console; an
  `awaitingInput` interlock that makes an idle session "waiting" and holds everything queued for it;
  and `PROMPT_MISS_MAX` never running out, because the miss counter only counts parses that FAIL.
  Ground truth, three captures off the real binary (workspace-trust, a Bash permission box, the
  resume-from-summary box): **while a dialog is open the CLI draws no composer** — the footer is the
  last non-blank row — and the composer comes back under the box once it is answered. So the rule is
  "is a composer drawn below this box", asked of something structural: its full-width rules, its
  `❯` input row (a row that is not a numbered option), its mode line. A row COUNT was tried first
  and could not separate a real composer from a shell stub echoing one prompt per Return, which is a
  live box in every e2e that drives one. The failure direction is deliberate: a composer we no
  longer recognise reads as "no composer", i.e. the box lingers exactly as it did before, where the
  opposite mistake would retire a LIVE box and take the approve bar with it. Strict pass only — the
  lenient gate reads a byte window whose bottom is wherever a repaint stopped.
  `packages/host/test/prompt.test.mjs`.
  **A checkbox box is SUBMITTED on its own row**, so an answer of `\r` is not a keystroke to write
  wherever the cursor is: Return on option 1 — where the cursor starts, and a digit does not move it
  — toggles that option, undoing the user's own pick and leaving the box open. `navToSubmit()`
  measures the gap to the unnumbered `Submit` row in SELECTABLE ROWS (an option's wrapped
  description is a screen line the arrows step over, not a row), and `sessions.submitPromptBox()`
  walks it there against the RENDERED screen, re-reading between moves — pressing Down N times
  open-loop would encode a guess about whether a digit moves the cursor and whether the list wraps,
  while a loop that re-measures converges on an overshoot. No Submit row or no cursor on screen ⇒
  the bare Return, i.e. what it did before. `e2e-checkbox.mjs`.

  **…and the commit row's marker slot is the CURSOR GLYPH only**, unlike `OPTION_RE`'s deliberately
  permissive one. There a loose slot is a defence: an unrecognised marker used to cost the whole
  option row. Here it is the opposite — the row is two common words, so `- Next` or `# Next` in the
  agent's own prose inside `NAV_WINDOW` reads as a commit row. "Newest box wins" hides that while
  the real row is on screen; restricting the slot means the bullet cannot be the target when the
  real row has scrolled off either. An unrecognised cursor glyph costs the walk, which falls back
  to the bare Return it always did.

  **…and that row does not always say "Submit".** Read off the installed binary (claude 2.1.267),
  the multi-select list is handed `submitButtonText: <on the last question> ? "Submit" : "Next"` —
  an `AskUserQuestion` carrying SEVERAL questions draws "Next" on every question but the last.
  `SUBMIT_ROW_RE` matched the one word, so on exactly those boxes `navToSubmit` found no commit row
  at all, returned null, and every Submit from the phone fell back to the bare Return that toggles
  whatever the cursor is sitting on. That is the health board's *Placing the cursor on a multi-select
  Submit row* going red: 1 good / 5 missed all-time, with the captured sample showing the word
  "Next" where the rule was looking for "Submit". Both words are matched now and the one that was
  DRAWN travels (`SubmitNav.label` → `DetectedPrompt.submitLabel` → the phone's button), because
  Return on "Next" moves to the following question rather than answering, and a button reading
  Submit over that row is a claim about what a tap does. Absent (row or cursor scrolled off) reads
  as "Submit", which is what it always said. The commit row is still anchored at BOTH ends with a
  one-character marker slot, so a numbered option labelled "Next" (`1. Next`) cannot fill it.

  **One box stays ONE box while the TUI repaints under it** (`sameBox`, `mergeBox`). The strict pass
  runs about twice a second while a dialog is up and reads whatever is legible AT THAT MOMENT — and
  this CLI scrolls, so panning the console, a repaint the phone's own answer card provoked, and a
  box taller than the terminal all change that. Each change re-published a different
  `DetectedPrompt` for a question nobody had touched, and a re-publish is not cosmetic: the phone's
  card is keyed on `promptFingerprint`, so collapsing it or hiding it — the two ways to answer at
  the DESK instead — was undone on the next repaint; an answer already queued against the old
  fingerprint goes `stale`; and `applyPrompt` fires a push per change. Reported as "the console
  refreshes itself sometimes and that seems to trigger a redraw of the questions dialogue… super
  annoying if I want to answer by the CLI only".

  The identity question is answered by the CLI where it can be. `askId` (`askbox.ts`) is the pending
  call's own id plus the question index inside it: minted upstream, in the log before anybody
  answers, and untouched by any repaint. Two `AskUserQuestion` boxes in a row have different ones,
  so nothing has to be guessed and the merge is provably safe.

  Everything else — a tool approval, a trust dialog — carries no such call, and there identity is
  structural: kind, shape (`multi`/`nav`), and the option rows at the indices the two passes SHARE,
  with labels compared by prefix in either direction. There the QUESTION is compared strictly too,
  because without an id nothing else stands between "this box again" and "the next box, whose
  buttons mean something else", and a wrong question over live buttons is the one mistake this must
  not make. Those boxes are a few rows tall and do not truncate, so the strictness costs them
  nothing. It is not a rule that could be relaxed on a hunch: driven against a shell stub,
  `detectPrompt` published ONE box's question three ways inside four seconds — `Do you want to
  proceed?`, then `1. Yes 2. No bash-3.2$ for i in 1 2 3 …`, then a third — because the question is
  up to four lines joined from above option 1 and on a scrolling screen those lines are whatever is
  there. `e2e-promptlive.mjs` therefore pins the OPTIONS across a repaint stream and says why it
  does not pin the question.

  Three things a review of the first cut found, all of them the same failure — one box mistaken for
  another — and all of them now pinned in `packages/host/test/prompt.test.mjs`:

  **A matching `askId` is not enough; the ROWS still have to agree.** The id says which question the
  LOG holds, not that the screen is still drawing it, and it is minted by a matcher working on a
  handful of labels. Two questions of one ask that share "Yes" and "No" got the same id, so after a
  Tab to question 2 the card stood unchanged over question 2's buttons — index 3 reading `Not sure`
  while a `3` keystroke picked `Later`.

  **Agreeing on the TUI's own rows is agreeing on nothing.** `Other`, `Chat about this` and
  `Type something` are drawn under every question the TUI draws, numbered like options. A new box
  taller than the terminal can present nothing but those, and two generic rows matching the previous
  box's two generic rows glued the dead box's question AND its labels onto the live one, with
  `truncated` cleared, for as long as nobody panned. So at least one agreeing index must be a row of
  the box's OWN (`GENERIC_ROW_RE`).

  **`kind` is derived, so it must not outrank an id.** It comes from the question plus the labels,
  and a truncated pass has no question — an ask whose words contain "proceed"/"plan"/"approve"
  therefore flips `tool`→`select` on every pan, and `kind` is IN the fingerprint. Tested after the
  id now: where the CLI has named the box, its own id beats a reading of words that are not on
  screen. Unnamed, `kind` still decides — a "2" at a trust dialog and a "2" at a tool approval are
  different acts.

  **And a published label is never rewritten, in either direction.** "The screen cut this one, so
  the longer read is the truer one" fails twice: the labels ARE the fingerprint, so growing one
  restarts the card and makes a queued answer stale — the thing the merge exists to stop — and a
  garbled longer read (a panel border the side-panel cut missed) would then win permanently, since
  the correct shorter read could never take it back. What makes a cut label readable is `desc`/`ask`,
  which carry the CLI's own words.

  **`samePrompt`, not `JSON.stringify`.** `applyPrompt` decided "changed" on the serialised bytes,
  which also compare KEY ORDER — and the merge builds its object in its own order. The pass after
  every merge therefore bought a broadcast, a push and an oracle call (a plugin event now) for a card that had not moved.

  `mergeBox` is the other half: the published box wins every field it has and a fresh parse may only
  ADD — an index nobody had seen yet, a real question where the placeholder stood, a longer reading
  of a label the screen had cut. Nothing is invented; every option in the result was read off this
  screen, for this box, while it was up. A label only ever GROWS, because a narrow repaint must not
  rewrite a label a queued answer named. The result is byte-identical pass after pass, which is what
  makes the card stop moving. `askId` is the exception to "published wins" — it takes the freshest
  reading, since a pass that could not reach the log says nothing rather than something older.

### `askbox.ts`

- `askbox.ts` — **the question as the CLI wrote it, not as the terminal cut it.** `AskUserQuestion`
  is a TOOL CALL: its question, labels and full per-option descriptions are in the conversation jsonl
  before anyone answers, while the screen's copy is truncated at the right edge, cut again by the
  preview pane, and on a tall box scrolled off. So the scraped box is ENRICHED — `ask` (the real
  question) and per-option `desc`. Only a PENDING call counts (a `tool_result` means that box is
  gone), newest wins, matching is by LABEL and never by index (the TUI appends "Type something." /
  "Chat about this", and a truncated run starts above 1), and a cut label is a PREFIX so containment
  runs one way only. Two labels must agree AND be a majority of the smaller side — one is not enough,
  two boxes in a row can both offer "Yes". All three fields are **outside `promptFingerprint`** on
  purpose: enrichment arriving one check late must not invalidate a queued answer. Cached on the
  log's mtime (the strict pass runs ~twice a second while a box is up). `packages/host/test/askbox.test.mjs`.

#### Two things the log knows that the screen cannot be asked

**`recoverHead` — the options a tall box scrolled off its own top.** A box with six options and a
description each does not fit a phone's terminal, so the CLI scrolls its top away and the strict
pass publishes a run starting at 4. The card then offered three buttons for a six-option question,
with a line saying the rest were unreachable — which is a question you cannot honestly answer from
the phone, and is exactly what was reported ("the first options I have are scrolled away already
and therefore missing in our selection dialogue").

The recovery is exact rather than heuristic, because the TUI's numbering is the tool's own. Read
off the installed binary (claude 2.1.267), the drawn list is `[...the tool's options, "Other",
("Chat about this")]` numbered from 1, so the log's option *i* IS the row a keystroke of *i*
selects. Two rules keep it honest. It must be PROVED: at least one index the two lists share has to
agree (prefix-wise — the screen cuts a label, the log does not) and no shared index may disagree, so
a run made up only of the TUI's own appended rows overlaps nothing and returns null. And it only
ever ADDS: a label already on screen is left exactly as scraped, because `promptFingerprint` is
built from the labels and rewriting one would make an answer already queued against this box read
as stale. `truncated` goes with the recovery — nothing is unreachable from the card any more.

**`pickAsk` — WHICH logged question is on screen, or nothing.** `asks.find(askMatches)` took the
FIRST question of the call that overlapped, and one `AskUserQuestion` may carry several. Two of them
sharing two labels is ordinary — "Yes"/"No" are in both halves of most pairs — so after a Tab to
question 2 the matcher handed back question 1, and with it question 1's `askId` (so `sameBox` called
the new box the old one), question 1's descriptions, and question 1's first options as the
"recovered" head a digit would select. Every one of those is a wrong number where the rule is that a
heuristic degrades to absent. So every candidate is scored and a UNIQUE winner is required: a tie
means the screen does not say which question it is showing, and the honest answer is no enrichment
at all — the box is still published, with the labels as the terminal cut them.

**`AskQuestion.id` — the one handle on a box that a repaint cannot move.** The pending call's
`tool_use` id plus which of its questions this is (`<toolUseId>#<n>`). The `#n` is load-bearing: one
`AskUserQuestion` may carry several questions and the TUI draws them one at a time with Tab between
them, so the id alone would call two different boxes one box. What it is FOR is `prompt.ts`'s
`sameBox` — see below; nothing else about a box on screen survives a repaint, and this is minted by
the CLI and written down before anybody answers. Outside `promptFingerprint` for the same reason
`ask` and `desc` are.

### `planbox.ts`

- `planbox.ts` — **the plan a plan-approval box asks you to approve.** Reported from the reader: the
  card said "Claude has written up a plan and is ready to execute. Would you like to proceed?" over
  three buttons, and the plan itself was nowhere on the phone — the terminal draws it ABOVE the box,
  long scrolled away on a phone grid, and the reader is fed by the log.

  `askbox.ts`'s route does not exist here. Measured on 2.1.x (2026-10-08, a picture-app session): the
  `ExitPlanMode` call is **not in the jsonl while its box is up** — the log ends on the `ToolSearch`
  that loaded the tool; the assistant record lands only once the box is answered. What IS on disk is
  the plan FILE the CLI draws that box from, the path its own footer names after "ctrl+g to edit".
  Its location comes from the log, never from the screen (the footer wraps at phone width): the
  newest `plan_mode` attachment's `planFilePath` when the tail still holds one, else
  `<config>/plans/<slug>.md` off the `slug` every record carries.

  The box is recognised by its QUESTION ("…a plan…"), never by `kind`: that question also says
  "proceed", which `prompt.ts`'s older rule files under `tool`. The text rides as
  `DetectedPrompt.plan` (`text`, `path`, `cut`), capped at `PLAN_CAP` because the box is part of
  `SessionInfo` and goes out on every `session.updated` while it is up; outside `promptFingerprint`
  for `desc`'s reason. Cached on the log's mtime AND the file's (`Session.planCache`) — the plan can be
  edited while its box is up, and `mergeBox` takes the freshest read for the same reason. Every miss
  is absent: no log, no slug, no file, an empty file.

  Once the box is answered the call IS logged, and the parser renders its `input.plan` as a prose
  block ahead of the tool row — a `lite` document would otherwise carry the plan only behind a
  folded row nobody opens. `packages/host/test/planbox.test.mjs`.

### `login.ts`

- `login.ts` — **the sign-in link, reassembled.** `/login` is the one flow that cannot be finished
  inside this app: the CLI prints a 300-character OAuth URL, a browser has to visit it, and the code
  it returns has to get back into the CLI's own input. At phone width the grid breaks that URL across
  six rows with nothing joining them, so it was untappable, unselectable and untypeable — the session
  read as `awaitingInput` for ever. `detectLogin` rejoins it (`shared/urls.ts`) off the RENDERED
  screen and publishes `SessionInfo.login`; it rides on `checkPrompt`'s strict pass, which the login
  screen's own dialog footer has already paid for. Detection is on the URL's SHAPE (an OAuth query,
  or an auth-shaped path while the code input is visibly up), never on the CLI's prose — same reason
  `limit.ts` states about banner phrases. `applyLogin` mirrors `applyPrompt` (a broadcast per repaint
  otherwise) and keeps `at` across repaints of the same URL, because a login link expires and its age
  is the difference between a page that signs you in and one that refuses. `e2e-login.mjs`.

### `limit.ts`

- `limit.ts` — usage-limit banner + reset parsing → auto-continue, plus the **resume queue** in
  `sessions.ts`: a limit is an ACCOUNT fact, so sessions block as a group on one reset instant and
  resuming them together is self-defeating. Order steerable (`limit.first` → starred →
  longest blocked), a failed resume arming a host-wide hold-off; `limit.resume` overrules the clock.
  **How MANY resume at once is a mode** (`LimitResumeMode`, persisted in `.waterplane/limit.json`,
  `limit.setMode`): `one` (default, wait for each verdict) / `repo` (one per worktree, via the send
  queue's own `serialGroup`) / `all`. In every mode the FIRST resume of a wave goes alone — the probe
  — because "don't spend N attempts on one wall" is an argument about the account, and it stops
  applying the moment one session provably works again (a fresh block or a still-blocked verdict
  makes the wave unproven again). The gap between two resumes is a rate limit that survives every
  mode. UI: `features/limits/BlockedSheet.tsx` off the launcher's "N blocked" chip. Verified by `e2e-limitqueue.mjs`
  (serialized default) and `e2e-limitparallel.mjs` (probe first, parallel across repos, never two in
  one worktree).
  **Keep banner phrases out of
  strings/comments repo-wide** — printing one on screen false-positives.

#### `detectHeadlessLimit` — the same wall, hit by a run with no terminal

Four things in this daemon call `claude` with no PTY at all: `review.ts`'s **check** and
**validate**, `assess.ts`, and `sessions.ts`'s advisory summary. All four went through
`execFile(claude, ["-p", "--output-format", "json"])`, and all four reported a failure as
`String(err)`.

What that produced, out of a real `.waterplane/reviews.json` row:

```json
{"checkStatus": "error",
 "checkNote": "Error: Command failed: claude -p --output-format json",
 "checkDetail": "You've hit your session limit \u00b7 resets 5:10pm (Europe/Berlin)"}
```

The note names no fact anybody can act on and reads as a broken install; the sentence that says what
actually happened, and the hour it stops being true, was in the **detail** the whole time, one
disclosure chevron away. Measured on CLI 2.1.236: a refused headless run exits non-zero, puts the
banner in the envelope's `result`, and writes **nothing to stderr** — which is exactly why the
`(stderr || String(err))` ladder every caller shared could only ever reach the useless half.

So `detectHeadlessLimit(stdout, stderr)` unwraps the envelope (`result`, plus `error` when it is a
string), joins it with the raw streams, and hands the lot to `detectLimitText` — the same regexes the
PTY path uses, so there is one statement of what a block looks like and not a second one that drifts.
A miss degrades to the caller's old message: a wrong "the account is out of quota" on a run that died
for a missing binary would be worse than the errno it replaced, since it describes something that
fixes itself in five hours.

`limitNote(det, verb)` is the sentence all four say. Two rules in it:

- It states **what did not happen** ("Nothing was checked"), never that something failed. The
  reviewer never ran, so there is no verdict about the work — reported as a failure it reads as one.
- It is **not the banner's wording**. This string travels to a phone, into a notification and onto
  disk; re-printing upstream's phrasing is how a readout false-positives the detector that produced
  it.

`BacklogCheckStatus` and `BacklogValidateStatus` gain **`limited`** for the same reason `error` was
wrong: the check did not fail, it did not happen. The web renders it in `var(--limit)`, the one
colour every at-limit fact in this app wears. And `check()`/`validate()` **skip the diff-review
fallback** on a limited first pass: the fallback exists for a reviewer that could not answer, not for
an account that will refuse the second run exactly as it refused the first.

`packages/host/test/headlesslimit.test.mjs` pins the envelope shape, the stderr-only variant, the two
false positives (an ordinary bad verdict, junk on stdout) and the sentence.

### `spendwall.ts`

- `spendwall.ts` — **a balance is not a window.** An API-key / cloud account whose credit ran out, or
  that hit a workspace / organisation / gateway spend limit, is read as a wall by `limit.ts`
  (`LimitDetection.spend`, line-anchored so prose that merely quotes the error is not one) and by
  `limitlog.ts` (the CLI's synthetic API-error turn, `LimitLogVerdict.spend`). Wording: the installed
  CLI bundle (2.1.300) for the credit and gateway messages; the workspace sentence is the API's own,
  least certain. A plan banner outranks, so subscription behaviour is unchanged.
  **No ladder:** typing into an empty balance earlier changes nothing, so a spend wall takes ONE
  attempt, at an instant the message printed in full or the earliest active usd CALENDAR period's
  reset (`periodBounds`, via `setSpendPeriodSource` from `main.ts`), else `noteGaveUp` - the person is
  told it needs them. A clock time is never guessed. With no printed instant the missing reset is the
  rule answering correctly, so `limit.reset` records neither a miss nor a good.
  `packages/host/test/spendlimit.test.mjs`.

### `limitlog.ts`

- `limitlog.ts` — **the same question, asked of the CLI's own log, which is DATED.** A banner is the
  last thing a blocked session prints, so it sits in the scrollback tail for as long as that session
  sits idle — days — and `checkLimit` re-affirmed it every sweep, re-resolving its bare "resets 10pm"
  against TODAY. Nothing lifted it either: while the session is quiet the banner never leaves the
  window, so the scan could only ever confirm. The CLI writes each rejection to the conversation
  jsonl as a synthetic assistant turn carrying `quotaLimits` (`status`, `resetsAt` as an INSTANT,
  `rateLimitType`), and an ordinary assistant turn stamped after it is the account serving this
  session again — the positive signal that lifts a block with nobody typing anything. So `blocked` =
  newest rejection, unanswered, reset not yet passed; `clear` = readable and not that; **`unknown`
  when there is nothing to read** (no conversation id, no file yet), where the screen heuristic
  stands unchanged — an absent log is never a verdict. The log OUTRANKS the screen in both
  directions in `checkLimit`, `diedAtLimit` and `maybeScheduleResurrect` (a stale banner must not
  book a `--continue` that starts a turn nobody asked for). `packages/host/test/limitlog.test.mjs`.

#### Outranking the screen needed a reason, not a state

The first version answered `clear` for three different situations and the caller read them as one.
Measured on the live host over one night (2026-09-10), that cost the feature both halves of its job:

- **A `clear` that has never SEEN the rejection.** The CLI prints the wall on screen and writes the
  `quotaLimits` row a moment after, and `SessionManager.limitLog` memoises the verdict on the file's
  **mtime** — which then does not move, because a session sitting at a wall writes nothing. A read
  taken inside that gap said *no rejection in this log*, which suppressed the banner that was on
  screen right then, for two hours: rejected at 20:20, finally noticed at 22:21, wearing no badge
  and arming no resume in between.
- **A `clear` that is only the CLOCK.** The rejection still stands, nothing has been served since,
  and its own `resetsAt` has merely passed. `checkLimit` called that positive proof and cleared the
  block — and `clearLimitBlock` cancels the wall lane's timer (`limitTimer` then), i.e. it cancels the auto-continue that was the
  entire point. The same night: reset at 00:00, the minute sweep cleared two sessions at 00:00:38,
  their attempts were due at 00:02, so no `continue` was ever typed and the prompts that hit the
  wall never ran. The third session survived only because its cached verdict happened not to be
  re-read in that 82-second window — the bug was a race, which is why it looked intermittent.
- **The same clock-only clear, asked about a session that EXITED.** `diedAtLimit` and
  `maybeScheduleResurrect` both treated any `clear` as *this had nothing to do with a wall*, so a
  limit death whose reset arrived before anyone asked became permanent: no resurrect, and the work
  items requeued for a limit death were failed instead.

So a `clear` now carries `clearedBy`: `served` (an ordinary turn after the rejection — proof about
the ACCOUNT, and the only one strong enough to lift a block by itself), `reset` (proof about the
clock alone) or `none` (the log has nothing to say about a wall). `none` may not overrule a live
screen banner; `reset` may not cancel an UNSPENT attempt, and still counts as a limit death. Once an
attempt HAS been typed the hold ends — `attempts > 0` was already a clearing proof, and holding
past it would be the mirror bug, a badge with nothing left to lift it. The mtime memo is
additionally re-read the moment a `blocked` row's own reset instant passes, since that transition
happens on the clock and never in the file. `e2e-limitreset.mjs`.

### `queuedTurns` — the prompt the CLI is holding

**The outline was not wrong about the log; the log was not the whole of what is known.** Reported
from a phone: *"the last thing I sent was accepted by the CLI and is worked on but it does not show
in the list"*, over an outline reading `2 turns`. The record settles it — in that conversation the
prompt rows run 05:48, 06:59, and then nothing until 08:04 UTC, while the screenshot was taken at
07:59. Nothing was broken: the TUI HOLDS a prompt typed into a session that is mid-turn. It sits in
the composer, visibly accepted, and the CLI writes to the conversation log only when it actually
starts it — here seven minutes later, behind a turn that ran 131 tools. Every reader in this app is
built on that log, so for those minutes the newest thing the person had sent was simply absent from
it, which reads as a list that is missing something rather than as a CLI that has not got there yet.
(An in-flight turn is NOT the case: the user row is written when the turn starts, verified against a
live log mid-turn — so this is about the window before the CLI takes the prompt at all.)

waterplane holds the other half of that record. `recordPrompt` writes a `HistoryEntry` for a delivery
whose text was SEEN in the composer, so a row there means *these words are in that session* and
never *this prompt ran* — which is exactly, and only, what the queued turn claims: `queued: true`,
no blocks, no tools, no summary, and the reader says *sent from this app · the CLI has not started
it yet* under it rather than leaving a turn with an empty body (which would read as an agent
answering with silence). It is `screenCommandTurns`'s sibling and deliberately not an extension of
it: a local command never reaches the log AT ALL, this one has not reached it YET, and the two need
different words on the row.

Three rules keep it from becoming a second, fictional conversation. It must be **newer than every
logged turn** — which is also what makes the list self-healing, since nothing has to retire a queued
row: the next logged turn ends its life, including for a delivery that echoed and was then cleared.
It must **not already be in the log**, matched on the squashed head (`echo.ts`'s own `squash`, one
opinion about whether a prompt has been taken) rather than on equality, because the log stores the
prompt with whatever the CLI appended to it — an image note, a pasted-file expansion — and equality
would draw the row a second time beside the real turn it has become. And it is **bounded** at five,
newest kept. The outline counts them APART (`2 turns · 1 waiting`): calling it three turns would
make the number the thing that is wrong. Both backends get it from one implementation — opencode's
store also records a prompt only once the binary takes it, so its reader was missing exactly the
same minutes. `packages/host/test/queuedturns.test.mjs`.

### `clihealth.ts`

The CLI integration's own health, host-side: the file it is kept in, the ten places the daemon feeds
it, and the one alert that makes a degrading heuristic loud. The RULE half lives in `@waterplane/shared`'s
`clihealth.ts` — the catalog, the rolling window, the verdict, the redaction and the sentence — pure,
unit-pinned, and shared with the phone so a badge and a notification cannot word the same fact two
ways. This half owns the three things a pure rule cannot: the JSON on disk, the clock, and the
broadcast.

Three properties of the shape are load-bearing, each because the obvious version is worse:

- **Module-level singleton plus a free `noteHealth()`.** The same argument `sentlog.ts` and
  `opendeliveries.ts` make: the observation points are ten files deep in the delivery path, the
  prompt detector and the transcript reader, and threading a handle through all of them means call
  site eleven forgets. Unset — a unit import, a test constructing a manager without booting a daemon
  — is a SILENT NO-OP, so nothing here can ever be the reason something else fails to run.
- **Debounced writes, debounced broadcast.** `observe()` is called from a delivery and from a prompt
  check; a file write or a socket frame per observation would make the measurement the cost of the
  thing measured, which is exactly the failure `web/link.ts`'s traffic reading names about itself. `PERSIST_DEBOUNCE_MS`
  is 2 s — a fan-out records a verdict per repo inside a second or two, and a screen-reading signal
  can fire twice while a box is drawn and answered, so two seconds coalesces every one of those into
  a single rename, and losing the last two seconds of health history to a hard kill costs nothing
  anybody can act on. `CHANGE_DEBOUNCE_MS` is 5 s, longer on purpose: a health record must not become
  a frame source on the link this app spends its life apologising for, nothing on the phone is
  time-critical here (a signal that went bad five seconds ago is equally bad now), and the alert path
  — which IS time-critical — does not go through it at all. The persist is flushed on SIGTERM beside
  `acks.flush()`.
- **Notify on a verdict TRANSITION, never on an observation.** A signal sitting at `broken` is one
  fact, not one fact per miss. The last verdict per signal is seeded from what came off disk, so a
  restart does not re-announce a state the user was already told about. The alert goes out through
  `server/clients.ts`'s `notify()`, so it obeys the notification-kind gate like every other alert.

On the samples: a `line` capture is TUI chrome the CLI drew — a dialog footer, a meter row, a block
notice — kept as text because "this line no longer matches" is only actionable with the line in hand.
`observe()` applies the redaction itself, per signal, so a call site cannot leak prose into a record
that was declared to hold none. One of those samples is captured BLOCK-NOTICE text, and it has
exactly one rule attached: **it may reach disk, the wire and the phone, and it must never be routed
back into a PTY** — printed on a claude screen it would false-positive the very detector it
documents. Nothing in this file writes to a session, and nothing downstream may make it do so.

The phone's half is `CliHealthSheet.tsx` ([web.md](../web/config.md#clihealthsheettsx)); what counts as a miss
at all is in CLAUDE.md's Heuristics section. `scripts/e2e-clihealth.mjs`.

### `ptycap.ts` — why a PTY could not be allocated, as a sentence

The kernel caps concurrent pseudo-terminals system-wide (`kern.tty.ptmx_max`, 511 on macOS;
`kernel.pty.max` on Linux). Past the cap node-pty throws `posix_spawnp failed.` and nothing else — a
syscall wrapper's name, naming no fact anybody can act on.

Measured when this was written: the table sat at 511/511 with **287 held by an orphaned scratch
script owned by nobody**, and the phone showed four repos failing to open a session, an APK build
failing, and four `no session` marks. Six symptoms, one cause, and no screen in the app could have
suggested `kill`.

So `spawnFailure(err)` asks the kernel how full the table is and says so. `sessions.ts`'s
`spawnBackend` rethrows it once rather than at each of the four callers of `create()`; `builds.ts` and
`fanout.ts` use it directly; `doctor.ts`'s `pty-capacity` check warns under 32 free.

Three rules:

- **The count runs only on the failure path.** An `lsof` walk of every process costs ~1 s on macOS,
  so it is cached (`COUNT_TTL_MS`) and a thirteen-repo fan-out asks once.
- **It is system-wide, deliberately.** The host held 143 of 511 and was not the problem; a number
  that can only accuse ourselves points at the wrong process.
- **It degrades to the raw message, never to a wrong number.** A message matching the pattern while
  capacity REMAINS keeps its own words — a confident "the pty table is full" on a spawn that failed
  for a missing binary is worse than the errno it replaced.

`ptycap.test.mjs`.

**The leak that filled it, 2026-09-25 — and `ownPtys()`.** The table ran dry again: the live host
held 248 `/dev/ptmx` masters for 67 live sessions, and a `main.js --doctor` held 193 more, 25 h
after it had printed its report. Two causes, neither in a session's own exit path (a dead session's
master WAS closed — 248 = 67 live masters + one per spawn ever made):

- **node-pty 1.1.0's macOS `pty_posix_spawn` leaked two fds into the PARENT on every spawn** — the
  spare `/dev/ptmx` it opens to fill fds 0-2 (its cleanup loop ran `count > 0` from `count = 0`, so
  `low_fds[0]` was never closed) and the child's SLAVE fd (closed only in the child, by a posix_spawn
  file action). `lsof` showed exactly one extra master and one `(revoked)` per spawn. Fixed upstream
  in 1.2.0-beta (`close(slave)`, `i <= count`), which `packages/host` now pins EXACTLY; the JS API is
  unchanged and `spawn-helper.cc` is byte-identical, so a running host on the old binary keeps
  spawning across the upgrade.
- **`--doctor` imported `main.ts`, whose module body starts managers** — the usage poll among them,
  one `claude` /usage probe in a PTY every 8 min, into a process that `return`ed from `main()` and
  never exited. Now `DOCTOR` gates every module-level starter (`intents.start()`,
  `openDeliveries.start()`, `syncUsagePolling()` — a doctor that ticked the intent store would fire
  deferred work from a second process), and the report ends in `process.exit`, under a 90 s ceiling.

`ownPtys()` is the per-PROCESS gauge the system-wide count is not: a readdir of `/dev/fd` and an
`fstat` each (major 15 master, 16 slave; `/proc/self/fd` on Linux), no subprocess, so it is cheap
enough for `/api/health` to answer `ptys: {masters, slaves}` next to `sessions` on every call. A
healthy host holds one master per live PTY and NO slave. `ptyleak.test.mjs` (spawn/exit/kill six,
back to baseline; SKIPS saying so when the table is already full) · `e2e-ptyleak.mjs` (doctor exits
on its own; four stub sessions, exited and killed, return the gauge to baseline).

## `permmode.ts` + `sessions/livemode.ts` — the footer's mode, and switching it from the phone

The desktop's mode menu (manual / accept edits / plan / auto, plus ultracode) has
one source of truth the host can see: the row the CLI draws under its composer.
`SessionInfo.permissionMode` is only what a session was LAUNCHED with, and a
shift+tab at the desk — or a box's "Yes, and switch to auto mode" — moves the
real mode without telling anyone.

`permmode.ts` reads that row off the RENDERED grid (`screenlog.ts`'s `gridText()`,
never a stripped byte tail). Measured on claude 2.1.293 by pressing `BTab` through
the cycle in a private tmux server, at 100, 46 and 28 columns; the grids are the
fixtures in `packages/host/test/fixtures/permmode/`:

- `⏵⏵ accept edits on` / `⏸ plan mode on` / `⏵⏵ auto mode on` /
  `⏵⏵ bypass permissions on` / `⏵⏵ don't ask on`, usually followed by
  `(shift+tab to cycle)`.
- **The default mode is labelled too: `⏸ manual mode on`** — wherever auto mode
  exists. The brief this was built from expected no label. An older binary (or an
  account without auto mode) draws none, and its idle footer says
  `? for shortcuts`; so "no label" reads `default` only beside that hint. A
  footer with neither is a transient message or a menu, and reads null.
- The cycle: auto → manual → accept edits → plan → auto. `bypassPermissions`
  joins it (between plan and auto) only when launched with it; `dontAsk` exists
  only as a launch mode — the first shift+tab leaves it and it never comes back.

The label is read **only under the newest composer frame** — a full-width rule, a
`❯` row adjacent under it, the rule that closes it, then at most six footer rows.
So a choice box, a picker or a slash menu (all of which replace or push away the
footer) read as null, and words in the transcript that SAY "plan mode on" are
never under a composer. With ultracode on, the composer's top rule wears a label
(`──── ultracode ─`); `composer.ts`'s composer anchor does not accept that shape (a
delivery into such a session takes its old distance fallback), and this reader
must, or turning ultracode on would blind it.

**Ultracode** has no footer row. Two sources, in order: the composer's top-rule
label (drawn for as long as it is on), and the newest line the CLI printed —
`Ultracode on (this session only): …`, `Ultracode off. …`, or a refusal
(`Ultracode needs dynamic workflows enabled`, `Ultracode isn't available on …`,
read as off). The model picker's `· Ultracode on (/effort)` and the effort
picker's `Ultracode  on` are mid-row and never count. A BARE top rule is "off"
only once this session's composer has worn the label (`ultracodeLabelSeen`):
on a binary that never draws one, a bare rule says nothing.

`sessions/livemode.ts` puts both on the session:

- **`liveMode` is the screen now, or absent.** Re-read on the quiet tick
  (`turn.ts`'s `markIdle`, beside `checkContext`), `updated` only on a change. A
  working CLI repaints its spinner all turn long, so that tick never comes and a
  `/effort ultracode on` typed mid-turn stayed unknown until the turn ended (live
  2026-12-22). `recheckMode` therefore reads it under output too: at most once per
  `SCREEN_RECHECK_MS`, applied only when two reads `MODE_SETTLE_MS` apart agree, and
  only from the composer's frame and footer — never the rows above, which are output
  going by. The footer ends at the agent list (`⏺ main`), however many agents it has. A
  null reading DELETES the field rather than keeping the last one: the thing that
  hides the footer is usually a box, and a box can change the mode. Never
  persisted (`live/` records carry no `SessionInfo`), so after a restart the first
  quiet tick reads it again. Claude's TUI only (`derive(backend).screen("dialogs") ===
  "claude-numbered"` with permission modes); another backend has no field.
- **`ultracode` is sticky**: the confirmation scrolls away, so the last screen
  that said something stands until another does. Absent until one did. Memory
  only, like `liveMode`.
- **`setMode` (`session.mode`) presses shift+tab like a person.** Refused in words,
  with nothing pressed, for a non-claude session, remote control off, an open
  question box (shift+tab would go to the box), or an unreadable footer. Otherwise
  one `\x1b[Z` at a time through `sessions.write`, then the live grid re-read every
  60 ms for up to 1.5 s until the footer CHANGES; it stops on the target, when a
  mode repeats (the cycle came round: "plan isn't in this session's shift+tab
  cycle", the reply carrying wherever it stopped — normally the start), when a
  press moves nothing, or after 6 presses. It never counts positions in a cycle it
  was told about: the cycle differs per launch, and a count would land one off.
  Serialised per session (`Session.modeChain`), so a double tap is one walk and
  then "already there". Not durable, not queued, not in the ack ledger — a switch
  delivered late changes what an unwatched session may do unasked (`session.name`'s
  reasoning). The reply is `session.moded` to the asking socket; `liveMode` reaches
  everyone with the `updated` it publishes. `packages/host/test/permmode.test.mjs`.

## `keyhints.ts` + `shared/keyhint.ts` — the keys the CLI names, as one tap

claude tells a person which key to press: the footer's `(shift+tab to cycle)`, `/model`'s
`s to use this session only`, `/effort`'s `s for this session only`. The phone's key row has Esc,
Tab, the arrows, ^C and Return — no shift, no ctrl, and (outside CLI mode) no bare letter — so the
one key the screen is asking for was the one the phone could not press. Asked for from a
screenshot of the auto-mode footer, 2026-10-20.

`keyhints.ts` reads the hints off the rendered grid on the same quiet tick as the mode
(`livemode.ts`'s `applyGrid`), publishes `SessionInfo.keyHints`, and the phone draws each as a chip
at the head of the key row that sends the raw bytes through `sendInput` — the row's own path.
`shared/keyhint.ts` is the half both ends must agree on: which key names count and their bytes.

Why it reads where it reads:

- **The footer under the newest composer frame, never the transcript.** A turn that QUOTES
  `(ctrl+o to expand)` is not the CLI offering it. The frame is `permmode.ts`'s `composerFrame`, the
  footer its ≤6 rows. The person's own status line sits in those rows and is read too — a footer
  row cannot say whose it is, and a status line printing a key line is offering those keys.
- **With no composer, the last 3 rows**: a picker or box replaces the composer and draws its key
  line at the bottom.
- **A bare letter only on a key line** (a row with another hint) and only lower case — a sentence
  starting "a to …" or "I to …" is not a key. Measured: the CLI draws bare keys lower case.
- **Cut verbs are dropped**: an elided `…` verb, and a key line WRAPPED by a narrow grid (the CLI
  wraps a picker line rather than eliding it, `fixtures/screens/checkbox-46col.txt`) — the last
  hint on a row is dropped when the next row starts with lower-case words that are not a hint.
- **Refused keys**: everything the fixed row has (Esc, Tab, Return, arrows, `ctrl+c` = `^C`) and
  `ctrl+g` — AskUserQuestion's `ctrl+g to edit in Vim` hands the PTY to an editor the phone has no
  way out of but CLI mode and `:q!`.

The host re-reads only on the quiet tick, so after a tapped `s` closes its picker the chip would
linger ~4 s and a second tap would type `s` into the composer. The phone hides a tapped one-shot
chip until the host's list changes; `shift+tab` cycles and stays.

Pinned by `packages/host/test/keyhints.test.mjs` over the real 2.1.293 grids in
`fixtures/permmode/` and `fixtures/screens/`. Requirement R-cli-010.

## Small screen-reader modules (2026-11-27)

- `promptbase.ts`: the pieces of `prompt.ts` that the Submit walk and the box merge share with the detector, split out so the three files form no import cycle; `prompt.ts` re-exports what was public. `promptmerge.ts`: two strict parses that are the same box on screen seen at two moments, kept as one box while the TUI repaints. `promptnav.ts`: the commit row of a multi-select box, matched on the word alone because it carries no index.
- `headlessauth.ts`: a headless `claude -p` run that failed because the CLI is not signed in. It is the sibling of `limit.ts`' `detectHeadlessLimit`: same envelope, a different fact.

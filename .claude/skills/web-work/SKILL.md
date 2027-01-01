---
name: web-work
description: "waterplane phone client — a repo's waiting work and the sheets acting on it (packages/web/src): the Backlog screen (features/waiting/, waiting/, backlogFilter.ts), BuildSheet.tsx + buildPrompt.ts, SetupSheet.tsx + RepoHealthRegion.tsx (Repo readings: four regions), AssessSheet.tsx + assessRows.ts, FanoutSheet.tsx, GitView.tsx. Load BEFORE touching an item of the Backlog, what starts by itself, a build form, the repo-readings sheet, an assessment a person approves, a fan-out, or the commit screen — and before putting a count on any control here: a count is a filter and nothing applies itself."
---

# web — a repo's waiting work

The sheets a person grooms, fires and reviews a repo's work from: the backlog and its cuts, builds, schedules and the clock directory, activity, repo readings, assessments, fan-out and git. Router: `web`. Reasoning, and the long form of each bullet that says so: [web.md](../../../docs/notes/web.md) (*Moved out of skill `web-work`*). Where the code lives now: [backlog-architecture.md](../../../docs/notes/backlog-architecture.md), [activity-architecture.md](../../../docs/notes/activity-architecture.md), [assess-architecture.md](../../../docs/notes/assess-architecture.md).

- `BuildSheet.tsx` + `BuildEditor.tsx` + `BuildRunAsk.tsx` + `BuildArtifacts.tsx` + `buildPrompt.ts` — build buttons for one repo, and **three** answers to an empty field:
  `set up` spends an agent turn on the whole repo; the EDITOR's suggest list is free (`build.scan` →
  shared `buildscan.ts`) — a rate-limited Claude is why you are here; the EDITOR's **`work it out`**
  (`buildPrompt.ts`, pinned) is ONE agent turn on ONE entry, **the brief is asked for ON THE PHONE
  first**, nothing sent until the button under it, and with nothing said the verb is a sentence, not
  a dimmed button. **A tap FILLS THE FIELDS and saves nothing.** The query is what you already typed,
  and only for a NEW build. **The count on the control counts the FILTERED list.** One scroll region
  (`.build-body`). An existing entry names its id (*edit that one in place*); both prompts share ONE
  copy of the builds.json schema. **A parameterised build opens its form, never runs on a tap**
  (`BuildRunAsk`): nothing is picked for you (a missing value REPLACES Run with the sentence), a list
  that could not be read falls back to a typed field WITH the reason, the `optionsCmd` is shown
  because it RAN, and the form is seeded from the stored defaults and **nothing else** (a remembered
  last value would make the form lie). The values ride into the queue row's name (`buildRunTitle`).
  **What a build LEAVES BEHIND is a row here** (`ArtifactPolicyRow`, shared `artifacts.ts`): collect +
  name, remove older, keep N, per repo, ON BY DEFAULT; **`undefined` draws NO row**; both prompts
  carry `ARTIFACT_RULES`. `BuildScopeChoice.tsx` + `buildScope.ts` pick where an entry LIVES (the
  committed file or this desktop's own; drawn only for a host that sent `localIds`).
- **The Backlog: everything that waits, runs or ran, one list in six groups** (screen `waiting`; code `features/waiting/`,
  **read its README first**; the pure core is `waiting/`, imported only from its index). One door: `openWaiting` in
  `waitingWork.ts`; the old ids `activity`, `queue`, `backlog`, `schedule` are aliases of it (`routing.ts`
  `OVERLAY_ALIAS`), because toolbars, addresses and notifications keep them. **Every number of waiting work, on any
  screen, is a call on `waitingNow()`'s list** (`groupOf`, `openOf`, `cutOf`), never a second count: a count is a filter,
  and its tap opens exactly those items.
  - **It writes no prompts.** *New* and *edit* are the Send sheet (an item is edited in the sheet opened ON it,
    ⇒ `web-send` `sendIntent/sendEdit.ts`). Words of the old add field (`LS.backlogDraft`) are offered as *Kept from before*.
  - **No phone-side batch runner**: the intent store serializes per repo on the HOST. **Start is never gated on a session
    existing**, it opens one; only the link refuses, in words. Start is ONE tap, never a confirm.
  - A row never vanishes on a state change: it changes group. What is refused is said by that item.
  - An item aimed at a session that CLOSED is held for ever and nothing re-aims it: a person does.
- `activityRows.ts` (code: `activity/`) — what an entry of the send queue and an `Intent` say and allow; `waiting/items.ts`
  builds on it. **It reads `Intent` DIRECTLY and infers no lifecycle** (add to `intentKind`, no second builder);
  `disabledReason`, not a boolean. Titles: **prose** for work/launch/sweep, **name** for a schedule/build/assess, a
  machine's `headline` IN FRONT of the prose. **`intentTitle` is deliberately NOT `itemHeadline`**: `Intent.label` has
  three MACHINE writers, so label-first titled rows `file · <name>`. The chain picker SNAPSHOTS it into `after.title`.
- `backlogFilter.ts` — the rules the phone shares with the host's verdicts. **Run it again** (`runAgainState`): a `failed`
  item is terminal, so `intent.requeue` puts it back with its words, place and failure: the one DURABLE mutation here
  (`queueOp` on an `intent:<id>` lane), **at most once**: the tap carries the item's `finishedAt` as `failedAt`, and the host
  refuses an item that settled AGAIN, in a toast. Only for failed, not called off, no time, not put away, **not aimed at a
  session that closed**. A CALL-OFF is no failure (`isFailedRow`/`refireOffered` are the one edge). A **net-stalled** item stays
  `running` (`netStalledOf`), offered *retry now* and `NetRetrySwitch`, never run-again.
  **Taking the time off** (`dropTime`) is `intent.update` to `idle`: the words stay, and it runs in turn, not this second.
  `label` (the person's) is never replaced by `headline` (the machine's): `itemHeadline`, both ends. **Absent category =
  NOBODY SAID**: no chip. **No colour per kind** (`CATEGORY_ICON`).
- **What starts by itself.** `features/schedule` only keeps the desktop's rules. **Recurrence decides**: a one-off aimed at ONE
  place (`isTimedWorkRow`, shared `intent/kind.ts`) is an item with a time, never a rule; a spent one-off is no schedule
  (`isStandingSchedule`). `horizonBucket` is the only home of the hour/day/week edges. `ScheduleWeekBar.tsx` +
  `scheduleWeekPlot.ts` (the week picture, also in the Send sheet) are READ-ONLY and compute no edge of their own (the host's
  `nextAt`, the one usage reading; an unread window is absent). `RetimeBar.tsx` is the layer that gives TICKED items one new
  time, one receipt; ticks survive a cancel (its *let past the budget* verb is `web-send`'s). Every time of an item is printed
  by `waiting/times.ts` (`when`, and `whenAt` where the clock must stay): 24 h, one form on every screen.
- `SetupSheet.tsx` (+ `AlwaysOnRows.tsx`, the always-on list: repo rows, this desktop's rows, unsized rows say so, doors to sessions that carried them — drawn in the agents region's `now` view under the headline; the `context-weight` row keeps its threshold, twin and a door there) + `setupRemedy.ts` — **`Repo readings`: ONE sheet, FIVE regions** (`ReadingsRegion`
  = `setup` · `series` · `optins` · `watch` — the exposure watch and Scorecard checks — · `agents`), **and the seam is the COMPARATOR, never time.** Against the
  conventions (`ComplianceCheck`) = a fact against a line somebody chose: stripe, pass/warn/fail,
  counted in the badge, sometimes a `fix`. Against its own past (the series, drawn in
  `RepoHealthRegion.tsx`) = no side to be on. **Separate `useRemoteResource`s, `Empty`s, age lines and
  write halves** — “the checklist could not be read” and “the series could not be read” are different
  sentences. The region switch is `ContextSheet.tsx`'s grammar (`.ts-filter` row, labelled `.key`
  chips, above what it changes; the repo picker above THAT); `initialRegion` picks the landing region.
  **`context-weight` is the proof the merge is real** — the one subject measured both ways, agreeing on
  the number and differing in CLOCK. It keeps its stripe and gains `WeightTwin`: **both figures are
  named by their clock and RECONCILED BY NOTHING** (`bothClocksWords`); the working-tree figure is not
  a wire FIELD, so the clause points at the sentence above rather than regexing a number out of it.
  Region 1 has two answers: the host's idempotent `fix`, and for what a patch cannot close **the
  finding as words for that repo's agent** via `SendSheet` — `remedyPrompt` **quotes the check's own
  `detail`**; the bulk button hands over **what the RE-RUN report still shows**; a `CHECK_REMEDY`
  preset wins where one exists. **`isSetupFinding` (`@waterplane/shared`) is the ONE spelling of the
  predicate.** `focus: "findings"` cuts region 1 with a `.filter-bar` saying `n of N` against the
  UNFILTERED list and a *clear*; **the other regions are untouched and say nothing about it.**
- `RepoHealthRegion.tsx` — region 2 (`series`), split out of `SetupSheet.tsx`;
  holds `SeriesRegion` and `RepoHealthMenuItem`. **Cards under a sticky jump bar** (`RepoHealthCards.tsx`):
  a chip per DRAWN card (navigation — no count, no lit state, an absent card has no chip) and the
  refresh verb at its end; one x-axis row (`weeks`/`commits`, the latter ABSENT with its sentence
  where the host sends no commit series); the daily notes ONE closed row (`RepoHealthNotes.tsx`). **The frame is
  shared with the VS Code Health view** — it imports no `api.ts`/`Markdown`, and which cards are drawn is
  `shownSections`, never a second copy. CSS in `repohealth.css`,
  scoped under `.rh-region`. **No stripe, no status colour, no fourth status,
  counted in nothing**, never a `ComplianceCheck`, and no `--warn`/`--dead` on the SERIES tiles; the
  one exception is the health INDEX section it renders first (`HealthIndexSection`, ⇒ `web-numbers`):
  alert colour + icon + words. A series row's verb is *ask the agent about this…* →
  `seriesRemedyPrompt`: **quotes the tool's rank sentence and `detail` VERBATIM**, asks for an
  explanation and a proposal, **never a change**; nothing is sent by the tap. Behind-ness is in
  COMMITS, never days. **A refusal prints as the TOOL'S OWN paragraph** (200, `ok: false`); under
  it (and under the mixed-definition prediction) a `ConfirmButton` *re-cut* sends `recut: true` —
  bundled engine only — and the engine MOVES the old series to a `.bak` (never deletes), and only
  when the definitions really differ. A sheet closing onto the launcher re-lists the repos
  (`useRepoRefresh`), so a row's chip never reads an older number than the sheet. Every sentence is
  `repoHealthWords.ts`'s, the charts are `web-numbers`'.
- `setupCheckWords.ts` + `features/setupCheck/` — **the Setup check sheet**: findings, then the checked-off list ("checked, nothing to fix", "waived: <reason>") and "not checked: <reason>", so the page is never empty. A door cut says "n of N" with a clear; a seed opens Send and sends nothing. Outside the feature, open it by `core().nav.openSetupCheck`. The all-repos view is doors only. **Each drill-down level is ONE Back step, armed by the tap** (the feature's actions call armStep, never useBackStep in the sheet: a door over a drilled card unmounts the sheet and a mount-tied step died with it): all repos → a rule's repos → a repo or this machine; a scope switch among repo/machine/account is a view, no step. A door whose sheet is already lower in the stack (token stats opened from usage) opens it again over the screen the door was tapped on (Back returns there).
- Region 5, **Agent readings** (`AgentReadingsRegion` + `agentReadingsWords`; the web router has no room for two more names): the host's weekly figures off this desktop's conversation logs. **Three views under one chip row** (`AgentView`: `now` = headline + always-on list, `week by week` = the charts and table, `test & compare` = search test + compare setups), one help line under it; the skills & plugins door sits in the region's top row in every view, besides the always-on list's own.
  Counted in NOTHING, no stripe, no status hue, not the health index. Each reading's `?` quotes the HOST's rule (`doc.rules`), never a phone-side copy; an absent reading prints the host's sentence, the weeks table a dash. Every reading is a weekly bar chart (`AgentWeekBars.tsx`, geometry `agentWeekPlot.ts`); a tap on any bar picks the week for all, answered in a text line; a week not taken is a dashed outline, a real zero a floor tick. A total keeps its split: rework names all three classes with the kind bar under it, exploration draws the median session's own kinds. Host rules ⇒ `host-ledgers`. [Why](../../../docs/notes/host/work.md#agent-readings--agentreadingsts-agentscants-agentclassts).
- `OptInRegion.tsx` + `optInSeed.ts` — region 3, **Opt-ins**: offers, not readings (the shared opt-in
  catalog, `optins.ts`, and its header are the design). **Counted in NOTHING** — no stripe, no status hue, never
  in the badge. **Every count and list is `optInCut`'s**; the folded `declined`/`unfit` heads are the
  lists they open. **A tap seeds, never sends**: `fix` is the host's `complianceFix`, `open` lands on
  `series`, `agent`/`schedule` seed the Send sheet (`optInSeed`: the phone's
  zone, the catalog's model, `waitUntilFree`). The repo menu's `OptInMenuItem` lands on `optins`.
- `AssessSheet.tsx` + `assessRows.ts` + `assessPicks.ts` — the assessment as a diff a person approves
  (code: `assess/arows*.ts`, `assess/`). Words IN FULL, **never clipped**; a merge is ONE decision
  about all N; confirms on the BULK buttons. **A RUNNING run says what it is doing** (`assessWatch`;
  quiet is an AGE, never “stuck”). **`accept` names its EFFECT** (`assessAcceptWords`, per
  verdict), TEXT never a title. **A verb that does nothing is not drawn** — `unclear` and
  merge members get a `CantInline` sentence, never a greyed accept; ticks read FUTURE tense: only
  Apply acts.
  `assessBusy` is only the sent, not yet acked ops. A run from a build that had the prompt pad is
  shown without its notes (`withoutPadNotes`, R-queue-032).
  **A `still wanted` verdict on a FAILED row PUTS IT BACK IN THE QUEUE** (`AssessDisplayRow.failed`
  off `AssessItem.state`): `assessRowPosition` replaces the inline *position N* literal; the verb is
  `put it back`; `assessApplySummary.requeue` is a fourth count DISJOINT from `keep`; `AssessApplySummary.name` counts EXISTING rows only, never gated by the naming switch or the ticks;
  `assessApplyNote(requeue)` drops the flat *nothing is built or sent*; the bulk `keep all N` is the
  one place this sheet ADDS a confirm, naming both numbers. **WHERE a put-back row runs is
  `requeueWhereWords(one)`**, ONE clause for the four strings that said it — `AssessItem` does not
  carry the target, so it names both outcomes.
  **The run's TITLES are a proposal like everything else**: the head draws the kind chip and title
  (`Sparkles` only when it is the run's, `assessRowHead`), and ONE switch BESIDE pin-ranks, LAST IN THE
  SCROLL (never a band in the fixed footer), decides whether any is written (`assessNameQuestion`/
  `ASSESS_NAME_WRITE`/`ASSESS_NAME_SKIP`/`assessNameNote`, default WRITE, `assessPicks.ts`). A posted
  row's name rides with its prompt regardless. **The scroll is where a question can be MISSED, so the
  footer restates BOTH answers**: `rankedN > 0` ⇒ `· order pinned`/`· order free`, naming on ⇒ `·
  title N`. **The guide grows ONE line**, never a paragraph.
  **`read the plan` OPENS `.waterplane/plan.md` in the viewer**, never the composer, **carrying
  `run.planMtime`** (one path rewritten per run is A's plan under B's verdicts); absent stays absent.
  **A file the words name is DRAWN** (`AttachStrip compact`). Ticks survive a side trip.
  **Column bases are in `ch`, never px** (a basis in px is a claim about how wide words are): `.key`s
  wrap (`min-width: 0; white-space: normal`), the pair drops to ONE column where two would be
  narrower than the words, no media query; Android multiplies text by the SYSTEM font scale on top of
  `--ui-font`, so ~1.9 is reachable. Say what a basis is measured in, and cite the SELECTOR of an
  exception, never a line number.
  **AFTER an apply the sheet has a ROUTE** — `open the backlog — N waiting in <repo>`
  (`assessOpenBacklogLabel`), a count that IS the filter (`assessReadyCut` → ids → `openBacklogCut`,
  `assessCutLabel`). **The cut is EVERY non-archived `queued`/`blocked` row in the repo**, never this
  run's share; LIVE `backlogItems`, never the ticks and never `intents`; gated on `run.applied` IN the
  pure module; a ZERO count is dropped. **A route never clears `assessRepo`** (the cut is pushed OVER
  the sheet's history entry; nulling it broke Back). The cut says whether anything will run it —
  `focusRunWords(breakdown, auto)`, fed a `FocusRunBreakdown` built off `nextFireIds`' own predicates,
  **never a count**; **`null` when nothing in the cut starts**; *a session of its own* only for FRESH
  rows, *in <session>* for aimed, *one at a time in this repo* only with `aimed === 0`; what is not
  starting is COUNTED, not diagnosed. **ONE COPY of “auto is off”** — the head banner is drawn exactly
  when that sentence is not; the switch's title is `FOCUS_AUTO_ON_TITLE`.
- `FanoutSheet.tsx` —
  (kickoff strip: `fanoutKickoff.ts`) a sweep is ONE prompt over N repos (the host's fan-out
  executor reads `steps[0]` and nothing else); a chain into several repos is refused in words (⇒ `web-send`,
  `sendIntent/sendLabels.ts`). The kickoff strip is pure: one sentence and one fraction, failures
  count as kicked off.
- `slotCheck.ts` + `slotAskStore.ts` + `SlotAskLayer.tsx` — **the slot check**: rows that fire
  together, checked together ([web.md](../../../docs/notes/web.md)). Every count is `@waterplane/shared`'s
  slot functions and **N is exactly the ids sent** (`slotChecks`, `slotAskFor` = `slotMates`). The ask
  after a timed send waits for the list to hold the row ON THE NEW CLOCK, is a card beside the toast
  (never a modal, never a toast), and *don't ask in this repo* names its way back. *check* opens
  `features/backlog/TogetherSheet.tsx` and runs nothing: the live group in START order, and the check's one
  state in words (`togetherLogic.ts` `checkView`; `slotCheckStart` never replaces an undecided one unasked). A conflict is words: its verbs are the
  rows' own and it has NO choice; a split is approved behind a confirm into `AssessChoices.splits`.
- `GitView.tsx` — review, stage, commit, push. **PR mode**: `PrCard.tsx` above history, push reads *Push & open PR*, and Merge is never greyed — the host's `blockedBy` sentence shows on tap; a running pull/push hides the stored failure. **`message` asks the DESKTOP for a draft** (host
  `commitmsg.ts`): an EMPTY box takes it, a box with words gets it offered ABOVE with *Use this one* /
  *Keep mine*. `writing…` is a LABEL, not a disabled attribute; a refusal is the host's sentence in the
  note, never an empty box. **`fix in a new session…`** on a failed push/pull (`gitFailPrompt.ts`)
  SEEDS the Send sheet, never sends (`copy`: same words, toast receipt); the push stays yours; both
  die with their note.

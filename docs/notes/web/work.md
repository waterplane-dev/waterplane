# Web notes — work

_Moved verbatim out of [web.md](../../web.md) (backlog, build, schedule, activity, setup, assess, fan-out, git). Old deep links: see the index there._

- `Backlog.tsx`, `Gallery.tsx`, `GitView.tsx`, `SlashSheet.tsx`, `NewMenu.tsx`, `ImageAnnotator.tsx` — feature sheets.
- `gitFailPrompt.ts` — **a failed push or pull on the git screen, handed to a new session.** A failed
  push used to show its pre-push log in the note line and offer nothing to do with it — on a phone,
  the person then had to copy a truncated tail into a prompt by hand. `fix in a new session…` opens the
  Send sheet SEEDED with that log plus what an agent starting cold needs and cannot see: the branch,
  the upstream, how many commits were ahead and the run's own clock. It is a seed, never a send — the
  words are edited, timed and aimed from the Send sheet like every other "ask the agent", and the
  prompt itself leaves the push to the person (an agent that pushes on its own is a push nobody
  reviewed). The log is fenced one backtick longer than the longest run inside it, because test output
  quotes source and source here is full of ``` fences that would close a plain one mid-log. The button
  belongs to the note it was told in (`failure.note === note`): any later note — a fresh commit, a
  successful retry — takes it away, so it can never offer to fix a failure that is no longer on screen.
  Pure and pinned by `gitFailPrompt.test.mjs`. **`copy` beside it puts the SAME words on the
  clipboard** — for a session or a chat that is not this repo's new one (the first failure this
  button was built for was pasted by hand into an existing session). One builder, so the two can
  never disagree. Its receipt is a toast, never the note line: the note is what both buttons belong
  to, and writing a receipt there would take them away mid-tap. It shows even where there is no repo
  to aim a session at, since copying needs none.
### The schedule card: one string, once

`ScheduleSheet`'s card had the same prompt on it three times, in three lengths. The header printed
`ScheduleEntry.name`; the body printed `act.text.split("\n")[0].slice(0, 110)`; and `name` is not a
name — when nobody types one the host fills it with `action.text.split("\n")[0].slice(0, 120)`
(`scheduleToIntent`, and back out through `intentToSchedule`). So the header was a 120-character cut
of the body's 110-character cut of one sentence, each then ellipsised again by CSS at whatever width
the phone happened to be. The screenshot that started this ended a card on **"already fi"**.

Four rules came out of it, and they are rules about the whole app, not about this sheet:

- **A typed name and a derived one are different facts, and one function tells them apart.**
  `typedName` (`shared/schedule.ts`) is that function: trim both, no name ⇒ nothing, no prose ⇒ the
  name stands (a build has no prose at all, and `startsWith("")` is vacuously true —
  without the guard every such name would be reported as a truncation of nothing), otherwise null
  when either string is the other's leading slice. The comparison is symmetric because either side
  may be the shorter one. `sliceLen` is the caller's fact: the host cuts at 120, `Backlog.add()` at
  40. Three surfaces ask it now — the backlog's `realLabel` is a two-line delegate, the schedule card
  asks it of `name`, and `activityRows` asks it of `Intent.title`. Two copies of this rule is how one
  screen titles a row by a fragment the other one hides.
- **Prose is clamped by LINES, never by characters.** A character slice cannot know where a word
  ends, and its output is indistinguishable from the text itself — which is what makes "already fi"
  read as content rather than as a cut. The card now renders `act.text` WHOLE inside the app's one
  three-line clamp (`.bl-text` / `.bl-text-btn`, the backlog's), tapping opens it, and there is one
  such clamp in the CSS on purpose: a second copy is how two screens end up a line apart with nobody
  able to say which is right. Not `mono` either — monospace says *this is a command*, and a scheduled
  prompt is the same kind of sentence the backlog and Activity render in the UI font.
- **One vocabulary per question.** On this header the `SyncChip` answers WHERE the rule is stored, the
  tag beside it answers WHEN it fires, and the rule line answers WHAT it is. The card broke that
  twice: an `already spent` tag sat in the WHEN slot (reading as a time), and `no next run` was a
  third spelling of a bucket the launcher chip and this sheet's own filter bar both call
  `not armed` — so `HORIZON_LABEL.unarmed` is the word. `paused` and `off` stay, because they are not
  another name for unarmed, they are the REASON it is. The `one-off`/`repeats` chip went the same way:
  `describeRule` now leads with the kind (`every Thu · 16:00`, matching `once · …`), which is what
  lets the card drop the chip — the section headers keep the grouping and the count, but they are not
  sticky, so a card scrolled past one has only its own lines to go on.
- **A refusal is said at the level it is TRUE at.** Offline, `pause/resume`, `on/off`, `skip next`,
  `delete` and the repo-`session` button are all absent, which is right — `Unavailable.tsx` exists
  because a dimmed `.approve-btn` is indistinguishable from a live one on a phone with no hover. But
  the *reason* is one fact about the link, and putting it in each row's `<Unavailable>` printed the
  same two sentences under every card in the list, burying the per-row facts that genuinely differ
  (this save is queued; that one gave up). So the connection-shaped reasons are compared out of
  `cants` (`SHEET_WIDE_REASONS`) and the sheet's single banner names every verb the dead link takes
  away — plus *edit*, named as the thing that still works, because a save is a durable op that
  upserts on its id. Per-row `<Unavailable>` survives for per-row facts.

Two things that looked like features were dead code. `spent = isSpentOnce(e, now)` was constantly
false on every card that renders: `sorted` is `all` cut by `isStandingSchedule` against the same
`now`, and the two are negations of one function. There is no timer here either, so a row cannot go
spent under a reading thumb. Bringing that chip back would reopen the disagreement `SPENT_ONCE_TEXT`
was written to close — this sheet called such a row *already spent* while Activity, which owns it,
buckets a one-off the desktop slept through as `failed`. For the same reason the foot's sentence no
longer claims the spent one-offs **ran**: `isSpentOnce` reads the CLOCK and nothing else, so it says
they have *been and gone — run or missed, Activity's row says which*, under a `History` icon rather
than a green `CircleCheck`. A tick over a missed run is the same lie in an icon.

### `BuildSheet.tsx` — the third answer to an empty field, and the button that asks

`BuildSheet.tsx` was split along the screens it draws: `BuildEditor.tsx` is the add/edit form with its free suggest list, `BuildRunAsk.tsx` the form between the tap and a parameterised run, and `BuildArtifacts.tsx` the `ArtifactPolicyRow` (collect, remove older, keep count) and `ArtifactRow` download rows.

- **What a build LEAVES BEHIND is a row on this sheet** (`ArtifactPolicyRow`): *collect + name*,
  *remove older*, and the keep count, per repo, both switches ON by default. It is here rather than
  in a settings screen for two reasons. It is read in the second before a build is tapped — that is
  when "what will this be called, and what will it replace?" is a live question — and what it
  governs is visible nowhere else on a phone: a name in the download list, and files that stop
  existing. The switches are `SetSwitch` rows (state = the `on`/`off` at the edge); the sentence
  saying what the NEXT build will do (`artifactPolicyText`) is behind the head's `?`, so a switch
  never has to be decoded from its label; "keep − 3 +" is one line, the count a plain readout, each
  stepper absent at its end (2026-10-12: the labels used to read "✓ collect + name: on").
- **`undefined` is not the default.** A host that has not answered (or an older daemon that never
  will) draws NO row. A default painted as this repo's policy is a claim about what the next build
  is about to do to files on disk, and this is the one screen where that claim has to be true.
  Offline the switches are replaced by the reason — the policy lives with the project on the desktop —
  never by dimmed chips, which on a phone explain nothing.
- **The prompts carry the same rules** (`ARTIFACT_RULES`, in both). The first generation of them
  produced, across nine repos here, exactly the three defects the host now owns: a deliverable
  called `app-debug.apk` in three different projects, a script copying its output and leaving the
  original so the phone fetched 227 MB twice, and nothing anywhere that removed an old build. A
  generated command must therefore not copy into `.claude/outbox/`, not stamp a version into the
  file name, and not delete anything — waterplane does all three after the run (host.md, `artifacts.ts`),
  and a command that also does them does them a second time, differently.

- The sheet already had two answers: the header's **set up** (a whole agent turn on the whole repo)
  and the editor's free suggest list (`build.scan`). The third is **`work it out`, in the EDITOR** —
  one agent turn on ONE entry, seeded with whatever is typed in the three fields. The sizes are the
  point: adding "the same as the release APK but for the other flavour" should not re-read a monorepo,
  and the whole-repo prompt merging a second opinion over five working buttons is the failure that
  shape has. Both prompts live in **`buildPrompt.ts`**, pure and pinned (`buildPrompt.test.mjs`),
  because a prompt is a contract with a machine and a JSX file cannot be imported into a node test.
  They share ONE copy of the `.waterplane/builds.json` schema — two copies drift, and the drifting one is
  always the one an agent is reading.
- **The question is asked on the PHONE, before anything is spent.** The first version put it in the
  PROMPT — *ask me what I want before writing anything* — and the session did what a session does: it
  opened and started working on a button nobody had described. **A rule a model may decline is not a
  gate.** The wand now opens a box (`PromptComposer inline`, `chain={false}` — the one prompt-writing
  surface, never a fifth textarea) with the three fields travelling alongside it, and nothing leaves
  the phone until the button under it is tapped. With nothing said and nothing typed the verb is a
  SENTENCE (`ONE_BUILD_NOTHING`), never a dimmed button — a session opened on silence guesses. The
  prompt's own *ask me* branch survives as the belt for a seed that carries no words at all. On
  an EXISTING entry the prompt names the id and says *edit that one in place* — appending a
  near-duplicate is how a sheet ends up with "Release APK" twice and no way to tell which one the
  schedule fires. Delivery is the same route as `set up`: the ordinary durable create-and-prompt
  path, the agent writes the file itself, the list refreshes on the next open. There is no reply
  channel back into the form and deliberately so — the FILE is the contract.
- **A parameterised build does not run on a tap; it opens its form** (`BuildRunAsk`). Two rules, both
  `shared/buildparams.ts`' and both re-asserted on the host: nothing is picked for you (a choice with
  no answer shows no selection, and the Run verb is REPLACED by the sentence saying what it still
  needs — `Unavailable.tsx`, never a dimmed button), and a list that could not be read SAYS SO (a
  failed `optionsCmd`, or a phone with no link, falls back to a typed field carrying the reason; an
  empty drop-down and a broken one look identical and only one of them is about this repo). The form
  shows the listing command itself, because it is a command out of the build config that ran when the
  form OPENED — before anybody confirmed a run — and that must never be a surprise.
- Seeded from the stored defaults and **nothing else**: a remembered "last value" is the one thing
  that would make this form lie, since the point of asking is that this run may not be the last one.
  `buildOpts` is not cached to disk for `buildCands`' reason plus its own — a remembered list of a
  monorepo's apps is stale the week somebody adds one, which is the case the feature exists for.
- The values ride into the queue row's NAME (`buildRunTitle`), because a durable build may sit in the
  outbox for an hour and two rows reading `build “Screenshot”` are two rows nobody can tell apart.
  Run rows draw them as their own line for the same reason `when` was added to them.

### `ScheduleSheet.tsx`

Three things a schedule list has to answer that this one could not.

**Which kind is this?** A repeating rule is standing policy — the question about it is "is it on, and
when is the next one". A one-off happens and is then history. They were one stream sorted by
`nextAt`, and nothing on a row said which it was: `describeRule` renders `once - Wed, 9 Sept, 21:00`
for one and `Thu - 16:00` for the other, and both read as a date. So the list is two sections,
**Repeating** and **One-off**, each drawn only when it has rows (a list of nothing but one-offs is
not two headings and a gap), and every row carries its kind as a tag.

**Can I stop the next one without losing the rule?** The switch already did exactly that —
`setArmed(false)` clears `nextAt`, `setArmed(true)` re-arms from NOW and never fires the occurrences
it slept through — but it called itself *off*, which reads like something turned into scenery rather
than something waiting for you. It is **pause** / **resume** on a repeating rule, and a paused row
says what it WOULD do (`nextFireAt(rule, now)`, computed on the phone from the rule it already has),
because otherwise the cadence you set is invisible for precisely as long as the rule is switched off
— which is when you are deciding whether to switch it back on.

**Just this once, though?** That is a different verb, and the difference is who has to remember: a
pause waits for you to come back, `schedule.skipNext` does not. The host SPENDS the pending
occurrence — `lastOccurrence`, the same field a real fire writes — rather than stepping over it, or
the tick reads it as due again a second later. It is refused for a `once` (skipping the one run a
one-off has is deleting it, and the row would come back marked spent, claiming it had run), and it
is deliberately not durable and never queued offline, for `intent.cancel`'s reason: a skip delivered
an hour late spends an occurrence that has already happened.

And one route rather than a receipt: a `backlog` schedule's whole effect is a WORK ITEM, so what it
reports is `queued in usmc - item 936ff54f`. That id was the end of the trail — the item is a
different row in a different sheet, and the session that ran it is one hop further — so the row named
something nothing on the phone could act on. `ScheduleResult.childId` is the first hop as a field
(set by `main.ts`'s `workItem` executor, carried through `IntentResult`), the item's own `sessionId`
is the second, and the sheet walks both. Where the item has not been typed into anything yet there is
no session id to jump to, so the button falls back to `backlog.openRepoSession` — the session this
repo's work runs in, opened if there is none.

**And one kind of row it no longer holds.** A one-off aimed at a single place is a BACKLOG row —
*Recurrence decides the list* below — so what this sheet keeps of it is a read-only line in the
`On a clock` directory (`clockDirectory.tsx`, cut by `clockCuts.ts`). The spent-sweep foot stays for
the one-off that has no single backlog to be in; the timed items get a foot of their own, one button
per repo, because the count is the filter and a backlog is scoped to one repo.

### A count on a control is a filter

The schedules chip read **2 within the hour**, and tapping it opened all ten schedules.

The number was right, the list was right, and the screen was still useless: the reader had asked
"which two?" and got back ten cards timed `Do., 10. Sept., 21:52`, `Fr., 11. Sept., 00:02`, to do the
hour arithmetic by hand against a clock they cannot see. A count is a CLAIM about a set of rows, and
the only way anybody can check a claim is to see the rows. Opening the whole list hands the
arithmetic the chip had already done back to the person, in a worse notation.

So: **a tap on a number shows exactly the rows that number counted.** Three parts, and all three are
load-bearing.

- **One function owns the edge.** `horizonBucket(at, now)` is where `<= 1h` lives; `scheduleHorizon`
  counts by calling it and `ScheduleSheet` cuts by calling it. A second copy of the boundary is how
  "2 within the hour" opens a list of three, which is worse than not filtering at all — it makes the
  badge a liar rather than merely unhelpful. `horizonLead` says WHICH bucket the chip's leading
  number is counting, so the tap and the words cannot disagree either. `HORIZON_LABEL` is the one
  spelling of each bucket, used by the chip and by the filtered list's own bar.
- **A filtered list says so, with the way out.** `.filter-bar` — the same bar and the same *clear*
  button the launcher's status chips already had: what is being hidden, `n of N` counted against the
  unfiltered list, and a fingertip-sized clear. Without it a short list reads as a short LIST, and
  "my schedules are gone" is the only available reading. The sheet's head shows `2 of 10` for the
  same reason. The empty states stay keyed on the UNFILTERED count, so a filter that matches nothing
  says *nothing is in that window any more* in the bar rather than *Nothing is scheduled*, which
  would be a false claim about the other eight rows.
- **The filter is what the tap asked for, never a setting.** It is component state cleared when the
  overlay closes, so opening Schedules any other way lands on the whole list. A cut made by a tap
  days ago, remembered and shown nowhere, is the `sendMode` mistake in a different sheet.

The set is bucketed against one `Date.now()` per render and deliberately NOT re-cut on a clock tick:
this sheet has no timer, and a row silently leaving a list somebody is reading is worse than a row a
minute stale — the bar says what the filter is and clearing it is one tap.

Generalise it: this is the rule for every count this app paints on a control. The launcher's status
and starred chips were already the shape; `Gallery`'s filters are; the schedules chip was the one
that counted a set and then refused to show it.

#### And two that WERE filters and did not look like one

Reported with two circled screenshots: the `waiting` pill on a session row, and the `31` on the
usmc header. *"Make these clickable / act as filter."* One of them already was.

`statusTags(s, true)` had made the row's status pill a filter for its whole life, and `.tag-filter`
carried exactly one mark saying so: `cursor: pointer` — which **means nothing on a phone**, where
there is no cursor and no hover, and whose companion `title` this app already has a standing rule
about being invisible on touch. So a control that worked was indistinguishable from the plain pill
the search sheet renders from the same `statusPill` parts. Every chip that cuts the list now carries
a **dotted underline**, which is the vocabulary `.star-pending` already uses for "this is
interactive, in a row with no height to spare" — and which is removed once the chip is `.on`, since
the filled background says it then and an underline under that reads as a defect.

The `31` was the real gap: the one count in that header that was NOT a control, sitting among five
that are (waiting, working, idle, at the limit, exited), saying how many rows there are with no way
to get to them. Its cut is the repo itself, so it focuses — the route that already exists, already
has a way out in the topbar, and already unwinds on Android Back. Tapping it again clears.

#### Two more that were counting and not showing

The launcher's **waiting** chip (the hourglass, `queuedByRepo`) said `15` for a repo and opened
Activity on `all` — two hundred rows, the fifteen nowhere named. It is now a list of Activity ROW
KEYS rather than a number: the chip prints `keys.length` and the tap passes those same keys as the
sheet's `focus`, which already knew how to say *showing the 15 waiting in usmc* and carry the way
out. `intentRowKey` was extracted next to `queueRowKey` so the caller cannot spell a key the
selector spells differently. It also stops counting rows FILED on this phone (`activityFiled`): a
dismissal is the local half of the word `Intent.dismissedAt` uses, and a badge that counts what you
have already dealt with can never reach zero.

The **backlog** was the other one, and it had no counts at all. Fifty-two items in one repo, each
row three words of status and a forty-character truncation of its own text, and no way to ask "what
failed" or "what has been sitting here a week". `backlogFilter.ts` is the pure half:

- `ageBucket` owns the edges, and the age chips NEST (`withinAge`) — an item from ten minutes ago is
  in *past hour* and in *past 24h*, because four disjoint bins is not how anybody thinks about "how
  old is this". `older` is the one bin that is exclusive.
- `backlogCounts` cross-counts: with *past 24h* on, the status chips count only what is in that
  window, and with *failed* on, the age chips count only failures. A chip counting the unfiltered
  list while the tap cuts the filtered one is the same lie in a subtler place.
- The row shows the item's OWN TEXT, clamped to three lines, never `label` — `add()` fills `label`
  with `text.slice(0, 40)`, so the list was rendering every instruction cut off mid-clause.
  `realLabel` is what tells a typed label from that truncation.
- Drag-to-reorder is blocked while filtered, for the reason it was already blocked while searching:
  `onReorder` sends the whole top-to-bottom order, and an order computed from a subset renumbers the
  repo's list against rows that are not on screen.

`useNow.ts` came out of `ActivitySheet` in the same change: a rendered age with no timer is frozen
at whatever the last arriving frame made it, and "added 4m ago" that is really forty minutes is how
a stuck item reads as a running one.

#### What the backlog sheet lost when every item got its own conversation

Two whole apparatuses, and both were duplicates rather than losses.

**The add form** — its own `PromptComposer`, a repo select, a target-session select, a dictate
button (which came back, in the one place it cannot be deleted again — see *Dictation lives with the
one prompt surface*) and three attach buttons — was a FIFTH prompt-writing surface, asking a different subset of
the four questions and answering the rest by existing. The header has **`send…`** instead, which
opens the one send sheet seeded to this repo with WHEN already on *when it's free*: the same post,
with every answer reachable and the durable queue underneath it unchanged, so adding while the
socket is down still works and still applies exactly once. The backlog's own image/file/reference
trio went with it (a file reaches an item through the send sheet's annotator and picker now), and
the search box stopped doubling as the draft — typing something to add it used to empty the list of
everything that did not match it.

A draft is the last copy, so deleting the surface that held one is the same delete as writing over
it. `waterplane.backlogDraft` is therefore **rescued and SAID**: whatever that field was holding is shown
at the top of the sheet once, offered as a send in one tap, and thrown away only on a deliberate
second tap (`ConfirmButton`, never `window.confirm`).

**The staged action queue** — `queue` / `queue mode`, the `⊕ fire / check / validate / continue`
buttons, and a runner that polled the session list for idleness — predates the intent store, which
serializes per repo **on the host**. It was a second scheduler watching the first one through a
keyhole, and it only ran while this tab was awake.

Three gates went with the world they described, and each one's capability survives:

- **`canFire`.** Firing used to need somebody to have opened the repo's shared conversation first,
  so an item with no session in its repo got a dimmed *fire* whose `title` — invisible on a phone —
  said *"open a session for this item first"*. Firing OPENS a session now. The only thing that can
  stop it is the link, which says so.
- **The *No session open for this repo* hint.** Not true any more.
- **The `waiting[id]` tap-through.** It opened "this repo's backlog session"; there is none. It is
  kept only where there is an action behind it, and **the gate is whether the target session is
  ALIVE, not what the sentence says**. It was a regex over the words — `/opened by hand|that
  session/` — and the sentence a row aimed at a CLOSED session wears is *"that session is gone — aim
  it at another session…"*, so every such row drew its own obituary as an underlined button whose
  handler looked the dead id up in the session list, found nothing, and did nothing at all: the one
  answer this app refuses, produced by the gate written to prevent it. Liveness first, the regex
  only as a secondary filter over the sentences that actually name a session a tap can reach.
  `noSlot` / `serial` / `hostBusy` are waits with nothing to press, which is exactly when a button
  that changes nothing is worse than none.

The group heads say where work will RUN rather than naming a session nobody could see: **`Each in a
new session`** for the default group, **`In <session title>`** for each live session's own queue,
and **`Aimed at a session that closed`** for the rows that will run nowhere at all. That third
group exists because those rows used to fall through to the first one, under a heading promising
something the host has never done: `sessionBlocker` holds a `{kind:"session"}` row on `sessionGone`
for as long as the row exists, nothing re-aims it but the usage-limit resurrection, and a hand
`fire` resolves the same dead id — yet the chip said *"it runs in a new one instead"* and the row
fed the default group's `▶ next`. The chip now reads **`target closed — held`**, the group carries
one sentence saying what ends the wait (edit it, take the aim off, or remove it), and it is excluded
from `nextFireIds`.

The row's own wait verb is **`when <session> is free`** (`waits for <session>` once it is on), with
the composer's `Hourglass`. It was `queue here`, which needed a three-sentence paragraph under the
repo bar to explain it — and which was a fourth name for one decision: the composer's `When free`,
the next-prompt strip's `make it wait` and the queue row's hourglass are the same post, the same
holder and the same wait. One name, said on the button, which also names the session; the paragraph
went with the jargon it was explaining, and `open a session here` went with it — a control whose one
stated purpose was "somewhere to queue items into by hand", i.e. giving another control a target.
What stays is the reason the verb is MISSING (the session you came from is in another repo, or is no
longer running), one line each, and nothing at all when the sheet was opened from a repo menu and
there was never a session in the picture.

Two more things say themselves rather than being inferred: **`auto off` carries a sentence** —
every *when it's free* post in the app is an `auto` row now, so that one-word chip pauses every
deferred send on the desktop and not just "the backlog" — and the check/validate verdicts wear
`lucide-react` icons (`CHECK_ICON`, exported beside `CHECK_LABEL` so `ActivitySheet` cannot draw one
screen's icon with another screen's words). Their labels used to carry `✓ ~ ? ✗ ⚠ ⏳` glued to the
front; two of those are emoji, which Android renders as full-colour pictures a third larger than the
line they sit on. `auto (10s idle)` lost its number — the idle threshold named the gate it USED to be, waiting
for a shared session to go quiet, and the ladder decides now. A row gained two readings that are
facts about cost: `N turns` (a COUNT; the chain itself stays on the host, un-clipped, because
shipping it would put a whole prompt into every list every phone renders) and `continued` (it
reopens the repo's last conversation rather than starting clean).

#### The smart pick, on the phone — removed 2026-10-16

A per-repo smart-pick tick, its last-look strip, `merged from N` chip/filter and `undo`/`put them
back` (`backlog.unmerge`) lived here; all are gone (reason in
[host.md](../host/spenders.md#smart-pick--removed-2026-10-16)). What stayed from that work: `hiddenByArchive`
(archived hides a row *unless it is `running`*, one predicate for the sheet's base, the repo counts
and the composer's badge), and the mark below.

- **`placed by you`** on a hand-ordered row. Two things stamp `handOrdered` — a drag, and an
  assessment ranking approved at apply time — so the chip says the thing that is true of both, a
  position a PERSON decided. Nothing re-sorts rows automatically any more; the mark still says whose
  order it is.


### Automatic sessions stay open unless asked (`autoSessions.ts`)

A session a fired backlog or scheduled item opens (`backlog · <repo> · <label>`) no longer closes
ten minutes after its work by default — the person chose a global OFF (*close automatic sessions
sooner*, Settings → Start sessions, the synced `waterplane.backlog.closeWhenDone`) plus a per-item
override. Since 2026-12-24 it closes like any other finished session, after two quiet hours
(R-sessions-076, `host/work.md`), unless the item says keep open.

- **Three-way, absent = inherit.** `BacklogItem.closeWhenDone` absent follows the global, `false` is
  a real "keep this one open". The open backlog row draws the effective sentence first
  (`closeEffectWords`, naming whose answer it is) and three chips: *as set globally (currently:
  like any other session)* · *keep open* · *close when done*. The inherit chip SAYS what inheriting means today, so a
  row that merely inherits never reads as an answer that would flip silently with the global.
  `backlog.update` carries `null` to clear (never `false`), on any state — a running item's session
  is exactly the one a person may decide to keep. Only rows that open their own session (no
  `targetSessionId`) are asked; a closed row wears a chip only for its OWN answer.
- **The Send sheet asks the same, only where the desktop opens the session** — a repo target whose
  WHEN is not `now` (a `now` is a session the person opened). Default inherit sends nothing; the
  value rides `backlog.add`, the schedule action, the `after` chain's draft, and the re-decide patch
  (absolute, so both seeders carry the row's answer in rather than clearing it).
- **A row held on a slot offers room, never takes it.** `slotHeld` needs both halves: the host's
  `autoSlots` full AND the row's own wait sentence naming a slot. *close one to make room — N open*
  opens exactly N rows — `autoSlotSessions`, the host snapshot intersected with the LIVE session list
  (a session closed since the snapshot is never offered) — each with its age, whether it closes
  itself, and a close on `nav.closeSession`: the ordinary close (closecheck first when running, a
  confirm only when something would be lost), a person's tap, never a new path.

### Recurrence decides the list: a one-off with a clock is a backlog row

> "there are items in the scheduler that were skipped … Also in the repo's
> backlog these items don't show up so I feel we still have a mismatch: scheduled tasks and backlogs
> are very related!"

That is the THIRD time this seam was raised. The pass before this one answered it with a JOIN — a
link in both directions, described below under *what the join got right* — and the answer came back
that it is still two things. Take that seriously: **a link was not enough.**

**What the complaint actually is.** Not "I cannot find the item from the other sheet". It is that the
SAME piece of waiting work had two homes with two verb sets, and the one with the clock had FEWER
verbs: no drag, no merge, no *re-fire* on a failed one, and no presence at all in the
list a repo's grooming pass is fed from. Measured on this desktop when it was written: **nine live
`at` rows, every one a one-off, zero recurring — seven of them `failed`**, in no backlog, and
invisible to the backlog features, which only read backlog rows. Their Schedules sheet was, in
practice, a second backlog with clocks on it.

**The rule.** `isTimedWorkRow` (`shared/intent.ts`): an `at` trigger whose rule does not recur, a
prompt payload, aimed at ONE place (`repo` or `session`), not a fan-out child. Such a row is a
BACKLOG row and not a schedule row. It is `after`'s own argument one trigger over — the comment above
`isBacklogRow` already said a chained item belongs here because *"there is no recurrence, no clock to
arm, nothing for the schedule sheet to pause"*, and a one-off has exactly one of those, spent by its
one run. Two exclusions, both deliberate: a rule that RECURS is a standing thing whatever it is aimed
at, and a one-off SWEEP (`repos`) has no single backlog to live in, so it stays a card until it is
spent. **Derived, never stored** — an edit that flips *once* ↔ *every week* moves the row between the
two lists on the next read, with nothing to migrate.

**The cost, paid rather than dodged.** This user has zero recurring rules, so "Schedules lists
standing rules" **empties their card list**. The alternatives were worse. *One row, two views* keeps
the exact shape that produced the complaint — the reader is still holding one row in two lists and
asking which one a backlog feature is looking at, and "which is canonical" is a question nobody should
have to ask about their own prompt. *Schedules as a filter over the backlog* throws away the one
thing the Backlog sheet deliberately refuses to be (an all-repos list — `Backlog.tsx` says why) and
the one thing a recurring rule IS (a clock over every repo, with arm / pause / skip verbs no work
item has). So the row lives where its verbs live.

**What the sheet says instead.** `clockDirectory.tsx` + `clockCuts.ts`: **`On a clock · N`**, one
line per timed item — repo, its own words, `describeRule`'s rule, the armed instant, one state word —
grouped by repo, soonest first, and **exactly one affordance: open it where it lives.** A line
whose row is `blocked` for anything but `notYet` also draws the host's `blockDetail` under it,
verbatim — *waiting* alone hid twelve rows a weekly budget was holding, while the backlog row already
wore the sentence; one wording, never a second, and TEXT, never a `title`. `ScheduleSheet`'s card does
the same off its own intent (`ScheduleEntry` carries no block reason). That is why
it is its own module rather than a section of `ScheduleSheet.tsx`: "a line has no verbs" is a rule
worth keeping in a file that has no verbs to offer, and a line that grew one would be the second home
this whole change exists to remove. With no cards and any clocks at all the directory IS the body,
under *Nothing repeats — there is no standing rule on this desktop. N one-offs wait on a clock in
their repos' backlogs, where every verb they have lives.* With neither, the old `Empty` still stands.
A queued `schedule.save` of a one-off is a directory line too, marked by its `SyncChip`, and it stops
being one the moment the host lists the intent — otherwise the row a phone just wrote sits in the
cards until the link returns and then jumps lists.

**Every count is one CALL, not one function used three times.** This was written as "every count
stays one function" and it was not true of the code: there were three hand-rolled readings of *this
row is a standing clock* — the chip's `scheduleHorizon` call, the sentence in that chip's own title,
and the sheet's list. Measured on this desktop, over one set of rows, they said **13 · 8 · 2**. The
chip contradicted the title written on it, and *11 not armed* named eleven rows the tap could not
reach, which is *a count on a control is a filter* broken by eleven.

Two independent causes stacked, which is what three copies of an edge produce — not one bug but as
many as there are copies. The chip's call passed `{nextAt, rule}` and no `lastOccurrence`, and
`isSpentOnce`'s `window`/`oneShot` branch is *only* `lastOccurrence != null`, so five rows that had
run could never read as spent. And neither chip reading dropped rows that had already SETTLED, so six
`done`/`failed` one-offs were "standing" as well — a state with no way out, reported as something to
fix.

So: one predicate (`isStandingClock` in `clockCuts.ts` — has a clock, not set aside, not settled, not
spent read WITH `lastOccurrence`), one pool, and `clockCuts()` returns the cards, the lines, the
pending saves, the horizon and the two kind counts from that single pass. The launcher chip makes the
same call over the same two lists as the sheet it opens, and `horizon.total` IS `standingTotal` —
bucketed over exactly the pool rather than re-cut, so it is an identity rather than two numbers that
have to keep agreeing. `horizonBucket` is still the only place the hour/day/week edges live, so *2
within the hour* opens exactly those two whichever kind they turn out to be. `clockCuts.test.mjs`
asserts the identity itself, so a fourth reading added beside it fails rather than drifting.

The repo header's waiting count stops skipping every `at` row and skips only `isScheduleRow`, because
a timed item IS that repo's waiting work. A timed item is therefore counted in two places on one
screen, and that is not one list counted twice: one is *what this repo is waiting on*, the other
*what fires on a clock, host-wide*, and each tap opens exactly what it counted.

**The row, in the backlog.** Two chips — the clock (`clockWords`: the rule's own words plus *next in
2h*, or *waiting for a usage reading* for a window rule with nothing armed, and only while it is
queued) and `holds until the desktop is free` — and two verbs beyond the ones it already had:

- **`when`** opens the Send sheet seeded from the row. A clock is a whole `ScheduleRule` and this app
  has one surface that composes one; an inline field here would be the fifth spelling of a decision
  three passes have spent collapsing into one.

  **And every arm of that sheet honours the row it was opened on, or refuses in words.** For a while
  exactly one did: `at`, where `schedule.save` upserts on `seed.scheduleId`. Pick *now* or *when it's
  free* or *after another…* on a queued timed row and `dispatchIntent` posted a NEW row — fresh
  ackId, `backlog.add` — while the timed one stayed armed, so the words ran twice: once in turn, once
  at their instant. On a failed row the same taps left the gravestone beside a duplicate. `whenRoute`
  (pure, `sendIntent.ts`, pinned) is the one decision behind every arm now: **upsert** for a clock,
  **patch** for every other WHEN on a live row — `intent.update` carrying the new trigger, the exact
  contract *drop the clock* already uses, and carrying the words and the target too, because a patch
  that moved only the trigger would leave the row saying the old thing at the new moment — **post**
  where there is nothing to re-decide (no row, or a `done`/`canceled` one, which can never run again
  and so cannot be doubled), and **refuse** for the three a patch cannot express: a `starting` or
  `running` row (the host refuses the edit, and a post would type the same words beside the ones
  going in), a re-aim at several repos, and a build. The refusals reach the BUTTON through
  `sendBlocker`, before the tap — the check inside `dispatchIntent` is a second line for the case
  where the list moved under the sheet. The receipt names the row's continuity (*re-timed — the same
  row…*), because "queued" is word-for-word what a second copy would have said.

  `seedFromIntent` carries the WHOLE chain now — it read
  `steps[0]`, survivable while only a schedule reached it and not now that a backlog row's *when*
  comes through the same door.
- **`drop the clock`** takes the instant off and leaves the words: `intent.update` with a `trigger`
  of `idle`, a plain `liveSend` like every other backlog mutation. This is the verb the whole change
  is for. A one-off cannot be re-armed, so a missed one is stuck saying it missed something for ever,
  and `re-fire` beside it runs it THIS SECOND in a session of its own (`runNow` skips the ladder)
  rather than putting it back in the queue. The row's two titles are
  two different offers and never one sentence (`dropClockTitle`), and the receipt is about the CLOCK
  and never a state — the host kicks synchronously, so the row may be `blocked` behind the ladder or
  already firing by the time the toast is read. **`holdForHost` survives it**, because *wait until the
  desktop is free* is something a person asked for about these words, not a property of the instant.
  On the `failed` cut the filter bar grows **`drop the clocks on these N`** (`ConfirmButton`, never
  `window.confirm`): N is the timed rows in the cut on screen and the tap acts on exactly those, with
  `dropClocksNote` saying how many of the shown rows were left alone — and *every one of the N rows
  here carries a clock* when there is no rest, because a clause about an empty remainder sends a
  reader looking for rows that are not there.

  **One tap, one receipt.** The bulk button called the per-row handler once per id, and each of those
  is a `liveSend` with its own toast: seven identical sentences on screen and seven rows in the toast
  log for one decision, with the only number that matters — how many rows it touched — in none of
  them. The wire is unchanged (`intent.update` is per id; there is no batch frame), so what is
  batched is the SENTENCE: `liveSendAll` sends N frames and says `dropClocksToast(n)` once.

  **And the two load-bearing sentences are TEXT now.** *The hold survives a dropped clock* and *auto
  takes it from there* lived in `title` attributes — and **a title is invisible on
  a phone**, which is the only device this app is used from; that is the rule `Unavailable.tsx`
  exists to enforce, brushed here by the two sentences a person most needs before tapping. The hold
  chip carries `· survives a dropped clock` as visible text on exactly the rows where the verb is
  offered (`holdChipWords`), the row draws `dropClockNote` under its chips, and the bulk note says
  both. `dropClockNote` is ONE string used as the note and as the button's `title`, so there is no
  second copy of the claim to drift.

- **`run it again`** is `drop the clock`'s sibling, for the row that is stuck for the other reason.
  A backlog has two kinds of dead row and only one of them has a clock to drop: a row that simply
  FAILED is terminal — the ladder never looks at it again, `auto` skips it. The only verbs this sheet had for one were `re-fire`
  (which starts an agent THIS SECOND, past every rung) and the archive. Measured on this desktop: **0
  queued against 19 failed**, so the list the repo's agent is fed from was empty while nineteen live
  pieces of work sat one state away from it — and an assessment's *still wanted* verdict, applied,
  did nothing at all.

  The message is `intent.requeue` (see [host](../host.md) and the wire types in `packages/shared`): the words, the place
  and the failure all kept, the row back where the ladder can see it. **It is the one backlog
  mutation that goes through the DURABLE queue.** Every other one is a `liveSend` because a decision
  replayed an hour late is a decision about a situation that has moved on; this one is not, because
  the HOST refuses anything that is not currently `failed`. A frame that lands an hour after the tap
  either finds the row exactly as it was left or is refused outright — that refusal is the mechanism,
  not a courtesy, and it is what lets the button be drawn with the tunnel down instead of greyed out
  with its reason in a `title` nobody on a phone can read. `App`'s handler is therefore
  `queueOp` with an `intent:<id>` lane (`intent.run`'s rule: one piece of work must not sit behind an
  unrelated sweep), never `liveSend`.

  **The tap names the failure it SAW** (`intent.requeue`'s `failedAt`). "The row is still `failed`"
  is NOT what makes a late delivery safe, and believing it was is the hole this closes: `failed` is a
  STATE, not an event. A row can fail (F1), be revived on the desktop by the assessment or by
  Activity's *run it now* while this phone is offline, run, and fail DIFFERENTLY (F2) — and a
  state-only guard then accepts an hour-old frame and runs work nobody decided on, over a failure
  nobody read. So both taps carry the row's own `finishedAt` (`Intent.settledAt` as this sheet drew
  it, handed over BY the sheet rather than looked up again at send time, which would simply agree
  with whatever the row has since become) and the host refuses a mismatch. **That refusal is said**:
  `op.ack`'s `ok:false` branch toasts the host's own sentence for this op alone, because unlike every
  other durable op its tap is on a row that does not change — the refusal used to land as an outbox
  row in Activity and nothing else, and silence after *run it again* reads as yes.

  **Two verbs, two promises, side by side.** `run it again` puts the row in the QUEUE and `re-fire`,
  right beside it, starts an agent now. Nineteen `re-fire` taps are nineteen agents in one worktree;
  nineteen of these are nineteen rows the queue runs one at a time. That difference is the whole
  reason there are two buttons, and it is the last clause of `runAgainRowNote(it)` — ONE string
  drawn as TEXT under the row's chips AND used as the button's `title` (`dropClockNote`'s rule, for
  its reason), saying where the row goes, WHERE it runs when it gets there, that the failure it had
  stays on the row, and what the button next to it does instead.

  **That "where" is read off the ROW, and it was the one clause here that was simply false.** It was
  a flat *it runs again in a new session of its own*, on every failed row — including the ones in the
  sheet's *In &lt;session&gt;* group, which run in THAT conversation and nowhere else. The sentence
  now branches on `targetSessionId`, the same field `groupKeyOf` reads for the group heads, so the
  phone's promise and the sheet's own grouping cannot disagree. Deliberately NOT `fresh`: that field
  is optional and absent on every row written before it, where absent means the retired
  shared-session reading — a fact about an old row, never a control.

  **And a row aimed at a session that has CLOSED gets no verb at all.** Nothing re-aims such a row
  (`sessionBlocker` holds it on `sessionGone` for as long as it exists, and a hand `fire` resolves
  the same dead id), so a re-queue would turn a stopped row into one that waits for ever — which
  looks like progress. The verb is not drawn and `runAgainClosedNote()` says why, as TEXT, naming the
  two edits that end the state; **never a dimmed button** (`Unavailable.tsx`), and *re-fire* is
  deliberately not offered as the way out. The host is growing a pre-flight refusal for the same
  case: that is the backstop for a frame already in flight, this is the phone not offering it.

  **One eligibility edge, one copy.** `runAgainState(it, liveSessionIds)` answers `offered` /
  `held-closed` / `none`, `runAgainEligible` is the predicate over it, `runAgainIds` is the cut built
  from that predicate, and `Backlog.tsx` asks the same function about one row — it used to restate
  `failed && !at && !archived` beside a comment claiming it was "not a second copy", which is how the
  bar could say 19 over a list where 20 rows wore the verb. The two verbs partition the `failed`
  list and never overlap: **no clock** (a clocked row's verb is *drop the clock* — a different
  sentence about a different reason) and **not archived** (a row somebody set aside stays set aside;
  its own unarchive is the tap that brings it back).

  On the `failed` cut the bar grows **`run these N again`** (`ConfirmButton`) beside `drop the clocks
  on these N` — **the count is the cut on screen**, `runAgainNote(n, shown, aimed)` says what it
  leaves alone (a dead target is now a third reason beside the clock and the archive) and says
  nothing about a rest when there is none, and **one tap is ONE receipt**: the wire has no batch
  `intent.requeue` either, so the app sends N frames and `runAgainToast(n)` is said once. `aimed` is
  `runAgainAimedCount` over the same cut, because *each in a session of its own* is true of a fresh
  row and false of an aimed one and a mixed cut is two clauses, not one — and only the all-fresh
  branch may say *one at a time in this repo*, since rows aimed at different sessions run in
  parallel. The same reason *one at a time* left `runAgainToast`'s plural. Alone among the bulk bars
  here it is NOT gated on the link, for the durability reason above.

  **A row that has been put back says so** (`requeuedWords`, off `BacklogItem.requeued`). Revived, it
  is otherwise indistinguishable from a row that was never in trouble — and `BacklogItem.error` is
  cleared the moment it runs again, so without this the reason somebody had to think twice disappears
  exactly when they are deciding whether to think twice again. Four wordings, because the fact means
  something different in each state: queued/running is the plain statement (*put back in the queue by
  the assessment · 4m ago*), `failed` leads with the judgement about the WORK (*failed again — it was
  put back…*) rather than burying it, `done` is the case for the verb existing and says so (*ran
  after being put back…*). **`by: "run"` is a fourth sentence, not a third spelling of one**: that
  entry is the first half of *run it now* (the backlog's `re-fire`, Activity's *run it now*), which
  revives and fires in the same breath — so the row it is drawn on is starting or already running,
  and *put back in the queue from the phone 3s ago* was a claim about where somebody's work was
  sitting made about the one case where it is not sitting anywhere. It reads **started again**;
  `assess` and `hand` keep their own wording. `(2nd time)` past one and **only when the host sent a
  count** — `requeued.n` is optional, absent means it cannot say, and the sentence is then drawn with
  NO ordinal (never `requeues.length`, capped at `REQUEUE_KEEP`, which freezes at five and then says
  *(5th time)* on the ninth: a reading degrades to absent, never to a wrong number). `· failed
  before: “…”` only where that entry recorded a failure — never an empty quote standing in for one
  nobody recorded.

`▶ next` skips a row whose instant is still ahead: it is not next, its clock is, and marking it would
promise a start at the top of the list that the host will not make until Saturday.

**Activity.** `intentKind` says `work`, so the row wears work verbs — *run it now* on a failed one,
`check` as its primary, *rewrite it* — and its `where` gains the rule as a fragment, in the same slot
`resume` puts its, because it is a fact about where the words are
going. The bucket is unchanged: it has always keyed on the REASON (`notYet` ⇒ *scheduled*, sorted by
`dueAt`), not on the kind. The `edit` arm sends a timed row to the Send sheet for the same reason the
row's *when* button does.

#### What the join got right, and why it was not enough

The previous pass's link survives wholesale for the rows it is still about — a RULE and the rows it
writes. A card's **`backlog · 1 item`** is a count and therefore a filter; a row a rule wrote wears
**`from the schedule “x”`**, one tap to Schedules cut to that rule, and that cut is over every row
the sheet holds rather than the standing ones, because somebody who tapped a rule by name must not be
handed an empty list. The link is narrow and exact: the only parentage on the wire is
`ScheduleEntry.lastResult.childId`, the LAST item each rule produced, so `scheduleMaps`'s `byChild` knows that
one and nothing older, and an older row says nothing rather than guessing. Matching on the LABEL
would "work" — a scheduled child inherits its rule's name — and would name the wrong rule the first
time somebody typed that label themselves.

**The third parent, which the seam above cannot name.** Eight rows on this desktop had already fired
and written a child while a one-off still WAS a `ScheduleEntry`. Their children carry
`origin: schedule:<parentId>`, and both maps that resolve it are built from `schedules` — where the
parent is not listed any more — so every one of those *from the schedule “x”* chips went blank on the
day the build shipped: the work lost the only sentence saying where it came from. So the lookup falls
back to the same join over `intents` (`clockParents`, read AFTER the entry maps — a live rule is the
better answer wherever there is one), and the chip's tap has TWO destinations, because the parent is
one of two things: a rule is a card in Schedules, a timed one-off is a backlog row of its own, so the
door is its repo's backlog cut to that one id. That cut takes the UNHIDDEN base, archived included,
which is exactly why that rule exists — the host sets such a parent aside on first boot under this
build, because the child is the account of the work. `scheduleParentLabel` says so rather than
letting an archived row read as something thrown away, and absent still beats guessed: a parent
compacted out of the store answers nothing and no chip is drawn.

The three sentences of the seam are `backlogFilter.ts`'s (`fromScheduleWords`, `scheduleRuleLabel`,
`scheduleItemsLabel`), the fourth is `scheduleParentLabel`, and the clock's are beside them
(`clockWords`, `dropClockNote`, `dropClocksLabel`, `dropClocksToast`, `holdChipWords`,
`onClockLabel`, `goneOnClockLabel`) for `ageBucket`'s reason: the label on a chip and the label in
the filter bar that chip OPENS are one claim, and a second copy of either is how a tap starts
describing something else. All of them are pinned — in this repo the strings are the deliverable.

What the join could not fix is that it was a link between two homes. It told you where the other copy
was; it did not give the row its verbs. The rows move now, and the link stays for the thing that
genuinely has two ends.

### A title a machine wrote, on words a person wrote

Fifty-two rows of first-lines-of-prose is the list this sheet's whole filter apparatus was built
against, and after age and status there was a third question a reader still could not answer by
looking: **what KIND of thing is each of these.** Nothing derived one, because nothing in this app
applies itself, so the answer was always "nobody has said" and there was no way to say it.

The vocabulary and the rules are `shared/naming.ts`'s, and **the module's own why lives with every
other shared module's, in [host.md](../host/shared.md#packagesshared)** — what a `headline` is, why it carries
a `NameAuthor`, and why `hand` can never be written over. What follows is only the phone's half: how
this app APPLIES those rules on a screen.

- **`label` is the person's field and `headline` is the machine's**, never one field. `itemHeadline`
  is the ONE display rule for a `BacklogItem` — a name somebody typed wins, always, and a derived
  title stands only where they put nothing — so `Backlog.tsx` and `AssessSheet.tsx` head the same
  piece of work the same way. `realLabel` is the typed half of exactly that rule, which is why the
  backlog row calls `itemHeadline` now: on the old call a row a pass had titled showed nothing at
  all.
- **`activityRows.ts` is the deliberate EXCEPTION, and it is not `itemHeadline`.** `intentTitle` is
  `i.headline || prose || i.label || i.title || i.id`: the headline displaces the PROSE, and the
  prose still beats `label`. The reason is that `Intent.label` is not the person's field the way
  `BacklogItem.label` is — on an `Intent` it still has three MACHINE writers (`add()`'s
  `text.slice(0, 40)`, `App.tsx`'s `file · <name>` for a queued upload, and assess's *from an
  assessment*), so a label-first order titled rows with filenames nobody typed. The resolution is
  right as far as it goes — a machine's title never displaces a typed one, because the only way
  `label` loses here is to prose the same person wrote — but it is a different order, and the two
  screens therefore disagree: **a label typed in the Backlog form names the row on the Backlog,
  while Activity, the chain picker (`SendSheet.tsx`) and the clock directory (`clockDirectory.tsx`)
  show the machine's headline instead.** The chain picker is the expensive end of that: the name it
  shows is SNAPSHOTTED onto the trigger (`IntentTrigger.after.title`) and is what the waiting row
  says about itself for the rest of its life, so a headline chosen there is kept for ever.
  **The real fix is to stop minting `file · …` and *from an assessment* into `label` at all** —
  both are titles and belong in `Intent.title` — after which `intentTitle` can put `label` first and
  the two orders become one. Not done in this pass; `activityRows.test.mjs` pins the current order
  by name so the exception cannot be lost by accident.
- **Every name carries an AUTHOR** (`headlineBy` / `categoryBy`), and the pair travels together or
  not at all. `hand` is the value that makes a title un-overwritable, so the edit form's hint says
  the one consequence of saving that no later pass can undo — *saving makes it yours* — and clearing
  the field clears the author with it, which is "nobody has said" rather than "a person said
  nothing". Both sentences are `headlineEditHint`'s, in `backlogFilter.ts` with every other sentence
  on this sheet and pinned: a promise about the host's `hand` stamp written as an inline literal is
  a promise nothing notices going stale. `HEADLINE_BY_WORDS` is whose title it is, drawn as TEXT on
  the expanded row and never as a `title` (`Unavailable.tsx`'s rule: on a phone that is not said at
  all).
- **A kind is never guessed.** Absent means NOBODY SAID, so an un-categorised row draws NO chip —
  a default bucket would file work under a heading its author never chose. `categoryBucket` is the
  `ageBucket` of this axis: one function feeding the chip's count and the cut, spelling absence
  `none`, and `backlogCounts` cross-counts all three axes so `bug 2` under `failed` means two failed
  bugs and opens exactly those. **The chips are a FILTER, like every count on a control here** — a
  tap on `bug 2` opens exactly those two rows, and the filter bar then says `n of N` with a clear
  button.

**No colour per kind, deliberately.** A red `bug` chip sits one chip away from a red `failed` tag,
and a column of them reads as a column of failures — so colour in this sheet stays with what
HAPPENED to a row and the kinds differ by word and by `lucide` glyph (`CATEGORY_ICON`: `Bug`,
`Lightbulb`, `TrendingUp`, `Wrench`).

**The verb that fills the axis is `name these N`** (`backlog.name`, durable through the outbox `op`
lane). A count on a control is a filter, so `nameableInCut` is the rows in the cut on screen that
are still missing a field a machine may write, `nameNote` says what is left alone and `NAME_COST_NOTE`
says what it spends — one short toolless call on the cheap model, reading the items' own words and
nothing else. It is the one bulk verb here that is NOT a `ConfirmButton`: naming destroys nothing,
never touches a `hand` field, and a wrong title costs one tap on the row. While the host reports
`naming: string[]` the button is ABSENT with `NAME_RUNNING_NOTE` and each row it names wears its own
`naming…` chip — never a dimmed button, and never a spinner over rows nobody is naming.

### Smart pick's two homes — removed 2026-10-16

The launcher `Sparkles` chip and the backlog sheet's *smart pick is on in N repos* count went with
the feature (see [host.md](../host/spenders.md#smart-pick--removed-2026-10-16)). `Backlog.tsx`'s private `IMG_RE`
is still gone: the image/transport path regexes are `shared/itempaths.ts`'s (`imagePaths`,
`transportPaths`), both GLOBAL — use `String.match`, never `.test()`, which carries `lastIndex`
between calls.


### `ActivitySheet.tsx`

- `ActivitySheet.tsx` + `activityRows.ts` — **every posted piece of work, one row for its whole
  life.** Eight partial ledgers a piece of work migrated between (the queue sheet, the give-ups list
  buried in network diagnostics, the backlog, the schedule list, the fan-out runs, the build runs,
  the parked launches, the downloads) is why "did my prompt run?" had no single answer screen. A row
  never vanishes on a state change; it changes verdict. `activityRows.ts` is the pure selector over
  state App already holds (node-tested, `activityRows.test.mjs`); the sheet is the view; App
  contributes two handlers and **one new piece of state** — `queueBlocked`, the flusher's OWN verdict
  per ackId (`selectSendable().blocked`, recorded where the single recovery-bar sentence is woven
  from the same array), because re-deriving why an entry is waiting would put a second explanation
  next to the behaviour it explains. `disabledReason` rather than a boolean, so an action cannot be
  greyed out without saying why; the bucket is the row's LEFT EDGE, not its background; a `done` row
  is dimmed, never hidden. `queue` stays reachable while it proves out.

#### The five reconstructions, and why they were there

`activityRows.ts` used to carry seven builders. Five of them — `launchRow`, `backlogRow`,
`scheduleRow`, `fanoutRow`, `buildRow` — were not five jobs. They were five copies of one job, and
the reason is worth keeping because the shape recurs anywhere a store grows a compatibility layer.

`intents/` folded five host managers into ONE durable store, and every row in it carries the decided
answer: `state`, `blockReason`, and `blockDetail` — the finished sentence, written by the very
ladder that made the decision. The host also kept speaking the five OLD vocabularies on the wire so
nothing had to change at once (`adapters.ts`), and **every one of those DTOs drops all three
fields**. `LaunchIntent` has a `state` of its own with four members; `BacklogItem` has `status` with
four different ones; `ScheduleEntry` has `enabled` derived from `nextAt !== null`; `FanoutRun` and
`BuildRun` have `status` strings of their own again.

So the phone received five lossy shadows of a fact it could have had whole, and each builder *guessed
the lifecycle back*: `l.state === "waiting" ? "blocked"`, `waiting ? "blocked" : "queued"`,
`s.running ? "running"`. Five guesses, five vocabularies, five chances to disagree with the desktop
about what is actually happening. The file said so itself, in `backlogRow`:

> which of the ten block reasons it corresponds to is the host's to publish, and until it does,
> `null` is the honest answer rather than a guess this list would then sort on.

It publishes them. It always did — `intent.list` has been broadcast on every change since the store
landed, and `hello` has carried it since. **Nothing read it.** The `intent.*` half of the wire was
the unshipped half, and the arrow of the migration is inverted from how it looks: `adapters.ts` was
never a legacy shim waiting to be deleted, it was the only path the client used.

`intentRow` replaces all five. `state` is taken, `blockReason` is taken, `verdict` is `blockDetail`.
Nothing on this path infers a lifecycle, which is why one builder is shorter than any one of the
five and strictly more correct than all five together: a row can no longer say *waiting* while the
desktop believes it is running. What stays in the phone is the only part that was ever the phone's —
**what a person may do about the row, and whether the link is up to do it with**.

Three consequences worth stating, because each is a rule that moved rather than vanished:

- **`ActivitySource` is a LABEL now, not a routing key.** A launch and a work item are different
  words to a person and the identical `intent.cancel` on the wire. Routing is `subject.source`, which
  has three members (`queue`, `intent`, `pull`); grouping and icons use `row.source`, which still has
  the seven. They are deliberately not the same axis.
- **The check verdict stayed a sidecar** and moved to the SHEET's props rather than onto the row.
  `review.ts` keeps it out of the intent for the same reason — a check verdict is not lifecycle —
  and nothing on this screen decides anything from it. Its *"a check is already running"* refusal is
  gone from the phone entirely: `review.ts` returns early on the same id, so the phone was carrying a
  second copy of a guard the host enforces, and carrying it cost a `checkStatus` field on a DTO whose
  only reader was that one greyed-out button.
- **A fan-out is still ONE row with its targets inside it**, so `fanoutRuns` — the rebuild-from-rows
  aggregation — moved from `host/intents/adapters.ts` into `@waterplane/shared`. It did not become shared
  code by being duplicated; it moved, and the host imports it back. Rebuilt once per list rather than
  per row, since it walks every intent to group by `groupId`.

The wire changed with it, and this is the half that matters on a bad link: `onChange` used to
broadcast **the whole store** and then the changed row, on every transition, to every connected
phone. One row changed now sends one row. The full list is what `hello` is for — and what a bare
`onChange()` still means, since a row LEAVING the store is not expressible as an `intent.changed`.

`intent.retarget` gained a `cwd`. The re-aim it replaced (`backlog.update`) always carried
`repoDir` beside the session, because moving a work item to another repo and pointing it at a session
there is ONE decision; without it the phone would send two messages and the row would sit, briefly,
aimed at a session in a checkout it no longer belonged to.

#### First of the sheets: the fan-out runs are derived, not held

`FanoutSheet` was the cheapest of the four to cut over, because its state was the clearest instance
of the whole problem: **one aggregate, computed twice on one device, from two sources that could
disagree between frames.** A fan-out run has not been a record on the host since `intents/` landed —
it is N rows sharing a `groupId`, and `fanoutRuns()` rebuilds it from them. The phone held the
host's rebuild as `useState`, fed by `fanout.list` and `fanout.run` frames, while the Activity
selector rebuilt the same runs from the same intents a hundred lines away.

Now `const fanoutRuns = useMemo(() => fanoutRunsOf(intents), [intents])`. The state, both frame
handlers and the `FanoutRun` import are gone from `App.tsx`; the host still sends the frames for a
bundle pinned to an older build, and nothing reads them. (This memo has since moved wholesale into
`features/fanout/FanoutEntrySheet.tsx`, calling `@waterplane/shared`'s `fanoutRuns` directly — the
`fanoutRunsOf` alias was App.tsx's own and did not move with it.)

#### The usage figure: the phone stopped owning the desktop's clock

Two effects each re-decided "is the usage reading stale?" against **their own copy of the host's
eight-minute TTL**, one of them with a throttling `ref` on top — the phone's clock deciding when the
desktop should spend a PTY on a scrape, with the constant living in three places. `usage.refresh` is
TTL-respecting host-side now (`getFresh()` rather than `refresh()`), so asking is free and
idempotent and the client simply asks when a screen that shows the figure comes up. One effect, no
clock, no ref, and the rule lives where the scrape does.

**What this does not do, and should not be mistaken for:** `Backlog`, `ScheduleSheet`, `BuildSheet`
and `FanoutSheet` still read the five DTOs, so the projections and their nine App states are all
still there. What has changed is that they are no longer how the app knows what is going on. The
remaining deletion — five states, five message handlers, two bespoke offline snapshots in
`localState.ts`, and the `intentTo*` projections host-side — is one sheet at a time, and each is
mechanical once its sheet reads `Intent`.
- **Three ways a screen full of honest rows still read as a broken delete.** All three were one
  report — "clicking delete seems to do nothing" — and none of them was the delete.
  1. **A spent one-off said it was switched off.** `intentToSchedule` derives `enabled` from
     `nextAt !== null` (an intent has no second flag, deliberately), so a `once` whose instant has
     passed and a schedule somebody disarmed arrive identical. The row said *switched off — it will
     not fire until you turn it back on* and offered the switch; re-arming a past `once` computes
     `nextFireAt` → null again, so the tap changed nothing and reported success. `@waterplane/shared`'s
     `isSpentOnce` is now the one answer, asked by `scheduleRow` and by `ScheduleSheet`: the verdict
     becomes the host's own sentence, `runNow` and the toggle refuse WITH the reason, and *edit* and
     *delete* — the two that still mean something — stay live.
  2. **`op.ack ok:false` was recorded as `other`,** which renders as *nobody recorded whether it
     ran* — printed directly under the host's own explanation of why it did not. On the durable-op
     path every `ok:false` is returned before anything is spawned or typed, so it is a REFUSAL:
     `failState: "refused"`, a new member alongside `stale`.
  3. **The delete worked and its twin stayed.** A `schedule.run` queued by *run it now* carries the
     schedule's NAME and none of its words, so a failed one sat in Activity looking exactly like the
     schedule that had just been deleted, offering a *try again* the host can now only refuse.
     Deleting a schedule drops the queue rows that name it (`scheduleQueueRows` /
     `dropScheduleQueue`, counted in the toast, and only once the desktop has actually been told —
     a refused offline delete leaves the queue as it found it). Rows still `pending` are kept: their
     receipt has to land on something. This is not the "a failed row keeps the user's words for
     ever" rule being broken — an op row has no words of its own, and the ones in the schedule are
     archived host-side by `IntentManager.remove`.
  Plus one label: a hand-fired schedule shares the fan-out LANE (a sweep is a herd of claude
  processes either way) but is no longer LABELLED "Fan-out" — `laneLabel` reads `op.t` first.
- **A verb that cannot run is not a button** (`Unavailable.tsx`). The rule "a disabled action always
  carries a reason" was already here — and the reason was in a `title`, which on a phone nothing can
  show: no hover, no cursor. What was left was a control with the same border, icon, size and label
  as the live one beside it, separated by `opacity: .4`. Reported as *"Are these buttons clickable or
  not… it looks not clickable but I think I can."* So `ActionButton` has **no disabled branch at
  all**: `Row` splits the actions into pressable ones (buttons) and blocked ones (`Unavailable`,
  muted text, no border, no background, verbs sharing a reason collapsed onto one line — three greyed
  buttons on a launch that is no longer waiting were three copies of ONE fact about the row). With no
  pressable action the reasons show unasked, so the row never just stops after its verdict; with one,
  they sit under *more* like everything else. Same treatment for the per-repo terminal icon on a
  fan-out target and for `ScheduleSheet`'s four row verbs. **Do not restyle `.act-cant` back into
  something button-shaped, and do not add a `disabled` branch to these buttons**: pressable things
  look pressable, everything else is prose.

### `AssessSheet.tsx`

- `AssessSheet.tsx` + `assessRows.ts` — **the assessment, as a diff a person approves.** Applied on
  its own, a run's verdicts are a model deleting a person's words on its own recognisance; this is
  the second of the two things that contain it (the first is `shared/assess.ts`): **nothing applies
  itself** — the run produces a proposal, every retirement is a tap made with the words in front of
  you. So every row shows the item's own words IN FULL, never clipped: a triage list may clip (you
  are scanning for one thing you recognise), a diff may not, because the sentence being retired IS
  the decision and two lines and an ellipsis is how you approve what you did not read. A merge gets
  the whole card — proposed prompt beside all N originals, ids named, no collapsing — and is ONE
  decision about all N, so the tick lives on the card and each `merged` row refuses its own accept
  with a sentence saying where the decision is. Confirms are on the BULK buttons, which is where the
  danger is (`askConfirm`, never `window.confirm`). `assessRows.ts` is the pure selector,
  `activityRows.ts`'s split for its reason, and writes no sentence `@waterplane/shared` already writes —
  only the strip ORDER, which rows a bulk button covers, and the refusals for taps that do nothing.

  **A run that takes twenty minutes has to look like one.** The sheet said one sentence for the whole
  run — *the assessment is reading the repo* — which is what a run that died in its first second also
  says, and there is no terminal on a phone to check against. It now draws the host's
  `AssessProgress` (see host.md, *Watching one run happen*): a headline of the last thing it was seen
  doing, the elapsed time TICKING (`useNow` at 1 s, and only while a run is going — a settled sheet
  is a document), the step count against how much of it is on screen, the model, the run's own last
  words, and the tail of steps with an icon per SHAPE, so a tool this app has never heard of draws as
  a wrench and reads as itself. Two rules it obeys: a run nobody has heard from yet says *starting
  up* — an older host sends no progress and a run in its first seconds has done nothing, and neither
  is a failure — and a run that has gone quiet says HOW quiet (`ASSESS_QUIET_MS`), never that it is
  stuck, because a long `Bash` and a wedged run look identical from here and only one of them is
  worth telling somebody about. The same list is kept for a finished run, shut by default: it is
  evidence, not the decision, and *what did it actually look at* is the first question a surprising
  proposal raises. The wording is `assessRows.ts`'s (`assessWatch`, `assessStepVerb`,
  `assessElapsed`), pinned.

  **`accept` had to say what it does.** On a screen full of work items it reads as "accept this task"
  — go and build it — which is the one thing this screen never does; the question was asked in those
  words. `assessAcceptWords` is the answer, per verdict and per STORE: a retiring verdict's button
  says *retire it* and its title says the words are kept and nothing is implemented, a `wanted` row
  says *keep it* and that it takes a position rather than running, and each open strip carries the
  same sentence once above its rows — text, never a `title`, which is invisible on a phone
  (`Unavailable.tsx`'s rule). The pad note is its own sentence because it is the one accept that
  changes nothing at all: the host never edits the pad, so a note is *judged and LEFT on the pad*,
  and calling that "retired" would be a claim about a store this app does not touch.

  **…unless the run still WANTS it, and then it is OFFERED.** That rule left one hole: `still wanted`
  is the verdict meaning the words are worth doing, and on a note it was the only one with nowhere at
  all to go — read, judged, and left, in a pad that is explicitly *a thought written before you know
  which repo it is for*. `cleanAssessment` closes it STRUCTURALLY rather than by prompt: a `wanted`
  note is copied, verbatim, into `proposal.news` as an OFFER carrying the note's id in
  `AssessNew.fromNote`, so "it carries the note's own words" is a property of the code that built the
  row and not a thing the CLI was asked to do and complied with. Offers are APPENDED after every
  CLI-written item, so the indices `AssessChoices.news` names keep their meaning, and they tick
  through exactly the same `pickedNews` set — no control of its own, no second apply path.
  What is different is everything a person READS, because the one thing this screen must let you do
  is tell your own words from words the run invented: a `NotebookPen` head reading *from your pad*
  instead of a `Plus` and *a new item*, `NOTE_ITEM_WORDS` (*file it* / *will be filed*, the pad's own
  verb) instead of *post it*, `assessNoteItemNote` instead of `assessNewItemNote`, and `.asr-offer`'s
  accent rail so the two are distinguishable while scrolling past. The section head changes with them
  — *these are new items, not verdicts on yours* is exactly wrong about a row that IS yours. Accent
  and not a kind colour: `--purple` and friends stand for kinds of work, and an offer is a
  provenance.

  **The note comes off the pad on the RECEIPT, never on the tap.** The host posts the row and never
  touches the pad (synced client state it does not own), so the clear is the phone's half:
  `assessBusy` is a `Map<ackId, string[]>` carrying the note ids an apply is filing (empty for the
  ordinary case, and **ref-authoritative** like the queue — a `useEffect` mirror is a render behind,
  and what this map guards is a delete), and `op.ack` with `ok` calls `removePadNotes` (the one pad
  delete, tombstoned so it travels) and toasts `assessNotesFiledWords`. On `!ok` nothing moves. The
  failure mode is stated rather than hoped away: if the socket dies between the host applying and the
  receipt arriving, the row exists and the note stays — two copies, both visible, cleared by one tap
  on the pad. Never a loss, and never a silent one. The other direction, clearing at the tap, is a
  note deleted for an apply that never happened with nothing on screen to say so.

  **And only on PROOF, note by note.** `ok` is not "every row you ticked was posted": the host's
  apply loop carries on past a row the intent store refuses — the pending cap, a draft it cannot run
  — and still answers `ok` with counts. Three ticked offers against a full queue were therefore three
  notes tombstoned, and a tombstone TRAVELS, so no device put them back: a delete of somebody's own
  words done on the strength of a message that never mentioned them. The ack carries `filed`, the
  `fromNote` ids that actually posted, and the pad loses exactly `ticked ∩ filed` (`assessFiledSplit`
  in `assessRows.ts`, with `assessFiledWords` for all four outcomes — pinned by `node --test`).
  `filed: []` is a positive claim, the loop ran and nothing landed, and reads as *nothing was filed*;
  `filed` ABSENT is a refusal to claim — an older desktop, or an already-applied replay under a fresh
  ackId, which genuinely cannot say which notes the first apply filed — so nothing is cleared and the
  sentence is *left on the pad — the desktop could not say which it filed*, never worded as a
  failure, because the rows may well exist. The two errors are not symmetric and that asymmetry is
  the whole rule: a note left against a row that exists is a duplicate one tap clears, a note cleared
  against a row that does not is words nobody can get back.

  **A verb that does nothing is not drawn.** Three of the accepts on this sheet did nothing at all,
  and one of them did nothing on every row of a whole strip. The host's `applyProposal` reads a
  choice on an `unclear` row as a COUNT and stops there; it reads a pad note the same way, because it
  never edits the pad; and a `merged` member row's decision lives on the card above it, which is why
  that row was already refusing its own tap in a sentence — while still drawing the button that the
  sentence explained away, and drawing the member twice, once inside the card and once as a row of
  its own. Tap any of the three and the tick went on, the count went up, Apply ran, and the words
  were exactly where they had been. That is the shape of the complaint: *"just clicking accept for
  all I did see as I was not shown to really understand the agreement results"* — the ticks were
  agreement with something, and nobody could say what. So the button is not rendered where the tap
  cannot land: a `CantInline` sentence says what this row is and where its decision lives, which is
  the `Unavailable.tsx` rule applied to a control that was worse than a dimmed one, because it looked
  live. The same goes for the greyed `Apply` and `clear` — a bar that says `apply 0` and refuses is
  a bar that has already answered the question it is asking; with nothing ticked it says so in words.
  It also settles the tense: a ticked label is FUTURE — *will be retired*, not *retired* — because on
  this sheet Apply is the only thing that acts, and a past-tense label on a row whose words are still
  in the backlog is the same lie the dead accept told. A guide block at the head says what the three
  strips are and that a tick is a proposal until the bar is pressed, and the bulk buttons name their
  effect (`retire all 10`), not their arithmetic. The pad-note sentence `assessAcceptWords` used to
  write as a button's title is a `CantInline` now: a store this app cannot touch does not get a
  control, it gets a fact.

  **A `still wanted` verdict on a row that FAILED does something else, and the sheet was promising
  the wrong thing.** The row printed `position {rank} in the order` — a literal, inline in the
  component — and on a terminal row that is a place in a queue the row is not in: the ladder never
  looks at it again, so approving the verdict changed nothing anybody could observe. On the repo this
  was found in that was every row, 0 queued against 19 failed, which made this sheet's entire output
  a proposal with no effect. **Apply now PUTS a failed row BACK IN THE QUEUE** (`intent.requeue`, the
  same message `Backlog`'s *run it again* sends), and every sentence on the screen follows the
  mutation rather than the verdict:

  - `AssessDisplayRow.failed` is read off `AssessItem.state`, the same field `applyAssessment` reads
    to choose between a `rank` and a `requeue` — one reading, so the phone cannot word the fact
    differently from the host; absent state ranks, which is what every apply did before the field.
  - `assessRowPosition` replaces the literal: *put back in the queue, position 1* with a rank, *put
    back in the queue* without one (a re-queue needs no position — the row takes its turn where it
    lies, and drawing nothing there made the row whose verdict does the most look like the one that
    does the least), *position 1 in the order* unchanged for every row that was already telling the
    truth.
  - the row's verb becomes **`put it back`** / *will be put back in the queue*
    (`assessAcceptWords(verdict, source, failed)`), and its title carries the three facts a tap needs:
    the position it takes, WHERE it runs again when its turn comes, and that the failure it had STAYS
    on the row. The strip's `effect` line says the same where `g.failed > 0`.
  - **the bulk `keep all N` confirms when the strip holds failed rows**, which is the one place this
    sheet adds a confirm rather than removing one. A confirm on a harmless button is what teaches
    people to tap through the ones that matter — and re-sorting a queue is harmless, while putting
    nineteen pieces of work back on a desktop is the only thing on this screen that causes anything to
    run. The dialog names both numbers (*Keep 3 in usmc — put 2 back in the queue?*), because `Keep
    19` over a repo whose nineteen rows are all dead is the reading that hides the whole effect, and
    `assessBulkLines` then says what happens in the order it happens — back in the queue, one at a
    time in this repo, and where each one lands — plus the two things that do NOT (the failure is not
    wiped, nothing is retired).
  - `AssessApplySummary` gains **`requeue`, DISJOINT from `keep`**: a keep moves a row inside a queue
    it is already in, a re-queue is the row rejoining one, and a run whose whole effect was to revive
    nineteen dead rows must not restate itself as having re-sorted them. So the button reads *Apply in
    usmc — keep 1 in order · put 2 back in the queue · post 4 new*, named in full rather than as
    `requeue 2`, since the complaint this screen answers was vocabulary a person could not interpret
    in the last sentence before the tap. `AssessRun.applied.requeued` is the same count after the
    fact, worded by `assessAppliedWords` beside the label that promised it — a zero `put back` is
    omitted, because it would be a claim about a decision nobody made.
  - `ASSESS_APPLY_NOTE` became **`assessApplyNote(requeue)`**. *Nothing is built or sent by this* is
    exactly right for an apply that retires and re-sorts, and it is a promise a person is entitled to
    rely on — so an apply that revives rows says instead that nothing is started NOW and that the n
    put back run again when their turn comes, one at a time per repo, **each where it was already
    aimed**. A const would have left the old sentence standing on the one apply it no longer
    describes.
  - **…and that last clause used to read *each in a session of its own*, in four strings, and was
    false in all four.** That is true of a `fresh` row; a row carrying `targetSessionId` runs in THAT
    conversation. `AssessItem` does not carry the target — it carries the words, the state and the
    failure instant, which is everything a VERDICT is about — so this side cannot look it up, and the
    fix is to stop asserting the wrong one: `requeueWhereWords(one)` is the single clause, naming
    both outcomes and letting the row decide, shared by the accept verb's title, `assessBulkLines`,
    the bulk keep's title and `assessApplyNote`. Four copies of a claim is four chances for one of
    them to stop being true, and this one already had.

  **`read the plan` OPENS the document.** It used to drop `.waterplane/plan.md` into the composer and copy
  the path — the "here is a file, reference it" gesture every other file affordance in this app makes
  — and on the one screen where the next tap is Send, that is not what a path in the prompt box
  reads as. It reads as *run this*, and it was run: *"it did put the plan file reference to the CLI
  input, implying that what I do is run the result. But this is now again decoupled from the backlog
  and runs all in one session or what? That would contradict best practices like one new session per
  topic."* It does. One session was handed a plan covering every topic in it, which is precisely the
  shape `host/src/backlog.ts` retired when it gave EVERY FIRED ITEM ITS OWN CONVERSATION, and which
  `shared/sessioncost.ts` prices — past about three turns of work that does not need what is already
  in the window, a fresh session is the cheaper one, and this desktop's own fortnight put 76% of
  every token spent inside 124 long conversations. So the plan opens in the viewer, the app's one
  thing that renders a file, through `galleryCtxForFile` with `returnTo: "assess"`. And there is
  deliberately NO parser splitting that file into backlog items: the host asks the run for PROSE, on
  purpose, and cutting up a document a person wrote for a person is guessing at where their
  paragraphs stop being one thought. The structured route from an assessment to work already exists
  and is `AssessProposal.news` — proposed items this same sheet posts ONE AT A TIME, each opening its
  own session when it fires. The plan is what you read to decide; `news` is what carries the decision.

  **And the plan is opened VERSIONED.** `.waterplane/plan.md` is rewritten at the same path by every run,
  the viewer's document cache is keyed on `(repo, relPath, mtime)`, and `galleryCtxForFile` handed no
  mtime seeds 0 — so every run's plan filed under one key, and with the tunnel down *read the plan*
  painted run A's document under run B's verdicts. `onOpenPlan` passes `run.planMtime` (the host
  stat'd the file when the run settled), read off the same `assessRuns` entry this sheet is drawn
  from, so the document that opens is versioned by the run whose proposal is on screen behind it.
  ABSENT stays absent — the host omits it when there was no plan or no stat, and the viewer then
  caches the document neither way (see `Gallery.tsx`, *an un-versioned document is cacheable by
  nobody*) — never coerced to 0, which is the key the bug lived under. Closing the plan comes
  straight back here rather than via the outbox grid, for the same reason the trip is invited at all.

  **Applying used to be the end of the screen.** The tap wrote the retirements, the order, the
  merges, the new items and the re-queues — and then the sheet said what it had done and offered
  nothing: *"still no button to lead to the groomed backlog with the results where I then can kick
  implementation off"*. The whole point of the screen is to groom a list, and the list was one back
  gesture and two taps away with no sign that it was where you now wanted to be.

  So after `run.applied` the footer grows one primary control — `open the backlog — N waiting in
  usmc` (`assessOpenBacklogLabel`) — and **a count on a control is a filter**: the tap goes through
  `openBacklogCut`, the same door the schedule chips and the *Backlog groomed* notification use, so
  the rows that open are exactly the ones the button counted. It is a route and NOT a second
  mutation: the apply already happened by tap, and the sentence under the button says so in TEXT,
  not in a `title`. **And it does not clear `assessRepo` on the way out** — the cut is pushed OVER
  this sheet's own history entry, so a Back that found `overlayViews.assess()` returning null
  painted the launcher while `overlay` still read `assess`, and the next Back changed nothing
  visible. Back off a route returns to the sheet the route was on, with the button still there;
  `onOpenPlan` and `onOpenItem` beside it, and `ScheduleSheet`'s own `onOpenBacklog`, all keep their
  repo for the same reason. The scope is cleared by `onClose`, which is where leaving happens.

  **`assessReadyCut` is the one derivation, it reads the LIVE backlog rather than the ticks, and the
  cut is the WHOLE groomed backlog.** The ticks are the obvious source and are wrong for a reason
  that only shows up later: `assessPicks.ts`'s `dropPicks` is called ON APPLY, on purpose, and a
  reload drops them anyway, so a count derived from them would say 4 before a reload and 0 after it
  about the same backlog. The first live version was wrong in a second way, and worse, because it
  read as right: it took the rows the apply POSTED (`origin === assessOrigin(runId)`) plus this
  run's `wanted` rows still waiting — and *"4 waiting in usmc"* then stood over a repo with SEVEN
  waiting. Every `unclear` row is queued and was excluded by construction, and so was every
  retire-verdict row nobody ticked; `assessOpenBacklogNote(0)` went on to say *"nothing here is
  waiting any more"* while rows waited. A number that means something other than its own words is
  the failure this whole file is organised against, and the fix is not a reword: the cut is now
  **every non-archived `queued`/`blocked` row in the repo**, which IS the groomed backlog and is
  what was asked for. `origin`/`wanted` are gone. `queued` and `blocked` only — a row that has
  started is not waiting for anybody, and an archived row is somebody having said it is not waiting
  (`BacklogStatus` has no `blocked`: the host flattens a blocked intent to `queued`, because a block
  is a sentence on the row and not a state). A zero count is DROPPED rather than printed (`open the
  backlog in usmc`), and the zero sentence is now a fact about the REPO — *nothing is waiting in
  this repo*. The bar names both halves (`assessCutLabel`: *everything waiting in usmc, from the
  assessment*), because naming only the assessment would be the old cut's label over rows the
  assessment never judged. The list handed over is `backlogItems` and NOT `intents`: they share ids,
  but the intent list also holds builds, launches, sweeps and schedules, which are `queued` in the
  same sense and are not rows in anybody's backlog — counted, the button would say more than the
  list it opens can show. This is the one piece of live state the sheet is given; everything else is
  the run's own snapshot, deliberately, and the prop says why.

  **And the cut a person lands in says whether anything is going to run it — about THOSE rows.**
  `focusRunWords` in `backlogFilter.ts` took `cut.length` and a boolean once, and an ids base is the
  one base where a count cannot answer: it is `inRepo` with archived rows in it ON PURPOSE, so
  `merged from 3` — three originals whose never running is the whole point of a merge — was told
  "3 rows" and answered *"these 3 start one at a time in this repo, each in a session of its own, in
  the order you see"*. Four clauses, four of them false, on the screen somebody opens to find out.
  So it takes a BREAKDOWN (`FocusRunBreakdown`) built in `Backlog.tsx` off the same predicates
  `nextFireIds` uses — `groupKeyOf` for where a row runs, `clockAhead` for whether it is next at all
  — and each clause is drawn only for rows it is true of: **`null` when nothing in the cut is going
  to start** (the merge case, a schedule child cut of `done`/`failed` rows, *Aimed at a session that
  closed*); *in a session of its own* only for a FRESH row, *in &lt;session&gt;* for an aimed one
  (whose group head says the same two lines up); *one at a time in this repo* only with nothing
  aimed, because `nextFireIds` picks one per GROUP and two open sessions plus fresh rows start three
  at once; *in the order you see* only where the flat list IS the order — (nothing re-sorts rows automatically any more). What is on screen and is not
  starting is COUNTED and not diagnosed (*the other N here are not going to start — each row says
  why*), because held is four reasons and each row already carries its own. With auto off the
  refusal is a sentence with the existing `onSetAuto` switch beside it — and **that is the only copy
  of "auto is off"**: the head banner is drawn exactly when this sentence is not, keyed on the
  sentence itself rather than on `filter.ids`, so a cut where nothing was going to start still says
  it once. The button's `title` lives here too (`FOCUS_AUTO_ON_TITLE`) — a claim about what a tap
  does is a user-facing sentence. No batch runner, no new execution path, no per-row control
  touched.

  **A progress frame is not a reason to re-render every phone.** The host broadcasts `assess.state`
  on each live progress reading, about every 1.5 s, and `App` rebuilt the `assessRuns` map
  unconditionally — a twenty-minute run is ~800 whole-App renders on every connected phone, the one
  sitting on a terminal in another repo included. Only this sheet reads `progress`, so when it is not
  the open overlay and both the stored and incoming run are the same `runId` and both still
  `running`, the previous map is kept — the same guard `build.output` already
  carry, one rung up. It swallows nothing that matters: a status transition, a new `runId`, a `null`
  run, an unknown repo and every frame while the sheet is open all still land, and `openAssessFor`
  re-asks `assess.state` on open (the overlay ref is written during render, which commits long before
  an answer the socket has to round-trip for), so the sheet cannot open on a reading older than the
  tap that opened it.

  **The pictures an item names.** A backlog item is often about something you looked at — a
  screenshot, a diagram in `.claude/outbox/` — and a row that quotes its path asks the
  reader to hold a filename in their head while judging whether the words should be retired. So a row
  whose text `refsIn` finds a file in now draws `AttachStrip compact` UNDER the words. Under, and
  never instead: the words are not passed through `Markdown` here, because this sheet's whole
  contract is that the sentence being retired is shown exactly as it is, and re-typesetting the thing
  being approved is the one place formatting is a change to the evidence. A file that is gone is a
  STATED fact on the strip, not a broken image and not a silence; offline, the strip says it cannot
  check rather than implying either. The listing is fetched lazily through `useInView`, because a
  forty-row proposal would otherwise fire forty listings at a phone on a tunnel the moment the sheet
  opened. And **the ticks survive a side trip**: `App` returns early once per overlay, so opening the
  plan, an item or one of these pictures UNMOUNTS this sheet — decisions kept in component state
  would be gone on the way back. `assessPicks.ts` holds them outside the tree, in memory, keyed by
  `runId` so a different run never inherits them. That was already true; this change is what makes it
  load-bearing, because opening the plan in the viewer is a side trip the sheet now actively invites.

  **What the run wants to CALL each item, and the one switch that decides.** An assessment now reads
  the rows for a title and a kind as well as a verdict (`AssessRow.headline` / `.category`,
  `AssessMerge`, `AssessNew`), and those are the same class of thing as everything else here: a
  proposal. So the row draws them — the kind as a chip, the title in the head, wearing `Sparkles`
  when the words are the run's and not wearing it when they are a name somebody typed (`assessRowHead`
  is `itemHeadline`'s order said in this file's terms) — and NOTHING is written until the switch at
  the end of the scroll says so. `head.kind` survives only where there is no title at all, which is where *backlog item* over a
  list of backlog items was ever worth its line: an unnamed `pad note`, whose accept is refused and
  whose refusal is about that store.

  The decision is `assessNameQuestion` / `ASSESS_NAME_WRITE` / `ASSESS_NAME_SKIP` / `assessNameNote`,
  all `@waterplane/shared`'s because the host says the same thing back, and it sits **beside** the
  pin-ranks question, **at the end of the scroll rather than in the fixed footer**. Both halves of
  that are one measurement, taken once in Chrome at 320×780 with both questions drawn and quoted
  verbatim by `AssessSheet`'s `asks` and by `.asr-pin` in `styles.css` — three claims about one
  number is the thing the check-not-a-paragraph rule exists for, and this subject had three.
  **The list keeps 399 px with the pair in the scroll, and the pair itself is 314 px** (at 400×850:
  520 px and 250 px), both at `--ui-font` 1. Side by side, the taller of the two
  governs, so asking a second question costs almost nothing in height. In the footer, where they
  cannot scroll away, that height comes straight off the list — the guide block's letterbox rebuilt
  at the other end of the screen. So the questions
  moved down into the scroll, immediately above the bar that holds Apply: read in order, one scroll
  position from the tap, and the footer keeps only what is true at every scroll position (the apply
  bar, and the sentence saying what applying does not do).

  **What that placement costs is that a question can be scrolled past, and the footer is where it is
  paid back.** `assessApplyLabel` restates BOTH answers — `· order pinned` / `· order free` whenever
  this apply would give anything a position, and `· title N` whenever the naming switch is on — so
  the last line read before the only irreversible tap here names the decision even when the control
  was never on screen. It said only the naming half for one release, which meant a person could
  Apply having never met the decision about whether the ranks are marked *placed by you*; the order
  part is unconditional on the ANSWER, because a part that appears for one of two answers reports a
  choice as an exception. `assessRows.test.mjs` pins both halves.

  **…and for one release the pair was unreadable on the one device it is used from.** The two
  questions' answer buttons were an `.annot-tools tri wrap` strip borrowed from the annotator, and
  that class is two wrong things at once here: `overflow: visible`, so nothing clips what escapes,
  over `.key`s that are `flex: 0 0 auto`, i.e. always their max-content width and unable to shrink.
  Inside a column whose basis was a FIXED `118px` that was fine at `--ui-font` 1 and false above it
  — the column is a pixel count, the words are a font size — so on a 384 px phone with a larger text
  setting a pin-question sentence painted straight over the naming question beside it and
  `leave the rows as they are` ran off the right edge of the screen: 178–347 px outside the viewport,
  measured. Reported three times, invisible at 320 and 400 in a default-scaled browser, which is why
  it survived two rounds of "verified".

  The fix is that **a basis in pixels is a claim about how wide words are, and words are measured in
  `ch`.** `.asr-asks > .asr-pin` is `flex: 1 1 18ch` — 18 characters of the column's own text, so
  the same rule keeps two columns where two are readable and drops to ONE where they are not, with
  no media query and nothing to re-tune when a font setting moves (side by side at 320/1, 384/1,
  384/1.25, 400/1, 400/1.25; one column at 320/1.25, 320/1.45, 384/1.45, 400/1.45). Inside a
  question, `.asr-answer > .key` is `flex: 1 1 12ch; min-width: 0; white-space: normal`, so an
  answer shares its column and wraps its own words rather than pushing out of it — and the two
  answers sit side by side in a wide column and stack in a narrow one by the same mechanism.

  **What `18ch` is measured in, said exactly, because it was said wrongly.** The comment claimed it
  was "measured in the column's own text"; it is measured in `.form-hint`'s 13 px sans, which is the
  element's font, and the words that actually overflowed are `.key`'s 14 px monospace. Both scale
  with `--ui-font`, so the basis still tracks the text — it is simply not a measurement OF the words
  it decides about, and reading it as one is how a comfort threshold quietly becomes a promise. It
  does not need to be one: **the threshold is the comfort; the correctness does not depend on it.**
  No overflow and no overlap come from `min-width: 0` plus wrapping, unconditionally, and hold at
  `--ui-font` 1.5, 1.8 and a forced 1.9. The 44 px fingertip floor is asserted on `.asr-answer >
  .key` rather than inherited, because `.annot-tools.tri .key` is a deliberate 36 px exception and
  these buttons were inside it — they measured 36 px. (The comment used to cite that exception by
  LINE NUMBER, which was wrong two edits later. Cite the selector.)

  **1.45 is not the ceiling, so three more strips on this sheet got the same recipe.**
  `uiScaleSteps.ts`'s `TEXT_MAX` bounds what the app's own zoom will set; Chrome/WebView on Android
  then multiplies px text by the SYSTEM font scale ON TOP of `--ui-font`, so an effective ~1.9 is
  reachable — on exactly the phone that has reported this three times. At 320 px and 1.9, `approve
  the merge` (`.act-acts`, a merge card), the step-log toggle (`.section-head`, *what it looked at*)
  and the head's scoped re-run button each measured wider on their own than the screen, in
  `overflow: visible` strips of `flex: 0 0 auto` `.key`s: the same bug, three more places, and it
  does not clip — it paints where nothing can scroll to it (330, 346 and 376 px right edges on a
  320 px viewport, measured in headless Chrome against the built stylesheet). So
  `.assess-sheet .act-acts > .key`, `.assess-sheet .section-head > .key` and `.assess-sheet
  .sheet-head > .key` are `flex: 0 1 auto; min-width: 0; max-width: 100%; white-space: normal;
  overflow-wrap: break-word` — `.act-bulk`'s `0 1` and not `1 1`, so a strip of two short verbs does
  not stretch them across the row — with the icon pinned `flex: none` so the WORDS give up width and
  the mark does not. Scoped to `.assess-sheet`: `.act-acts` and `.section-head` are app-wide classes
  whose other users carry short verbs; this is the sheet whose controls are sentences.

  **The Apply label was cut off for the same reason, one class along.** `.act-bulk .key` inherited
  `.key`'s `flex: 0 0 auto`, so the bar's buttons were always max-content: `Apply in usmc — retire 2
  · post 3 new · order pinned · title 6` rendered 567–801 px wide inside a 320–400 px phone. That
  label is deliberately a whole sentence rather than `Apply 4` — it is the last thing read before the
  only irreversible tap on the screen — so truncating it undoes the reason it exists. `.act-bulk
  .key` is now `flex: 0 1 auto; max-width: 100%; white-space: normal; overflow-wrap: break-word`:
  may shrink and wrap, never grows (a bar of three short verbs must not stretch them across the
  row), and `min-width` is untouched so the fingertip floor stands. Fixed for every bulk bar in the
  app, not only this one.

  Neither answer is styled as the safe one. It starts
  on *write*: a title is the cheapest thing on this screen to be wrong about — one tap on the row
  edits or clears it, and a typed one is never touched at all — while an un-named backlog is the
  state somebody opened the sheet to get out of. The answer rides with the ticks in `assessPicks.ts`
  for the ticks' reason, and the guide gains exactly ONE line when the run named anything, because a
  decision first met at the bottom of a sixty-row list is a decision taken without reading.

  `AssessApplySummary.name` counts the EXISTING rows this apply would title — the host's own gate
  (an intent row this device holds that did not go in as context), and **not** `assessNameCount`,
  which includes merges and new items whose names ride with the prompt they are posted with whatever
  the switch says: a posted row has no sentence of anybody's for a title to sit on top of, so the
  question does not arise. It is counted whether or not a row's verdict was ticked, because naming is
  one answer about the whole run — *I do not agree this is done* is not *do not call it that* — and
  it does not go to zero when the switch is off, because a summary that depended on a chip is
  arithmetic nobody can check. The switch decides whether `assessApplyLabel` SAYS it, last in the
  line — after the four parts that change what runs and after the one that decides what may re-sort
  them; `assessAppliedWords` says `N titled` on the settled row, and omits a zero for `requeued`'s
  reason.

### The slot check — `slotCheck.ts`, `slotAskStore.ts`, `SlotAskLayer.tsx`

Smart pick's replacement (2026-10-16): *ask when a slot gets crowded, check it once, the person
approves each change.* A slot is `shared/intent/slot.ts`'s — the waiting timed rows that fire
together at one usage reset or one instant — and the phone never buckets rows itself: every number
below is `slotMates`/`slotOf`/`slotsOf` over `slotRowOfItem`, and the ids a check sends are the ids
the number was counted from (a count is a filter).

- **The ask after a timed send.** `useSend` calls `expectSlotAsk(id, cwd)` on the four timed paths
  (a one-off `schedule.save` aimed at one repo — the backlog row has the entry's id —, a clock aimed
  at a session, a re-decided row's `patch`, and `retimeMany`). It waits for a `backlog.list` that
  holds the row **on the clock the tap set** (`clockStamp`: a re-time's first list may still carry the
  old one), then `resolveSlotAsk`: ≥1 mate and not switched off ⇒ the card *N others run at this
  reset — check them together?* with *check*, *not now*, *don't ask in this repo*. Given up after
  `SLOT_ASK_WAIT_MS`. The card is mounted beside the toast in `main.tsx` (App returns early per
  overlay) and is NOT a modal and NOT a toast — a toast goes on any tap, this has to be answerable;
  unanswered it goes after a minute, and the backlog verb below is still there.
- **The switch is per repo, per host** (`LS.slotAskOff`, not synced). The toast that turns it off
  names the way back — *ask after a timed send*, drawn in that repo's backlog bulk line only while it
  is off (ux §1: said when it changes, named where it comes back).
- **The backlog's *check these N*** (`PickBars`, beside *re-time the N on …*): one per slot with ≥2
  waiting rows, off `inRepo` and never the cut on screen. It is how agent-posted rows — nobody
  there to ask — get checked.
- ***check* never spends over a decision** (`slotCheckStart`): a running run, or an unapplied
  proposal that is not this slot's, opens the sheet and says so; its run button is
  *check these N together* (`assessSlot` carries the scope for *run again*). `assess.run` carries
  `scope: {kind:"slot", key}` beside the ids; the host re-derives the slot and refuses a stale key
  in words — shown as every assess refusal is.
- **The sheet** (`assess/AsxSlotCards.tsx`): a slot run says so (`assessSlotIntro`, the head's
  *slot check · N rows*). A CONFLICT card names every row in full and why; its verbs are the rows'
  own — *open*, *edit* (the Send sheet, the same row re-decided), *drop this one* (archive behind a
  `ConfirmButton`), *leave them* — and there is no apply choice for it at all (`assessChoicesOf`
  has no input for one). A SPLIT card shows the original and both texts in full; *approve the split*
  is behind the merge's `askConfirm` and rides in `AssessChoices.splits`; the apply label says
  *split N in two*.

### `SetupSheet.tsx` — two sheets became one, and the seam is the comparator

There were two screens about one repo. The setup checklist asked *is this repo wired the way the
app expects*; the repo-health sheet asked *what has this repo been doing to itself*. Both were
reached from the same repo row, both were readings about the same thing, and choosing between them
required knowing which of two menu entries held the answer — which is exactly the knowledge nobody
has before they look. They are now one sheet, **`Repo readings`**, with two regions.

**What separates the regions is not time and not how the numbers are gathered. It is the
comparator**, and getting that wrong is what made the merge look impossible for a while:

- **Against the conventions** (`ComplianceCheck`). A fact about the repo against a line *somebody
  chose* — the `context-weight` threshold, "the transport dirs are gitignored", "no secret is
  tracked". A fact can be on the wrong side of a chosen line, so these rows have a status, a
  stripe, a place in the badge, and where the host can write the patch blind, a `fix`.
- **Against its own past** (the series). A fact about the repo against the same fact on earlier
  commits. `tools/repohealth/` holds no threshold and no grade *on purpose* — its constants header
  argues the case: the repo went 2.8k → 143k lines in 95 days, so any absolute number chosen in
  July is absurd in September and any number chosen today was chosen after seeing the plot it is
  meant to judge. There is therefore no side to be on, and region 2 has **no stripe, no status
  colour, no fourth status and no place in any count**.

That single distinction generates every other rule in the feature. It is why region 2's wording
lives in a module whose test bans verdict words (`repoHealthWords.ts`), why its geometry lives in a
module whose test bans the arithmetic of a reading (`repoHealthPlot.ts`), and why its drawing
(`RepoHealthTiles.tsx`) may not name `--warn` or `--dead`.

**Which way is better — per metric, not per reading** (`repoHealthWordsAim.ts`, owner 2026-11-14,
R-metrics-075). A newcomer looking at "0 files ↘ falling" or "787 ↗ rising" could not tell good
news from bad: the slope glyph is deliberately unjudged, so the tile never said which direction the
metric wants. Every tile now carries one ink line under its value — "lower is better", "higher is
better", or "neither way is simply better" with a one-sentence reason on the opened tile
(`context.skillCount`, `habits.deletionRatio`, `habits.netNegative`). This does not break the
no-side rule above: the line is a property of the METRIC, identical whatever the reading, so it
still never says whether today is good news, and it has no hue. A repo's own reading takes its
declared `better` (one that declares none says so); a key the engine adds later fails
`repoHealthWords.test.mjs` until it has an entry — absent, never a guess.

**Two reads, never one state.** Two `useRemoteResource` hooks on two keys, two `Empty`s, two age
lines, two write halves. "The checklist could not be read" and "the series could not be read" are
different sentences with different next actions, and a repo whose series 500s is not a repo whose
conventions are unknown. Sharing one resource would have made each region lie about the other
exactly half the time — and the same argument, one level down, is why a failed `fix` and a refused
refresh keep separate `error` strings rather than one.

**The region switch is a `.ts-filter` row of labelled `.key` chips**, lit with `.key.active`,
directly above the first thing it changes — `ContextSheet.tsx`'s control grammar, which also
supplies the warning that `.key.on` has no rule outside `.bl-modal-seg` and that a class name is a
claim about `styles.css` nothing checks. The repo picker sits *above* the switch, because it
changes what both regions are about.

`initialRegion` decides which one opens: the badge and the checklist entry land on `setup`, the
repo action row's *repo readings* entry lands on `series`. `RepoHealthMenuItem` moved into this
file with that entry, since the sheet it opens is this one, and **`RepoHealthSheet.tsx` is
DELETED** — its read, its poll, its refresh, its refusal band and its narrative moved here whole
rather than being rewritten, so the reasoning each of them carried is still under the same
comments.

#### The context-weight row is the proof the merge is real

`context-weight` is the one subject measured *both* ways, and today the two paths agree on the
number while differing in clock: the checklist weighs the working tree as it is now, the series
reports what it weighed at the last commit measured (CLAUDE.md 11,955 + 19 skill descriptions
10,146 = 22,101 chars at `bba067c`). So the row keeps its stripe — it quotes a threshold, and the
threshold is argued with right there in `ContextLimitsEditor` — and gains, underneath, the two
halves' own sparklines and the tool's rank sentence (`WeightTwin` then; since 2026-11-16, `9a6c1e9d6`,
it is `WeightClocks` in `features/setupCheck/SetupCheckRows.tsx`, drawn under the finding).

**The two figures are printed by their clock and reconciled by nothing.** An uncommitted CLAUDE.md
edit showing up as a gap between them is precisely what a reader wants to see; averaging them,
preferring one, or hiding the difference would delete the only signal that the tree has moved since
the last reading. `bothClocksWords` is that sentence, and it has one wrinkle worth recording: the
working-tree figure is **not on the wire as a number**. `compliance.ts` states it inside the row's
own prose (`Every turn here carries 22.4k chars…`) and `ComplianceReport` carries no count. Prising
a figure back out of a sentence with a regex is a parser nobody would notice breaking, so the
clause names where that figure is instead of repeating it. The function already takes the number;
the day `ComplianceReport` carries an `alwaysOnChars`, passing it prints the two side by side with
no other change.

#### `focus: "findings"` — a count on a control is a filter

The repo badge says "3" off `isSetupFinding`, so a tap on it opens **exactly those three**, never
the whole checklist for the reader to re-derive them from. The cut then wears `.filter-bar`: what
it is hiding, `n of N` against the *unfiltered* list, and a *clear* button, which is the only way
back out. It is a tap and not a setting — it lives in state that dies with the sheet.

**Region 2 is untouched by it and says nothing about it.** A finding and a reading are not the same
kind of thing, and a filter named for one appearing to have cut the other is the same lie as a
badge that counts 3 over a list of 4.

That badge/list agreement is why **`isSetupFinding` is now the only spelling of the predicate**.
There were three: the host's `summarize()`, `setupRemedy.ts`'s `agentFindings`, and
`setupRemedy.ts`'s `patchFindings` — and the third omitted the host-scope exclusion entirely, so
"Fix all" counted the daemon's one Gemini credential as a finding in whichever repo was on screen,
beside a badge that has never counted it. All three read the shared predicate now. The credential
is still patchable from its own row, where it is stated; it is simply not a repo's finding.

#### `RepoHealthRegion.tsx` — the merge, split back into two files without undoing itself

Region 2 was about to grow — the tool it draws was mid-flight on new series when this file split —
and `SetupSheet.tsx` was already carrying both regions past this repo's 900-line lint cap. The same
shape of problem already happened once to this feature's drawing half (`RepoHealthTiles.tsx` grew
past the cap and `RepoHealthTable.tsx` came out of it), so the fix here is the same move at the next
level up: cut along the seam that was already load-bearing, not along a convenient line count.

**The seam is the one the section above spent its whole argument establishing — the comparator —
so this split could only ever be a file boundary, never a design one.** `SeriesRegion` (the series,
its narrative and its charts) and `RepoHealthMenuItem` (the repo action row's door into it) moved
out whole, comments and all, the same way `RepoHealthSheet.tsx` moved into `SetupSheet.tsx` whole
when *that* merge happened — a reasoning comment rewritten during a move is a reasoning comment that
might quietly stop being checked against the code it describes. `SetupSheet.tsx` keeps the sheet
itself: the region switch, both `useRemoteResource` hooks, `WeightTwin` (region 1's own reading of
the series, not region 2's; now `WeightClocks`, see above), and the "why one sheet, two regions" argument this whole section is —
because all of that is about the MERGED sheet, and stays true regardless of which file draws region
2's half of it.

**`CLAUDE_MD_KEY` and `DESC_KEY` were exported from `SetupSheet.tsx` rather than duplicated (today they live in `repoHealthPlot.ts`)**, because
`WeightTwin` (region 1, staying) and the always-on weight stack (region 2, moving) both have to mean
the same two series keys — a second pair of string literals in the new file is a second place that
pair can drift the day the tool renames one. Everything else that crossed the boundary — `ICON`,
`POLL_MS`, the read/poll/refresh reasoning, the staleness-in-commits rule, the refusal band, the
`seriesRemedyPrompt` question — belongs to region 2 alone and carried no shared state, so it moved
outright with no seam of its own.

One consequence worth naming for the next reader who greps for `RepoHealthMenuItem` and finds it
somewhere new: the sheet it opens is still `SetupSheet.tsx`, at `initialRegion: "series"`. The
button moved; the destination did not.

#### `RepoHealthCards.tsx` + `repoHealthFoldPlot.ts` + `repohealth.css` — the region as a dashboard

The owner's verdict on region 2 (2026-10-17) was that it read and looked boring: ~8,600 px of
charts separated by hairlines, each with its own drag instruction, with a block per day of notes
under all of it. The rework (`docs/analysis/repohealth-redesign.md`) made every section a CARD,
and the frame those cards sit in is `RepoHealthCards.tsx`, apart so the region stays under the
900-line cap:

- **A sticky jump bar** (`HealthNav`): one chip per card that is DRAWN, in screen order, then the
  refresh verb, which moved there from the head so it is in reach from any card. The chips are
  navigation, so they carry no count and no lit state, and an absent section has no chip — the
  same rule as a greyed button, applied to a jump.
- **One x-axis row** (`AxisRow`): `weeks | commits`, kept per device (`healthAxis`). `weeks` folds
  every per-day series to each ISO week's last reading through ONE function over the whole plot
  (`foldPlot`, which also cuts the longest file's holder names by the same indices, so a name never
  lands on another week's length); `commits` draws them whole. The readings table is never folded:
  it prints the readings as taken. `commits` is not offered where the desktop sends no commit
  series — the index section reports that up from its own read (`onCommits`), so the document is
  not fetched twice — and the sentence saying why stands where the chip would be.
- **The drag instruction once**, under that row. A readout line that nobody has touched now says
  the latest reading instead of repeating how to use it.
- **The daily notes as ONE closed row**, newest first when opened.
- **One frame, two surfaces.** The VS Code Health view (`packages/vscode/webview/HealthView.tsx`)
  draws its region from these same pieces — `HealthNav`, `AxisRow`, `SectionCard`, and
  `shownSections`/`navKeysOf`, the ONE answer to which cards are drawn. So the frame imports no
  `api.ts` and no `Markdown`: the daily notes moved to `RepoHealthNotes.tsx` (2026-10-17), because
  the extension's webview has neither and writes no narrative. The x axis is kept in the webview's
  own state there (`loadHealthAxis`), as `healthAxis` is per device here.

The CSS lives in `repohealth.css` rather than `styles.css`, every rule scoped under `.rh-region`:
a component's stylesheet is not guaranteed to land after `main.tsx`'s in the bundle, so the
overrides of the old rules (the tile hairlines, the index box's border, the bar names' ellipsis)
win on specificity, never on order. The VS Code view imports the same file and wraps itself in the
same class.

#### `OptInRegion.tsx` — region 3, offers that are counted in nothing

`shared/optins.ts` is the catalog of advanced things a repo can turn on (a requirements list, the
health series, a weekly security review, a pre-push hook…) and its header is the design. They are
not checklist rows because a repo without them is not BROKEN: a warn nobody can close is noise, so
they became a THIRD region of `Repo readings` with no stripe, no pass/warn/fail hue and no place in
the badge. `optInCut` is the one bucketing function — the cards (`offered`), the *On* rows, and the
two folded heads (*N you said not for me*, *N don't fit this repo*) all come from one call, so the
number on a fold is the list it opens. A tap never applies anything on its own: `fix` runs the
host's existing idempotent `complianceFix` and prints what it said, `open` switches to region 2,
and `agent`/`schedule` SEED the Send sheet through `optInSeed.ts` — for a schedule, the weekly rule
in the phone's own zone (`DEVICE_TZ`), the catalog's model as the repo target's `launch.model` and
`waitUntilFree` — where words, clock and model can all still be changed. *walk me through these N…*
appears only when an agent could post at least two of them, and N counts every card, because the
prompt names every one. The repo menu's `OptInMenuItem` lands on this region, as
`RepoHealthMenuItem` lands on `series`.

## A waiting row could not say the answer was already written

Two situations looked identical in the launcher: a session waiting for you, and
a session waiting for you **with the reply already written and on a clock**. The
second is the reason somebody is not typing, and the rows that say so live on
the desktop, in a sheet two taps away, keyed by repo — nowhere near the row that
is waiting. With fifteen repos on screen that is not a fact anybody holds in
their head.

`scheduledReply.ts` is the one reading behind all three marks: the chip on the
session row, the dot on a repo group's *N waiting* pill, and the dot on the
header's *N waiting* chip. One function, so the three cannot disagree — the
failure `clockCuts.ts` was written to end one sheet over, where three
hand-rolled copies of "this row is on a clock" said **13 · 8 · 2** about one set
of rows.

What counts is narrow on purpose: a row with a CLOCK, still expecting to run,
not archived, and aimed at THAT SESSION. A clock row aimed at the repo opens a
session of its own and never reaches the one that is waiting, so it may not mark
it; an untimed row aimed at the session is a send that has not gone yet, which
the queue already says elsewhere.

**The chip carries the count and the tap; the pills carry a dot and neither.**
*5 waiting* is already a count and already the filter for those five, so a
second number beside it would be a filter with no second tap to spend on it. The
chip's count IS a filter in the house sense — it opens exactly those rows
(`openBacklogCut` with their ids), never the repo's backlog for the reader to
find them in.

The send side of the same change is in [host.md](../host/work.md#a-clock-may-name-a-session-because-the-conversation-outlives-it):
`scheduleReaim` / `seedReaim` / `reaimWords` are gone, `clockSessionNote` says
what a clock aimed at a session will do instead, and `whenRoute` sends that pair
to `patch`/`post` rather than `upsert` — `ScheduleEntry` cannot name a session,
so it rides `intent.post`, and posting is at-most-once by id (a re-time through
it would report success and change nothing).

## Moved out of skill `web-work` (2026-10-17)

_Verbatim from the skill as of 2026-10-17; the skill is the rule — where this text disagrees, the skill wins._

The long form of rules the skill now states in a line each. Text marked *full original* is the skill's prior wording,
kept verbatim; the skill keeps the rule, this keeps the story and the measurements.

### `BuildSheet.tsx` + `buildPrompt.ts` — the three answers to an empty field (full original)

- `BuildSheet.tsx` + `buildPrompt.ts` — build buttons for one repo, and **three** answers to an empty field:
  `set up` spends an agent turn on the whole repo; the EDITOR's suggest list is free
  (`build.scan` → `shared/buildscan.ts`) — a rate-limited Claude is why you are here.
  **A tap FILLS THE FIELDS and saves nothing.** The query is what you already typed, and only for a
  NEW build. **The count on the control counts the FILTERED list.** One scroll region
  (`.build-body`), because a build log is unbounded.
  The third is the EDITOR's **`work it out`** (`buildPrompt.ts`, pinned): ONE agent turn on
  ONE entry, seeded with what is typed — **the brief is asked for ON THE PHONE first**, nothing
  sent until the button under it, and with nothing said the verb is a sentence not a dimmed
  button. An existing entry names its id (*edit
  that one in place*), and both prompts share ONE copy of the builds.json schema. **A parameterised build opens its form, never runs on a tap**
  (`BuildRunAsk`): nothing is picked for you (a missing value REPLACES Run with the sentence, never
  a dimmed button), a list that could not be read falls back to a typed field WITH the reason, and
  the `optionsCmd` is shown because it RAN when the form opened. Seeded from the stored defaults and
  **nothing else** — a remembered last value would make the form lie. The values ride into the queue
  row's name (`buildRunTitle`) and onto the run row.
  **What a build LEAVES BEHIND is a row here** (`ArtifactPolicyRow`, `shared/artifacts.ts`): collect
  + name, remove older, keep N, per repo, ON BY DEFAULT; **`undefined` draws NO row**; both prompts
  carry `ARTIFACT_RULES`.

### `Backlog.tsx` + `backlogFilter.ts` — the list, the schedule seam, titles and kinds (full original)

- `Backlog.tsx` + `backlogFilter.ts` — **a repo's waiting work: the LIST, never a place words are
  "sent to".** Every item opens its own session when it fires — the shared `backlog · <repo>`
  conversation is retired (`shared/sessioncost.ts` is why) — so group heads read *Each in a new
  session* / *In <session title>* / *Aimed at a session that closed*. **That third group is not a
  queue**: a `{kind:"session"}` row whose session went is held on `sessionGone` for ever, nothing
  re-aims it, so it is out of `nextFireIds` and its chip reads *target closed — held* (it used to say
  *"it runs in a new one instead"*, which the host has never done). **One WHEN, one name**: the row
  verb is `when <session> is free` / `waits for <session>` with the composer's `Hourglass` — it was
  `queue here`, a fourth spelling of the composer's `When free`, needing a paragraph and a dedicated
  `open a session here` to give it a target; both are gone, the reason the verb is ABSENT stays. **It writes no prompts**: its add form was a fifth prompt
  textarea and is now `send…` into `SendSheet` (seeded to this repo, WHEN = *when it's free*); the
  leftover `waterplane.backlogDraft` is RESCUED and said, never dropped. **No phone-side batch runner**
  (`queue mode` and the `⊕` staging buttons): the intent store serializes per repo on the HOST.
  **`fire` is never gated on a session existing** — firing opens one; only the link refuses, in
  words. A row shows its own TEXT (clamped to three lines), never `label`, which `add()` fills with
  `text.slice(0, 40)`; `realLabel` tells a typed label from that truncation. Status + age chips are
  a FILTER, cross-counted (`backlogCounts`): with an age on, the status chips count only that
  window, and vice versa; the age windows NEST (one `ageBucket`/`withinAge`: `backlogpins` P2). Drag
  works in any cut: `onReorder` sends the rows ON SCREEN and the host makes them trade their OWN
  slots (`reorder`), so a hidden row keeps its seat — never renumber a subset 0..n. The filter
  is the tap, not a setting. Ages tick (`useNow.ts`, shared with `ActivitySheet`).
  **Schedules and this list are TWO sheets with the seam drawn in both directions** — a rule is a
  clock listing every repo, an item is words waiting in ONE; the join was what was missing, not the
  separation. A row a rule wrote wears `from the schedule “x”`; a schedule card's `backlog · 1 item`
  opens that row. The link is `lastResult.childId` and therefore the LAST item per rule only —
  never matched on the label, which a child inherits. Its three sentences are `backlogFilter.ts`'s
  (`fromScheduleWords` / `scheduleRuleLabel` / `scheduleItemsLabel`), and `focusIds` is how any cut
  opens this sheet from outside.
  **A `running` row is never hidden by the archived cut** (`hiddenByArchive`, one predicate for the
  sheet's base, the repo counts and the composer's badge). Nothing re-sorts rows on its own; a row
  a drag (or a pinned assessment rank) placed is marked `handOrdered` and says so. `auto off` carries a sentence (it pauses every
  deferred send in the app, not just this list) and the check/validate verdicts wear `CHECK_ICON`,
  never the `⏳ ⚠ ✓ ✗` that were glued to their labels.
  **A row's TITLE and its KIND are `shared/naming.ts`'s, and `label` (the person's) is never
  replaced by `headline` (the machine's)** — `itemHeadline` is the ONE display rule on both ends and
  `realLabel` is only its typed half; a derived title wears `Sparkles` and, expanded, says whose it
  is (`HEADLINE_BY_WORDS`, TEXT never a `title`). **Absent category = NOBODY SAID**: no chip, no
  default bucket; `categoryBucket` (`none` its own chip) is cross-counted with status and age. **No colour per kind** — a red `bug`
  beside a red `failed` reads as a failure; `CATEGORY_ICON` is the difference. `name these N`
  (`backlog.name`, DURABLE, `nameableInCut`/`nameNote`/`NAME_COST_NOTE`) is the one bulk verb here
  that is not a `ConfirmButton`; while `naming` holds a row the button is ABSENT with
  `NAME_RUNNING_NOTE` and the row wears `naming…`. Editing a suggestion SAVES IT AS YOURS (`hand`,
  never overwritten again); clearing it puts the row back in reach of a pass. The edit form's two
  hints are `headlineEditHint`'s, pinned — a promise about the host's `hand` stamp is not an inline
  literal.

### `clockDirectory.tsx` + `clockCuts.ts` — recurrence decides the list (full original)

- `clockDirectory.tsx` + `clockCuts.ts` — **recurrence decides the list.** A one-off aimed at ONE
  place (`isTimedWorkRow`) is a BACKLOG row wearing a clock, never a Schedules card: it is spent by
  its one run, so there is nothing to arm, pause or skip — and filing it under Schedules took it off
  the backlog list (measured: 9 live `at` rows, all one-off, 7 `failed`, in no
  backlog). A recurring rule, and a one-off SWEEP (no single backlog to live in), stay cards. What
  Schedules keeps is a read-only DIRECTORY, `On a clock · N`, one line per timed item with **exactly
  ONE affordance** — open it where it lives; a line with verbs would be the second home this change
  removes, which is why it is its own module. **`clockCuts()` is ONE call producing every list and
  every number on this subject** — cards, lines, the spent foot, the horizon and the two kind counts
  — and the launcher chip makes the SAME call over the same two lists as the sheet it opens, so
  `horizon.total` IS the sheet's `standingTotal` rather than a second count that has to agree. Three
  hand-rolled copies of the standing test said **13 · 8 · 2** about one set of rows (chip, chip's own
  title, sheet): `isStandingClock` is the one predicate now — has a clock, not archived, **not
  settled**, and not spent read **WITH `lastOccurrence`** (`isSpentOnce`'s `window`/`oneShot` branch
  is only that field, so dropping it means no such row can ever read as spent). `horizonBucket` stays
  the only home of the hour/day/week edges. **No cards but clocks ⇒ the directory IS the body**,
  headed *Nothing repeats*; the `Empty` stays keyed on both together.

### `drop the clock` and `run it again` — the `backlogFilter/` verbs (full original)

- **`drop the clock`** (`backlogFilter.ts`: `clockWords`/`dropClockNote`/`dropClocksLabel`/
  `dropClocksToast`/`holdChipWords`) — the verb that answers "run the ones that were skipped":
  `intent.update` carrying a `trigger` of `idle`, a plain `liveSend`, taking the instant off and
  leaving the words. A one-off cannot be re-armed, and `re-fire` beside it runs it THIS SECOND in a
  session of its own (`runNow` skips the ladder) instead of putting it back in the queue. Two states, two different offers, never one sentence; the receipt names the CLOCK and never
  a state (the host kicks synchronously — the row may already be `blocked` or firing).
  **`holdForHost` survives it** — and that, plus *auto takes it from there*, are
  **TEXT on the row, never a `title`** (invisible on a phone, the `Unavailable.tsx` rule): the hold
  chip carries `· survives a dropped clock` where the verb is offered, `dropClockNote` is drawn under
  the chips AND used as the button's title, so there is one string and not two copies of a claim.
  `when` is the Send sheet, never an inline field. On the `failed` cut the bar grows `drop the clocks
  on these N` (`ConfirmButton`): **the count is the cut on screen**, the note says what it left alone
  (and says nothing about a rest when there is none), and **one tap is ONE receipt** — the wire has
  no batch `intent.update`, so `liveSendAll` sends N frames and `dropClocksToast(n)` is said once;
  the per-row loop toasted seven times and named the count never. `▶ next` skips a row whose instant
  is still ahead — it is not next, its clock is. **Its sibling for the row with NO clock is `run it
  again`** (`RUN_AGAIN_LABEL`/`runAgainRowNote`/`runAgainState`/`runAgainEligible`/`runAgainIds`/
  `runAgainLabel`/`runAgainNote`/`runAgainAimedCount`/`runAgainClosedNote`/`runAgainToast`/
  `requeuedWords`): a `failed` row is terminal, so nothing ever looks at it again
  (measured: 0 queued, 19 failed) — `intent.requeue` puts it back with its words, its place and its
  failure, and it is **the one backlog mutation that is DURABLE** (queued offline through `queueOp`
  on an `intent:<id>` lane). **`failed` is a STATE, not an event**, so the tap carries the row's own
  `finishedAt` as `failedAt` and the host refuses a row that settled AGAIN since — and **that refusal
  is TOASTED** (`op.ack`'s `ok:false`, this op alone: its tap is on a row that does not change, so
  silence read as yes). **ONE eligibility edge** (`runAgainState` → `offered`/`held-closed`/`none`,
  never restated in the component): failed, no clock (that verb is *drop the clock*), not archived,
  and **not aimed at a session that CLOSED** — nothing re-aims one, so a re-queue makes it wait for
  ever; the verb is ABSENT and `runAgainClosedNote()` says why in TEXT, never a dimmed button.
  **The promise is worded OFF THE ROW** (`targetSessionId`, the field the group heads read, never the
  optional `fresh`): *a new session of its own* is true only of a fresh row, and the bulk note takes
  `aimed` so a mixed cut is two clauses — only an all-fresh cut may say *one at a time in this repo*.
  `re-fire` beside it is the other promise: this second, not in turn. The row's TEXT and the button's
  title are ONE string, the bulk `run these N again` (`ConfirmButton`) counts the cut on screen with
  one receipt for one tap, and a revived row draws `requeuedWords` — worded apart per state,
  **`by:"run"` reads *started again*** (it was fired, not queued), `(2nd time)` **only when the host
  sent a count** (`n` is optional; absent ⇒ NO ordinal, never `requeues.length`), the old failure
  quoted only where the entry carried one.

### The schedules chip's count (full original)

- **The schedules chip's count** (`horizonBucket`/`horizonLead`/`HORIZON_LABEL` in
  `shared/schedule.ts`, `ScheduleSheet`'s `focus`) follows CLAUDE.md's count-is-a-filter rule; the
  filtered view is `.filter-bar`. **Empty states stay keyed on the unfiltered count** (a filter matching nothing must
  not claim nothing is scheduled). **The filter is the tap, not a setting** — cleared when the
  overlay closes. **The pool is two kinds and the chip's sentence says which** (`N rules · N on a
  clock in a backlog`) — one `horizonBucket` over both, so the tap opens what it counted whichever
  kind those rows are. **A spent one-off is not a schedule at all** (`isStandingSchedule`, same
  function for the chip's count and `ScheduleSheet`'s list): it cannot be re-armed, so "not armed" named a
  state with no way out. It is Activity's row, and the sheet's foot says how many and opens exactly
  those. The one sentence both surfaces say about such a row is `SPENT_ONCE_TEXT`, and *run it now*
  still WORKS on it (the host revives and fires it) — Activity used to refuse the tap the schedule
  sheet offered.

### `SetupSheet.tsx` + `setupRemedy.ts` — `Repo readings` (full original, written when it had two regions)

- `SetupSheet.tsx` + `setupRemedy.ts` — **`Repo readings`: ONE sheet, two
  regions, and the seam is the COMPARATOR, never time.** Against the conventions
  (`ComplianceCheck`) = a fact against a line somebody chose, so it can be on the wrong side of it:
  stripe, pass/warn/fail, counted in the badge, sometimes a `fix`. Against its own past (the
  series, drawn in `RepoHealthRegion.tsx`) = no side to be on. **TWO
  `useRemoteResource`s, two `Empty`s, two age lines, two write halves** — "the checklist could not
  be read" and "the series could not be read" are different sentences.
  The region switch is `ContextSheet.tsx`'s grammar (`.ts-filter` row, labelled `.key` chips lit
  `.key.active`, above what it changes; the repo picker above THAT). `initialRegion` picks the
  landing region.
  **`context-weight` is the proof the merge is real** — the one subject measured both ways, agreeing
  on the number and differing in CLOCK (working tree now vs last commit measured). It keeps its
  stripe (it quotes a threshold, argued with in `ContextLimits.tsx`) and gains `WeightTwin`: both
  halves' sparklines and the rank sentence. **Both figures are named by their clock and RECONCILED
  BY NOTHING** (`bothClocksWords`) — an uncommitted CLAUDE.md edit is the gap a reader wants. The
  working-tree figure is not a wire FIELD (it sits inside the check's prose), so the clause points
  at the sentence above rather than regexing a number out of it.
  Region 1 keeps its two answers: the host's idempotent `fix`, and for what a patch cannot close
  **the finding as words for that repo's agent** via `SendSheet` — `remedyPrompt` **quotes the
  check's own `detail`** (a paraphrase loses the file names) plus one line of guidance per id; the
  bulk button hands over **what the RE-RUN report still shows**; a `CHECK_REMEDY` preset wins where
  one exists. **`isSetupFinding` (`@waterplane/shared`) is the ONE spelling of the predicate** — there
  were three, and `patchFindings` omitted host scope, so "Fix all" counted the daemon's Gemini row
  beside a badge that never has. `focus: "findings"` cuts region 1 to those rows with a
  `.filter-bar` saying `n of N` against the UNFILTERED list and a *clear*; **region 2 is untouched
  and says nothing about it.**

### `AssessSheet.tsx` + `assessRows.ts` + `assessPicks.ts` — the assessment as a diff (full original)

- `AssessSheet.tsx` + `assessRows.ts` + `assessPicks.ts` — the assessment as a diff a person approves. Words IN FULL, **never clipped**; a merge is ONE decision about all N; confirms on the
  BULK buttons. **A RUNNING run says what it is doing** (`assessWatch`; quiet is an AGE never
  "stuck"). **`accept` names its EFFECT** (`assessAcceptWords`, per verdict AND store), TEXT never a
  title. **A verb that does nothing is not drawn** — `unclear`, pad notes and merge members get a
  `CantInline` sentence, never a greyed accept; ticks read FUTURE tense: only Apply acts.
  **A `wanted` PAD NOTE is OFFERED, not just judged** — `cleanAssessment` copies the note's own text
  into `proposal.news` with `AssessNew.fromNote` (verbatim by CONSTRUCTION, not by asking the CLI),
  APPENDED after every CLI-written item so `choices.news` indices keep their meaning, ticked through
  the same `pickedNews`. The row's refusal then POINTS at the offer (`ASSESS_NOTE_OFFERED`) instead
  of closing. **It must not look like a new item**: `NotebookPen` + *from your pad*, `NOTE_ITEM_WORDS`
  (*file it* / *will be filed*), `assessNoteItemNote`, `.asr-offer` — a person has to tell their own
  words from the run's. **The note comes off the pad on the RECEIPT, never the tap** — and only on
  PROOF: `assessBusy` is a **ref-authoritative** `Map<ackId, noteIds>`, `!ok` moves nothing, and
  `ok` clears exactly `ticked ∩ msg.filed` (`assessFiledSplit`/`assessFiledWords`, one sentence per
  outcome). `ok` is NOT proof a row posted — the host's loop carries on past a refusal and still
  counts it — `[]` is the claim *nothing landed*, and `filed` ABSENT clears NOTHING and says the
  notes were left on the pad, never worded as a failure. A socket dying in the gap leaves the row AND the note
  — two visible copies, one tap to clear. Never a loss, never a silent one.
  **A `still wanted` verdict on a FAILED row PUTS IT BACK IN THE QUEUE** (`AssessDisplayRow.failed`
  off `AssessItem.state`, the host's own field): `assessRowPosition` replaces the inline *position N
  in the order* literal, which on a terminal row named a place in a queue it is not in; the verb
  becomes `put it back`; `assessApplySummary.requeue` is a fourth count DISJOINT from `keep` and
  `assessApplyLabel` says *put N back in the queue* in full; `assessApplyNote(requeue)` drops the
  flat *nothing is built or sent* it can no longer keep; and the bulk `keep all N` is the one place
  this sheet ADDS a confirm, naming both numbers (*Keep N — put K back?*). **WHERE a put-back row
  runs is `requeueWhereWords(one)`, ONE clause for the four strings that said it** (accept title,
  `assessBulkLines`, bulk-keep title, `assessApplyNote`): *each in a session of its own* is false for
  a row aimed at a session, `AssessItem` does not carry the target, so it names both outcomes and
  lets the row decide rather than asserting the wrong one.
  **The run's TITLES are a proposal like everything else** — the head draws the kind chip and the
  title (`Sparkles` only when it is the run's, `assessRowHead`), and ONE switch BESIDE pin-ranks —
  side by side, LAST IN THE SCROLL, never a band in the fixed footer (ONE measurement, 320×780 at
  `--ui-font` 1: the list keeps 399 px, the pair is 314 px; at 400×850, 520/250) — decides whether
  any of it is written (`assessNameQuestion`/`ASSESS_NAME_WRITE`/
  `ASSESS_NAME_SKIP`/`assessNameNote`, default WRITE, kept in `assessPicks.ts`). A posted row's name
  rides with its prompt regardless — it has no words of anybody's to sit on.
  `AssessApplySummary.name` counts EXISTING rows only, un-gated by the switch and by the ticks.
  **The scroll is where a question can be MISSED, so the footer restates BOTH answers**: with
  `rankedN > 0` `assessApplyLabel` says `· order pinned`/`· order free` (unconditional on the
  answer), and with the naming switch on, `· title N`. **The guide grows ONE line**, never a
  paragraph — the head must not grow.
  **`read the plan` OPENS `.waterplane/plan.md` in the viewer**, never the composer (`backlog.ts` retired
  the one-session-per-plan shape; `news` is the route to work, no parser), **carrying
  `run.planMtime`**: one path rewritten per run, un-versioned, is A's plan under B's verdicts;
  absent stays absent. **A file the words name is DRAWN** (`AttachStrip compact`). Ticks survive a
  side trip (`assessPicks.ts`).
  **A COLUMN BASIS IN PIXELS IS A CLAIM ABOUT HOW WIDE WORDS ARE** — `.asr-asks > .asr-pin` is
  `flex: 1 1 18ch` and `.asr-answer > .key` is `flex: 1 1 12ch; min-width: 0; white-space: normal`,
  never the annotator's `.annot-tools tri` (`overflow: visible` over `flex: 0 0 auto` `.key`s, and a
  36 px floor): a fixed `118px` column at a larger `--ui-font` painted a sentence over the question beside it and `leave the rows as they are` 347 px off the screen. `ch`
  scales with the text, so the pair drops to ONE column where two would be narrower than the words,
  with no media query — the threshold is the comfort, the no-overflow/no-overlap is `min-width: 0`
  plus wrapping and holds past the 1.45 ceiling. **`18ch` is measured in `.form-hint`'s 13px sans,
  NOT the `.key`'s 14px mono the overflowing words are in** — say what a basis is measured in or it
  reads as a promise; and cite the SELECTOR of the 36px exception, never a line number.
  **1.45 IS NOT THE CEILING** — Android multiplies px text by the SYSTEM font scale on top of
  `--ui-font`, so ~1.9 is reachable: `.act-bulk .key`, **and `.assess-sheet`'s `.act-acts` /
  `.section-head` / `.sheet-head` `.key`s**, are `flex: 0 1 auto; min-width: 0; max-width: 100%;
  white-space: normal` with the icon `flex: none` — `approve the merge` and the step-log toggle were
  each wider than a 320px screen in an `overflow: visible` strip.
  **AFTER an apply the sheet has a ROUTE** — `open the backlog — N waiting in <repo>`
  (`assessOpenBacklogLabel`), a count that IS the filter (`assessReadyCut` → ids → `openBacklogCut`,
  bar labelled `assessCutLabel`). **The cut is EVERY non-archived `queued`/`blocked` row in the
  repo** — that IS the groomed backlog. It was this run's share (`origin`/`wanted`) and said *4
  waiting in usmc* over a repo with 7 waiting, because an `unclear` row is queued and excluded by
  construction; the fix was the cut, never the wording. LIVE `backlogItems`, never the ticks
  (`dropPicks` runs ON apply) and never `intents` (builds/launches/schedules are not backlog rows);
  gated on `run.applied` IN the pure module; a ZERO count is dropped and its sentence is about the
  REPO. **A route never clears `assessRepo`** — the cut is pushed OVER the sheet's history entry, so
  nulling it made Back paint the launcher under `overlay === "assess"` and the next Back do nothing.
  The cut it lands in says whether anything will run it — `focusRunWords(breakdown, auto)`,
  fed a `FocusRunBreakdown` built off `nextFireIds`' own predicates, **never a count**: an ids base
  holds ARCHIVED rows on purpose, so a cut of 3 was told "3" and claimed all four clauses. It
  returns **`null` when nothing in the cut starts**; *a session of its own* only for FRESH rows,
  *in <session>* for aimed; *one at a time in this repo* only with `aimed === 0` (one per GROUP
  fires); *in the order you see*; what is not starting is COUNTED, not
  diagnosed. **ONE COPY of "auto is off"** — the head banner is drawn exactly when that sentence is
  not (keyed on the sentence, not on `filter.ids`), and the switch's title is `FOCUS_AUTO_ON_TITLE`.

### `ScheduleWeekBar.tsx` + `scheduleWeekPlot.ts` — the schedule sheet's week bar

The next seven days with the two usage windows on them and a numbered pin wherever a rule fires next. It computes no edge
of its own: every fire instant is the host's `ScheduleEntry.nextAt` (the same `nextFireAt` the tick arms with) and every
reset is the one usage reading through `windowResetAt`. A window that has not been read is ABSENT, never placed at a guess,
and a later session window is never extrapolated (it opens whenever the next prompt is sent, which no clock knows).
Read-only: the pins are pictures, the list under them says the same in words, every verb stays on the cards.

### `fanoutKickoff.ts` — how far a sweep got

Pure strip for `FanoutSheet.tsx` (`fanoutKickoff.test.mjs`): one sentence and one fraction over a run's targets, counting
`pending` (not yet picked up), starting (spawning / typing), sent (turn still going) and kicked off (everything past
starting, failures included, the bar's fill). A sweep is ONE prompt: the host's fan-out executor reads `steps[0]` and
nothing else, so `sendIntent/sendLabels.ts` refuses a chain into several repos in words.

### `core/queue/fireFate.ts` — what became of a fired durable op (design review 2026-10-30 W2)

The ONE owner of a fire's fate, for every sheet that fires a durable op and then waits for it (build, fan-out). A
caller mints the ackId and queues with `queueOp(…, { ackId, track: true })`; the queue tracks the fire AFTER its row is
in, so a tracked fire IS a row that was seen — a later "row gone, no receipt" was dismissed, never "not listed yet".
`wire.ts`'s `onOpAck` records the receipt (`runId`, refusal `reason`) BEFORE it retires the row. `useFireFate(ackId)`
reads both stores and answers `pending` / `acked`(+`runId`) / `refused` / `dropped`; it never writes the queue.

Why: the tracking lived in BuildSheet alone (494c5218 fixed "Starting for ever" there), while FanoutSheet guessed its
run as "the first run id not known at the tap" with no ackId. A failed or dismissed `fanout.run` row spun *Sent —
waiting for the desktop…* for ever, and a sweep started from another device in that window was adopted as this tap's.
The run is now the one the receipt NAMES (`firedRun`); `fireFate.test.mjs` holds a ratchet against the old
`known: new Set(runs.map…)` guess, exempting no file (the build sheet's older-host `runsAtTap` fallback was removed 2026-10-30, owner decision: a receipt naming no run opens nothing and `RUN_UNNAMED_NOTE` says so). The detector matches any callback parameter name (self-tested). Capture and `schedule.run` fire the same way and can take `track: true`.

### `buildScope.ts` + `BuildScopeChoice.tsx` — where a build entry lives

The build editor's two-way choice: the committed `builds.json` every checkout shares, or this desktop's own file.
`build.save`'s `local` lists which ids stay in THIS desktop's file after an edit (`localIds` from `build.list`; undefined =
an older host with no such file: send nothing, draw nothing). The control is drawn only for a host that sent `localIds`.
